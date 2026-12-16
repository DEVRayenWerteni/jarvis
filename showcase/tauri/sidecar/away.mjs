// Away check-ins: when the computer sits unused, one background agent researches the away brief (the same
// scheduled start jobs.mjs uses) and its report reaches the user when they come back. The trigger is real input
// idle time, read per OS — macOS reports it in ioreg's HIDIdleTime, Windows in GetLastInputInfo (via a one-shot
// PowerShell line, since the sidecar is plain Node with no native modules), and Linux desktops through their
// ScreenSaver service with xprintidle as the X11 fallback. A desktop that won't say how long it has been idle
// never fires: no idle read, no run — quiet, never wrong.
import { execFile } from 'node:child_process';

// The brief, when the user hasn't written one: a self-contained research ask (the check-in agent doesn't share
// the chat's memory, so it can't lean on "the fields I follow").
export const DEFAULT_AWAY_BRIEF = 'Search the web for anything notable that happened while I was away: today’s top stories in technology and science, and anything major anywhere else. Keep it to a few short lines with links, skip the trivia, and if nothing matters say so in one line.';

// Bounds and pacing: 5 minutes is the shortest spell worth reacting to, 2 hours the longest anyone means by
// "away"; one run per spell (the spell ends when they touch the computer again) plus a gap, so an unattended
// evening can't turn into a loop of runs.
export const MIN_MIN = 5, MAX_MIN = 120, ACTIVE_S = 60, GAP_MS = 45 * 60_000;

/** The configured threshold in minutes, inside the bounds; anything unparseable is the 15-minute default. */
export function clampAfter(min) {
  const n = Number(min);
  return Number.isFinite(n) ? Math.min(MAX_MIN, Math.max(MIN_MIN, Math.round(n))) : 15;
}

// GetLastInputInfo is the Windows way to ask "how long since any key or mouse event". The C# rides in as a
// one-liner: the struct and the import have to exist inside one Add-Type call, and uint/uint division keeps the
// result an unsigned seconds count even after TickCount wraps (~24.9 days of uptime).
const PS_IDLE = 'Add-Type -TypeDefinition \'using System;using System.Runtime.InteropServices;public static class JarIdle{[StructLayout(LayoutKind.Sequential)]public struct LI{public uint cbSize;public uint dwTime;}[DllImport("user32.dll")]public static extern bool GetLastInputInfo(ref LI plii);public static uint Seconds(){var i=new LI();i.cbSize=(uint)Marshal.SizeOf(i);if(!GetLastInputInfo(ref i))return 0;return unchecked((uint)Environment.TickCount-i.dwTime)/1000u;}}\'; [JarIdle]::Seconds()';

/** stdout that is just a number → that number; anything else is not an answer. */
const seconds = (out) => {
  const m = /^\s*(\d+)\s*$/.exec(String(out ?? ''));
  return m ? Number(m[1]) : null;
};

// How each platform is asked, in order until one answers. Each step: the command and what it makes of stdout.
export const IDLE_PLAN = {
  darwin: [{
    file: 'ioreg', args: ['-c', 'IOHIDSystem'],
    parse: (out) => { const m = /"HIDIdleTime"\s*=\s*(\d+)/.exec(String(out)); return m ? Math.floor(Number(m[1]) / 1e9) : null; },
  }],
  win32: [{ file: 'powershell', args: ['-NoProfile', '-NonInteractive', '-Command', PS_IDLE], parse: seconds }],
  linux: [
    {
      file: 'dbus-send',
      args: ['--session', '--dest=org.freedesktop.ScreenSaver', '--type=method_call', '--print-reply',
        '/org/freedesktop/ScreenSaver', 'org.freedesktop.ScreenSaver.GetSessionIdleTime'],
      parse: (out) => { const m = /uint32\s+(\d+)/.exec(String(out)); return m ? Number(m[1]) : null; },
    },
    { file: 'xprintidle', args: [], parse: (out) => { const ms = seconds(out); return ms == null ? null : Math.floor(ms / 1000); } },
  ],
};

/**
 * Seconds since the last input on this machine, or null when the platform (or this desktop) won't say.
 * `run` is injectable so tests never spawn anything: (file, args) => stdout.
 */
export async function readIdle(platform, run) {
  for (const step of IDLE_PLAN[platform] ?? []) {
    try {
      const s = step.parse(await run(step.file, step.args));
      if (s != null && Number.isFinite(s) && s >= 0) return s;
    } catch { /* try the next way to ask */ }
  }
  return null;
}

/** The sidecar's own runner: a command's stdout, or a rejection the plan can move past. */
export const runFile = (file, args) => new Promise((resolve, reject) => {
  execFile(file, args, { encoding: 'utf8', timeout: 5_000, maxBuffer: 8 << 20 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
});

/**
 * The once-per-tick decision. `reset` says the user is back at the keyboard (the away spell ended); `why` is the
 * first gate that stopped it, for the log. Everything that would make a run noisy — focus mode, a reply in
 * flight, actions switched off, a fresh attempt — makes it stay quiet instead.
 */
export function awayShouldRun({
  on = false, idleSec = null, afterMin = 15, fired = false, lastAttemptAt = 0,
  allowActions = false, focusUntil = 0, busy = false, now = Date.now(),
}) {
  if (!on) return { run: false, why: 'off', reset: false };
  if (idleSec == null || !Number.isFinite(idleSec)) return { run: false, why: 'no-idle', reset: false };
  const reset = idleSec < ACTIVE_S;
  if (reset) return { run: false, why: 'active', reset };
  if (idleSec < clampAfter(afterMin) * 60) return { run: false, why: 'too-soon', reset };
  if (fired) return { run: false, why: 'done', reset };
  if (now - lastAttemptAt < GAP_MS) return { run: false, why: 'gap', reset };
  if (!allowActions) return { run: false, why: 'actions-off', reset };
  if (focusUntil > now) return { run: false, why: 'focus', reset };
  if (busy) return { run: false, why: 'busy', reset };
  return { run: true, why: 'go', reset };
}

/** What the check-in researches: the user's own words, or the default brief when they haven't written one. */
export function awayBriefText(cfg = {}) {
  const custom = String(cfg.awayBrief ?? '').trim();
  return (custom || DEFAULT_AWAY_BRIEF).slice(0, 1000);
}

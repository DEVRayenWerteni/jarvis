---
name: Premiere
description: Automate Adobe Premiere Pro: run ExtendScript (.jsx) edits and assemble timelines from imported XML.
---

# Premiere Pro automation

Premiere has no File > Scripts menu — that is After Effects. Pick one of these routes.

## Route A — ExtendScript from the command line (Windows)

One-time setup: create an empty `extendscriptprqe.txt` next to `Adobe Premiere Pro.exe` (for example `C:\Program Files\Adobe\Adobe Premiere Pro 2025\`). Without it the command line is refused.

1. Write the script to a file, e.g. `C:\temp\edit.jsx`.
2. Run it **while launching** Premiere (an already-running instance ignores the argument):

```
"C:\Program Files\Adobe\Adobe Premiere Pro 2025\Adobe Premiere Pro.exe" /C es.processFile "C:\temp\edit.jsx"
```

Inline code instead of a file: `/C es.process "alert('hello');"`. Find the installed exe with a directory glob (`C:\Program Files\Adobe\Adobe Premiere Pro *\Adobe Premiere Pro.exe`) rather than hard-coding the year. This route is unsupported by Adobe and launch-only; it is the fastest for unattended runs.

## Route B — CEP panel (supported, macOS and Windows)

Adobe's supported path is a CEP panel calling `csInterface.evalScript(...)`. The reference panel is Adobe-CEP/Samples/PProPanel on GitHub. For headless runs, adapt its manifest to start on the `com.adobe.csxs.events.ApplicationActivate` event with `<AutoVisible>false</AutoVisible>` (a hidden panel), then talk to it over WebSocket.

## Route C — build timelines from XML (no scripting at all)

Premiere imports Final Cut Pro 7 XML: generate an `xmeml` document listing the clips, their track placement and timings, then `File > Import` it — the sequence shows up in the project bin. Best for batch assemblies ("one sequence per folder of clips") when scripting is off the table.

## ExtendScript essentials (routes A and B)

- Guard first: `if (!app.project.activeSequence) throw new Error('Open a sequence first');`
- Sequence: `app.project.activeSequence` — `.name`, `.videoTracks[0]`, `.audioTracks[0]`, `.markers`.
- Bin tree: `app.project.rootItem.children`; find by name, append folders with `appendFolder`.
- Media path of a clip: `projectItem.getMediaPath()`.
- Times in the timeline API are **ticks**: seconds × 254016000000.
- Drop a clip: `sequence.videoTracks[0].insertClip(projectItem, ticks)`.
- Marker: `sequence.markers.createMarker(seconds)`.
- In/out: `projectItem.setInPoint(ticks, 'video')` / `setOutPoint(ticks, 'video')`.
- Export the sequence to a file: `sequence.exportAsMediaDirect(outputPath, presetPath, sequence.getWorkArea())` — the preset is a `.epr` file from Media Encoder's presets folder.

## Rules

- Confirm Premiere Pro is installed (glob the exe above) before writing scripts; offer route C when it isn't.
- The user's project must be open before a script touches `app.project`; ask them to open it if not.
- Scripts run outside our sandbox only when the user agrees to the launch; show the exact command first.
- Prefer route C for bulk timeline assembly, route A for repeatable edits and exports.

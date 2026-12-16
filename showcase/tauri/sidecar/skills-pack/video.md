---
name: Video
description: Cut, convert, compress, trim, extract audio and probe video or audio files with ffmpeg.
---

# Video — ffmpeg end to end

Work on any video or audio file with ffmpeg. Everything runs locally; nothing is uploaded.

## 1. Check ffmpeg is installed

Run `ffmpeg -version`. If it is missing, install it:

- Windows: `winget install Gyan.FFmpeg`
- macOS: `brew install ffmpeg`
- Linux: `sudo apt install ffmpeg`

## 2. Probe before touching anything

```
ffprobe -v error -show_format -show_streams -of json "input.mp4"
```

Read from the JSON: duration, codecs, resolution, frame rate, audio channels. Everything below keys off these.

## 3. Convert or compress

H.264 + AAC MP4 that plays everywhere (crf 23 is a good balance; lower = better quality, bigger file):

```
ffmpeg -i "input.mov" -c:v libx264 -crf 23 -preset medium -c:a aac -b:a 160k -movflags +faststart "output.mp4"
```

Shrink further by scaling (keep aspect, -2 rounds to even): `-vf scale=-2:720`.

## 4. Extract audio

```
ffmpeg -i "input.mp4" -vn -c:a pcm_s16le "audio.wav"     # editing (wav)
ffmpeg -i "input.mp4" -vn -c:a libmp3lame -q:a 4 "audio.mp3"   # listening
```

## 5. Trim

Stream copy (instant, no quality loss; cuts land on keyframes — fine for rough cuts):

```
ffmpeg -ss 00:01:30 -to 00:02:45 -i "input.mp4" -c copy "clip.mp4"
```

Frame-accurate (re-encodes the kept part):

```
ffmpeg -ss 00:01:30 -to 00:02:45 -i "input.mp4" -c:v libx264 -crf 18 -c:a aac "clip.mp4"
```

## 6. Still frame

```
ffmpeg -ss 00:00:10 -i "input.mp4" -frames:v 1 "frame.png"
```

## 7. GIF (smooth: build a palette first)

```
ffmpeg -i "input.mp4" -vf "fps=12,scale=480:-1:flags=lanczos,palettegen" "palette.png"
ffmpeg -i "input.mp4" -i "palette.png" -lavfi "fps=12,scale=480:-1:flags=lanczos[x];[x][1:v]paletteuse" "out.gif"
```

## 8. Speed, volume, mute

- 2× video: `-vf setpts=0.5*PTS` (pair with `-af atempo=2` for audio; atempo accepts 0.5–2, chain it for more).
- Volume up: `-af "volume=1.5"`. Mute: `-an`.

## 9. Concatenate files (same codecs/resolution)

```
# list.txt:  file 'a.mp4'  /  file 'b.mp4'  (one per line, quoted)
ffmpeg -f concat -safe 0 -i "list.txt" -c copy "joined.mp4"
```

If codecs differ, re-encode instead of `-c copy`.

## 10. Subtitles

- Burn in (hard subs): `-vf "subs=subs.srt"` (on Windows the path separator inside the filter is `subs.srt` style; quote the whole filter).
- Soft subs in MP4: `-c:s mov_text -i "subs.srt"` alongside `-c:v copy -c:a copy`.

## Rules

- Never overwrite the input: always write a new file; add `-y` only to replace an output you intentionally redo.
- Check free disk space first for long re-encodes (roughly the size of the output).
- Prefer stream copy when only cutting/merging; re-encode only when the edit requires it.
- If a command fails, run it again with `-v error` visible and read the first error line before guessing.

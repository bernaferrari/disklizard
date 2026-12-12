# DiskLizard promo

The 24-second film uses the demo captures in `docs/screenshots` and the desktop icon. The pointer, selection states, highlight and camera moves are animated for the film. Sizes are sample data. No files are moved.

## Rebuild

Install the app dependencies with `bun install` at the repository root. With Node.js, npm and FFmpeg (libx264 and AAC) available, run the following from this directory.

```sh
npm ci
bash render.sh
```

This replaces `DiskLizard.mp4` (1920 × 1080 at 60 fps, stereo) and `Cover.png`. The render is independent of the app build.

## Make edits

- Change copy, framing, pointer timing and the GitHub end card in `film.mjs`. The timeline uses seconds. The crops use coordinates relative to an 800-pixel-wide preview of each source capture.
- Preview specific frames with `WIDTH=960 node film.mjs 1 4.5 11 16.5 22`. Images appear in `/tmp/promo<time>.png`.
- Edit the synthesized music and interaction sounds in `score.mjs`. At 120 BPM, each beat is half a second.

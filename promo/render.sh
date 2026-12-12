#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
node film.mjs cover
node score.mjs
WIDTH=1920 node film.mjs | ffmpeg -loglevel warning -y -f rawvideo -pix_fmt rgba -s 1920x1080 -r 60 -i - -f f32le -ar 48000 -ac 2 -i score.f32 -vf 'scale=out_color_matrix=bt709,format=yuv420p' -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:v libx264 -preset fast -crf 16 -c:a aac -b:a 256k -movflags +faststart DiskLizard.mp4
rm score.f32

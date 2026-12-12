#!/usr/bin/env bash
set -euo pipefail

# Usage: scripts/encode-intro.sh [path/to/MMM.mp4] [output-directory]
INPUT="${1:-MMM.mp4}"
OUT_DIR="${2:-public/media/intro}"
FFMPEG="${FFMPEG:-ffmpeg}"

if [[ ! -f "$INPUT" ]]; then
  echo "Master video not found: $INPUT" >&2
  echo "Place MMM.mp4 in the project root (or pass its path as the first argument)." >&2
  exit 1
fi
mkdir -p "$OUT_DIR"

"$FFMPEG" -hide_banner -y -i "$INPUT" \
  -vf "scale=1920:1080:flags=lanczos" -c:v libx264 -preset slow -crf 21 \
  -profile:v high -pix_fmt yuv420p -r 30 -movflags +faststart \
  -c:a aac -b:a 128k "$OUT_DIR/intro.v1.1080.mp4"

"$FFMPEG" -hide_banner -y -i "$INPUT" \
  -vf "scale=1280:720:flags=lanczos" -c:v libx264 -preset slow -crf 24 \
  -pix_fmt yuv420p -r 30 -movflags +faststart -c:a aac -b:a 96k \
  "$OUT_DIR/intro.v1.720.mp4"

"$FFMPEG" -hide_banner -y -i "$INPUT" \
  -vf "scale=1920:1080:flags=lanczos" -c:v libvpx-vp9 -crf 32 -b:v 0 \
  -row-mt 1 -pix_fmt yuv420p -c:a libopus -b:a 96k -deadline good -cpu-used 2 \
  "$OUT_DIR/intro.v1.1080.webm"

"$FFMPEG" -hide_banner -y -i "$INPUT" \
  -vf "scale=1280:720:flags=lanczos" -c:v libvpx-vp9 -crf 34 -b:v 0 \
  -row-mt 1 -pix_fmt yuv420p -c:a libopus -b:a 96k -deadline good -cpu-used 2 \
  "$OUT_DIR/intro.v1.720.webm"

POSTER_JPG="$(mktemp --suffix=.jpg)"
POSTER_END_JPG="$(mktemp --suffix=.jpg)"
trap 'rm -f "$POSTER_JPG" "$POSTER_END_JPG"' EXIT

"$FFMPEG" -hide_banner -y -ss 0.5 -i "$INPUT" -frames:v 1 \
  -vf "scale=1920:-2:flags=lanczos" -q:v 3 "$POSTER_JPG"
"$FFMPEG" -hide_banner -y -sseof -0.3 -i "$INPUT" -frames:v 1 \
  -vf "scale=1920:-2:flags=lanczos" -q:v 3 "$POSTER_END_JPG"
"$FFMPEG" -hide_banner -y -i "$POSTER_JPG" -frames:v 1 -c:v libwebp -quality 78 -method 6 \
  "$OUT_DIR/intro.v1.poster.webp"
"$FFMPEG" -hide_banner -y -i "$POSTER_END_JPG" -frames:v 1 -c:v libwebp -quality 78 -method 6 \
  "$OUT_DIR/intro.v1.poster-end.webp"

size_bytes() { wc -c < "$1" | tr -d ' '; }
check_budget() {
  local file="$1" max="$2" size
  size="$(size_bytes "$file")"
  printf '%-34s %8s bytes\n' "$(basename "$file")" "$size"
  if (( size > max )); then
    echo "Budget exceeded for $file ($size > $max bytes)." >&2
    exit 1
  fi
}
check_budget "$OUT_DIR/intro.v1.1080.mp4" $((6 * 1024 * 1024))
check_budget "$OUT_DIR/intro.v1.720.mp4" $((3 * 1024 * 1024))
check_budget "$OUT_DIR/intro.v1.1080.webm" $((6 * 1024 * 1024))
check_budget "$OUT_DIR/intro.v1.720.webm" $((3 * 1024 * 1024))
check_budget "$OUT_DIR/intro.v1.poster.webp" $((60 * 1024))
check_budget "$OUT_DIR/intro.v1.poster-end.webp" $((60 * 1024))

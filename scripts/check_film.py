"""Contact sheet, 6-panel story poster, and loop seam diagnostics for an encoded MP4.
Matches new-year-scribble-films/engine/check.py using only stdlib + numpy + Pillow + FFmpeg.
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def probe(path: Path):
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(path)]
    )
    return json.loads(out)["streams"]


def decode_thumbnails(path: Path, width: int, height: int):
    tw = 320
    th = round(tw * height / width)
    cmd = [
        "ffmpeg", "-v", "error", "-i", str(path),
        "-vf", f"scale={tw}:{th}:flags=area",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.uint8).reshape(-1, th, tw, 3)
    return arr, tw, th


def label_image(img: Image.Image, text: str):
    draw = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 14)
    except OSError:
        font = ImageFont.load_default()
    draw.text((8, 7), text, fill=(0, 0, 0), font=font)
    draw.text((7, 6), text, fill=(255, 255, 255), font=font)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("source", type=Path)
    ap.add_argument("sheet", type=Path)
    ap.add_argument("--stills", type=Path, help="optional 6-panel 3x2 story poster output path")
    ap.add_argument("--still-frames", type=int, nargs=6, help="6 frame numbers for --stills")
    args = ap.parse_args()

    streams = probe(args.source)
    video = next(s for s in streams if s["codec_type"] == "video")
    w = int(video["width"])
    h = int(video["height"])
    frames, tw, th = decode_thumbnails(args.source, w, h)
    count = len(frames)

    diffs = np.abs(frames[1:].astype(np.float32) - frames[:-1].astype(np.float32)).mean(axis=(1, 2, 3))
    join = float(np.abs(frames[-1].astype(np.float32) - frames[0].astype(np.float32)).mean())

    # 20-frame 5x4 contact sheet
    wanted = [int(x) for x in np.linspace(0, count - 1, min(20, count))]
    cols, rows = 5, 4
    sheet = Image.new("RGB", (tw * cols, th * rows), (0, 0, 0))
    for idx, fn in enumerate(wanted):
        tile = Image.fromarray(frames[fn])
        label_image(tile, str(fn))
        r, c = divmod(idx, cols)
        sheet.paste(tile, (c * tw, r * th))
    args.sheet.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(args.sheet, quality=92)

    # Optional 6-panel 3x2 story poster (higher-res)
    if args.stills:
        pick = args.still_frames or [int(x) for x in np.linspace(0, count - 1, 6)]
        pw, ph = 640, round(640 * h / w)
        poster = Image.new("RGB", (pw * 3, ph * 2), (0, 0, 0))
        for idx, fn in enumerate(pick):
            raw = subprocess.check_output([
                "ffmpeg", "-v", "error", "-i", str(args.source),
                "-vf", f"select=eq(n\\,{fn}),scale={pw}:{ph}:flags=lanczos",
                "-vframes", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
            ])
            tile = Image.frombytes("RGB", (pw, ph), raw)
            r, c = divmod(idx, 3)
            poster.paste(tile, (c * pw, r * ph))
        poster.save(args.stills, quality=92)

    print(
        f"{w} × {h} {video['avg_frame_rate']} fps {count} frames {video['duration']} seconds"
    )
    print(
        "mean pixel change: join %.2f, ordinary median %.2f, p99 %.2f"
        % (join, float(np.median(diffs)), float(np.percentile(diffs, 99)))
    )
    print("silent" if not any(s["codec_type"] == "audio" for s in streams) else "audio present")


if __name__ == "__main__":
    main()

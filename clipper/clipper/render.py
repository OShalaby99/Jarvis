"""Cuts a segment into a 1080x1920 clip: face-centred crop (or blurred fill), burned captions, loudness fix."""
import shutil
import statistics
import subprocess
import tempfile
from pathlib import Path

import cv2

from .captions import ass

W, H = 1080, 1920
_encoder = None


def _run(cmd, cwd=None):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {p.stderr[-800:]}")
    return p


def encoder(cfg):
    """h264_nvenc on NVIDIA cards (GTX 1050 has it), otherwise libx264."""
    global _encoder
    if _encoder:
        return _encoder
    want = cfg["render"]["encoder"]
    if want in ("auto", "h264_nvenc"):
        try:
            _run(["ffmpeg", "-hide_banner", "-v", "error", "-f", "lavfi", "-i", "color=black:s=256x256:d=0.5",
                  "-c:v", "h264_nvenc", "-f", "null", "-"])
            _encoder = ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "21", "-b:v", "8M", "-maxrate", "12M"]
            return _encoder
        except Exception:
            if want == "h264_nvenc":
                raise
    _encoder = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20"]
    return _encoder


def _probe(path):
    p = _run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
              "-of", "csv=p=0:s=x", str(path)])
    w, h = p.stdout.strip().split("\n")[0].split("x")[:2]
    return int(w), int(h)


def face_center(path, start, end):
    """Median horizontal face position (0..1) sampled every ~0.5 s, or None if faces are rare."""
    cascade = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    cap = cv2.VideoCapture(str(path))
    xs, samples, t = [], 0, start
    while t < end:
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, frame = cap.read()
        t += 0.5
        if not ok:
            continue
        samples += 1
        h, w = frame.shape[:2]
        scale = 480 / w
        small = cv2.cvtColor(cv2.resize(frame, (480, int(h * scale))), cv2.COLOR_BGR2GRAY)
        faces = cascade.detectMultiScale(small, scaleFactor=1.15, minNeighbors=6, minSize=(40, 40))
        if len(faces):
            x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
            xs.append((x + fw / 2) / 480)
    cap.release()
    if samples and len(xs) / samples >= 0.3:
        return statistics.median(xs)
    return None


def render(cfg, src, segments, clip, out_path, log=print):
    start, end = float(clip["start"]), float(clip["end"])
    dur = end - start
    sw, sh = _probe(src)
    out_path = Path(out_path)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    work = Path(tempfile.mkdtemp(prefix="clip_"))
    try:
        (work / "subs.ass").write_text(ass(segments, start, end, clip.get("hook", ""), cfg), encoding="utf-8")
        if sw / sh <= W / H + 0.01:                       # already vertical
            vf = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
        else:
            cx = face_center(src, start, end)
            if cx is not None:                            # crop a 9:16 window around the speaker
                cw = int(sh * W / H) // 2 * 2
                x = int(min(max(cx * sw - cw / 2, 0), sw - cw))
                vf = f"crop={cw}:{sh}:{x}:0,scale={W}:{H}"
                log(f"  face found, cropping at x={x}")
            else:                                         # no clear face: full frame over a blurred fill
                vf = (f"split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
                      f"boxblur=24:2,eq=brightness=-0.08[bg];[b]scale={W}:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2")
                log("  no steady face, using blurred fill")
        vf += ",subtitles=subs.ass,fps=30,format=yuv420p"
        cmd = ["ffmpeg", "-hide_banner", "-v", "error", "-y", "-ss", f"{start:.2f}", "-i", str(Path(src).resolve()),
               "-t", f"{dur:.2f}", "-vf", vf, *encoder(cfg),
               "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
               "-movflags", "+faststart", "out.mp4"]
        try:
            _run(cmd, cwd=work)
        except RuntimeError:
            if "nvenc" in " ".join(encoder(cfg)):         # NVENC can fail on some drivers; retry on the CPU
                global _encoder
                _encoder = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20"]
                cmd = cmd[:cmd.index("-c:v")] + _encoder + cmd[cmd.index("-c:a"):]
                _run(cmd, cwd=work)
            else:
                raise
        shutil.move(str(work / "out.mp4"), out_path)
        thumb = out_path.with_suffix(".jpg")
        _run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-ss", f"{min(1.5, dur / 2):.2f}", "-i", str(out_path),
              "-frames:v", "1", "-vf", "scale=360:-2", str(thumb)])
        return str(out_path), str(thumb)
    finally:
        shutil.rmtree(work, ignore_errors=True)

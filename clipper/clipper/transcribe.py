"""Speech to text with word timings (faster-whisper). Uses the NVIDIA card when it can."""
import json
import os
import sys
from pathlib import Path

_model = None


def _add_cuda_dlls():
    """On Windows, make the pip-installed CUDA libraries (nvidia-cublas/cudnn) findable."""
    if sys.platform != "win32":
        return
    import site
    for base in site.getsitepackages() + [site.getusersitepackages()]:
        for sub in ("nvidia/cublas/bin", "nvidia/cudnn/bin"):
            p = Path(base) / sub
            if p.is_dir():
                os.add_dll_directory(str(p))
                os.environ["PATH"] = str(p) + os.pathsep + os.environ.get("PATH", "")


def _load(cfg, log):
    global _model
    if _model is not None:
        return _model
    from faster_whisper import WhisperModel
    name = cfg["whisper"]["model"]
    want = cfg["whisper"]["device"]
    if want in ("auto", "cuda"):
        _add_cuda_dlls()
        try:
            # GTX 10-series (Pascal) runs int8 well; float16 is slow on it.
            _model = WhisperModel(name, device="cuda", compute_type="int8")
            log(f"Whisper '{name}' on the graphics card")
            return _model
        except Exception as e:                      # missing CUDA libraries, old driver, no NVIDIA card
            if want == "cuda":
                raise
            log(f"Graphics card not usable for Whisper ({str(e)[:120]}); using the processor")
    _model = WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=max(2, (os.cpu_count() or 4) - 1))
    log(f"Whisper '{name}' on the processor")
    return _model


def transcribe(cfg, video_path, cache_path, log=print):
    """Returns [{'start','end','text','words':[{'start','end','word'}]}], cached as JSON."""
    cache = Path(cache_path)
    if cache.exists():
        return json.loads(cache.read_text(encoding="utf-8"))
    model = _load(cfg, log)
    log(f"Transcribing {Path(video_path).name}")
    segments, info = model.transcribe(
        str(video_path), language=cfg.get("language") or None, word_timestamps=True,
        vad_filter=True, beam_size=1)
    out = []
    for s in segments:
        words = [{"start": round(w.start, 2), "end": round(w.end, 2), "word": w.word} for w in (s.words or [])]
        out.append({"start": round(s.start, 2), "end": round(s.end, 2), "text": s.text.strip(), "words": words})
    cache.write_text(json.dumps(out), encoding="utf-8")
    log(f"Transcribed {len(out)} segments ({info.duration/60:.1f} min)")
    return out

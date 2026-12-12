"""Workspace folders, settings and model discovery."""
from __future__ import annotations

import json
import os
import shutil
import time
from pathlib import Path
from typing import Dict, List, Optional

CONFIG_DIR = Path(os.environ.get("PRETRAIN_STUDIO_HOME", Path.home() / ".pretrain-studio"))
CONFIG_FILE = CONFIG_DIR / "settings.json"

DEFAULT_SETTINGS = {
    "workspace": str(Path.home() / "pretrain-studio-workspace"),
    "device": "auto",
    "hub_models": [
        "Qwen/Qwen2.5-0.5B-Instruct",
        "HuggingFaceTB/SmolLM2-360M-Instruct",
    ],
    "max_concurrent_jobs": 1,
}


def load_settings() -> dict:
    s = dict(DEFAULT_SETTINGS)
    if CONFIG_FILE.exists():
        try:
            s.update(json.loads(CONFIG_FILE.read_text()))
        except Exception:
            pass
    if os.environ.get("PRETRAIN_STUDIO_WORKSPACE"):
        s["workspace"] = os.environ["PRETRAIN_STUDIO_WORKSPACE"]
    return s


def save_settings(s: dict) -> dict:
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    clean = {k: s[k] for k in DEFAULT_SETTINGS if k in s}
    CONFIG_FILE.write_text(json.dumps(clean, indent=2))
    return load_settings()


class Workspace:
    def __init__(self, root: str):
        self.root = Path(root).expanduser().resolve()
        for d in ("data", "runs", "jobs", "chats", "outputs", "exports"):
            (self.root / d).mkdir(parents=True, exist_ok=True)

    @property
    def data(self) -> Path: return self.root / "data"
    @property
    def runs(self) -> Path: return self.root / "runs"
    @property
    def jobs(self) -> Path: return self.root / "jobs"
    @property
    def chats(self) -> Path: return self.root / "chats"
    @property
    def outputs(self) -> Path: return self.root / "outputs"
    @property
    def exports(self) -> Path: return self.root / "exports"

    def resolve(self, p: str) -> Path:
        """Relative paths are relative to the workspace root."""
        q = Path(p).expanduser()
        return q if q.is_absolute() else (self.root / q)

    def rel(self, p: Path) -> str:
        try:
            return str(Path(p).resolve().relative_to(self.root)).replace("\\", "/")
        except ValueError:
            return str(p)

    def safe_child(self, base: Path, rel: str) -> Path:
        q = (base / rel).resolve()
        if base.resolve() != q and base.resolve() not in q.parents:
            raise ValueError("path escapes the workspace")
        return q

    # ---------------------------------------------------------------------- data
    def list_data(self) -> List[dict]:
        out = []
        for p in sorted(self.data.iterdir()):
            if p.name.startswith("."):
                continue
            if p.is_dir():
                files = [f for f in p.rglob("*") if f.is_file()]
                imgs = sum(f.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp", ".bmp") for f in files)
                out.append({"name": p.name, "path": self.rel(p), "type": "folder", "files": len(files),
                            "images": imgs, "size": sum(f.stat().st_size for f in files),
                            "mtime": p.stat().st_mtime})
            else:
                out.append({"name": p.name, "path": self.rel(p), "type": p.suffix.lstrip(".") or "file",
                            "size": p.stat().st_size, "mtime": p.stat().st_mtime})
        return out

    def preview(self, rel: str, n: int = 40) -> dict:
        p = self.safe_child(self.root, rel)
        if p.is_dir():
            return {"path": rel, "dir": True, "entries": sorted(x.name for x in p.iterdir())[:200]}
        lines = []
        with open(p, "r", encoding="utf-8", errors="replace") as f:
            for i, line in enumerate(f):
                if i >= n:
                    break
                lines.append(line.rstrip("\n")[:2000])
        return {"path": rel, "dir": False, "lines": lines, "size": p.stat().st_size}

    def delete(self, rel: str) -> None:
        p = self.safe_child(self.root, rel)
        if p == self.root or p in (self.data, self.runs, self.jobs, self.chats, self.outputs, self.exports):
            raise ValueError("refusing to delete a workspace folder")
        if p.is_dir():
            shutil.rmtree(p)
        elif p.exists():
            p.unlink()

    # -------------------------------------------------------------------- models
    def scan_models(self, roots: Optional[List[Path]] = None) -> List[dict]:
        roots = roots or [self.runs, self.exports]
        found: Dict[str, dict] = {}
        for root in roots:
            if not root.exists():
                continue
            for dirpath, dirnames, filenames in os.walk(root):
                d = Path(dirpath)
                depth = len(d.relative_to(root).parts)
                if depth > 5:
                    dirnames[:] = []
                    continue
                dirnames[:] = [x for x in dirnames if x not in ("samples", "__pycache__", ".cache")]
                info = classify_model_dir(d, set(filenames))
                if info:
                    info["path"] = str(d)
                    info["rel"] = self.rel(d)
                    info["name"] = self.rel(d)
                    info["mtime"] = d.stat().st_mtime
                    info["size"] = _dir_size(d)
                    meta = _run_meta(d)
                    if meta:
                        info["run"] = meta
                        if info["kind"] in ("lora-adapter", "sd-lora") and not info.get("base") and meta.get("base_model"):
                            info["base"] = meta["base_model"]
                    if d.name.startswith("checkpoint-"):
                        info["checkpoint"] = True
                    found[str(d)] = info
        return sorted(found.values(), key=lambda m: -m["mtime"])


def _dir_size(d: Path, limit: int = 2000) -> int:
    total = 0
    for i, f in enumerate(d.rglob("*")):
        if i > limit:
            break
        if f.is_file() and "checkpoint-" not in f.parent.name and f.parent.name != "merged":
            total += f.stat().st_size
    return total


def _run_meta(d: Path) -> Optional[dict]:
    for q in [d, *list(d.parents)[:3]]:
        f = q / "studio.json"
        if f.exists():
            try:
                return json.loads(f.read_text())
            except Exception:
                return None
    return None


def classify_model_dir(d: Path, files: set) -> Optional[dict]:
    """Return {"kind": ..., "chat": "text"|"image"|None} for a folder holding a model."""
    if "pretrain_config.json" in files:
        return {"kind": "pretrain-image", "modality": "image", "label": "Text-to-image (pretrain)"}
    if "model_index.json" in files:
        return {"kind": "diffusers", "modality": "image", "label": "Diffusers pipeline"}
    if "pytorch_lora_weights.safetensors" in files:
        return {"kind": "sd-lora", "modality": "image", "label": "Stable Diffusion LoRA"}
    if "adapter_config.json" in files:
        base = None
        try:
            base = json.loads((d / "adapter_config.json").read_text()).get("base_model_name_or_path")
        except Exception:
            pass
        return {"kind": "lora-adapter", "modality": "text", "label": "LoRA adapter", "base": base}
    if "config.json" in files:
        try:
            cfg = json.loads((d / "config.json").read_text())
        except Exception:
            return None
        has_weights = any(f.endswith((".safetensors", ".bin", ".pt")) for f in files)
        if cfg.get("pretrain_model_type") == "text":
            return {"kind": "pretrain-text", "modality": "text", "label": "Text LM (pretrain)",
                    "params": cfg.get("num_params"), "has_weights": has_weights}
        if cfg.get("architectures") and has_weights:
            return {"kind": "hf-causal", "modality": "text", "label": cfg["architectures"][0]}
    return None


def write_run_meta(out_dir: Path, meta: dict) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    meta = {**meta, "created": time.time()}
    (out_dir / "studio.json").write_text(json.dumps(meta, indent=2))

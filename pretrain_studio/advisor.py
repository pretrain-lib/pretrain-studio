"""The rules from pretrain's AGENTS.md, as code: pick model size, precision and memory settings."""
from __future__ import annotations

from typing import Optional

SIZE_TABLE = [  # (max tokens, params, preset, label)
    (20e6, "1M", "tiny", "under 20M tokens: smoke-test size"),
    (300e6, "10M", "mini", "100M to 300M tokens"),
    (1.4e9, "45M", "small", "about 1B tokens"),
    (4e9, "100M", "base", "about 2B tokens"),
    (12e9, "300M", "medium", "6B to 7B tokens"),
    (float("inf"), "1B", "1b", "20B tokens or more"),
]


def precision_for(gpu_name: str = "", bf16: bool = False, backend: str = "cuda", cc: Optional[str] = None) -> dict:
    name = (gpu_name or "").lower()
    notes = []
    if backend == "cpu" or not gpu_name:
        return {"precision": "fp32", "notes": ["CPU only: only tiny / mini models are practical."]}
    if backend == "mps":
        return {"precision": "auto", "notes": ["Apple Silicon: no bitsandbytes, so no QLoRA or 8-bit AdamW."]}
    pascal = ("gtx 10" in name or "gtx 16" in name or "titan x" in name or "p100" in name
              or (cc is not None and cc.startswith("6.")))
    if pascal:
        notes.append("Pascal GPU (GTX 10xx): no bf16 and no tensor cores, so fp16 with loss scaling. "
                     "Install torch==2.14.0 from the cu126 index; newer builds dropped these cards.")
        return {"precision": "fp16", "notes": notes, "pascal": True}
    if bf16:
        notes.append("bf16 supported. On Linux, --compile can help.")
        return {"precision": "bf16", "notes": notes}
    notes.append("No bf16 on this GPU: fp16 with automatic loss scaling.")
    return {"precision": "fp16", "notes": notes}


def size_for_tokens(tokens: float) -> dict:
    for limit, params, preset, label in SIZE_TABLE:
        if tokens < limit:
            return {"params": params, "preset": preset, "why": label}
    return {"params": "1B", "preset": "1b", "why": SIZE_TABLE[-1][3]}


def memory_gb(params: float, mode: str) -> float:
    per = {"full": 16.0, "lora": 2.0, "qlora": 0.6}[mode]
    return params * per / 1e9


def _parse_params(s) -> float:
    if isinstance(s, (int, float)):
        return float(s)
    s = str(s).strip().upper()
    mult = {"K": 1e3, "M": 1e6, "B": 1e9, "T": 1e12}
    return float(s[:-1]) * mult[s[-1]] if s and s[-1] in mult else float(s)


def recommend(goal: str, vram_gb: float = 0.0, gpu_name: str = "", bf16: bool = False, backend: str = "cuda",
              tokens: Optional[float] = None, base_params: Optional[str] = None, images: Optional[int] = None,
              cc: Optional[str] = None) -> dict:
    """goal: text-scratch | text-finetune | image-scratch | image-finetune"""
    prec = precision_for(gpu_name, bf16, backend, cc)
    r = {"goal": goal, "settings": {"precision": prec["precision"]}, "notes": list(prec["notes"]), "warnings": []}
    s = r["settings"]
    if goal == "text-scratch":
        tk = tokens or 0
        size = size_for_tokens(tk)
        if tk:
            s["params"] = size["params"]
        s.update({"tokenizer": "bpe", "bpe-vocab": 32000 if tk > 3e8 else 16000,
                  "seq-len": 512, "save-every": 500, "schedule": "cosine"})
        if tk:
            r["notes"].append(f"Model size {size['params']} picked from the data ({size['why']}); "
                              "about 20 tokens per parameter is compute-optimal.")
        need = memory_gb(_parse_params(size["params"]), "full") if tk else 0
        if vram_gb and need > vram_gb * 0.6:
            s["grad-ckpt"] = True
            r["notes"].append("Gradient checkpointing on: less activation memory, ~30% slower.")
        bs = 32 if vram_gb >= 16 else 16 if vram_gb >= 8 else 8 if vram_gb >= 4 else 4
        s["batch-size"], s["grad-accum"] = bs, max(1, 32 // bs)
        if not tokens:
            r["warnings"].append("Run a data check first so the size fits the data.")
        if tk and _parse_params(size["params"]) >= 3e8:
            r["warnings"].append("A model this size takes weeks on a consumer GPU. Consider a smaller one.")
    elif goal == "text-finetune":
        p = _parse_params(base_params or "0.5B")
        full, lora, qlora = memory_gb(p, "full"), memory_gb(p, "lora"), memory_gb(p, "qlora")
        budget = (vram_gb or 8) * 0.8
        method = "full" if full + 1.5 < budget else "lora" if lora + 1.5 < budget else "qlora"
        if method == "qlora" and backend == "mps":
            r["warnings"].append("QLoRA needs bitsandbytes, which Apple Silicon lacks. Use a smaller base model.")
        s.update({"method": method, "epochs": 2, "batch-size": 4 if vram_gb >= 12 else 2, "grad-accum": 4 if
                  vram_gb >= 12 else 8, "max-length": 1024, "save-every": 200,
                  "lr": 2e-5 if method == "full" else 2e-4, "merge": method == "lora"})
        if method != "full" or (vram_gb and vram_gb <= 12):
            s["grad-ckpt"] = True
        r["notes"].append(f"Estimated memory: full {full:.1f} GB, LoRA {lora:.1f} GB, QLoRA {qlora:.1f} GB "
                          "(plus activations). Picked " + method.upper() +
                          (f" for {vram_gb:.0f} GB VRAM." if vram_gb else " (no GPU found; assumed 8 GB)."))
        if method == "qlora":
            r["notes"].append("QLoRA trains on a 4-bit base: merge afterwards with Merge LoRA (needs pretrain[all]).")
    elif goal == "image-scratch":
        s.update({"preset": "small" if vram_gb >= 6 else "tiny", "steps": 20000, "batch-size": 64 if vram_gb >= 12
                  else 32 if vram_gb >= 6 else 8, "save-every": 1000})
        if images is not None and images < 10000:
            r["warnings"].append(f"Only {images} images: good results need tens of thousands. "
                                 "Fine-tuning Stable Diffusion is the better fit.")
    elif goal == "image-finetune":
        s.update({"method": "lora", "resolution": 512, "steps": 1500, "batch-size": 1 if vram_gb <= 8 else 4,
                  "grad-accum": 4 if vram_gb <= 8 else 1, "grad-ckpt": True, "save-every": 250})
        if vram_gb and vram_gb <= 8:
            r["notes"].append("8 GB: batch 1 with 4 accumulation steps and gradient checkpointing at 512 px.")
    else:
        raise ValueError("unknown goal")
    r["fallbacks"] = ["--grad-ckpt", "smaller --batch-size with larger --grad-accum",
                      "--optimizer adamw8bit (pretrain[all]) or adafactor", "--model-dtype bf16 (bf16 GPUs only)",
                      "shorter --seq-len", "fine-tuning: full -> lora -> qlora", "a smaller model"]
    return r

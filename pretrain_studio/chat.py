"""Chat / generation engine. Keeps one model in memory at a time and streams tokens.

Supported models:
  pretrain-text   a text model trained from scratch with pretrain (completion style)
  hf-causal       any transformers causal LM folder or Hub id (uses its chat template)
  lora-adapter    a LoRA / QLoRA adapter on top of its base model (peft)
  pretrain-image  a text-to-image model trained with pretrain
  diffusers       a diffusers pipeline folder or Hub id (e.g. Stable Diffusion)
  sd-lora         Stable Diffusion LoRA weights on top of their base pipeline
"""
from __future__ import annotations

import gc
import json
import threading
import time
import uuid
from pathlib import Path
from typing import Iterator, List, Optional

from .workspace import Workspace, classify_model_dir


def _device(pref: str = "auto"):
    import torch

    if pref and pref != "auto":
        return torch.device(pref)
    if torch.cuda.is_available():
        return torch.device("cuda")
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def _half_dtype():
    import torch

    if torch.cuda.is_available():
        return torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
    return torch.float32


class ChatEngine:
    def __init__(self, ws: Workspace, device: str = "auto"):
        self.ws = ws
        self.device_pref = device
        self.lock = threading.Lock()
        self.model = None
        self.tok = None
        self.kind = None
        self.key = None
        self.info: dict = {}
        self.loaded_at = None

    # ------------------------------------------------------------------ loading
    def status(self) -> dict:
        return {"loaded": self.key, "kind": self.kind, "info": self.info, "loaded_at": self.loaded_at}

    def unload(self):
        self.model = self.tok = None
        self.kind = self.key = None
        self.info = {}
        gc.collect()
        try:
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except Exception:
            pass

    def detect(self, ref: str, base: Optional[str] = None) -> dict:
        p = self.ws.resolve(ref)
        if p.exists() and p.is_dir():
            info = classify_model_dir(p, {f.name for f in p.iterdir() if f.is_file()})
            if not info:
                raise ValueError(f"{ref} does not look like a model folder")
            info = dict(info)
            if info["kind"] == "sd-lora" and not base:
                meta = p / "studio.json"
                for q in (p, p.parent, p.parent.parent):
                    if (q / "studio.json").exists():
                        base = json.loads((q / "studio.json").read_text()).get("base_model")
                        break
            if base:
                info["base"] = base
            info["path"] = str(p)
            return info
        # a Hub id: diffusers pipelines have model_index.json, otherwise assume causal LM
        try:
            from huggingface_hub import hf_hub_download

            hf_hub_download(ref, "model_index.json")
            return {"kind": "diffusers", "modality": "image", "path": ref}
        except Exception:
            pass
        try:
            from pretrain.hub import is_pretrain_repo

            if is_pretrain_repo(ref):
                from pretrain.hub import resolve_model_path

                lp = resolve_model_path(ref)
                return self.detect(str(lp))
        except Exception:
            pass
        return {"kind": "hf-causal", "modality": "text", "path": ref}

    def load(self, ref: str, base: Optional[str] = None, quant: str = "none") -> dict:
        with self.lock:
            key = f"{ref}|{base}|{quant}"
            if self.key == key and self.model is not None:
                return self.status()
            self.unload()
            import torch

            info = self.detect(ref, base)
            dev = _device(self.device_pref)
            kind, path = info["kind"], info["path"]
            t0 = time.time()
            if kind == "pretrain-text":
                from pretrain import PretrainLM, load_tokenizer

                dtype = _half_dtype() if dev.type == "cuda" else None
                self.model = PretrainLM.from_pretrained(path, device=dev, dtype=dtype)
                self.tok = load_tokenizer(path)
            elif kind in ("hf-causal", "lora-adapter"):
                from transformers import AutoModelForCausalLM, AutoTokenizer

                kw = {"dtype": _half_dtype()} if dev.type == "cuda" else {}
                if quant in ("4bit", "8bit") and dev.type == "cuda":
                    from transformers import BitsAndBytesConfig

                    kw["quantization_config"] = (BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                                                    bnb_4bit_compute_dtype=_half_dtype())
                                                 if quant == "4bit" else BitsAndBytesConfig(load_in_8bit=True))
                    kw["device_map"] = {"": 0}
                if kind == "lora-adapter":
                    from peft import PeftModel

                    base_id = base or info.get("base")
                    if not base_id:
                        raise ValueError("this adapter does not name its base model; pick one")
                    m = AutoModelForCausalLM.from_pretrained(base_id, **kw)
                    m = PeftModel.from_pretrained(m, path)
                    tok_src = path if (Path(path) / "tokenizer_config.json").exists() else base_id
                else:
                    m = AutoModelForCausalLM.from_pretrained(path, **kw)
                    tok_src = path
                if "device_map" not in kw:
                    m = m.to(dev)
                m.eval()
                self.model = m
                self.tok = AutoTokenizer.from_pretrained(tok_src)
                if self.tok.pad_token is None and self.tok.eos_token is not None:
                    self.tok.pad_token = self.tok.eos_token
            elif kind == "pretrain-image":
                from pretrain.models import TextToImageModel

                m = TextToImageModel.from_pretrained(path, device=dev)
                if dev.type == "cuda":
                    m = m.half()
                self.model = m
            elif kind in ("diffusers", "sd-lora"):
                from diffusers import AutoPipelineForText2Image

                src = path if kind == "diffusers" else (base or info.get("base"))
                if not src:
                    raise ValueError("this LoRA does not name its base model; pick one")
                dtype = torch.float16 if dev.type == "cuda" else torch.float32
                pipe = AutoPipelineForText2Image.from_pretrained(src, torch_dtype=dtype)
                if kind == "sd-lora":
                    pipe.load_lora_weights(path)
                pipe = pipe.to(dev)
                try:
                    pipe.enable_attention_slicing()
                except Exception:
                    pass
                self.model = pipe
            else:
                raise ValueError(f"can't chat with a {kind}")
            self.kind, self.key, self.loaded_at = kind, key, time.time()
            self.info = {"ref": ref, "base": base or info.get("base"), "device": str(dev),
                         "modality": info.get("modality"), "load_seconds": round(time.time() - t0, 1),
                         "has_chat_template": bool(getattr(self.tok, "chat_template", None))}
            try:
                n = sum(p.numel() for p in (self.model.parameters() if hasattr(self.model, "parameters")
                                            else self.model.unet.parameters()))
                self.info["params"] = n
            except Exception:
                pass
            return self.status()

    # --------------------------------------------------------------- text output
    def _prompt_text(self, messages: List[dict], system: str, mode: str) -> str:
        msgs = ([{"role": "system", "content": system}] if system else []) + messages
        if mode == "chat" and getattr(self.tok, "chat_template", None):
            return self.tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
        if mode == "completion":
            return messages[-1]["content"] if messages else ""
        # plain transcript for models without a chat template (e.g. trained from scratch)
        out = (system + "\n\n") if system else ""
        for m in messages:
            out += ("User: " if m["role"] == "user" else "Assistant: ") + m["content"].strip() + "\n"
        return out + "Assistant:"

    def stream_text(self, messages: List[dict], system: str = "", mode: str = "auto", max_new_tokens: int = 512,
                    temperature: float = 0.7, top_k: int = 50, top_p: float = 0.95,
                    repetition_penalty: float = 1.1, stop: Optional[threading.Event] = None) -> Iterator[dict]:
        if self.model is None or self.kind not in ("pretrain-text", "hf-causal", "lora-adapter"):
            raise ValueError("load a text model first")
        stop = stop or threading.Event()
        if mode == "auto":
            mode = "chat" if getattr(self.tok, "chat_template", None) else (
                "completion" if self.kind == "pretrain-text" else "transcript")
        prompt = self._prompt_text(messages, system, mode)
        t0, n = time.time(), 0
        if self.kind == "pretrain-text":
            gen = self._stream_pretrain(prompt, max_new_tokens, temperature, top_k, top_p, repetition_penalty, stop,
                                        transcript=(mode == "transcript"))
        else:
            gen = self._stream_hf(prompt, max_new_tokens, temperature, top_k, top_p, repetition_penalty, stop)
        text = ""
        for piece in gen:
            text += piece
            yield {"delta": piece}
        try:
            n = len(self.tok.encode(text, add_special_tokens=False)) if text else 0
        except TypeError:
            n = len(self.tok.encode(text))
        dt = max(time.time() - t0, 1e-6)
        yield {"done": True, "tokens": n, "seconds": round(dt, 2), "tok_per_s": round(n / dt, 1), "mode": mode}

    def _stream_pretrain(self, prompt, max_new, temp, top_k, top_p, rep, stop, transcript=False):
        import torch

        m, tok = self.model, self.tok
        dev = next(m.parameters()).device
        ids_list = list(tok.encode(prompt)) or [getattr(tok, "eos_token_id", 0) or 0]
        ids = torch.tensor([ids_list], device=dev)
        eos = getattr(tok, "eos_token_id", None)
        L = m.config.max_seq_len
        emitted = ""
        gen_ids: List[int] = []
        with torch.inference_mode():
            cache = [(None, None)] * len(m.layers)
            out = m(ids[:, -L:], past_key_values=cache, use_cache=True)
            for _ in range(max_new):
                if stop.is_set():
                    break
                logits = out["logits"][:, -1, :].float()
                if rep != 1.0:
                    prev = torch.gather(logits, 1, ids)
                    prev = torch.where(prev > 0, prev / rep, prev * rep)
                    logits.scatter_(1, ids, prev)
                nxt = _sample(logits, temp, top_k, top_p)
                ids = torch.cat([ids, nxt], dim=1)
                t = int(nxt.item())
                if eos is not None and t == eos:
                    break
                gen_ids.append(t)
                text = tok.decode(gen_ids, skip_special_tokens=True)
                if transcript and "\nUser:" in text:
                    text = text.split("\nUser:")[0]
                    if len(text) > len(emitted):
                        yield text[len(emitted):]
                    break
                if len(text) > len(emitted) and not text.endswith("�"):
                    yield text[len(emitted):]
                    emitted = text
                if out["past_key_values"][0][0].shape[2] >= L:
                    cache = [(None, None)] * len(m.layers)
                    out = m(ids[:, -L:], past_key_values=cache, use_cache=True)
                else:
                    out = m(nxt, past_key_values=out["past_key_values"], use_cache=True)

    def _stream_hf(self, prompt, max_new, temp, top_k, top_p, rep, stop):
        import torch
        from transformers import StoppingCriteria, StoppingCriteriaList, TextIteratorStreamer

        class _Stop(StoppingCriteria):
            def __call__(self, *a, **k):
                return stop.is_set()

        tok, m = self.tok, self.model
        dev = next(m.parameters()).device
        enc = tok(prompt, return_tensors="pt", add_special_tokens=not getattr(tok, "chat_template", None))
        enc = {k: v.to(dev) for k, v in enc.items()}
        streamer = TextIteratorStreamer(tok, skip_prompt=True, skip_special_tokens=True, timeout=600)
        kw = dict(**enc, max_new_tokens=max_new, streamer=streamer, repetition_penalty=rep,
                  stopping_criteria=StoppingCriteriaList([_Stop()]), pad_token_id=tok.pad_token_id)
        if temp and temp > 0:
            kw.update(do_sample=True, temperature=temp, top_k=top_k or None, top_p=top_p)
        else:
            kw.update(do_sample=False)
        err: list = []

        def run():
            try:
                with torch.inference_mode():
                    m.generate(**kw)
            except Exception as e:  # surface errors to the client
                err.append(e)
                streamer.end()

        th = threading.Thread(target=run, daemon=True)
        th.start()
        for piece in streamer:
            if piece:
                yield piece
        th.join()
        if err:
            raise err[0]

    # -------------------------------------------------------------- image output
    def generate_images(self, prompt: str, negative: str = "", n: int = 1, steps: int = 30, guidance: float = 6.0,
                        seed: Optional[int] = None, width: Optional[int] = None,
                        height: Optional[int] = None) -> List[str]:
        if self.model is None or self.kind not in ("pretrain-image", "diffusers", "sd-lora"):
            raise ValueError("load an image model first")
        import torch

        n = max(1, min(int(n), 8))
        if self.kind == "pretrain-image":
            imgs = self.model.generate([prompt] * n, num_inference_steps=steps, guidance_scale=guidance, seed=seed)
        else:
            g = None
            if seed is not None:
                g = torch.Generator(device=self.model.device).manual_seed(int(seed))
            kw = {}
            if width and height:
                kw.update(width=int(width), height=int(height))
            imgs = self.model(prompt, negative_prompt=negative or None, num_images_per_prompt=n,
                              num_inference_steps=steps, guidance_scale=guidance, generator=g, **kw).images
        out_dir = self.ws.outputs / "images" / time.strftime("%Y-%m-%d")
        out_dir.mkdir(parents=True, exist_ok=True)
        files = []
        for im in imgs:
            f = out_dir / f"{time.strftime('%H%M%S')}-{uuid.uuid4().hex[:6]}.png"
            im.save(f)
            files.append(self.ws.rel(f))
        return files


def _sample(logits, temperature, top_k, top_p):
    import torch

    if not temperature or temperature <= 0:
        return logits.argmax(-1, keepdim=True)
    logits = logits / temperature
    if top_k:
        v, _ = torch.topk(logits, min(int(top_k), logits.size(-1)))
        logits[logits < v[:, [-1]]] = -float("inf")
    if top_p and top_p < 1.0:
        sl, si = torch.sort(logits, descending=True)
        probs = sl.softmax(-1)
        remove = probs.cumsum(-1) - probs > top_p
        sl[remove] = -float("inf")
        logits = torch.full_like(logits, -float("inf")).scatter(1, si, sl)
    return torch.multinomial(logits.softmax(-1), 1)

"""FastAPI app: REST + streaming API for the pretrain studio web UI."""
from __future__ import annotations

import asyncio
import json
import os
import platform
import queue
import shutil
import subprocess
import threading
import time
import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import __version__
from .advisor import recommend
from .chat import ChatEngine
from .jobs import SPECS, JobManager, build_argv, latest_checkpoint, pretty_cmd, read_metrics
from .workspace import Workspace, load_settings, save_settings

STATIC = Path(__file__).parent / "static"

settings = load_settings()
ws = Workspace(settings["workspace"])
jobs = JobManager(ws, settings.get("max_concurrent_jobs", 1))
engine = ChatEngine(ws, settings.get("device", "auto"))
gen_lock = threading.Lock()
active_stops: dict = {}

app = FastAPI(title="pretrain studio", version=__version__)


def _warm():  # import torch & friends in the background so the first page loads fast
    try:
        info()
        presets()
    except Exception:
        pass



def bad(e: Exception, code: int = 400):
    raise HTTPException(code, str(e))


# ------------------------------------------------------------------------- system
_info_cache: dict = {}


@app.get("/api/info")
def info():
    if not _info_cache:
        d = {"app": __version__, "python": platform.python_version(), "os": f"{platform.system()} {platform.release()}"}
        try:
            import pretrain

            d["pretrain"] = pretrain.__version__
        except Exception as e:
            d["pretrain"] = None
            d["pretrain_error"] = str(e)
        try:
            import torch

            d["torch"] = torch.__version__
            d["cuda"] = torch.version.cuda
            d["cuda_available"] = torch.cuda.is_available()
            if torch.cuda.is_available():
                p = torch.cuda.get_device_properties(0)
                d["gpu"] = {"name": p.name, "vram": p.total_memory, "cc": f"{p.major}.{p.minor}",
                            "bf16": torch.cuda.is_bf16_supported(), "count": torch.cuda.device_count()}
            elif getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
                d["gpu"] = {"name": "Apple Silicon (mps)", "vram": 0, "bf16": True, "backend": "mps"}
        except Exception as e:
            d["torch_error"] = str(e)
        for mod in ("transformers", "peft", "diffusers", "bitsandbytes", "accelerate"):
            try:
                d[mod] = __import__(mod).__version__
            except Exception:
                d[mod] = None
        d["ram"] = _total_ram()
        _info_cache.update(d)
    out = dict(_info_cache)
    out["workspace"] = str(ws.root)
    out["disk_free"] = shutil.disk_usage(ws.root).free
    return out


def _total_ram() -> int:
    try:
        import psutil

        return psutil.virtual_memory().total
    except Exception:
        try:
            return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
        except Exception:
            return 0


@app.get("/api/stats")
def stats():
    d = {"time": time.time(), "jobs_running": jobs.running_count(), "chat_loaded": engine.key is not None}
    try:
        import psutil

        vm = psutil.virtual_memory()
        d["ram_used"], d["ram_total"], d["cpu"] = vm.used, vm.total, psutil.cpu_percent()
    except Exception:
        pass
    smi = shutil.which("nvidia-smi")
    if smi:
        try:
            r = subprocess.run([smi, "--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw",
                                "--format=csv,noheader,nounits"], capture_output=True, text=True, timeout=3)
            line = r.stdout.strip().splitlines()[0]
            u, mu, mt, t, pw = [x.strip() for x in line.split(",")]
            d["gpu"] = {"util": float(u), "mem_used": float(mu) * 2**20, "mem_total": float(mt) * 2**20,
                        "temp": float(t), "power": float(pw) if pw not in ("[N/A]", "N/A") else None}
        except Exception:
            pass
    return d


@app.get("/api/settings")
def get_settings():
    return load_settings()


@app.put("/api/settings")
def put_settings(body: dict):
    global settings
    s = {**load_settings(), **body}
    settings = save_settings(s)
    engine.device_pref = settings.get("device", "auto")
    jobs.max_concurrent = int(settings.get("max_concurrent_jobs", 1))
    return {**settings, "restart_needed": str(Path(settings["workspace"]).expanduser().resolve()) != str(ws.root)}


@app.get("/api/presets")
def presets():
    from pretrain.models import IMAGE_PRESETS, TEXT_PRESETS, text_config

    text = []
    for name in TEXT_PRESETS:
        c = text_config(name)
        text.append({"name": name, "params": c.num_params(), "dim": c.dim, "layers": c.n_layers,
                     "heads": c.n_heads, "kv_heads": c.n_kv_heads, "ctx": c.max_seq_len})
    image = [{"name": n, "resolution": c["resolution"], "space": "latent" if c.get("vae") else "pixel",
              "channels": list(c["block_out_channels"]), "text_encoder": c.get("text_encoder", "native")}
             for n, c in IMAGE_PRESETS.items()]
    return {"text": text, "image": image}


@app.post("/api/advisor")
def advisor(body: dict):
    try:
        return recommend(**body)
    except Exception as e:
        bad(e)


@app.post("/api/estimate")
def estimate(body: dict):
    """Data-sufficiency numbers for a token count and a model size (no data reading)."""
    try:
        from pretrain import check_data

        r = check_data(int(body["tokens"]), body.get("params") or body.get("preset") or "small",
                       max_steps=body.get("steps"), batch_size=int(body.get("batch_size") or 16),
                       seq_len=int(body.get("seq_len") or 512), grad_accum=int(body.get("grad_accum") or 1))
        return r.to_dict() if hasattr(r, "to_dict") else r
    except Exception as e:
        bad(e)


# --------------------------------------------------------------------------- jobs
class JobIn(BaseModel):
    kind: str
    params: dict = {}
    title: Optional[str] = None
    meta: Optional[dict] = None


@app.post("/api/jobs/preview")
def job_preview(j: JobIn):
    try:
        return {"cmd": pretty_cmd(build_argv(j.kind, j.params, ws))}
    except Exception as e:
        return {"cmd": None, "error": str(e)}


@app.get("/api/jobs")
def job_list():
    return jobs.list()


@app.post("/api/jobs")
def job_submit(j: JobIn):
    try:
        return jobs.submit(j.kind, j.params, j.title, j.meta).to_dict()
    except Exception as e:
        bad(e)


@app.get("/api/jobs/{jid}")
def job_get(jid: str, metrics_since: int = 0):
    try:
        j = jobs.get(jid)
    except KeyError:
        raise HTTPException(404, "no such job")
    d = j.to_dict()
    d["metrics"] = read_metrics(j.out_dir, metrics_since)
    if j.out_dir:
        od = Path(j.out_dir)
        sd = od / "samples"
        d["samples"] = sorted((ws.rel(p) for p in sd.glob("*") if p.suffix.lower() in (".png", ".jpg", ".txt")),
                              reverse=True)[:60] if sd.exists() else []
        ck = latest_checkpoint(od)
        d["checkpoint"] = ws.rel(ck) if ck else None
        d["final"] = ws.rel(od / "final") if (od / "final").exists() else None
    return d


@app.get("/api/jobs/{jid}/log")
def job_log(jid: str, offset: int = 0, tail: int = 0):
    f = jobs.log_path(jid)
    if not f.exists():
        return {"text": "", "offset": 0}
    size = f.stat().st_size
    if tail and offset == 0 and size > tail:
        offset = size - tail
    with open(f, "rb") as fh:
        fh.seek(offset)
        data = fh.read(4 * 2**20)
    return {"text": data.decode("utf-8", errors="replace"), "offset": offset + len(data)}


@app.get("/api/jobs/{jid}/stream")
async def job_stream(jid: str, request: Request, offset: int = 0):
    """Server-sent events: new log text and status changes."""
    f = jobs.log_path(jid)

    async def gen():
        nonlocal offset
        last_status = None
        while True:
            if await request.is_disconnected():
                break
            try:
                j = jobs.get(jid)
            except KeyError:
                break
            if f.exists() and f.stat().st_size > offset:
                with open(f, "rb") as fh:
                    fh.seek(offset)
                    data = fh.read(2**20)
                offset += len(data)
                yield f"event: log\ndata: {json.dumps(data.decode('utf-8', errors='replace'))}\n\n"
            if j.status != last_status:
                last_status = j.status
                yield f"event: status\ndata: {json.dumps(j.to_dict(), default=str)}\n\n"
            if j.status not in ("running", "queued", "detached") and (not f.exists() or f.stat().st_size <= offset):
                yield "event: end\ndata: {}\n\n"
                break
            await asyncio.sleep(0.5)

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


@app.post("/api/jobs/{jid}/stop")
def job_stop(jid: str):
    try:
        return jobs.stop(jid).to_dict()
    except KeyError:
        raise HTTPException(404, "no such job")


@app.post("/api/jobs/{jid}/resume")
def job_resume(jid: str):
    try:
        return jobs.resume(jid).to_dict()
    except Exception as e:
        bad(e)


@app.post("/api/jobs/{jid}/rerun")
def job_rerun(jid: str):
    j = jobs.get(jid)
    return jobs.submit(j.kind, j.params, j.title, j.meta).to_dict()


@app.delete("/api/jobs/{jid}")
def job_delete(jid: str):
    try:
        jobs.delete(jid)
        return {"ok": True}
    except Exception as e:
        bad(e)


@app.get("/api/gpu/last")
def gpu_last():
    for j in jobs.list():
        if j["kind"] == "gpu" and j["status"] == "done" and j.get("result"):
            return {"job": j["id"], "when": j["ended"], "report": j["result"]}
    return {"report": None}


# --------------------------------------------------------------------------- data
@app.get("/api/data")
def data_list():
    return ws.list_data()


@app.get("/api/data/preview")
def data_preview(path: str, lines: int = 40):
    try:
        return ws.preview(path, lines)
    except Exception as e:
        bad(e)


@app.post("/api/data/upload")
async def data_upload(files: List[UploadFile] = File(...), folder: str = Form("")):
    saved = []
    base = ws.data
    try:
        if folder.strip():
            base = ws.safe_child(ws.data, folder.strip())
        for uf in files:
            name = (uf.filename or "upload").replace("\\", "/").lstrip("/")
            dst = ws.safe_child(base, name)
            dst.parent.mkdir(parents=True, exist_ok=True)
            with open(dst, "wb") as out:
                while chunk := await uf.read(4 * 2**20):
                    out.write(chunk)
            saved.append(ws.rel(dst))
    except ValueError as e:
        bad(e)
    return {"saved": saved}


@app.post("/api/data/text")
def data_text(body: dict):
    name = (body.get("name") or "").strip()
    if not name:
        bad(ValueError("name required"))
    try:
        dst = ws.safe_child(ws.data, name)
    except ValueError as e:
        bad(e)
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(body.get("content", ""), encoding="utf-8")
    return {"saved": ws.rel(dst)}


@app.delete("/api/data")
def data_delete(path: str):
    try:
        ws.delete(path)
        return {"ok": True}
    except Exception as e:
        bad(e)


@app.get("/api/file")
def get_file(path: str):
    try:
        p = ws.safe_child(ws.root, path)
    except ValueError as e:
        bad(e, 403)
    if not p.is_file():
        raise HTTPException(404, "not found")
    return FileResponse(p)


@app.get("/api/browse")
def browse(path: str = ""):
    try:
        p = ws.safe_child(ws.root, path) if path else ws.root
    except ValueError as e:
        bad(e, 403)
    if not p.is_dir():
        bad(ValueError("not a folder"))
    items = []
    for c in sorted(p.iterdir(), key=lambda c: (not c.is_dir(), c.name.lower())):
        if c.name.startswith("."):
            continue
        items.append({"name": c.name, "path": ws.rel(c), "dir": c.is_dir(),
                      "size": c.stat().st_size if c.is_file() else None})
    return {"path": ws.rel(p) if path else "", "items": items[:500]}


# ------------------------------------------------------------------------- models
@app.get("/api/models")
def models():
    local = ws.scan_models()
    hub = [{"name": h, "path": h, "kind": "hub", "modality": "text", "label": "Hugging Face Hub"}
           for h in load_settings().get("hub_models", [])]
    return {"local": local, "hub": hub}


@app.post("/api/models/hub")
def add_hub(body: dict):
    s = load_settings()
    rid = (body.get("id") or "").strip()
    if not rid:
        bad(ValueError("id required"))
    if body.get("remove"):
        s["hub_models"] = [h for h in s["hub_models"] if h != rid]
    elif rid not in s["hub_models"]:
        s["hub_models"].append(rid)
    save_settings(s)
    return {"hub_models": s["hub_models"]}


@app.delete("/api/models")
def delete_model(path: str):
    try:
        p = Path(path).resolve()
        if ws.runs.resolve() not in p.parents and ws.exports.resolve() not in p.parents:
            raise ValueError("only folders inside runs/ or exports/ can be deleted")
        if engine.info.get("ref") and Path(engine.info["ref"]).resolve() == p:
            engine.unload()
        shutil.rmtree(p)
        return {"ok": True}
    except Exception as e:
        bad(e)


# --------------------------------------------------------------------------- chat
@app.get("/api/chat/status")
def chat_status():
    return engine.status()


@app.post("/api/chat/load")
def chat_load(body: dict):
    try:
        return engine.load(body["model"], body.get("base") or None, body.get("quant", "none"))
    except Exception as e:
        engine.unload()
        bad(e)


@app.post("/api/chat/unload")
def chat_unload():
    engine.unload()
    return engine.status()


@app.post("/api/chat/stop")
def chat_stop(body: dict):
    ev = active_stops.get(body.get("id"))
    if ev:
        ev.set()
    return {"ok": bool(ev)}


@app.post("/api/chat/stream")
async def chat_stream(body: dict, request: Request):
    """NDJSON stream of {"delta": "..."} lines, then {"done": true, ...}."""
    rid = body.get("request_id") or uuid.uuid4().hex
    stop = threading.Event()
    active_stops[rid] = stop
    q: "queue.Queue" = queue.Queue()
    p = body.get("params", {})

    def worker():
        with gen_lock:
            try:
                for ev in engine.stream_text(
                        body.get("messages", []), system=body.get("system", ""), mode=p.get("mode", "auto"),
                        max_new_tokens=int(p.get("max_new_tokens", 512)), temperature=float(p.get("temperature", 0.7)),
                        top_k=int(p.get("top_k", 50)), top_p=float(p.get("top_p", 0.95)),
                        repetition_penalty=float(p.get("repetition_penalty", 1.1)), stop=stop):
                    q.put(ev)
            except Exception as e:
                q.put({"error": str(e)})
            finally:
                q.put(None)

    threading.Thread(target=worker, daemon=True).start()

    async def gen():
        try:
            while True:
                try:
                    ev = q.get_nowait()
                except queue.Empty:
                    if await request.is_disconnected():
                        stop.set()
                        break
                    await asyncio.sleep(0.02)
                    continue
                if ev is None:
                    break
                yield json.dumps(ev) + "\n"
        finally:
            active_stops.pop(rid, None)

    return StreamingResponse(gen(), media_type="application/x-ndjson")


@app.post("/api/chat/image")
def chat_image(body: dict):
    with gen_lock:
        try:
            t0 = time.time()
            files = engine.generate_images(body.get("prompt", ""), body.get("negative", ""), int(body.get("n", 1)),
                                           int(body.get("steps", 30)), float(body.get("guidance", 6.0)),
                                           body.get("seed"), body.get("width"), body.get("height"))
            return {"images": files, "seconds": round(time.time() - t0, 1)}
        except Exception as e:
            bad(e)


# ------------------------------------------------------------------ conversations
@app.get("/api/conversations")
def conv_list():
    out = []
    for f in ws.chats.glob("*.json"):
        try:
            c = json.loads(f.read_text(encoding="utf-8"))
            out.append({"id": c["id"], "title": c.get("title", "Chat"), "updated": c.get("updated", 0),
                        "model": c.get("model"), "pinned": c.get("pinned", False)})
        except Exception:
            pass
    return sorted(out, key=lambda c: (not c["pinned"], -c["updated"]))


@app.get("/api/conversations/{cid}")
def conv_get(cid: str):
    f = ws.chats / f"{_safe_id(cid)}.json"
    if not f.exists():
        raise HTTPException(404, "not found")
    return json.loads(f.read_text(encoding="utf-8"))


@app.put("/api/conversations/{cid}")
def conv_put(cid: str, body: dict):
    cid = _safe_id(cid)
    body["id"], body["updated"] = cid, time.time()
    (ws.chats / f"{cid}.json").write_text(json.dumps(body, ensure_ascii=False), encoding="utf-8")
    return {"ok": True, "id": cid}


@app.delete("/api/conversations/{cid}")
def conv_delete(cid: str):
    f = ws.chats / f"{_safe_id(cid)}.json"
    if f.exists():
        f.unlink()
    return {"ok": True}


def _safe_id(cid: str) -> str:
    if not cid.replace("-", "").replace("_", "").isalnum():
        raise HTTPException(400, "bad id")
    return cid


# ------------------------------------------------------------------------- static
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/api/specs")
def specs():
    return {k: {"flags": v["flags"], "title": v["title"]} for k, v in SPECS.items()}


threading.Thread(target=_warm, daemon=True).start()

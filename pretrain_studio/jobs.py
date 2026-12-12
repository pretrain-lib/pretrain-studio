"""Background jobs: every training, benchmark and conversion runs `python -m pretrain.cli ...`
in its own process, with output in a log file, so the web server stays responsive and a crash
in a run never takes the app down."""
from __future__ import annotations

import json
import os
import re
import signal
import subprocess
import sys
import threading
import time
import uuid
from pathlib import Path
from typing import Dict, List, Optional

from .workspace import Workspace, write_run_meta

# flag type: "v" value, "f" boolean flag, "n" nargs list, "a" append (repeat the flag)
TRAIN_FLAGS = {
    "out": "v", "steps": "v", "epochs": "v", "batch-size": "v", "grad-accum": "v", "lr": "v",
    "warmup-steps": "v", "schedule": "v", "weight-decay": "v", "precision": "v", "model-dtype": "v",
    "optimizer": "v", "compile": "f", "grad-ckpt": "f", "ema": "v", "eval-every": "v", "save-every": "v",
    "log-every": "v", "workers": "v", "seed": "v", "device": "v", "resume": "v",
}
TEXT_DATA_FLAGS = {
    "data": "n", "hf": "a", "text-field": "v", "max-tokens": "v", "tokenizer": "v", "bpe-vocab": "v",
    "seq-len": "v", "preset": "v", "params": "v", "dim": "v", "layers": "v", "heads": "v", "kv-heads": "v",
    "mlp-dim": "v", "ctx": "v",
}
SPECS: Dict[str, dict] = {
    "train-text": {"flags": {**TEXT_DATA_FLAGS, **TRAIN_FLAGS, "data-check": "v", "sample-prompt": "v"},
                   "gpu": True, "title": "Pretrain text model"},
    "check-data": {"flags": {**TEXT_DATA_FLAGS, "steps": "v", "batch-size": "v", "grad-accum": "v",
                             "cache-dir": "v", "json": "f"}, "gpu": False, "title": "Data check", "json": True},
    "finetune": {"flags": {"model": "v", "data": "n", "method": "v", "max-length": "v", "lora-r": "v",
                           "lora-alpha": "v", "target-modules": "v", "merge": "f", "val-fraction": "v",
                           **TRAIN_FLAGS}, "gpu": True, "title": "Fine-tune text model"},
    "train-image": {"flags": {"data": "v", "preset": "v", "resolution": "v", "sample-prompt": "a",
                              **TRAIN_FLAGS}, "gpu": True, "title": "Train text-to-image model"},
    "finetune-image": {"flags": {"model": "v", "data": "v", "method": "v", "resolution": "v", "lora-r": "v",
                                 "sample-prompt": "a", **TRAIN_FLAGS}, "gpu": True,
                       "title": "Fine-tune Stable Diffusion"},
    "gpu": {"flags": {"device": "v", "quick": "f", "probe": "f", "seq-len": "v", "json": "f"},
            "gpu": True, "title": "GPU benchmark", "json": True},
    "convert": {"pos": ["src", "dst"], "flags": {"dtype": "v", "quant": "v", "arch": "v"}, "gpu": False,
                "title": "Convert weights"},
    "inspect": {"pos": ["path"], "flags": {"rows": "v", "json": "f"}, "gpu": False, "title": "Inspect weights",
                "json": True},
    "export-hf": {"flags": {"model": "v", "out": "v"}, "gpu": False, "title": "Export to Hugging Face"},
    "push": {"flags": {"model": "v", "repo": "v", "public": "f", "hf-format": "f"}, "gpu": False,
             "title": "Upload to the Hub"},
    "merge-lora": {"flags": {"base": "v", "adapter": "v", "out": "v", "dtype": "v"}, "gpu": True,
                   "title": "Merge LoRA"},
    "generate": {"flags": {"model": "v", "prompt": "v", "max-new-tokens": "v", "temperature": "v",
                           "top-k": "v", "top-p": "v", "steps": "v", "guidance": "v", "n": "v", "seed": "v",
                           "out": "v", "device": "v"}, "gpu": True, "title": "Generate"},
}
PATH_KEYS = {"out", "resume", "src", "dst", "path", "cache-dir", "adapter"}
MAYBE_PATH_KEYS = {"model", "base", "data", "tokenizer"}  # local path or Hub id
TRAINING_KINDS = {"train-text", "finetune", "train-image", "finetune-image"}


def _empty(v) -> bool:
    return v is None or v == "" or v == [] or v is False


def build_argv(kind: str, params: dict, ws: Workspace) -> List[str]:
    if kind not in SPECS:
        raise ValueError(f"unknown job kind {kind!r}")
    spec = SPECS[kind]
    params = dict(params)
    if spec.get("json"):
        params["json"] = True
    argv = [kind]

    def fix(k, v):
        v = str(v).strip()
        if k in PATH_KEYS:
            return str(ws.resolve(v))
        if k in MAYBE_PATH_KEYS and not v.startswith("hf:"):
            cand = ws.resolve(v)
            if cand.exists() or v.startswith(("data/", "runs/", "exports/", "./", "/", "~")) or "\\" in v:
                return str(cand)
        return v

    for k in spec.get("pos", []):
        if _empty(params.get(k)):
            raise ValueError(f"missing {k}")
        argv.append(fix(k, params[k]))
    for k, t in spec["flags"].items():
        v = params.get(k)
        if _empty(v):
            continue
        if t == "f":
            if v is True or str(v).lower() in ("1", "true", "on", "yes"):
                argv.append(f"--{k}")
        elif t == "n":
            vals = v if isinstance(v, list) else [x for x in re.split(r"[\n,]", str(v))]
            vals = [fix(k, x) for x in vals if str(x).strip()]
            if vals:
                argv += [f"--{k}", *vals]
        elif t == "a":
            vals = v if isinstance(v, list) else [x for x in str(v).split("\n")]
            for x in vals:
                if str(x).strip():
                    argv += [f"--{k}", str(x).strip()]
        else:
            argv += [f"--{k}", fix(k, v)]
    unknown = set(params) - set(spec["flags"]) - set(spec.get("pos", [])) - {"json"}
    if unknown:
        raise ValueError("unknown options: " + ", ".join(sorted(unknown)))
    return argv


def pretty_cmd(argv: List[str]) -> str:
    out = ["pretrain"]
    for a in argv:
        out.append(a if re.fullmatch(r"[\w./:@#=,+\\-]+", a) else json.dumps(a))
    return " ".join(out)


class Job:
    def __init__(self, d: dict):
        self.__dict__.update(d)

    def to_dict(self) -> dict:
        return {k: v for k, v in self.__dict__.items() if not k.startswith("_")}


class JobManager:
    def __init__(self, ws: Workspace, max_concurrent: int = 1):
        self.ws = ws
        self.max_concurrent = max(1, int(max_concurrent))
        self.jobs: Dict[str, Job] = {}
        self.procs: Dict[str, subprocess.Popen] = {}
        self.lock = threading.RLock()
        self._load()
        threading.Thread(target=self._scheduler, daemon=True).start()

    # ------------------------------------------------------------------ persistence
    def _load(self):
        for f in sorted(self.ws.jobs.glob("*/job.json")):
            try:
                j = Job(json.loads(f.read_text()))
            except Exception:
                continue
            if j.status in ("running", "queued"):
                if j.status == "running" and j.pid and _pid_alive(j.pid):
                    j.status = "detached"  # still running from a previous server, can't stream it live
                else:
                    j.status = "interrupted"
                    j.ended = j.ended or time.time()
            self.jobs[j.id] = j
            self._save(j)

    def _save(self, j: Job):
        d = self.ws.jobs / j.id
        d.mkdir(parents=True, exist_ok=True)
        (d / "job.json").write_text(json.dumps(j.to_dict(), indent=2, default=str))

    # ----------------------------------------------------------------------- API
    def list(self) -> List[dict]:
        with self.lock:
            return [j.to_dict() for j in sorted(self.jobs.values(), key=lambda j: -j.created)]

    def get(self, jid: str) -> Job:
        j = self.jobs.get(jid)
        if not j:
            raise KeyError(jid)
        return j

    def submit(self, kind: str, params: dict, title: Optional[str] = None, meta: Optional[dict] = None) -> Job:
        argv = build_argv(kind, params, self.ws)
        jid = time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4]
        out_dir = None
        if params.get("out") and kind in TRAINING_KINDS | {"export-hf", "merge-lora", "generate"}:
            out_dir = str(self.ws.resolve(params["out"]))
        j = Job({
            "id": jid, "kind": kind, "title": title or SPECS[kind]["title"], "params": params, "argv": argv,
            "cmd": pretty_cmd(argv), "status": "queued", "created": time.time(), "started": None,
            "ended": None, "returncode": None, "pid": None, "out_dir": out_dir,
            "gpu": SPECS[kind]["gpu"], "result": None, "meta": meta or {},
        })
        if out_dir and kind in TRAINING_KINDS:
            write_run_meta(Path(out_dir), {"kind": kind, "job": jid, "cmd": j.cmd,
                                           "base_model": params.get("model"), "params": params})
        with self.lock:
            self.jobs[jid] = j
            self._save(j)
        return j

    def stop(self, jid: str) -> Job:
        j = self.get(jid)
        with self.lock:
            if j.status == "queued":
                j.status = "stopped"
                j.ended = time.time()
                self._save(j)
                return j
        p = self.procs.get(jid)
        if p and p.poll() is None:
            j.stopping = True
            _interrupt(p)
            threading.Thread(target=_kill_later, args=(p, 20), daemon=True).start()
        elif j.status == "detached" and j.pid:
            try:
                os.kill(j.pid, signal.SIGTERM)
            except Exception:
                pass
            j.status = "stopped"
            self._save(j)
        return j

    def delete(self, jid: str):
        j = self.get(jid)
        if j.status in ("running", "queued"):
            raise ValueError("stop the job first")
        import shutil

        shutil.rmtree(self.ws.jobs / jid, ignore_errors=True)
        with self.lock:
            self.jobs.pop(jid, None)

    def resume(self, jid: str) -> Job:
        j = self.get(jid)
        if j.kind not in TRAINING_KINDS or not j.out_dir:
            raise ValueError("only training jobs can be resumed")
        ck = latest_checkpoint(Path(j.out_dir))
        if not ck:
            raise ValueError("no checkpoint found in " + j.out_dir)
        params = {**j.params, "resume": str(ck)}
        return self.submit(j.kind, params, title=j.title + " (resumed)", meta=j.meta)

    def log_path(self, jid: str) -> Path:
        return self.ws.jobs / jid / "output.log"

    def running_count(self) -> int:
        return sum(1 for j in self.jobs.values() if j.status == "running")

    # ------------------------------------------------------------------ scheduler
    def _scheduler(self):
        while True:
            try:
                with self.lock:
                    queued = sorted((j for j in self.jobs.values() if j.status == "queued"), key=lambda j: j.created)
                    gpu_busy = sum(1 for j in self.jobs.values()
                                   if j.status in ("running", "detached") and j.gpu)
                    for j in queued:
                        if j.gpu and gpu_busy >= self.max_concurrent:
                            continue
                        if j.gpu:
                            gpu_busy += 1
                        self._start(j)
            except Exception as e:  # never let the scheduler die
                print("[pretrain-studio] scheduler error:", e, file=sys.stderr)
            time.sleep(0.5)

    def _start(self, j: Job):
        log = open(self.log_path(j.id), "ab", buffering=0)
        env = {**os.environ, "PYTHONUNBUFFERED": "1", "PYTHONIOENCODING": "utf-8",
               "TQDM_MININTERVAL": "1", "PYTHON_COLORS": "0", "NO_COLOR": "1"}
        kw = {}
        if os.name == "nt":
            kw["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
        else:
            kw["start_new_session"] = True
        log.write(f"$ {j.cmd}\n\n".encode())
        p = subprocess.Popen([sys.executable, "-m", "pretrain.cli", *j.argv], cwd=str(self.ws.root),
                             stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, env=env, **kw)
        j.status, j.started, j.pid = "running", time.time(), p.pid
        self.procs[j.id] = p
        self._save(j)
        threading.Thread(target=self._wait, args=(j, p, log), daemon=True).start()

    def _wait(self, j: Job, p: subprocess.Popen, log):
        rc = p.wait()
        log.close()
        with self.lock:
            j.returncode, j.ended = rc, time.time()
            if getattr(j, "stopping", False):
                j.status = "stopped"
            elif rc == 0 or (j.kind == "check-data" and rc == 2):
                j.status = "done"
            else:
                j.status = "failed"
            j.__dict__.pop("stopping", None)
            if SPECS[j.kind].get("json"):
                j.result = _parse_json_tail(self.log_path(j.id))
            self.procs.pop(j.id, None)
            self._save(j)


def latest_checkpoint(out: Path) -> Optional[Path]:
    cks = [p for p in out.glob("checkpoint-*") if p.is_dir() and p.name.split("-")[-1].isdigit()]
    return max(cks, key=lambda p: int(p.name.split("-")[-1])) if cks else None


def _parse_json_tail(path: Path):
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return None
    for m in re.finditer(r"^\{\s*$", text, re.M):
        chunk = text[m.start():]
        depth, end = 0, None
        for i, ch in enumerate(chunk):
            if ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    end = i + 1
                    break
        if end:
            try:
                return json.loads(chunk[:end])
            except Exception:
                continue
    return None


def _pid_alive(pid: int) -> bool:
    try:
        if os.name == "nt":
            out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}"], capture_output=True, text=True).stdout
            return str(pid) in out
        os.kill(pid, 0)
        return True
    except Exception:
        return False


def _interrupt(p: subprocess.Popen):
    try:
        if os.name == "nt":
            p.send_signal(signal.CTRL_BREAK_EVENT)
        else:
            os.killpg(p.pid, signal.SIGINT)
    except Exception:
        p.terminate()


def _kill_later(p: subprocess.Popen, seconds: float):
    try:
        p.wait(seconds)
    except subprocess.TimeoutExpired:
        try:
            if os.name != "nt":
                os.killpg(p.pid, signal.SIGKILL)
            else:
                p.kill()
        except Exception:
            p.kill()


def read_metrics(out_dir: Optional[str], since: int = 0) -> List[dict]:
    if not out_dir:
        return []
    f = Path(out_dir) / "log.jsonl"
    if not f.exists():
        return []
    rows = []
    with open(f, "r", encoding="utf-8", errors="replace") as fh:
        for i, line in enumerate(fh):
            if i < since:
                continue
            try:
                rows.append(json.loads(line))
            except Exception:
                pass
    return rows

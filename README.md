# pretrain studio

A local web app that gives you full control over the [`pretrain`](https://pypi.org/project/pretrain/) library. You can train and fine-tune text and image models, benchmark your GPU, check your data, convert and export weights, and chat with any model you trained in an OpenWebUI-style chat. It all runs on your own machine.

It follows the workflow in pretrain's `AGENTS.md`: goal, then hardware, then data, then settings, then a smoke test, then the real run, then try and export.

```
browser (Tailwind UI)  ──HTTP──>  FastAPI server  ──spawns──>  python -m pretrain.cli <command>
                                   │   one process per job, log file, live stream
                                   └── chat engine (keeps one model in memory, streams tokens)
```

## What's inside

| Page | What it does |
|---|---|
| **Overview** | GPU, VRAM, RAM, free disk, recent jobs and your models |
| **Mission** | A guided wizard for the AGENTS.md workflow. Pick a goal, read the hardware, count tokens, get recommended settings, then open the recipe form already filled in |
| **Chat** | OpenWebUI-style chat: saved conversations (search, pin, delete), streaming markdown with code highlighting, stop, regenerate, edit and resend, system prompt, and sampling sliders. Works with models you trained from scratch, fine-tuned HF models, LoRA adapters (loaded on their base), and any Hub chat model, with optional 8-bit or 4-bit loading. Image models make pictures in the same chat |
| **Text from scratch** | `train-text`: files, folders and streamed HF datasets; BPE or byte tokenizer; a preset, a parameter count (`80M`) or an exact shape |
| **Fine-tune text** | `finetune`: LoRA, QLoRA or full, merge, chat JSONL formats |
| **Text-to-image** | `train-image`: pixel and latent presets, sample prompts, live sample gallery |
| **Fine-tune Diffusion** | `finetune-image`: Stable Diffusion LoRA or full |
| **GPU lab** | `pretrain gpu` (quick or probe): TFLOPS, bandwidth, and a table of which model sizes fit with full, 8-bit, LoRA, QLoRA or inference only |
| **Data** | Upload files or whole folders (drag and drop), write JSONL in the browser, preview files, and run `check-data` ("is my data enough?") |
| **Models** | Everything in `runs/` and `exports/`, with Chat, Export HF, Fine-tune, Merge LoRA, Push to Hub, GGUF and Delete actions |
| **Convert & export** | Convert weights (`.pt`, `.npz`, `.safetensors`, `.gguf`), inspect tensors, export to HF, merge LoRA, upload to the Hub, and the exact llama.cpp commands for a runnable GGUF |
| **Jobs** | Every run, with a live log, loss, LR, speed and grad-norm curves, step, ETA, and Stop, Resume from checkpoint and Run again |

Every recipe form has a **Smoke test** button that runs the same settings with a tiny model for a few steps, a live preview of the exact `pretrain` command (you can copy it and run it in a terminal), and an **Advisor** that applies the AGENTS.md rules to your GPU.

## Install

You need Python 3.10 or newer and an NVIDIA GPU with a recent driver. A CPU also works for tiny models.

### 1. Make a virtual environment

```bash
cd pretrain-studio
python -m venv .venv
# Windows:  .venv\Scripts\activate
# Linux/macOS:  source .venv/bin/activate
```

### 2. Install PyTorch for your GPU (do this before anything else)

**GTX 10xx (Pascal, for example the GTX 1070 Ti):** newer PyTorch builds dropped these cards, so pin 2.14.0 from the CUDA 12.6 index:

```bash
pip install torch==2.14.0 --index-url https://download.pytorch.org/whl/cu126
```

**RTX 20xx, 30xx, 40xx or 50xx:** install the current CUDA build from https://pytorch.org/get-started/locally/.

**Apple Silicon or CPU:** `pip install torch`

### 3. Install pretrain studio

From PyPI:

```bash
pip install "pretrain-studio[all]"
pretrain-studio            # opens http://localhost:7070
```

Or from this folder:

```bash
pip install -r requirements.txt
```

This installs `pretrain[all]` (including bitsandbytes, which QLoRA and 8-bit AdamW need), FastAPI and uvicorn. If you prefer, `pip install -e .` installs the same things and adds a `pretrain-studio` command.

## Run

```bash
python run.py                 # opens http://localhost:7070
python run.py --port 8000 --workspace D:\ml\studio --no-browser
```

On Windows you can double-click `start.bat`. On Linux or macOS, run `./start.sh`. Both use `.venv` if it exists.

The app listens on `127.0.0.1` only. `--host 0.0.0.0` makes it reachable from your LAN, but there is no login, so only do that on a network you trust.

### Where things go

The default workspace is `~/pretrain-studio-workspace`. You can change it in Settings or with `--workspace`.

```
pretrain-studio-workspace/
  data/      uploads and files you write in the app
  runs/      training outputs: <out>/final, <out>/checkpoint-N, log.jsonl, samples/
  exports/   HF exports, merged models, converted weights
  outputs/   images generated in chat
  chats/     saved conversations (JSON)
  jobs/      one folder per job: job.json and output.log
```

Relative paths in forms, such as `data/corpus.txt` or `runs/my-lm`, are relative to the workspace. Absolute paths work too.

## A first session on an 8 GB GTX 1070 Ti

1. Open **GPU lab** and run the benchmark. It confirms CUDA works and shows what fits (expect fp16, no bf16).
2. On **Data**, drop in a text corpus, then press **Check data** to see how many tokens you have and what model size suits them.
3. On **Text from scratch**, press **Apply recommended settings** in the Advisor card, then **Smoke test**. When that passes, press **Start training**. Precision `auto` picks fp16 with loss scaling on Pascal.
4. When it finishes, press **Try the model** on the job page to chat with it, or **Export HF** to get a transformers folder.
5. To build a chat model, use **Fine-tune text** with `Qwen/Qwen2.5-0.5B-Instruct` and LoRA. The Advisor picks LoRA for 8 GB. Then chat with `<out>/final/merged`.

Good settings for 8 GB:

- From scratch: up to about 100M parameters with `--grad-ckpt`, batch 8 to 16, sequence length 512.
- Fine-tuning: LoRA for models up to about 1.5B. Use QLoRA for 3B or more; it needs bitsandbytes and is slower on Pascal.
- Stable Diffusion LoRA: 512 px, batch 1, grad-accum 4, gradient checkpointing.
- Keep **GPU jobs at once** at 1 (Settings). Other GPU jobs wait in a queue. Unload the chat model before a big training run so its VRAM is free.

## How it works

- **Jobs** run `python -m pretrain.cli …` as separate processes, so a crash or an out-of-memory error never takes the app down. Training keeps going if you close the browser. Stop sends Ctrl+C (Ctrl+Break on Windows), and checkpoints written so far are kept. **Resume** reruns the command with `--resume <latest checkpoint>`. If you restart the server while a job is running, the job shows as `detached`. It keeps running, but its log isn't streamed live any more.
- **Curves** come from `<out>/log.jsonl`. The log view understands tqdm progress bars.
- **Chat** keeps one model in memory (GPU when available, in half precision). Models trained from scratch have no chat template, so by default they complete your text. Switch "Prompt format" to "User/Assistant transcript" to chat with them. HF and fine-tuned models use their own chat template.
- **Hub models** download on first use into the normal Hugging Face cache. For gated models (Llama), run `huggingface-cli login` once in a terminal. pretrain studio never asks for, stores or logs tokens.
- **Hub uploads** are private unless you turn on "Make public".

### REST API

The UI uses a small JSON API that you can script against. A few examples:

```bash
curl -X POST localhost:7070/api/jobs -H "content-type: application/json" \
  -d '{"kind":"train-text","params":{"data":"data/corpus.txt","params":"50M","tokenizer":"bpe","steps":10000,"out":"runs/my-lm"}}'
curl localhost:7070/api/jobs/<id>                 # status + metrics
curl -X POST localhost:7070/api/jobs/<id>/stop
curl -X POST localhost:7070/api/chat/load -d '{"model":"runs/my-lm/final"}' -H "content-type: application/json"
```

Interactive docs are at http://localhost:7070/docs. Job `params` use the CLI flag names without the leading `--`.

## Changing the styling

The UI is plain JavaScript (`pretrain_studio/static/js/app.js`) with Tailwind CSS v4, precompiled into `pretrain_studio/static/css/app.css`, so you don't need Node to run the app. To change the styles:

```bash
cd tailwind
npm install
npm run build      # or: npm run watch
```

The theme colours (near-black surfaces, white accents, subtle borders, no colour accents) are in `tailwind/input.css` under `@theme`.

## Troubleshooting

| Problem | Fix |
|---|---|
| "CUDA error: no kernel image is available" on a GTX 10xx | Your torch build dropped Pascal. Reinstall `torch==2.14.0` from the cu126 index (step 2) |
| Out of memory | Work down the Advisor's list: gradient checkpointing, smaller batch with more accumulation, adamw8bit or adafactor, shorter sequence, LoRA, then QLoRA, then a smaller model. Unload the chat model first |
| QLoRA or adamw8bit fails | `pip install bitsandbytes` (included in `pretrain[all]`; not available on Apple Silicon) |
| GGUF won't load in llama.cpp | Use the GGUF tool on Convert & export. `pretrain convert … .gguf` only writes tensors, and byte-tokenizer models can't become a runnable GGUF |
| Port in use | `python run.py --port 7100` |

## Licence

MIT. Bundled front-end libraries: marked (MIT), DOMPurify (Apache-2.0 / MPL-2.0), highlight.js (BSD-3-Clause).

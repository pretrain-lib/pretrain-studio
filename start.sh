#!/usr/bin/env bash
# pretrain studio launcher for Linux / macOS. Uses .venv if present.
cd "$(dirname "$0")"
if [ -x .venv/bin/python ]; then exec .venv/bin/python run.py "$@"; else exec python3 run.py "$@"; fi

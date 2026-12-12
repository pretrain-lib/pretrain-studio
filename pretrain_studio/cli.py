"""Start pretrain studio:  pretrain-studio  [--port 7070] [--host 127.0.0.1] [--workspace PATH] [--no-browser]"""
import argparse
import os
import threading
import webbrowser


def main():
    ap = argparse.ArgumentParser(description="pretrain studio: control room for the pretrain library")
    ap.add_argument("--host", default="127.0.0.1", help="use 0.0.0.0 to reach it from other machines on your LAN")
    ap.add_argument("--port", type=int, default=7070)
    ap.add_argument("--workspace", help="folder for data, runs, chats (default ~/pretrain-studio-workspace)")
    ap.add_argument("--no-browser", action="store_true")
    a = ap.parse_args()
    if a.workspace:
        os.environ["PRETRAIN_STUDIO_WORKSPACE"] = a.workspace
    import uvicorn

    url = f"http://{'localhost' if a.host in ('0.0.0.0', '127.0.0.1') else a.host}:{a.port}"
    print(f"\n  pretrain studio is starting at {url}\n")
    if not a.no_browser:
        threading.Timer(1.5, lambda: webbrowser.open(url)).start()
    uvicorn.run("pretrain_studio.server:app", host=a.host, port=a.port, log_level="warning")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Publish LearnX to a Hugging Face Docker Space (free 2 vCPU / 16 GB host).

    pip install huggingface_hub
    HF_TOKEN=hf_... python3 deploy/huggingface/deploy_space.py [<owner>/<space>] [--private] [--wait]

The Space builds the repository's Dockerfile and serves the app on port 3000.
Only the files the Docker build needs are uploaded (docs, kits and CI are not).
The Cloudflare Worker (wrangler.jsonc → LEARNX_ORIGIN) then forwards the
public workers.dev URL to https://<owner>-<space>.hf.space.
"""
import argparse
import fnmatch
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from huggingface_hub import HfApi

ROOT = Path(__file__).resolve().parents[2]
SPACE_README = """---
title: LearnX School ERP
emoji: 🎓
colorFrom: indigo
colorTo: yellow
sdk: docker
app_port: 3000
pinned: true
short_description: The complete school operating system
---

# LearnX School ERP

Server for the LearnX School ERP. Built from the project's Dockerfile:
Next.js web app, Express API with the SQLite school database and Python analytics.
Demo sign-in: `admin@silveroak.edu.in` / `demo123`.
"""


def dockerignore_patterns() -> list[str]:
    pats = []
    for line in (ROOT / ".dockerignore").read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and not line.startswith("!"):
            pats.append(line.rstrip("/"))
    return pats


def ignored(path: str, pats: list[str]) -> bool:
    parts = path.split("/")
    for p in pats:
        p = p.removeprefix("./")
        if p.startswith("**/"):
            if any(fnmatch.fnmatch(seg, p[3:]) for seg in parts):
                return True
            continue
        if fnmatch.fnmatch(path, p) or fnmatch.fnmatch(parts[0], p) or path.startswith(p + "/"):
            return True
    return False


def stage(dest: Path) -> int:
    files = subprocess.run(["git", "ls-files"], cwd=ROOT, check=True, capture_output=True, text=True).stdout.split("\n")
    pats = dockerignore_patterns() + ["README.md"]
    n = 0
    for f in filter(None, files):
        if ignored(f, pats) or not (ROOT / f).is_file():
            continue
        out = dest / f
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / f, out)
        n += 1
    (dest / "README.md").write_text(SPACE_README)
    return n


def space_host(space: str) -> str:
    owner, name = space.split("/", 1)
    return f"{owner}-{name}".lower().replace("_", "-").replace(".", "-")


def wait_until_running(api: HfApi, space: str, timeout_s: int = 2400) -> str:
    """Poll the Space until its build finishes; returns the final runtime stage."""
    deadline = time.time() + timeout_s
    stage_name = "UNKNOWN"
    while time.time() < deadline:
        stage_name = str(api.get_space_runtime(space).stage)
        print(f"  space stage: {stage_name}", flush=True)
        if stage_name in ("RUNNING", "BUILD_ERROR", "RUNTIME_ERROR", "CONFIG_ERROR", "NO_APP_FILE"):
            return stage_name
        time.sleep(30)
    return stage_name


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("space", nargs="?", help="<owner>/<space-name> (default: <your-username>/learnx-school-erp)")
    ap.add_argument("--private", action="store_true", help="make the Space private (the Worker then needs LEARNX_ORIGIN_TOKEN)")
    ap.add_argument("--wait", action="store_true", help="wait for the Space build and fail if it fails")
    ap.add_argument("--origin-file", help="write the app origin URL to this file")
    args = ap.parse_args()

    api = HfApi(token=os.environ.get("HF_TOKEN"))
    if not args.space:
        args.space = f"{api.whoami()['name']}/learnx-school-erp"
    api.create_repo(args.space, repo_type="space", space_sdk="docker", private=args.private, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        n = stage(Path(tmp))
        print(f"uploading {n} files to spaces/{args.space} …")
        sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        api.upload_folder(
            repo_id=args.space,
            repo_type="space",
            folder_path=tmp,
            delete_patterns="*",
            commit_message=f"Deploy LearnX {sha}".strip(),
        )
    origin = f"https://{space_host(args.space)}.hf.space"
    print(f"uploaded → https://huggingface.co/spaces/{args.space}  ·  app: {origin}")
    if args.origin_file:
        Path(args.origin_file).write_text(origin)
    if args.wait:
        final = wait_until_running(api, args.space)
        if final != "RUNNING":
            print(f"::error::Space ended in stage {final} — open https://huggingface.co/spaces/{args.space} → Logs")
            return 1
        print("space is RUNNING")
    return 0


if __name__ == "__main__":
    sys.exit(main())

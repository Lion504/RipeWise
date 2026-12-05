"""Helpers behind the Justfile's model and iPhone commands, for macOS, Windows and Linux.

Standard library only (certifi is used when present). The Justfile runs it with the
backend's Python:

    uv run --locked --project backend python scripts/ripewise_tools.py <command> [args]

Commands:
    model-download REPO REVISION   download the model release into MODEL_DIR and check it
    model-server                   serve the model with the four add-ons on 127.0.0.1:8090
    addons-off                     switch the add-ons off on a running model server
    share-iphone                   model server + backend + Expo QR code for an iPhone
    use-model                      create .env if needed and set MODEL_MODE=model
    lan-ip                         print the address an iPhone on the same Wi-Fi can reach
"""

from __future__ import annotations

import hashlib
import http.client
import json
import os
import re
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WINDOWS = os.name == "nt"
BASE_FILES = ["base/Qwen3.5-0.8B-Q4_K_M.gguf", "base/mmproj-BF16.gguf"]
# The --lora order sets the add-on ids: 0 fruit naming, 1 banana, 2 apple, 3 tomato.
ADDON_FILES = [
    "addons/fruit_naming.gguf",
    "addons/banana_stage.gguf",
    "addons/apple_stage.gguf",
    "addons/tomato_stage.gguf",
]
MODEL_URL = "http://127.0.0.1:8090"
BACKEND_HEALTH = "http://127.0.0.1:8000/health"


def model_dir() -> Path:
    """MODEL_DIR from the environment (.env), relative to the project folder, else the default."""
    path = Path(os.environ.get("MODEL_DIR") or "models/ripewise-model").expanduser()
    return path if path.is_absolute() else ROOT / path


def ssl_context() -> ssl.SSLContext:
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        return ssl.create_default_context()


def lan_ip() -> str | None:
    """IPv4 address of the network the computer uses to reach others (the Wi-Fi in practice).

    Connecting a UDP socket sends nothing; it only makes the system pick the outgoing
    interface. Set LAN_IP in .env to choose another address.
    """
    if os.environ.get("LAN_IP"):
        return os.environ["LAN_IP"]
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("192.0.2.1", 9))  # TEST-NET-1: documentation range, never routed
        address = sock.getsockname()[0]
    except OSError:
        return None
    finally:
        sock.close()
    return None if address.startswith("127.") else address


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def read_sums(path: Path) -> dict[str, str]:
    sums = {}
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        parts = line.split(maxsplit=1)
        if len(parts) == 2:
            sums[parts[1].lstrip("*").strip()] = parts[0].lower()
    return sums


def fetch(url: str, target: Path, show_progress: bool) -> None:
    """Download url to target through a .part file, with three tries."""
    part = target.with_name(target.name + ".part")
    for attempt in range(1, 4):
        try:
            request = urllib.request.Request(
                url, headers={"User-Agent": "ripewise-tools"}
            )
            with urllib.request.urlopen(
                request, context=ssl_context(), timeout=60
            ) as response:
                total = int(response.headers.get("Content-Length") or 0)
                done, shown = 0, -1
                with part.open("wb") as out:
                    while chunk := response.read(1 << 20):
                        out.write(chunk)
                        done += len(chunk)
                        percent = done * 100 // total if total else 0
                        if show_progress and total and percent != shown:
                            shown = percent
                            print(
                                f"\r     {done >> 20} of {total >> 20} MB ({percent}%)",
                                end="",
                                flush=True,
                            )
            if show_progress and total:
                print()
            if total and done != total:
                raise OSError(f"connection closed after {done} of {total} bytes")
            part.replace(target)
            return
        except (OSError, http.client.HTTPException) as error:
            print(f"\n     try {attempt} of 3 failed: {error}", file=sys.stderr)
            time.sleep(2 * attempt)
    sys.exit(
        f"Could not download {url}. Check the internet connection and run the command again."
    )


def model_download(repo: str, revision: str) -> None:
    base_url = f"https://huggingface.co/{repo}/resolve/{revision}"
    folder = model_dir()
    print(f"Model folder: {folder}")
    for part in ("base", "addons"):
        (folder / part).mkdir(parents=True, exist_ok=True)
        fetch(
            f"{base_url}/{part}/SHA256SUMS",
            folder / part / "SHA256SUMS",
            show_progress=False,
        )
    # A MODEL_DIR set up before December 2026 held the two base files directly: move them
    # into base/ (they are checked below like any other file).
    for rel in BASE_FILES:
        old = folder / Path(rel).name
        if old.is_file() and not (folder / rel).exists():
            old.replace(folder / rel)
            print(f"moved {old.name} into base/")
    for rel in BASE_FILES + ADDON_FILES:
        part, name = rel.split("/")
        expected = read_sums(folder / part / "SHA256SUMS").get(name)
        if expected is None:
            sys.exit(f"{name} is missing from the release's {part}/SHA256SUMS.")
        target = folder / rel
        if target.is_file() and sha256(target) == expected:
            print(f"ok   {rel}")
            continue
        print(f"get  {rel}", flush=True)
        fetch(f"{base_url}/{rel}", target, show_progress=True)
        if sha256(target) != expected:
            target.unlink()
            sys.exit(
                f"{rel} does not match its SHA-256 checksum. Run the command again."
            )
        print(f"ok   {rel}")
    print("All six model files match the release's SHA-256 checksums.")


def addons_off() -> None:
    body = json.dumps([{"id": i, "scale": 0} for i in range(len(ADDON_FILES))]).encode()
    request = urllib.request.Request(
        f"{MODEL_URL}/lora-adapters",
        data=body,
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    urllib.request.urlopen(request, timeout=10).read()


def healthy(url: str) -> bool:
    try:
        urllib.request.urlopen(url, timeout=2).read()
        return True
    except (OSError, http.client.HTTPException):
        return False


def spawn(command: list[str], quiet: bool = False, **kwargs) -> subprocess.Popen:
    """Start a process in its own group, so stop() ends it and everything it started."""
    if WINDOWS:
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True
    if quiet:
        kwargs["stdout"] = kwargs["stderr"] = subprocess.DEVNULL
    return subprocess.Popen(command, **kwargs)


STOP_SIGNALS = [
    getattr(signal, name)
    for name in ("SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK")
    if hasattr(signal, name)
]


def ignore_stop_signals() -> None:
    for stop_signal in STOP_SIGNALS:
        signal.signal(stop_signal, signal.SIG_IGN)


def stop(*processes: subprocess.Popen) -> None:
    """End each process and everything it started: signal all of them first, then wait."""
    ignore_stop_signals()  # a Ctrl-C now must not cut the cleanup off
    running = [p for p in processes if p.poll() is None]
    for process in running:
        if WINDOWS:
            subprocess.run(
                ["taskkill", "/T", "/F", "/PID", str(process.pid)], capture_output=True
            )
        else:
            try:
                os.killpg(process.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
    deadline = time.monotonic() + 10
    for process in running:
        try:
            process.wait(timeout=max(0.1, deadline - time.monotonic()))
        except subprocess.TimeoutExpired:
            if not WINDOWS:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass


def require(tool: str, hint: str) -> str:
    path = shutil.which(tool)
    if path is None:
        sys.exit(f"{tool} was not found. {hint}")
    return path


def require_model() -> Path:
    folder = model_dir()
    missing = [rel for rel in BASE_FILES + ADDON_FILES if not (folder / rel).is_file()]
    if missing:
        sys.exit(
            f"The model is not complete in {folder}: run just model-download first."
        )
    return folder


def start_model_server(quiet: bool) -> subprocess.Popen:
    """Start llama-server with the four add-ons loaded off; switch them off again once it is up."""
    server = require(
        "llama-server",
        "Install llama.cpp as shown in docs/IPHONE.md, then open a new terminal.",
    )
    folder = require_model()
    command = [
        server,
        "-m",
        str(folder / BASE_FILES[0]),
        "--mmproj",
        str(folder / BASE_FILES[1]),
    ]
    for rel in ADDON_FILES:
        command += ["--lora", str(folder / rel)]
    command += ["--lora-init-without-apply", "--jinja", "-c", "8192", "-np", "1"]
    command += ["--alias", "qwen3.5-0.8b", "--host", "127.0.0.1", "--port", "8090"]
    process = spawn(command, quiet=quiet)

    def switch_off_when_ready() -> None:
        # A request without a "lora" field then runs the plain model.
        while process.poll() is None:
            if healthy(f"{MODEL_URL}/health"):
                try:
                    addons_off()
                except OSError as error:
                    print(f"Could not switch the add-ons off: {error}", file=sys.stderr)
                return
            time.sleep(1)

    threading.Thread(target=switch_off_when_ready, daemon=True).start()
    return process


def model_server() -> None:
    process = start_model_server(quiet=False)
    try:
        # Poll instead of wait(): on Windows a blocking wait() does not see Ctrl-C.
        while process.poll() is None:
            time.sleep(0.5)
    finally:
        stop(process)
    sys.exit(process.returncode or 0)


def wait_until_up(
    process: subprocess.Popen, url: str, seconds: int, command: str
) -> None:
    for _ in range(seconds):
        if process.poll() is not None:
            sys.exit(f"It stopped while starting. Run {command} to see why.")
        if healthy(url):
            return
        time.sleep(1)
    sys.exit(f"It did not start within {seconds} seconds. Run {command} to see why.")


def share_iphone() -> None:
    ip = lan_ip()
    if not ip:
        sys.exit(
            "No network address found: join a Wi-Fi network first, or set LAN_IP in .env."
        )
    just = require("just", "Install just as shown in docs/IPHONE.md.")
    bun = require("bun", "Install bun as shown in docs/IPHONE.md.")
    use_model = os.environ.get("MODEL_MODE", "mock") == "model"
    if use_model:
        require_model()
    for url, name in ((BACKEND_HEALTH, "8000"), (f"{MODEL_URL}/health", "8090")):
        if healthy(url):
            sys.exit(f"Something already answers on port {name}: stop it first.")
    subprocess.run(
        [just, "db-init"], cwd=ROOT, check=True, stdout=subprocess.DEVNULL
    )  # a new checkout has no tables
    processes = []
    try:
        model = start_model_server(quiet=True) if use_model else None
        if model:  # sample answers (MODEL_MODE=mock) need no model server
            processes.append(model)
        backend = spawn([just, "dev-backend"], quiet=True, cwd=ROOT)
        processes.append(backend)
        print(f"Waiting for the backend at http://{ip}:8000 ...", flush=True)
        wait_until_up(backend, BACKEND_HEALTH, 90, "just dev-backend")
        if model:
            print("Waiting for the model to load ...", flush=True)
            wait_until_up(model, f"{MODEL_URL}/health", 180, "just model-server")
        print(
            "Tester: install Expo Go, join the same Wi-Fi as this computer, and scan the QR code below."
        )
        print("On an iPhone, scan it with the Camera app.", flush=True)
        env = dict(
            os.environ,
            EXPO_PUBLIC_API_URL=f"http://{ip}:8000",
            EXPO_PUBLIC_DEFAULT_MODE="api",
            # The QR code's address: the same one as the backend, also on computers
            # with more than one network (Wi-Fi and Ethernet).
            REACT_NATIVE_PACKAGER_HOSTNAME=ip,
        )
        expo = spawn([bun, "run", "start", "--go"], cwd=ROOT / "mobile", env=env)
        processes.append(expo)
        # Ctrl-C either reaches Expo as a key (it exits; the poll sees it) or reaches
        # this script as a signal (exit_on_signal, then stop() in finally). Poll,
        # because a blocking wait() on Windows does not see Ctrl-C.
        while expo.poll() is None:
            time.sleep(0.5)
    finally:
        stop(*processes)


def use_model() -> None:
    env_file = ROOT / ".env"
    if not env_file.exists():
        shutil.copyfile(ROOT / ".env.example", env_file)
        print("Created .env from .env.example.")
    text = env_file.read_text(encoding="utf-8-sig")
    if re.search(r"^MODEL_MODE=", text, flags=re.MULTILINE):
        text = re.sub(r"^MODEL_MODE=.*$", "MODEL_MODE=model", text, flags=re.MULTILINE)
    else:
        text = text.rstrip("\n") + "\nMODEL_MODE=model\n"
    env_file.write_text(text, encoding="utf-8")
    print("MODEL_MODE=model is set in .env.")


def exit_on_signal(signum: int, frame: object) -> None:
    """Ctrl-C, closing the terminal or kill: exit through the cleanup in finally.

    just and uv pass these signals on, so a second one often follows the first;
    ignore it, or it would cut the cleanup off.
    """
    ignore_stop_signals()
    sys.exit(130)


def main(args: list[str]) -> None:
    for stop_signal in STOP_SIGNALS:
        signal.signal(stop_signal, exit_on_signal)
    command = args[0] if args else ""
    if command == "model-download" and len(args) == 3:
        model_download(args[1], args[2])
    elif command == "model-server":
        model_server()
    elif command == "addons-off":
        addons_off()
    elif command == "share-iphone":
        share_iphone()
    elif command == "use-model":
        use_model()
    elif command == "lan-ip":
        print(lan_ip() or "")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])

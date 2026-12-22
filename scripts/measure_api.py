"""Measure the FORAGE API's cold start and memory on this machine (BUILD_PLAN 1.7), optionally held to a share of
one CPU core like Render free's 0.1 CPU.

    python scripts/measure_api.py              # full speed
    python scripts/measure_api.py --cpu 0.1    # one tenth of one core (Windows Job Object hard cap)
    python scripts/measure_api.py bills [--route] [--cpu 0.1]   # peak memory of one bill read, per photo size

Each run starts the real API (uvicorn, one worker) on a throwaway SQLite database with made-up secrets, and
times: /api/health answering, the first signed-in /api/me (first database query), one purchase saved and listed.
Then a second process, held to the same share, times the heavy work later phases add: importing scikit-learn
and Pillow, reading the 4 bill fixtures with Tesseract, and training the waste-risk models on 400 rows.
Nothing leaves this machine. Indicative only: this CPU is not Render's, and Windows' peak working set is close
to, not the same as, the memory Render reports.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EMAIL = "measure@example.invalid"
HEALTH_WAIT_SECONDS = 600


def cap_cpu(share: float | None):
    """Put this process and every process it starts in a Windows Job Object, held to `share` of one core (hard
    cap) when a share is given. Returns the job, so peak_job_mb can read the whole tree's memory."""
    import ctypes
    from ctypes import wintypes

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.CreateJobObjectW.restype = wintypes.HANDLE
    kernel32.GetCurrentProcess.restype = wintypes.HANDLE
    kernel32.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    kernel32.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]

    class CpuRate(ctypes.Structure):
        _fields_ = [("ControlFlags", wintypes.DWORD), ("CpuRate", wintypes.DWORD)]

    job = kernel32.CreateJobObjectW(None, None)
    if share:
        enable, hard_cap, cpu_rate_info_class = 0x1, 0x4, 15
        rate = CpuRate(enable | hard_cap, max(1, round(share / os.cpu_count() * 10_000)))  # of all cores, per 10 000
        if not (job and kernel32.SetInformationJobObject(job, cpu_rate_info_class, ctypes.byref(rate),
                                                         ctypes.sizeof(rate))):
            raise OSError(ctypes.get_last_error(), "could not cap the CPU")
    if not (job and kernel32.AssignProcessToJobObject(job, kernel32.GetCurrentProcess())):
        raise OSError(ctypes.get_last_error(), "could not make the job")
    return job


def peak_job_mb(job) -> int:
    """Peak committed memory of every process ever in the job: Python, Pillow's pixel buffers and each Tesseract run,
    after it has exited too (JOBOBJECT_EXTENDED_LIMIT_INFORMATION.PeakJobMemoryUsed)."""
    import ctypes
    from ctypes import wintypes

    class Basic(ctypes.Structure):
        _fields_ = [("user_time", ctypes.c_int64), ("job_time", ctypes.c_int64), ("flags", wintypes.DWORD),
                    ("min_ws", ctypes.c_size_t), ("max_ws", ctypes.c_size_t), ("processes", wintypes.DWORD),
                    ("affinity", ctypes.c_size_t), ("priority", wintypes.DWORD), ("scheduling", wintypes.DWORD)]

    class Extended(ctypes.Structure):
        _fields_ = [("basic", Basic), ("io", ctypes.c_uint64 * 6), ("process_limit", ctypes.c_size_t),
                    ("job_limit", ctypes.c_size_t), ("peak_process", ctypes.c_size_t), ("peak_job", ctypes.c_size_t)]

    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.QueryInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD,
                                                   ctypes.c_void_p]
    info, extended_limit_info_class = Extended(), 9
    if not kernel32.QueryInformationJobObject(job, extended_limit_info_class, ctypes.byref(info), ctypes.sizeof(info),
                                              None):
        raise OSError(ctypes.get_last_error(), "could not read the job")
    return round(info.peak_job / 2**20)


def bill_photos(folder: Path) -> dict[str, Path]:
    """Made-up bill photos (the plain fixture on a grainy table): the size the web app sends, a phone photo, the
    largest the reader takes, and the two kinds that cost the most memory for their size: a progressive four-colour
    JPEG (every pixel of every colour is held until the last pass) and a PNG with transparency."""
    from PIL import Image

    sys.path.insert(0, str(ROOT / "src"))
    import ocr
    receipt = Image.open(ROOT / "tests" / "fixtures" / "bills" / "plain.jpg").convert("L")

    def photo(width: int, height: int) -> Image.Image:
        canvas = Image.effect_noise((width, height), 40).point(lambda p: p // 2 + 64)
        scaled = receipt.resize((width * 2 // 5, round(width * 2 / 5 * receipt.height / receipt.width)))
        canvas.paste(scaled, ((width - scaled.width) // 2, (height - scaled.height) // 2))
        return canvas.convert("RGB")

    paths = {}
    for name, (width, height, quality) in {"web_1800px.jpg": (1350, 1800, 85), "phone_12mp.jpg": (3024, 4032, 92),
                                           "largest.jpg": (4000, 6000, 95)}.items():
        paths[name] = folder / name
        image = photo(width, height)
        while True:  # the largest photo: the best quality that still fits the reader's byte limit
            image.save(paths[name], "JPEG", quality=quality)
            if paths[name].stat().st_size <= ocr.MAX_BYTES:
                break
            quality -= 5
    for name, size, mode, options in (
            ("worst_24mp.jpg", (4000, 6000), "CMYK", {"progressive": True, "subsampling": 0, "quality": 90}),
            ("worst_8mp.png", (2300, 3400), "RGBA", {}), ("too_many_pixels_24mp.png", (4000, 6000), "RGBA", {})):
        paths[name] = folder / name
        canvas = Image.new("L", size, 255)
        canvas.paste(receipt.resize((size[0] * 2 // 5, size[0] * 2 // 5 * receipt.height // receipt.width)), (400, 400))
        canvas.convert("RGB").convert(mode).save(paths[name], **options)

    # the same two, filled up to the byte limit with what a reader has to keep and no picture shows
    jpeg, png = paths["worst_24mp.jpg"].read_bytes(), paths["worst_8mp.png"].read_bytes()
    filler = (ocr.MAX_BYTES - len(jpeg)) // 1900 - 4  # 1900 segments: just under what the API lets through
    segment = b"\xff\xef" + (filler + 2).to_bytes(2, "big") + b"\0" * filler
    chunk = b"\0\0\0\0prVt" + zlib.crc32(b"prVt").to_bytes(4, "big")
    for name, data in {"padded_24mp.jpg": jpeg[:2] + segment * 1900 + jpeg[2:],
                       "padded_8mp.png": png[:33] + chunk * ((ocr.MAX_BYTES - len(png)) // len(chunk)) + png[33:],
                       "refused_padding.jpg": jpeg[:2] + b"\xff\xef\0\2" * ((ocr.MAX_BYTES - len(jpeg)) // 4) + jpeg[2:]}.items():
        paths[name] = folder / name
        paths[name].write_bytes(data)
    return paths


def bill(path: Path, share: float | None, route: bool) -> None:
    """One bill read in a fresh job, through read_bill_image or (route) POST /api/bills/read; prints one JSON line."""
    job = cap_cpu(share)
    sys.path[:0] = [str(ROOT / "src"), str(ROOT / "tests")]
    data = path.read_bytes()
    if route:  # the test client's copy of the upload is in this process too, so this reads a little high
        from api_support import WRITE, api_client, sign_in
        client = api_client()
        sign_in(client, "ana@example.invalid")
    import ocr
    # Windows commits memory numpy's maths library only reserves (a buffer per core) as soon as it is imported;
    # Linux does not count that, so the number that matters is what one read adds on top of the loaded code.
    loaded, started = peak_job_mb(job), time.perf_counter()
    if route:
        response = client.post("/api/bills/read", json={"image": base64.b64encode(data).decode()}, headers=WRITE)
        outcome = f"{response.status_code} {response.json().get('detail', '')}".strip()
    else:
        result = ocr.read_bill_image(data)
        outcome = ",".join(result.warnings) or f"{len(result.text.splitlines())} lines"
    peak = peak_job_mb(job)
    print(json.dumps({"photo": path.name, "mb": round(len(data) / 2**20, 1), "seconds": round(time.perf_counter() - started, 1),
                      "outcome": outcome, "read_adds_mb": peak - loaded, "peak_job_memory_mb": peak}))


def serve(port: int) -> None:
    import uvicorn
    uvicorn.run("api.main:create_app", factory=True, host="127.0.0.1", port=port, workers=1, access_log=False,
                log_level="warning")


def heavy() -> None:
    """Later phases' heavy work, timed; prints one JSON line."""
    import psutil
    sys.path.insert(0, str(ROOT / "src"))
    began = started = time.perf_counter()
    import numpy as np
    import pandas as pd

    import ocr
    import waste_risk
    result = {"import_sklearn_pillow_s": round(time.perf_counter() - started, 1), "ocr_s": {}}
    for bill in sorted((ROOT / "tests" / "fixtures" / "bills").iterdir()):
        started = time.perf_counter()
        ocr.read_bill_image(bill.read_bytes())
        result["ocr_s"][bill.name] = round(time.perf_counter() - started, 1)
    rng, rows = np.random.default_rng(3), []
    for food, category, shelf, bias in (("Milk", "Dairy", 7, 0.4), ("Rice", "Grains", 90, 0.1),
                                        ("Bread", "Bakery", 5, 0.5), ("Dal", "Pulses", 180, 0.05)):
        for day in pd.date_range("2026-01-01", periods=100):  # 4 foods x 100 days = 400 rows
            bought = rng.uniform(1, 3)
            consumed = bought * rng.uniform(0.3, 0.9)
            wasted = (bought - consumed) * min(1, bias + rng.uniform(0, 0.5))
            rows.append({"Date": day, "Food": food, "Category": category, "Expiry_Days": shelf,
                         "Quantity_Purchased": bought, "Quantity_Consumed": consumed, "Quantity_Wasted": wasted,
                         "Waste_Percentage": wasted / bought * 100})
    started = time.perf_counter()
    waste_risk.evaluate(pd.DataFrame(rows))
    result["classifier_fit_400_rows_s"] = round(time.perf_counter() - started, 1)
    me = psutil.Process()
    cpu = sum(child.cpu_times().user + child.cpu_times().system for child in me.children(recursive=True))
    result["peak_memory_mb"] = round(me.memory_info().peak_wset / 2**20)
    # check on the cap: CPU time used / time taken (tesseract's own CPU is not counted here, so this reads low)
    result["cores_used"] = round((me.cpu_times().user + me.cpu_times().system + cpu) / (time.perf_counter() - began), 3)
    print(json.dumps(result))


def session_cookie(secret: str, user_id: int) -> str:
    """A session cookie exactly as Starlette's SessionMiddleware signs one, for the made-up user."""
    import itsdangerous
    data = base64.b64encode(json.dumps({"user_id": user_id, "email": EMAIL, "name": "Measure"}).encode())
    return itsdangerous.TimestampSigner(secret).sign(data).decode()


def call(url: str, cookie: str, body: dict | None = None) -> float:
    headers = {"Cookie": f"forage_session={cookie}", "X-Forage": "1", "Content-Type": "application/json"}
    request = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), headers=headers)
    started = time.perf_counter()
    with urllib.request.urlopen(request, timeout=HEALTH_WAIT_SECONDS) as response:
        response.read()
    return round(time.perf_counter() - started, 2)


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


def peak_tree_mb(process) -> int:
    """Largest peak working set in the server's process tree (a venv's python.exe starts the real one)."""
    import psutil
    root = psutil.Process(process.pid)
    return round(max(p.memory_info().peak_wset for p in [root, *root.children(recursive=True)]) / 2**20)


def cores_used(process, seconds: float) -> float:
    """CPU time the server's process tree used, per second of wall time: about 0.1 when the cap works."""
    import psutil
    root = psutil.Process(process.pid)
    used = sum(p.cpu_times().user + p.cpu_times().system for p in [root, *root.children(recursive=True)])
    return round(used / seconds, 3)


def measure_api(cpu: float | None, folder: Path) -> dict:
    sys.path.insert(0, str(ROOT / "src"))
    from sqlalchemy import create_engine

    from store import Store
    url = f"sqlite:///{(folder / 'forage.db').as_posix()}"
    store = Store(create_engine(url))
    store.create_tables()
    user_id = store.user_id_for(EMAIL, "Measure")
    store.engine.dispose()
    port, secret = free_port(), secrets.token_hex(32)
    env = {**os.environ, "DATABASE_URL": url, "GOOGLE_CLIENT_ID": "measure.apps.googleusercontent.com",
           "GOOGLE_CLIENT_SECRET": secrets.token_hex(16), "SESSION_SECRET": secret, "ALLOWED_EMAILS": EMAIL,
           "PUBLIC_ORIGIN": f"http://localhost:{port}", "PYTHONPATH": str(ROOT)}
    command = [sys.executable, __file__, "serve", "--port", str(port)] + (["--cpu", str(cpu)] if cpu else [])
    started = time.perf_counter()
    server = subprocess.Popen(command, cwd=ROOT, env=env)
    try:
        base = f"http://127.0.0.1:{port}"
        while True:
            try:
                urllib.request.urlopen(base + "/api/health", timeout=5).read()
                break
            except OSError:
                if server.poll() is not None or time.perf_counter() - started > HEALTH_WAIT_SECONDS:
                    raise SystemExit("The API did not start.") from None
                time.sleep(0.1)
        result = {"health_ready_s": round(time.perf_counter() - started, 1)}
        cookie = session_cookie(secret, user_id)
        result["first_me_s"] = call(base + "/api/me", cookie)
        result["add_purchase_s"] = call(base + "/api/purchases", cookie,
                                        {"date": "2026-12-15", "food": "Milk", "quantity": 1, "unit": "L"})
        result["list_purchases_s"] = call(base + "/api/purchases", cookie)
        result["api_peak_memory_mb"] = peak_tree_mb(server)
        result["api_cores_used"] = cores_used(server, time.perf_counter() - started)
        return result
    finally:
        server.terminate()
        try:
            server.wait(timeout=30)
        except subprocess.TimeoutExpired:
            server.kill()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("mode", nargs="?", default="measure", choices=["measure", "serve", "heavy", "bills", "bill"])
    parser.add_argument("--cpu", type=float, help="share of one core, e.g. 0.1 for Render free")
    parser.add_argument("--port", type=int)
    parser.add_argument("--runs", type=int, default=2, help="the first run pays for virus-scanning new files")
    parser.add_argument("--photo", type=Path, help="bill: the photo to read")
    parser.add_argument("--route", action="store_true", help="bills: read through POST /api/bills/read")
    args = parser.parse_args()
    if args.mode == "bill":
        return bill(args.photo, args.cpu, args.route)
    if args.mode == "bills":  # each photo in a fresh process, so each peak is its own
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            for photo in bill_photos(Path(folder)).values():
                command = [sys.executable, __file__, "bill", "--photo", str(photo)] + \
                    (["--cpu", str(args.cpu)] if args.cpu else []) + (["--route"] if args.route else [])
                print(subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip(),
                      flush=True)
        return None
    if args.cpu and args.mode != "measure":
        # Only the measured processes are capped: a cap on this parent too would nest the jobs, and Windows
        # then applies the inner rate as a share of the outer one (0.1 of 0.1 of a core).
        cap_cpu(args.cpu)  # before any heavy import, so the imports are timed at the capped speed
    if args.mode == "serve":
        return serve(args.port)
    if args.mode == "heavy":
        return heavy()
    for run in range(1, args.runs + 1):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            result = measure_api(args.cpu, Path(folder))
        command = [sys.executable, __file__, "heavy"] + (["--cpu", str(args.cpu)] if args.cpu else [])
        heavy_line = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=True).stdout
        result.update(json.loads(heavy_line.strip().splitlines()[-1]))
        print(f"run {run} (cpu {args.cpu or 'full'}): {json.dumps(result)}", flush=True)


if __name__ == "__main__":
    main()

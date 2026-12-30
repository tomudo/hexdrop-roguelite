"""
HEXDROP — REPRODUCIBLE COMFYUI ASSET GENERATOR & IMPORTER
---------------------------------------------------------
Drives Qwen Image Turbo 2.1 (static RGBA sprites/portraits/backdrop) and
MiniMax H3 (seamless boss idle animation) from the saved JSON graphs in `workflows/`.

Features:
- Resumable: skips assets already exported to `raw_comfy_exports/` unless `--force` is passed.
- Exterior-border flood-fill alpha cutout for Orbs & Relics (zero interior pinholes).
- Lanczos downscaling to web-ready WebP sizes (< 2 MB total atlas budget).
- Automatic VRAM flush (`/free`) before switching from Qwen 2.1 Turbo to MiniMax H3.
- Mandatory timestamped logging to `logs/import-progress.log` and `PROGRESS.md`.
"""

from __future__ import annotations
import argparse
import copy
import datetime as dt
import io
import json
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

COMFY_URL = "http://127.0.0.1:8188"
ROOT_DIR = Path(__file__).resolve().parent.parent
WORKFLOWS_DIR = ROOT_DIR / "workflows"
REFS_DIR = ROOT_DIR / "refs"
RAW_EXPORTS_DIR = ROOT_DIR / "raw_comfy_exports"
LOGS_DIR = ROOT_DIR / "logs"
IMPORT_LOG_PATH = LOGS_DIR / "import-progress.log"
PROGRESS_MD_PATH = ROOT_DIR / "PROGRESS.md"

for folder in (REFS_DIR, RAW_EXPORTS_DIR, LOGS_DIR):
    folder.mkdir(parents=True, exist_ok=True)


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")


def log_progress(message: str) -> None:
    line = f"[{utc_now()}] [ASSET_IMPORT] {message}\n"
    with IMPORT_LOG_PATH.open("a", encoding="utf-8") as fh:
        fh.write(line)
    print(line.strip(), flush=True)


def append_progress_md(title: str, bullets: list[str]) -> None:
    lines = ["", f"## [{utc_now()}] {title}"]
    lines.extend(f"- {b}" for b in bullets)
    lines.append("")
    with PROGRESS_MD_PATH.open("a", encoding="utf-8") as fh:
        fh.write("\n".join(lines))


def http_json(method: str, path: str, payload: dict | None = None) -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        f"{COMFY_URL}{path}",
        data=data,
        method=method,
        headers={"Content-Type": "application/json"} if data is not None else {},
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {err.code} on {path}: {detail}") from err


def free_comfy_if_idle(reason: str, wait_until_idle: bool = True, max_wait_sec: int = 7200) -> None:
    start_wait = time.time()
    last_log = 0.0
    while True:
        try:
            q = http_json("GET", "/queue")
            running = q.get("queue_running", [])
            pending = q.get("queue_pending", [])
            if not running and not pending:
                log_progress(f"Freeing ComfyUI VRAM ({reason})...")
                http_json("POST", "/free", {"unload_models": True, "free_memory": True})
                time.sleep(2.5)
                return
            if not wait_until_idle or (time.time() - start_wait) >= max_wait_sec:
                log_progress(
                    f"Skipping /free ({reason}): ComfyUI queue active (running={len(running)}, pending={len(pending)})"
                )
                return
            now = time.time()
            if now - last_log >= 30.0:
                log_progress(
                    f"Waiting for ComfyUI queue to drain ({reason}: running={len(running)}, pending={len(pending)})..."
                )
                last_log = now
        except Exception as exc:
            if not wait_until_idle or (time.time() - start_wait) >= max_wait_sec:
                log_progress(f"Non-fatal /free check skipped ({reason}): {exc}")
                return
        time.sleep(5.0)


def upload_image_to_comfy(local_path: Path, target_filename: str) -> str:
    boundary = "----HexDropComfyBoundary987654321"
    file_bytes = local_path.read_bytes()
    parts = [
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="image"; filename="{target_filename}"\r\n'
        f"Content-Type: image/png\r\n\r\n".encode("utf-8"),
        file_bytes,
        f"\r\n--{boundary}\r\n"
        f'Content-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n'
        f"--{boundary}--\r\n".encode("utf-8"),
    ]
    body = b"".join(parts)
    req = urllib.request.Request(
        f"{COMFY_URL}/upload/image",
        data=body,
        method="POST",
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        res = json.loads(resp.read().decode("utf-8"))
        return res.get("name", target_filename)


def enqueue_and_wait(api_graph: dict, label: str, timeout_sec: int = 900) -> dict:
    queued = http_json("POST", "/prompt", {"prompt": api_graph})
    prompt_id = queued["prompt_id"]
    log_progress(f"Queued '{label}' -> prompt_id={prompt_id}")
    start_ts = time.time()
    while time.time() - start_ts < timeout_sec:
        try:
            hist = http_json("GET", f"/history/{prompt_id}")
        except (TimeoutError, urllib.error.URLError) as poll_exc:
            log_progress(f"Transient poll stall on '{label}': {poll_exc}; retrying...")
            time.sleep(2.5)
            continue
        if prompt_id in hist:
            entry = hist[prompt_id]
            status_str = entry.get("status", {}).get("status_str", "")
            if status_str == "error":
                raise RuntimeError(f"ComfyUI error for {label}: {entry.get('status')}")
            if entry.get("outputs"):
                elapsed = time.time() - start_ts
                log_progress(f"Completed '{label}' in {elapsed:.1f}s")
                return entry["outputs"]
        time.sleep(2.0)
    raise TimeoutError(f"Timed out waiting for '{label}' ({prompt_id})")


def fetch_output_bytes(file_info: dict) -> bytes:
    query = urllib.parse.urlencode(
        {
            "filename": file_info["filename"],
            "subfolder": file_info.get("subfolder", ""),
            "type": file_info.get("type", "output"),
        }
    )
    with urllib.request.urlopen(f"{COMFY_URL}/view?{query}", timeout=30) as resp:
        return resp.read()


def find_first_media(outputs: dict, extensions: tuple[str, ...]) -> dict:
    for node_out in outputs.values():
        for key in ("images", "gifs", "videos"):
            for item in node_out.get(key, []):
                if item.get("filename", "").lower().endswith(extensions):
                    return item
    raise FileNotFoundError(f"No output matching {extensions} in {outputs}")


def exterior_border_cutout_rgba(img: Image.Image, white_threshold: int = 236) -> Image.Image:
    """
    Removes the flat white (#FFFFFF) background via exterior-border flood-fill ONLY.
    Interior bright specular highlights inside blades/orbs/gems remain 100% opaque.
    """
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.uint8)
    h, w, _ = arr.shape

    # Candidate background mask: near-white low-saturation pixels
    r = arr[:, :, 0].astype(np.int16)
    g = arr[:, :, 1].astype(np.int16)
    b = arr[:, :, 2].astype(np.int16)
    max_c = np.maximum(np.maximum(r, g), b)
    min_c = np.minimum(np.minimum(r, g), b)
    is_bg_candidate = (min_c >= white_threshold) & ((max_c - min_c) <= 26)

    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    # Seed flood-fill strictly along the 4 exterior edges
    for x in range(w):
        for y in (0, h - 1):
            if is_bg_candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if is_bg_candidate[y, x] and not visited[y, x]:
                visited[y, x] = True
                q.append((y, x))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg_candidate[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(visited, 0, 255).astype(np.uint8)
    alpha_img = Image.fromarray(alpha, mode="L").filter(ImageFilter.BoxBlur(0.6))
    # Keep solid interior crisp while softening 1px silhouette fringe
    alpha_arr = np.array(alpha_img, dtype=np.uint8)
    alpha_arr = np.where(visited, 0, np.clip(alpha_arr.astype(np.int16) * 2, 0, 255)).astype(np.uint8)
    arr[:, :, 3] = alpha_arr
    return Image.fromarray(arr, mode="RGBA")


def load_workflow_file(filename: str) -> tuple[dict, dict]:
    raw = json.loads((WORKFLOWS_DIR / filename).read_text(encoding="utf-8"))
    meta = raw.pop("_meta_reproducibility")
    return meta, raw


def ensure_style_reference(force: bool = False) -> None:
    local_ref = REFS_DIR / "style_ref_alchemy_v1.png"
    if not local_ref.exists() or force:
        # Check recent ComfyUI history first in case it just finished
        hist = http_json("GET", "/history?max_items=5")
        reused_bytes: bytes | None = None
        for entry in hist.values():
            outs = entry.get("outputs", {})
            for node_out in outs.values():
                for im in node_out.get("images", []):
                    if "style_ref_alchemy_v1" in im.get("filename", ""):
                        reused_bytes = fetch_output_bytes(im)
                        break
        if reused_bytes is None:
            meta, graph = load_workflow_file("style_ref_qwen21.json")
            item = meta["batch_catalog"][0]
            graph["8"]["inputs"]["seed"] = item["seed"]
            outputs = enqueue_and_wait(graph, "style_ref_alchemy_v1")
            media = find_first_media(outputs, (".png", ".webp"))
            reused_bytes = fetch_output_bytes(media)
        local_ref.write_bytes(reused_bytes)
        log_progress(f"Saved master style reference -> {local_ref.relative_to(ROOT_DIR)}")

    uploaded_name = upload_image_to_comfy(local_ref, "style_ref_alchemy_v1.png")
    log_progress(f"Staged style reference in ComfyUI input/ as '{uploaded_name}'")


def run_qwen_batch(
    workflow_filename: str,
    target_size: tuple[int, int],
    cutout_alpha: bool,
    only_ids: set[str] | None,
    force: bool,
) -> int:
    meta, base_graph = load_workflow_file(workflow_filename)
    generated_count = 0

    for item in meta["batch_catalog"]:
        asset_id = item["asset_id"]
        if only_ids and asset_id not in only_ids:
            continue

        dest_webp = RAW_EXPORTS_DIR / f"{asset_id}.webp"
        if dest_webp.exists() and not force:
            log_progress(f"Skipping '{asset_id}' (already exists at {dest_webp.name})")
            continue

        graph = copy.deepcopy(base_graph)
        graph["6"]["inputs"]["prompt"] = item["prompt"]
        graph["6"]["inputs"]["negative_prompt"] = meta["negative_prompt"]
        graph["8"]["inputs"]["seed"] = int(item["seed"])
        graph["10"]["inputs"]["filename_prefix"] = f"hexdrop/{asset_id}"

        outputs = enqueue_and_wait(graph, f"{workflow_filename}:{asset_id}")
        media = find_first_media(outputs, (".png", ".webp"))
        img_bytes = fetch_output_bytes(media)
        pil_img = Image.open(io.BytesIO(img_bytes))

        # Save clean 512x512 PNG start/end frame for Boss Malvora animation
        if asset_id == "arch_witch_malvora":
            boss_png = RAW_EXPORTS_DIR / "arch_witch_malvora_ref.png"
            pil_img.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS).save(boss_png, format="PNG")
            log_progress(f"Saved MiniMax H3 keyframe -> {boss_png.name}")

        if cutout_alpha:
            processed = exterior_border_cutout_rgba(pil_img)
        else:
            processed = pil_img.convert("RGB")

        resized = processed.resize(target_size, Image.Resampling.LANCZOS)
        resized.save(dest_webp, format="WEBP", quality=85, method=6)
        generated_count += 1
        w_px, h_px = target_size
        log_progress(
            f"Exported '{asset_id}.webp' ({w_px}x{h_px}, cutout={cutout_alpha}, {dest_webp.stat().st_size // 1024} KB)"
        )

    return generated_count


def run_minimax_boss_animation(force: bool = False) -> bool:
    dest_webm = RAW_EXPORTS_DIR / "arch_witch_malvora_anim.webm"
    dest_sheet = RAW_EXPORTS_DIR / "arch_witch_malvora_sheet.webp"
    boss_ref_png = RAW_EXPORTS_DIR / "arch_witch_malvora_ref.png"

    if dest_webm.exists() and dest_sheet.exists() and not force:
        log_progress("Skipping MiniMax H3 boss animation (already exported)")
        return False

    if not boss_ref_png.exists():
        # Build from arch_witch_malvora.webp if needed
        boss_webp = RAW_EXPORTS_DIR / "arch_witch_malvora.webp"
        if not boss_webp.exists():
            raise FileNotFoundError("arch_witch_malvora portrait must be generated before MiniMax H3 animation!")
        Image.open(boss_webp).convert("RGB").resize((512, 512), Image.Resampling.LANCZOS).save(boss_ref_png, format="PNG")

    free_comfy_if_idle("before MiniMax H3 boss animation")

    uploaded_boss = upload_image_to_comfy(boss_ref_png, "arch_witch_malvora.png")
    log_progress(f"Uploaded boss keyframe to ComfyUI input/ as '{uploaded_boss}'")

    meta, graph = load_workflow_file("boss_anim_minimax_h3.json")
    item = meta["batch_catalog"][0]
    graph["5"]["inputs"]["image"] = uploaded_boss
    graph["6"]["inputs"]["prompt"] = item["prompt"]
    graph["11"]["inputs"]["noise_seed"] = int(item["seed"])

    outputs = enqueue_and_wait(graph, "boss_anim_minimax_h3:arch_witch_malvora_anim", timeout_sec=3600)

    # Save .webm video
    webm_info = find_first_media(outputs, (".webm",))
    dest_webm.write_bytes(fetch_output_bytes(webm_info))
    log_progress(f"Exported MiniMax H3 video '{dest_webm.name}' ({dest_webm.stat().st_size // 1024} KB)")

    # Extract 16 evenly-spaced frames from Animated WebP into a 4x4 sprite sheet (1024x1024) for 60 FPS WebGL playback
    anim_webp_info = find_first_media(outputs, (".webp",))
    anim_bytes = fetch_output_bytes(anim_webp_info)
    anim_img = Image.open(io.BytesIO(anim_bytes))
    total_frames = getattr(anim_img, "n_frames", 1)

    cell = 256
    sheet = Image.new(" RGB".strip(), (cell * 4, cell * 4))
    for idx in range(16):
        frame_idx = min(total_frames - 1, round(idx * (total_frames - 1) / 15)) if total_frames > 1 else 0
        anim_img.seek(frame_idx)
        tile = anim_img.convert("RGB").resize((cell, cell), Image.Resampling.LANCZOS)
        gx, gy = (idx % 4) * cell, (idx // 4) * cell
        sheet.paste(tile, (gx, gy))

    sheet.save(dest_sheet, format="WEBP", quality=84, method=6)
    log_progress(
        f"Built 4x4 PixiJS animation sheet '{dest_sheet.name}' from {total_frames} MiniMax H3 frames ({dest_sheet.stat().st_size // 1024} KB)"
    )

    free_comfy_if_idle("after MiniMax H3 boss animation", wait_until_idle=False)
    return True


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate HexDrop assets via Qwen 2.1 Turbo & MiniMax H3")
    parser.add_argument("--stage", choices=["all", "style", "qwen", "minimax"], default="all")
    parser.add_argument("--only", type=str, default="", help="Comma-separated asset_ids to generate")
    parser.add_argument("--force", action="store_true", help="Regenerate even if output exists")
    args = parser.parse_args()

    only_ids = {x.strip() for x in args.only.split(",") if x.strip()} or None
    log_progress(f"Starting generate-assets.py (stage={args.stage}, only={only_ids}, force={args.force})")

    generated_qwen = 0
    generated_h3 = False

    if args.stage in ("all", "style", "qwen"):
        free_comfy_if_idle("before Qwen 2.1 batch")
        ensure_style_reference(force=(args.force and args.stage == "style"))

    if args.stage in ("all", "qwen"):
        generated_qwen += run_qwen_batch("cauldron_bg.json", (540, 960), False, only_ids, args.force)
        generated_qwen += run_qwen_batch("orb_icons.json", (256, 256), True, only_ids, args.force)
        generated_qwen += run_qwen_batch("relic_icons.json", (256, 256), True, only_ids, args.force)
        generated_qwen += run_qwen_batch("boss_portraits.json", (512, 512), False, only_ids, args.force)

    if args.stage in ("all", "minimax"):
        if not only_ids or "arch_witch_malvora_anim" in only_ids:
            generated_h3 = run_minimax_boss_animation(force=args.force)

    append_progress_md(
        "ComfyUI Batch Generation Run (Qwen Image Turbo 2.1 + MiniMax H3)",
        [
            f"**Stage Executed:** `{args.stage}`",
            f"**Qwen 2.1 Sprites Exported This Run:** {generated_qwen}",
            f"**MiniMax H3 Boss Animation Exported:** {'Yes' if generated_h3 else 'Cached/Skipped'}",
            "**Audit Log:** `logs/import-progress.log`",
        ],
    )

    # Pack & import into public/assets/manifest.json
    subprocess.run(["node", str(ROOT_DIR / "scripts" / "pack-assets.mjs")], cwd=str(ROOT_DIR), check=True)

    if generated_qwen > 0 or generated_h3:
        npm_exe = "npm.cmd" if sys.platform.startswith("win") else "npm"
        subprocess.run([npm_exe, "run", "build"], cwd=str(ROOT_DIR), check=True)
        log_progress("Rebuilt production dist/ bundle with updated ComfyUI assets.")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        log_progress(f"ERROR: {exc}")
        sys.exit(1)

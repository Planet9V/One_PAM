#!/usr/bin/env python3
"""
Batch generator for Eigenia Airlock multi-sector demo videos using Gemini Omni 1.2 Flash
(`gemini-omni-1.2-flash`) via the official `google-genai` Interactions API.

Generates 1080p, 16:9, 8-second continuous single-scene MP4 clips into
`web/public/demo-videos/`:
  - energy.mp4        (Electric Substation & Grid BESS Control Gallery)
  - water.mp4         (Water Treatment Clearwell & Membrane Filtration Hall)
  - manufacturing.mp4 (Automated Packaging & Robotics Production Floor)
  - transit.mp4       (Metro Rail Interlocking & Signaling Operations Gallery)

Prerequisites:
  pip install -U "google-genai>=2.30.1"
  export GEMINI_API_KEY="your-api-key"

Usage:
  python scripts/generate_sector_demo_videos.py
  python scripts/generate_sector_demo_videos.py --sectors energy water --force
  python scripts/generate_sector_demo_videos.py --dry-run
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
import json
import os
from pathlib import Path
import re
import sys
import urllib.parse

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)

MODEL_ID = "gemini-omni-1.2-flash"
DEFAULT_RESOLUTION = "1080p"
DEFAULT_ASPECT_RATIO = "16:9"
DEFAULT_DURATION_SECONDS = 8
MIN_DURATION_SECONDS = 3
MAX_DURATION_SECONDS = 15
VALID_RESOLUTIONS = ("360p", "720p", "1080p", "4k")

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT_DIR = REPO_ROOT / "web" / "public" / "demo-videos"


@dataclass(frozen=True)
class SectorClipSpec:
    sector_id: str
    filename: str
    title: str
    prompt: str


SECTOR_CLIPS: dict[str, SectorClipSpec] = {
    "energy": SectorClipSpec(
        sector_id="energy",
        filename="energy.mp4",
        title="Energy & Grid Substation",
        prompt=(
            "In a single continuous unbroken dolly tracking shot with no scene cuts, glide smoothly "
            "through a modern high-voltage electrical substation and battery storage operations gallery "
            "at blue hour. Floor-to-ceiling smoked glass looks out onto illuminated 138 kV transformers "
            "and switchyard busbars, while crisp dark-mode SCADA bus telemetry displays glow calmly on "
            "matte aluminum operator consoles inside. Architectural cool slate light balanced with subtle "
            "amber status LEDs. Realistic micro-detail, natural industrial atmosphere. Sound design: low "
            "steady transformer hum and subtle control-room airflow. No dialogue, no text overlays, no "
            "extra sound effects."
        ),
    ),
    "water": SectorClipSpec(
        sector_id="water",
        filename="water.mp4",
        title="Municipal Water Treatment Plant",
        prompt=(
            "In a single continuous unbroken Steadicam glide with no scene cuts, move slowly along the "
            "elevated stainless-steel inspection walkway of a clean municipal water treatment clearwell "
            "and membrane filtration hall. Crystal-clear water flows calmly through concrete basins "
            "under cool overhead architectural lighting and soft turquoise UV disinfection glow, with "
            "brushed steel PLC telemetry cabinets and steady green status indicators lining the gallery "
            "wall. Realistic water reflections and lived-in engineering precision. Sound design: gentle "
            "laminar water flow and quiet ventilation hum. No dialogue, no text overlays, no extra sound "
            "effects."
        ),
    ),
    "manufacturing": SectorClipSpec(
        sector_id="manufacturing",
        filename="manufacturing.mp4",
        title="Precision Manufacturing & Packaging",
        prompt=(
            "In a single continuous unbroken lateral tracking shot with no scene cuts, move smoothly "
            "past the safety-glass observation corridor of an automated precision manufacturing and "
            "packaging line. Synchronized articulated industrial robots place sealed modules onto a "
            "brushed stainless conveyor in fluid precision while amber and emerald stack lights glow "
            "steadily above HMI control pedestals. Clean overhead linear factory lighting on sealed "
            "concrete floors, crisp industrial cinematography. Sound design: soft rhythmic servo hum and "
            "smooth conveyor glide. No dialogue, no text overlays, no extra sound effects."
        ),
    ),
    "transit": SectorClipSpec(
        sector_id="transit",
        filename="transit.mp4",
        title="Metro Rail Interlocking & Transit",
        prompt=(
            "In a single continuous unbroken slow push-in shot with no scene cuts, advance smoothly "
            "inside a modern metropolitan rail interlocking and signaling operations gallery overlooking "
            "a subterranean station tunnel through panoramic acoustic glass. Wide dark-mode track route "
            "diagrams display glowing emerald turnout paths as a sleek electric commuter train glides "
            "quietly past the platform below in crisp cool architectural light. Sound design: distant "
            "muffled electric rail hum and quiet operations room ambiance. No dialogue, no text overlays, "
            "no extra sound effects."
        ),
    ),
}


def get_api_key() -> str | None:
    """Read GEMINI_API_KEY strictly from the environment without logging it."""
    val = os.environ.get("GEMINI_API_KEY", "").strip()
    return val or None


def strip_query_params(url: str) -> str:
    if not url:
        return ""
    parsed = urllib.parse.urlparse(url)
    return urllib.parse.urlunparse(parsed._replace(query=""))


def sanitize_error(err: object) -> str:
    """Redact API keys, tokens, and sensitive query strings from error messages."""
    err_str = str(err or "")
    key = get_api_key()
    if key and len(key) >= 8:
        err_str = err_str.replace(key, "[REDACTED_KEY]")
    err_str = re.sub(r"AIza[0-9A-Za-z_\-]{30,}", "[REDACTED_KEY]", err_str)
    err_str = re.sub(r"AQ\.[0-9A-Za-z_\-]{20,}", "[REDACTED_KEY]", err_str)
    err_str = re.sub(r"ya29\.[0-9A-Za-z_\-]+", "[REDACTED_TOKEN]", err_str)
    err_str = re.sub(
        r"Bearer\s+[A-Za-z0-9_\-\.]+",
        "Bearer [REDACTED_TOKEN]",
        err_str,
        flags=re.IGNORECASE,
    )
    err_str = re.sub(
        r"([?&](?:key|api_key|apiKey|access_token|auth|signature)=)[^&\s\"'<>()]+",
        r"\1[REDACTED]",
        err_str,
    )
    err_str = re.sub(r"\s+", " ", err_str).strip()
    return err_str[:497] + "..." if len(err_str) > 500 else err_str


def build_interaction_payload(
    spec: SectorClipSpec,
    *,
    model: str = MODEL_ID,
    aspect_ratio: str = DEFAULT_ASPECT_RATIO,
    resolution: str = DEFAULT_RESOLUTION,
    duration_seconds: int = DEFAULT_DURATION_SECONDS,
) -> dict[str, object]:
    if not (MIN_DURATION_SECONDS <= duration_seconds <= MAX_DURATION_SECONDS):
        raise ValueError(
            f"Duration must be between {MIN_DURATION_SECONDS} and {MAX_DURATION_SECONDS} seconds "
            f"(got {duration_seconds})."
        )
    if resolution not in VALID_RESOLUTIONS:
        raise ValueError(
            f"Resolution must be one of {', '.join(VALID_RESOLUTIONS)} (got {resolution})."
        )
    return {
        "model": model,
        "input": [{"type": "text", "text": spec.prompt}],
        "response_format": {
            "type": "video",
            "delivery": "uri",
            "aspect_ratio": aspect_ratio,
            "duration": f"{duration_seconds}s",
            "resolution": resolution,
        },
    }


def generate_sector_clip(
    spec: SectorClipSpec,
    output_dir: Path,
    *,
    model: str = MODEL_ID,
    aspect_ratio: str = DEFAULT_ASPECT_RATIO,
    resolution: str = DEFAULT_RESOLUTION,
    duration_seconds: int = DEFAULT_DURATION_SECONDS,
    timeout_seconds: int = 600,
    force: bool = False,
) -> dict[str, object]:
    """Generate and download a single sector MP4 clip via google-genai Interactions API."""
    output_path = output_dir / spec.filename
    if output_path.exists() and output_path.stat().st_size > 0 and not force:
        print(f"[SKIP] {spec.sector_id}: {output_path} already exists (use --force to regenerate).")
        return {"sector": spec.sector_id, "status": "SKIPPED", "output": str(output_path)}

    from google import genai
    from google.genai import errors, types

    payload = build_interaction_payload(
        spec,
        model=model,
        aspect_ratio=aspect_ratio,
        resolution=resolution,
        duration_seconds=duration_seconds,
    )

    print(
        f"[START] {spec.sector_id} ({spec.title}) -> {output_path.name} "
        f"[{model} | {resolution} | {aspect_ratio} | {duration_seconds}s]"
    )

    client = genai.Client(http_options=types.HttpOptions(timeout=int(timeout_seconds) * 1000))
    try:
        interaction = client.interactions.create(**payload)
    except errors.APIError as exc:
        raise RuntimeError(f"Gemini API error for {spec.sector_id}: {sanitize_error(exc)}") from None
    except Exception as exc:
        raise RuntimeError(f"Generation failed for {spec.sector_id}: {sanitize_error(exc)}") from None

    output_video = getattr(interaction, "output_video", None)
    video_uri = getattr(output_video, "uri", None) if output_video else None
    if not video_uri:
        raise RuntimeError(f"No output video URI returned by {model} for sector '{spec.sector_id}'.")

    print(
        f"[DOWNLOAD] {spec.sector_id}: interaction={getattr(interaction, 'id', 'n/a')} "
        f"uri={strip_query_params(video_uri)}"
    )
    try:
        video_bytes = client.files.download(file=video_uri)
    except Exception as exc:
        raise RuntimeError(f"Download failed for {spec.sector_id}: {sanitize_error(exc)}") from None

    output_dir.mkdir(parents=True, exist_ok=True)
    tmp_path = output_path.with_suffix(".mp4.tmp")
    tmp_path.write_bytes(video_bytes)
    tmp_path.replace(output_path)

    size_kb = output_path.stat().st_size / 1024.0
    print(f"[DONE] {spec.sector_id}: saved {output_path} ({size_kb:.1f} KB)")
    return {
        "sector": spec.sector_id,
        "status": "SUCCESS",
        "output": str(output_path),
        "bytes": output_path.stat().st_size,
        "interaction_id": getattr(interaction, "id", None),
    }


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Batch-generate Eigenia Airlock multi-sector demo videos (1080p 16:9 8s) "
            "using Gemini Omni 1.2 Flash via google-genai Interactions API."
        )
    )
    parser.add_argument(
        "--sectors",
        nargs="+",
        choices=list(SECTOR_CLIPS.keys()),
        default=list(SECTOR_CLIPS.keys()),
        help="Subset of sectors to generate (default: all 4).",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help=f"Output directory for generated MP4 clips (default: {DEFAULT_OUTPUT_DIR}).",
    )
    parser.add_argument(
        "--model",
        default=MODEL_ID,
        help=f"Gemini Omni model ID (default: {MODEL_ID}).",
    )
    parser.add_argument(
        "--resolution",
        choices=VALID_RESOLUTIONS,
        default=DEFAULT_RESOLUTION,
        help=f"Output resolution (default: {DEFAULT_RESOLUTION}).",
    )
    parser.add_argument(
        "--aspect-ratio",
        choices=("16:9", "9:16"),
        default=DEFAULT_ASPECT_RATIO,
        help=f"Output aspect ratio (default: {DEFAULT_ASPECT_RATIO}).",
    )
    parser.add_argument(
        "--duration",
        type=int,
        default=DEFAULT_DURATION_SECONDS,
        help=f"Clip duration in seconds, 3-15 (default: {DEFAULT_DURATION_SECONDS}).",
    )
    parser.add_argument(
        "--concurrency",
        type=int,
        default=2,
        help="Maximum parallel Interactions API calls (default: 2).",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=600,
        help="Per-request HTTP timeout in seconds (default: 600).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Regenerate clips even if the target MP4 already exists.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate arguments and print planned Interactions API payloads without calling the API.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    selected_specs = [SECTOR_CLIPS[sector_id] for sector_id in args.sectors]

    if args.dry_run:
        plan = [
            {
                "sector": spec.sector_id,
                "output": str(args.output_dir / spec.filename),
                "payload": build_interaction_payload(
                    spec,
                    model=args.model,
                    aspect_ratio=args.aspect_ratio,
                    resolution=args.resolution,
                    duration_seconds=args.duration,
                ),
            }
            for spec in selected_specs
        ]
        print(json.dumps(plan, indent=2))
        return 0

    if not get_api_key():
        print(
            "Error: GEMINI_API_KEY environment variable is not set. "
            "Export GEMINI_API_KEY and re-run to generate clips into web/public/demo-videos/.",
            file=sys.stderr,
        )
        return 1

    try:
        import google.genai  # noqa: F401
    except ImportError:
        print(
            'Error: google-genai SDK is not installed. Run: pip install -U "google-genai>=2.30.1"',
            file=sys.stderr,
        )
        return 1

    args.output_dir.mkdir(parents=True, exist_ok=True)
    max_workers = max(1, min(args.concurrency, len(selected_specs)))
    results: list[dict[str, object]] = []

    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        future_map = {
            executor.submit(
                generate_sector_clip,
                spec,
                args.output_dir,
                model=args.model,
                aspect_ratio=args.aspect_ratio,
                resolution=args.resolution,
                duration_seconds=args.duration,
                timeout_seconds=args.timeout,
                force=args.force,
            ): spec
            for spec in selected_specs
        }
        for future in as_completed(future_map):
            spec = future_map[future]
            try:
                results.append(future.result())
            except Exception as exc:
                cleaned = sanitize_error(exc)
                print(f"[FAILED] {spec.sector_id}: {cleaned}", file=sys.stderr)
                results.append({"sector": spec.sector_id, "status": "FAILED", "error": cleaned})

    succeeded = sum(1 for r in results if r["status"] == "SUCCESS")
    skipped = sum(1 for r in results if r["status"] == "SKIPPED")
    failed = sum(1 for r in results if r["status"] == "FAILED")
    print(
        f"\nSummary: total={len(results)} success={succeeded} skipped={skipped} failed={failed}"
    )
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())

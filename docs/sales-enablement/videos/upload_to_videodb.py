#!/usr/bin/env python3
"""Upload Eigenia Airlock explainer videos and SRT subtitles to VideoDB.

Provides instant HLS streaming, spoken-word semantic indexing, and subtitle
burning/attachment when ``VIDEO_DB_API_KEY`` is configured and the ``videodb``
Python SDK is installed.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any, Callable, TypeVar

T = TypeVar("T")

VIDEOS_DIR = Path(__file__).resolve().parent
DEFAULT_TARGETS = [
    ("airlock-core-explainer", "Eigenia Airlock Core Explainer"),
    ("airlock-grid-explainer", "Eigenia Airlock Grid Explainer"),
    ("airlock-factory-explainer", "Eigenia Airlock Factory Explainer"),
    ("airlock-water-explainer", "Eigenia Airlock Water Explainer"),
]


def retry_call(fn: Callable[[], T], label: str, max_attempts: int = 3) -> T:
    """Execute a remote VideoDB API call with up to 3 retries and stderr logging.

    Args:
        fn: Zero-argument callable executing the remote operation.
        label: Human-readable label describing the operation for error logs.
        max_attempts: Maximum number of attempts before re-raising.

    Returns:
        The return value of ``fn`` on success.
    """
    last_err: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            return fn()
        except Exception as exc:  # noqa: BLE001
            last_err = exc
            print(
                f"[videodb] {label} failed (attempt {attempt}/{max_attempts}): {exc}",
                file=sys.stderr,
            )
            if attempt < max_attempts:
                time.sleep(min(2 * attempt, 5))
    assert last_err is not None
    raise last_err


def parse_srt_entries(srt_path: Path) -> list[dict[str, Any]]:
    """Parse an SRT subtitle file into normalized cue dictionaries.

    Args:
        srt_path: Path to the ``.srt`` file.

    Returns:
        List of dicts containing ``start``, ``end``, and ``text`` keys.
    """
    if not srt_path.exists():
        return []
    raw = srt_path.read_text(encoding="utf-8").strip()
    if not raw:
        return []
    blocks = [b.strip() for b in raw.split("\n\n") if b.strip()]
    entries: list[dict[str, Any]] = []
    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if len(lines) < 3 or "-->" not in lines[1]:
            continue
        start_s, end_s = [part.strip() for part in lines[1].split("-->", 1)]
        entries.append(
            {
                "start": start_s,
                "end": end_s,
                "text": " ".join(lines[2:]),
            }
        )
    return entries


def upload_and_publish_video(
    conn: Any,
    coll: Any,
    mp4_path: Path,
    srt_path: Path,
    title: str,
) -> dict[str, str]:
    """Upload one explainer MP4, index spoken words, attach subtitles, and stream.

    Args:
        conn: Connected VideoDB client returned by ``videodb.connect()``.
        coll: Target VideoDB collection object.
        mp4_path: Local path to the rendered 1920x1080 MP4 video.
        srt_path: Local path to the matching ``.srt`` subtitle track.
        title: Human-readable title for the VideoDB asset.

    Returns:
        Dictionary with ``id``, ``title``, ``stream_url``, and ``subtitle_file``.
    """
    if not mp4_path.exists():
        raise FileNotFoundError(f"Missing MP4 asset: {mp4_path}")

    video = retry_call(
        lambda: coll.upload(file_path=str(mp4_path), name=title),
        label=f"upload({mp4_path.name})",
    )

    retry_call(
        lambda: video.index_spoken_words(),
        label=f"index_spoken_words({mp4_path.name})",
    )

    if srt_path.exists():
        try:
            retry_call(
                lambda: video.add_subtitle(file_path=str(srt_path)),
                label=f"add_subtitle({srt_path.name})",
            )
        except TypeError:
            # Support VideoDB SDK variants accepting SubtitleStyle / text payloads
            entries = parse_srt_entries(srt_path)
            retry_call(
                lambda: video.add_subtitle(entries),
                label=f"add_subtitle_entries({srt_path.name})",
            )

    stream_url = retry_call(
        lambda: video.generate_stream(),
        label=f"generate_stream({mp4_path.name})",
    )

    return {
        "id": str(getattr(video, "id", "")),
        "title": title,
        "mp4": str(mp4_path),
        "subtitle_file": str(srt_path),
        "stream_url": str(stream_url),
    }


def upload_all(videos_dir: Path, collection_name: str, dry_run: bool = False) -> list[dict[str, str]]:
    """Connect to VideoDB and publish all Eigenia Airlock explainer videos.

    Args:
        videos_dir: Directory containing the ``.mp4`` and ``.srt`` files.
        collection_name: Target VideoDB collection name.
        dry_run: When True, validate local assets without calling VideoDB.

    Returns:
        List of published video metadata dicts.
    """
    if dry_run:
        summary: list[dict[str, str]] = []
        for stem, title in DEFAULT_TARGETS:
            mp4 = videos_dir / f"{stem}.mp4"
            srt = videos_dir / f"{stem}.srt"
            summary.append(
                {
                    "title": title,
                    "mp4": str(mp4),
                    "mp4_exists": str(mp4.exists()),
                    "srt": str(srt),
                    "srt_exists": str(srt.exists()),
                }
            )
        return summary

    api_key = os.environ.get("VIDEO_DB_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError(
            "VIDEO_DB_API_KEY environment variable is not set. "
            "Export VIDEO_DB_API_KEY before running upload_to_videodb.py."
        )

    try:
        import videodb  # type: ignore[import-not-found]
    except ImportError as exc:
        raise RuntimeError(
            "videodb Python package is not installed. Run `pip install videodb` first."
        ) from exc

    conn = retry_call(
        lambda: videodb.connect(api_key=api_key),
        label="videodb.connect()",
    )
    coll = retry_call(
        lambda: conn.get_collection() if not collection_name else conn.create_collection(
            name=collection_name,
            description="Eigenia Airlock OT/IT PAM Sales Enablement Explainers",
        ),
        label=f"get_or_create_collection({collection_name})",
    )

    results: list[dict[str, str]] = []
    for stem, title in DEFAULT_TARGETS:
        mp4 = videos_dir / f"{stem}.mp4"
        srt = videos_dir / f"{stem}.srt"
        results.append(upload_and_publish_video(conn, coll, mp4, srt, title))
    return results


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for uploading explainer videos to VideoDB.

    Args:
        argv: Optional list of CLI arguments.

    Returns:
        Process exit code (0 on success, 1 on failure).
    """
    parser = argparse.ArgumentParser(description="Publish Airlock explainer videos to VideoDB.")
    parser.add_argument("--videos-dir", type=Path, default=VIDEOS_DIR)
    parser.add_argument("--collection", default="eigenia-airlock-explainers")
    parser.add_argument("--dry-run", action="store_true", help="Validate local assets only.")
    args = parser.parse_args(argv)

    try:
        published = upload_all(args.videos_dir, args.collection, dry_run=args.dry_run)
        print(json.dumps(published, indent=2))
        return 0
    except Exception as exc:  # noqa: BLE001
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

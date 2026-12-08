"""Build and verify signed air-gapped release bundles with SBOM & SLSA v1.0 provenance."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess  # nosec B404
import sys
import tarfile
from datetime import UTC, datetime
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)

EXCLUDED_REL_NAMES = {"SHA256SUMS", "SHA256SUMS.sig", "signing-key.pub.pem"}


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def _copy_if_exists(src: Path, dst: Path) -> None:
    if not src.exists():
        return
    if src.is_dir():
        shutil.copytree(src, dst, dirs_exist_ok=True)
    else:
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)


def _generate_provenance(
    *,
    version: str,
    git_sha: str,
    subjects: list[dict[str, object]],
) -> dict[str, object]:
    return {
        "_type": "https://in-toto.io/Statement/v1",
        "subject": subjects,
        "predicateType": "https://slsa.dev/provenance/v1",
        "predicate": {
            "buildDefinition": {
                "buildType": "https://eigenia.ai/airlock/airgap-bundle/v1",
                "externalParameters": {
                    "version": version,
                    "repository": "https://github.com/Planet9V/One_PAM",
                    "commit": git_sha,
                },
            },
            "runDetails": {
                "builder": {"id": "https://github.com/Planet9V/One_PAM/actions"},
                "metadata": {
                    "finishedOn": datetime.now(UTC).isoformat(),
                    "reproducible": True,
                },
            },
        },
    }


def _git_commit_sha(repo_root: Path) -> str:
    git_exe = shutil.which("git")
    if git_exe is None:
        return "unknown"
    try:
        out = subprocess.check_output(  # nosec B603
            [git_exe, "-C", str(repo_root), "rev-parse", "HEAD"],
            text=True,
            stderr=subprocess.DEVNULL,
        )
        return out.strip()
    except Exception:  # noqa: BLE001
        return "unknown"


def build_bundle(
    *,
    repo_root: Path,
    output_dir: Path,
    version: str,
    private_key_pem: Path | None = None,
) -> dict[str, str]:
    """Assemble an offline Airlock release bundle, generate SBOM + SLSA + SHA256SUMS, and sign."""
    if output_dir.exists():
        shutil.rmtree(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    _copy_if_exists(repo_root / "deploy" / "helm" / "airlock", output_dir / "helm" / "airlock")
    for compose_file in (
        "docker/docker-compose.yml",
        "docker/docker-compose.prod.yml",
        "docker/docker-compose.ha.yml",
        "docker/docker-compose.edge.yml",
        "docker/.env.example",
        "docker/Caddyfile",
    ):
        _copy_if_exists(repo_root / compose_file, output_dir / compose_file)

    sbom_path = output_dir / "sbom-cyclonedx-1.6.json"
    sbom_script = repo_root / "scripts" / "generate_sbom_and_check_licenses.py"
    if sbom_script.exists():
        subprocess.run(  # nosec B603
            [
                sys.executable,
                str(sbom_script),
                "--repo-root",
                str(repo_root),
                "--output",
                str(sbom_path),
                "--check",
            ],
            check=True,
        )

    subjects: list[dict[str, object]] = []
    for f in sorted(output_dir.rglob("*")):
        if f.is_file():
            rel = f.relative_to(output_dir).as_posix()
            subjects.append({"name": rel, "digest": {"sha256": _sha256_file(f)}})

    provenance = _generate_provenance(
        version=version,
        git_sha=_git_commit_sha(repo_root),
        subjects=subjects,
    )
    (output_dir / "provenance.slsa.json").write_text(
        json.dumps(provenance, indent=2) + "\n",
        encoding="utf-8",
    )

    lines: list[str] = []
    for f in sorted(output_dir.rglob("*")):
        if not f.is_file():
            continue
        rel = f.relative_to(output_dir).as_posix()
        if rel in EXCLUDED_REL_NAMES:
            continue
        lines.append(f"{_sha256_file(f)}  {rel}")
    manifest_bytes = ("\n".join(lines) + "\n").encode("utf-8")
    (output_dir / "SHA256SUMS").write_bytes(manifest_bytes)

    if private_key_pem is not None and private_key_pem.exists():
        priv_raw = serialization.load_pem_private_key(
            private_key_pem.read_bytes(),
            password=None,
        )
        assert isinstance(priv_raw, Ed25519PrivateKey)
        priv_key = priv_raw
    else:
        priv_key = Ed25519PrivateKey.generate()

    signature = priv_key.sign(manifest_bytes)
    pub_pem = priv_key.public_key().public_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    (output_dir / "SHA256SUMS.sig").write_bytes(signature)
    (output_dir / "signing-key.pub.pem").write_bytes(pub_pem)

    archive_path = output_dir.parent / f"airlock-airgap-v{version}.tar.gz"
    with tarfile.open(archive_path, "w:gz") as tar:
        tar.add(output_dir, arcname=f"airlock-airgap-v{version}")

    return {
        "bundle_dir": str(output_dir),
        "archive": str(archive_path),
        "manifest": str(output_dir / "SHA256SUMS"),
        "signature": str(output_dir / "SHA256SUMS.sig"),
        "public_key": str(output_dir / "signing-key.pub.pem"),
        "provenance": str(output_dir / "provenance.slsa.json"),
    }


def verify_bundle(bundle_dir: Path) -> bool:
    """Verify Ed25519 signature and all SHA-256 digests in an offline Airlock bundle."""
    manifest_path = bundle_dir / "SHA256SUMS"
    sig_path = bundle_dir / "SHA256SUMS.sig"
    pub_path = bundle_dir / "signing-key.pub.pem"
    if not manifest_path.exists() or not sig_path.exists() or not pub_path.exists():
        raise FileNotFoundError("Missing SHA256SUMS, SHA256SUMS.sig, or signing-key.pub.pem")

    manifest_bytes = manifest_path.read_bytes()
    pub_raw = serialization.load_pem_public_key(pub_path.read_bytes())
    if not isinstance(pub_raw, Ed25519PublicKey):
        raise ValueError("Expected Ed25519 public key")

    try:
        pub_raw.verify(sig_path.read_bytes(), manifest_bytes)
    except InvalidSignature as exc:
        raise ValueError("Ed25519 bundle signature verification failed") from exc

    for raw_line in manifest_bytes.decode("utf-8").splitlines():
        line = raw_line.strip()
        if not line:
            continue
        expected_hash, rel_path = line.split("  ", 1)
        target = bundle_dir / rel_path
        if not target.exists():
            raise FileNotFoundError(f"Missing bundle payload file: {rel_path}")
        actual_hash = _sha256_file(target)
        if actual_hash != expected_hash:
            raise ValueError(f"SHA-256 mismatch for {rel_path}: {actual_hash} != {expected_hash}")
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Build & verify signed Airlock airgap bundles.")
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--output-dir", type=Path, default=Path("/tmp/airlock-airgap-bundle"))
    parser.add_argument("--version", default="2.4.0")
    parser.add_argument("--private-key", type=Path, default=None)
    parser.add_argument("--verify", type=Path, default=None)
    args = parser.parse_args()

    if args.verify is not None:
        verify_bundle(args.verify)
        os.write(1, f"[airgap] Verified bundle signature & checksums: {args.verify}\n".encode())
        return 0

    meta = build_bundle(
        repo_root=args.repo_root.resolve(),
        output_dir=args.output_dir.resolve(),
        version=args.version,
        private_key_pem=args.private_key,
    )
    verify_bundle(Path(meta["bundle_dir"]))
    os.write(1, (json.dumps(meta, indent=2) + "\n").encode())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

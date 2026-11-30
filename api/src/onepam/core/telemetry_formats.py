"""Standardized SIEM formatters (OCSF v1.3, RFC 5424, CEF, LEEF) & CDT Merkle provenance."""

from __future__ import annotations

import base64
import hashlib
import json
import uuid
from datetime import UTC, datetime
from typing import Any

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

CDT_SCHEMA_VERSION = "eigenia.cdt.provenance.v1"


def _severity_info(action: str, detail: str = "") -> tuple[int, int, str]:
    """Map an Airlock action/detail into (ocsf_severity_id, syslog_sev, cef_sev)."""
    text = f"{action} {detail}".upper()
    if any(k in text for k in ("AUTO_KILL", "TERMINAT", "DENIED", "BLOCK", "REVOKE")):
        return (4, 3, "8")
    if any(k in text for k in ("WARN", "FREEZE", "COUNTDOWN", "FAIL", "ROTATE")):
        return (3, 4, "6")
    return (1, 6, "3")


def _escape_cef(value: str) -> str:
    return value.replace("\\", "\\\\").replace("|", "\\|").replace("=", "\\=").replace("\n", " ")


def format_ocsf(event: dict[str, Any]) -> dict[str, Any]:
    """Normalize an Airlock audit event into Open Cybersecurity Schema Framework (OCSF v1.3)."""
    action = str(event.get("action", "audit.event"))
    actor = str(event.get("actor", "system"))
    target = str(event.get("target", ""))
    detail = str(event.get("detail", ""))
    timestamp = str(event.get("timestamp", datetime.now(UTC).isoformat()))
    sev_id, _, _ = _severity_info(action, detail)

    is_auth = any(k in action.upper() for k in ("LOGIN", "AUTH", "MFA", "TOTP", "JIT", "TOKEN"))
    category_uid = 3 if is_auth else 6
    class_uid = 3002 if is_auth else 6003
    activity_id = 1 if "LOGIN" in action.upper() else 99

    return {
        "version": "1.3.0",
        "category_uid": category_uid,
        "class_uid": class_uid,
        "activity_id": activity_id,
        "activity_name": action,
        "severity_id": sev_id,
        "time": timestamp,
        "status": "Failure" if sev_id >= 4 else "Success",
        "message": detail or f"{action} on {target}".strip(),
        "actor": {"user": {"name": actor}},
        "resources": [{"name": target, "type": "asset"}] if target else [],
        "metadata": {
            "version": "1.3.0",
            "product": {
                "name": "Eigenia Airlock",
                "vendor_name": "Eigenia",
                "version": "1.2.0",
            },
        },
        "unmapped": {
            "seq": event.get("seq"),
            "event_hash": event.get("event_hash"),
            "prev_hash": event.get("prev_hash"),
            "source_ip": event.get("source_ip"),
            "detail": detail,
        },
    }


def format_rfc5424(
    event: dict[str, Any],
    *,
    facility: int = 10,
    app_name: str = "eigenia-airlock",
    hostname: str = "airlock-core",
) -> str:
    """Format an Airlock audit event as an RFC 5424 Syslog message with structured data."""
    action = str(event.get("action", "AUDIT"))
    actor = str(event.get("actor", "system"))
    target = str(event.get("target", "-"))
    detail = str(event.get("detail", ""))
    timestamp = str(event.get("timestamp", datetime.now(UTC).isoformat()))
    seq = event.get("seq", 0)
    event_hash = str(event.get("event_hash", ""))[:16]
    _, syslog_sev, _ = _severity_info(action, detail)
    pri = (facility * 8) + syslog_sev

    def _sd_val(v: str) -> str:
        return v.replace("\\", "\\\\").replace('"', '\\"').replace("]", "\\]")

    sd = (
        f'[airlock@59820 seq="{seq}" actor="{_sd_val(actor)}" '
        f'target="{_sd_val(target)}" action="{_sd_val(action)}" hash="{_sd_val(event_hash)}"]'
    )
    msg = detail or f"actor={actor} action={action} target={target}"
    return f"<{pri}>1 {timestamp} {hostname} {app_name} - {action} {sd} {msg}"


def format_cef(event: dict[str, Any]) -> str:
    """Format an Airlock audit event in ArcSight Common Event Format (CEF:0)."""
    action = str(event.get("action", "AUDIT"))
    actor = str(event.get("actor", "system"))
    target = str(event.get("target", ""))
    detail = str(event.get("detail", ""))
    timestamp = str(event.get("timestamp", datetime.now(UTC).isoformat()))
    _, _, cef_sev = _severity_info(action, detail)
    ext = (
        f"suser={_escape_cef(actor)} dhost={_escape_cef(target)} "
        f"rt={_escape_cef(timestamp)} msg={_escape_cef(detail or action)} "
        f"cs1Label=EventHash cs1={_escape_cef(str(event.get('event_hash', '')))}"
    )
    escaped_action = _escape_cef(action)
    return f"CEF:0|Eigenia|Airlock|1.2.0|{escaped_action}|{escaped_action}|{cef_sev}|{ext}"


def format_leef(event: dict[str, Any]) -> str:
    """Format an Airlock audit event in IBM QRadar LEEF v2.0 caret-delimited format."""
    action = str(event.get("action", "AUDIT"))
    actor = str(event.get("actor", "system"))
    target = str(event.get("target", ""))
    detail = str(event.get("detail", ""))
    timestamp = str(event.get("timestamp", datetime.now(UTC).isoformat()))
    sev_id, _, _ = _severity_info(action, detail)
    attrs = [
        f"usrName={actor}",
        f"dst={target}",
        f"devTime={timestamp}",
        f"sev={sev_id}",
        f"msg={detail or action}",
    ]
    return f"LEEF:2.0|Eigenia|Airlock|1.2.0|{action}|^|{'^'.join(attrs)}"


def _canonical_event_bytes(event: dict[str, Any]) -> bytes:
    return json.dumps(event, sort_keys=True, separators=(",", ":")).encode("utf-8")


def compute_merkle_root(leaves: list[bytes]) -> bytes:
    """Compute a domain-separated SHA-256 binary Merkle tree root over leaf payloads."""
    if not leaves:
        return hashlib.sha256(b"").digest()
    layer = [hashlib.sha256(b"\x00" + leaf).digest() for leaf in leaves]
    while len(layer) > 1:
        if len(layer) % 2 == 1:
            layer.append(layer[-1])
        next_layer: list[bytes] = []
        for idx in range(0, len(layer), 2):
            next_layer.append(hashlib.sha256(b"\x01" + layer[idx] + layer[idx + 1]).digest())
        layer = next_layer
    return layer[0]


def derive_cdt_keypair(
    master_key: str,
    override_private_pem: str = "",
) -> tuple[Ed25519PrivateKey, str]:
    """Load an explicit Ed25519 private PEM or deterministically derive one via HKDF-SHA256."""
    pem_text = override_private_pem.strip()
    if pem_text:
        loaded = serialization.load_pem_private_key(pem_text.encode("utf-8"), password=None)
        if not isinstance(loaded, Ed25519PrivateKey):
            raise TypeError("cdt_signing_key_pem must contain an Ed25519 private key.")
        private_key = loaded
    else:
        seed = HKDF(
            algorithm=hashes.SHA256(),
            length=32,
            salt=b"eigenia-airlock-cdt-v1",
            info=b"cdt-provenance-ed25519",
        ).derive(master_key.encode("utf-8"))
        private_key = Ed25519PrivateKey.from_private_bytes(seed)

    public_pem = (
        private_key.public_key()
        .public_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PublicFormat.SubjectPublicKeyInfo,
        )
        .decode("utf-8")
    )
    return private_key, public_pem


def _cdt_signing_message(batch: dict[str, Any]) -> bytes:
    return (
        f"{batch['schema']}|{batch['batch_id']}|{batch['source_id']}|"
        f"{batch['created_at']}|{batch['event_count']}|{batch['merkle_root']}|"
        f"{batch['prev_chain_head']}|{batch['chain_head']}"
    ).encode()


def build_cdt_provenance_batch(
    events: list[dict[str, Any]],
    private_key: Ed25519PrivateKey,
    *,
    source_id: str = "eigenia-airlock",
    batch_id: str | None = None,
) -> dict[str, Any]:
    """Assemble and Ed25519-sign an `eigenia.cdt.provenance.v1` Merkle telemetry batch."""
    ocsf_events = [format_ocsf(ev) for ev in events]
    leaves = [_canonical_event_bytes(ev) for ev in ocsf_events]
    merkle_root = compute_merkle_root(leaves).hex()
    prev_chain_head = str(events[0].get("prev_hash", "")) if events else ""
    chain_head = str(events[-1].get("event_hash", "")) if events else ""
    batch: dict[str, Any] = {
        "schema": CDT_SCHEMA_VERSION,
        "batch_id": batch_id or str(uuid.uuid4()),
        "source_id": source_id,
        "created_at": datetime.now(UTC).isoformat(),
        "event_count": len(ocsf_events),
        "prev_chain_head": prev_chain_head,
        "chain_head": chain_head,
        "merkle_root": merkle_root,
        "signature_alg": "Ed25519",
        "events": ocsf_events,
    }
    signature = private_key.sign(_cdt_signing_message(batch))
    batch["signature_b64"] = base64.b64encode(signature).decode("ascii")
    return batch


def verify_cdt_provenance_batch(batch: dict[str, Any], public_key_pem: str) -> bool:
    """Verify both Merkle root integrity and Ed25519 signature of a CDT provenance batch."""
    if batch.get("schema") != CDT_SCHEMA_VERSION:
        return False
    events = batch.get("events")
    if not isinstance(events, list) or batch.get("event_count") != len(events):
        return False
    leaves = [_canonical_event_bytes(ev) for ev in events]
    expected_root = compute_merkle_root(leaves).hex()
    if expected_root != batch.get("merkle_root"):
        return False
    sig_b64 = batch.get("signature_b64")
    if not isinstance(sig_b64, str) or not sig_b64:
        return False
    try:
        public_key = serialization.load_pem_public_key(public_key_pem.encode("utf-8"))
        if not isinstance(public_key, Ed25519PublicKey):
            return False
        public_key.verify(base64.b64decode(sig_b64), _cdt_signing_message(batch))
    except (InvalidSignature, ValueError, TypeError):
        return False
    return True

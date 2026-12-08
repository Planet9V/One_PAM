"""Deterministic normalizers converting Claroty, Dragos, Nozomi, NetBox, ServiceNow, CSV & JSON."""

from __future__ import annotations

import csv
import io
import re
from typing import Any

from onepam.importers.models import ImportSourceKind, ImportSourcePreset, NormalizedAssetCandidate

IMPORT_SOURCE_PRESETS: tuple[ImportSourcePreset, ...] = (
    ImportSourcePreset(
        id="claroty",
        label="Claroty xDome / CTD (Read-Only)",
        mode="api_or_payload",
        default_endpoint_hint="https://claroty.ot.local/api/v1/assets",
        auth_header_hint="Authorization: Bearer <read_only_token>",
        notes=(
            "Maps Purdue levels, PLC/HMI asset types, protocols, and read_only for SIS PLCs."
        ),
    ),
    ImportSourcePreset(
        id="dragos",
        label="Dragos Platform (Read-Only)",
        mode="api_or_payload",
        default_endpoint_hint="https://dragos.ot.local/api/v1/assets",
        auth_header_hint="Authorization: Bearer <token>",
        notes="Imports ICS hosts, zones, OS metadata, and exposed OT ports.",
    ),
    ImportSourcePreset(
        id="nozomi",
        label="Nozomi Guardian / Vantage (Read-Only)",
        mode="api_or_payload",
        default_endpoint_hint="https://nozomi.ot.local/api/open/query/do?query=nodes",
        auth_header_hint="Authorization: Bearer <token>",
        notes="Imports discovered OT nodes, labels, risk scores, and plant zones.",
    ),
    ImportSourcePreset(
        id="netbox",
        label="NetBox DCIM / IPAM (Read-Only)",
        mode="api_or_payload",
        default_endpoint_hint="https://netbox.corp.local/api/dcim/devices/",
        auth_header_hint="Authorization: Token <netbox_token>",
        notes="Imports devices with primary_ip4 (auto-stripping CIDR), site slug, and platform.",
    ),
    ImportSourcePreset(
        id="servicenow",
        label="ServiceNow CMDB Table API (Read-Only)",
        mode="api_or_payload",
        default_endpoint_hint="https://instance.service-now.com/api/now/table/cmdb_ci",
        auth_header_hint="Authorization: Bearer <oauth_token>",
        notes="Imports CIs from ServiceNow cmdb_ci into hierarchical ltree zones.",
    ),
    ImportSourcePreset(
        id="csv",
        label="CSV Bulk Asset Spreadsheet",
        mode="file_or_payload",
        default_endpoint_hint="",
        auth_header_hint="N/A (upload/paste CSV)",
        notes=(
            "Columns: id,name,address,zone,platform,protocols,criticality,gateway,"
            "read_only,http_url"
        ),
    ),
    ImportSourcePreset(
        id="json",
        label="JSON Bulk Inventory Export",
        mode="file_or_payload",
        default_endpoint_hint="",
        auth_header_hint="N/A (upload/paste JSON)",
        notes="Standard list of assets or {\"assets\": [...]} JSON export.",
    ),
)


def _slugify(value: str, *, max_len: int = 40) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", (value or "").strip().lower()).strip("-")
    return (cleaned or "asset")[:max_len].strip("-") or "asset"


def _ltree_label(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9_]+", "_", (value or "").strip().lower()).strip("_")
    return cleaned or "ot_scada"


def _strip_cidr(addr: str) -> str:
    return addr.split("/", 1)[0].strip()


def _pick_gateway(protocols: list[str], default_gateway: str) -> str:
    joined = " ".join(protocols).lower()
    if "rdp" in joined or "vnc" in joined:
        return "guacd-rdp-gw"
    if "serial" in joined or "telnet" in joined:
        return "serial-console-gw"
    if "https" in joined or "web" in joined:
        return "airlock-https-proxy"
    return default_gateway or "native-ssh-gateway"


def _make_candidate(
    *,
    source: str,
    raw_id: str,
    name: str,
    address: str,
    zone: str,
    platform: str,
    protocols: list[str],
    criticality: int,
    read_only: bool = False,
    gateway: str = "",
    http_url: str = "",
    serial_host: str = "",
    serial_port: int = 0,
    node_label: str = "",
) -> NormalizedAssetCandidate:
    clean_zone = _slugify(zone, max_len=48) or "ot-scada"
    z_ltree = _ltree_label(clean_zone)
    node_id = f"node-{clean_zone}"
    node_name = node_label.strip() or f"{clean_zone.upper()} Zone"
    node_path = f"eigenia.{z_ltree}"
    clean_id = raw_id.strip() if raw_id.strip() else f"ast:{source}-{_slugify(name or address)}"
    if not clean_id.startswith("ast:"):
        clean_id = f"ast:{_slugify(clean_id, max_len=60)}"
    clean_protos = [str(p).strip() for p in protocols if str(p).strip()] or ["SSH/SFTP"]
    return NormalizedAssetCandidate(
        id=clean_id,
        name=name.strip() or address.strip(),
        address=address.strip(),
        zone=clean_zone,
        node_id=node_id,
        node_name=node_name,
        node_path=node_path,
        gateway=gateway.strip() or _pick_gateway(clean_protos, "native-ssh-gateway"),
        protocols=clean_protos,
        platform=platform.strip() or "OT-Device",
        criticality=max(0, min(100, int(criticality))),
        read_only=bool(read_only),
        http_url=http_url.strip(),
        serial_host=serial_host.strip(),
        serial_port=max(0, int(serial_port)),
    )


def _extract_rows(
    payload: dict[str, Any] | list[dict[str, Any]] | None,
    *keys: str,
) -> list[dict[str, Any]]:
    if payload is None:
        return []
    if isinstance(payload, list):
        return [item for item in payload if isinstance(item, dict)]
    for key in (*keys, "assets", "results", "result", "nodes", "items", "data"):
        val = payload.get(key)
        if isinstance(val, list):
            return [item for item in val if isinstance(item, dict)]
    return []


def normalize_claroty(
    payload: dict[str, Any] | list[dict[str, Any]] | None,
    *,
    default_zone: str = "ot-scada",
    default_gateway: str = "native-ssh-gateway",
) -> list[NormalizedAssetCandidate]:
    """Normalize Claroty xDome / CTD asset inventory payloads."""
    out: list[NormalizedAssetCandidate] = []
    for item in _extract_rows(payload, "assets"):
        ips = item.get("ip_list") or ([item["ip"]] if item.get("ip") else [])
        addr = str(ips[0]).strip() if ips else str(item.get("address") or "unassigned")
        asset_type = str(item.get("asset_type") or item.get("type") or "PLC")
        purdue = str(item.get("purdue_level") or "").strip()
        zone = str(item.get("site_name") or item.get("zone") or default_zone)
        protos = list(item.get("protocols") or [])
        if not protos:
            protos = (
                ["Modbus TCP", "HTTPS OT Proxy"]
                if "plc" in asset_type.lower()
                else ["RDP", "SSH"]
            )
        read_only = bool(
            item.get("read_only", False)
            or "safety" in asset_type.lower()
            or "sis" in asset_type.lower()
            or purdue in {"0", "1"}
        )
        crit = int(item.get("criticality", 95 if read_only else 80))
        out.append(
            _make_candidate(
                source="claroty",
                raw_id=str(item.get("id") or ""),
                name=str(item.get("name") or addr),
                address=addr,
                zone=zone,
                platform=f"{asset_type} (Claroty)" if asset_type else "Claroty OT",
                protocols=protos,
                criticality=crit,
                read_only=read_only,
                gateway=str(item.get("gateway") or default_gateway),
                http_url=str(item.get("http_url") or ""),
            )
        )
    return out


def normalize_dragos(
    payload: dict[str, Any] | list[dict[str, Any]] | None,
    *,
    default_zone: str = "ot-scada",
    default_gateway: str = "native-ssh-gateway",
) -> list[NormalizedAssetCandidate]:
    """Normalize Dragos Platform inventory exports."""
    out: list[NormalizedAssetCandidate] = []
    for item in _extract_rows(payload, "assets"):
        addrs = item.get("addresses") or ([item["ip"]] if item.get("ip") else [])
        first_addr = addrs[0] if addrs else item.get("address") or "unassigned"
        if isinstance(first_addr, dict):
            first_addr = first_addr.get("value") or first_addr.get("ip") or "unassigned"
        ports = item.get("ports") or []
        protos = [str(p) for p in (item.get("protocols") or [])]
        if not protos and ports:
            protos = [f"TCP/{p}" for p in ports[:4]]
        out.append(
            _make_candidate(
                source="dragos",
                raw_id=str(item.get("id") or ""),
                name=str(item.get("hostname") or item.get("name") or first_addr),
                address=str(first_addr),
                zone=str(item.get("zone") or default_zone),
                platform=str(item.get("os") or item.get("class") or "Dragos ICS"),
                protocols=protos or ["SSH/SFTP"],
                criticality=int(item.get("criticality", 85)),
                read_only=bool(item.get("read_only", False)),
                gateway=default_gateway,
            )
        )
    return out


def normalize_nozomi(
    payload: dict[str, Any] | list[dict[str, Any]] | None,
    *,
    default_zone: str = "ot-scada",
    default_gateway: str = "native-ssh-gateway",
) -> list[NormalizedAssetCandidate]:
    """Normalize Nozomi Guardian/Vantage node query payloads."""
    out: list[NormalizedAssetCandidate] = []
    for item in _extract_rows(payload, "nodes", "result"):
        addr = str(item.get("ip") or item.get("address") or "unassigned")
        name = str(item.get("label") or item.get("name") or addr)
        risk = float(item.get("risk", 7.5))
        crit = int(risk * 10) if risk <= 10.0 else int(risk)
        out.append(
            _make_candidate(
                source="nozomi",
                raw_id=str(item.get("id") or ""),
                name=name,
                address=addr,
                zone=str(item.get("zone") or default_zone),
                platform=str(item.get("os") or item.get("type") or "Nozomi OT"),
                protocols=list(item.get("protocols") or ["HTTPS OT Proxy"]),
                criticality=crit,
                read_only=bool(item.get("read_only", False)),
                gateway=default_gateway,
            )
        )
    return out


def normalize_netbox(
    payload: dict[str, Any] | list[dict[str, Any]] | None,
    *,
    default_zone: str = "eu-prod",
    default_gateway: str = "native-ssh-gateway",
) -> list[NormalizedAssetCandidate]:
    """Normalize NetBox DCIM device lists."""
    out: list[NormalizedAssetCandidate] = []
    for item in _extract_rows(payload, "results"):
        p_ip4 = item.get("primary_ip4")
        raw_ip = (
            p_ip4.get("address")
            if isinstance(p_ip4, dict)
            else str(item.get("primary_ip") or item.get("address") or "")
        )
        addr = _strip_cidr(str(raw_ip or "unassigned"))
        site = item.get("site")
        zone = (
            site.get("slug") or site.get("name")
            if isinstance(site, dict)
            else str(item.get("zone") or default_zone)
        )
        plat = item.get("platform")
        platform_str = (
            plat.get("name") if isinstance(plat, dict) else str(plat or "Network Device")
        )
        role = item.get("role") or item.get("device_role")
        role_str = role.get("slug") if isinstance(role, dict) else str(role or "")
        name = str(item.get("name") or addr)
        protos = ["SSH/SFTP"]
        if any(tok in role_str.lower() for tok in ("switch", "router", "firewall")):
            protos = ["SSH/SFTP", "HTTPS OT Proxy"]
        out.append(
            _make_candidate(
                source="netbox",
                raw_id=str(item.get("id") or ""),
                name=name,
                address=addr,
                zone=str(zone or default_zone),
                platform=str(platform_str),
                protocols=protos,
                criticality=int(item.get("criticality", 75)),
                gateway=default_gateway,
            )
        )
    return out


def normalize_servicenow(
    payload: dict[str, Any] | list[dict[str, Any]] | None,
    *,
    default_zone: str = "eu-prod",
    default_gateway: str = "native-ssh-gateway",
) -> list[NormalizedAssetCandidate]:
    """Normalize ServiceNow CMDB ``cmdb_ci`` query results."""
    out: list[NormalizedAssetCandidate] = []
    for item in _extract_rows(payload, "result"):
        addr = str(
            item.get("ip_address") or item.get("fqdn") or item.get("address") or "unassigned"
        )
        zone = str(item.get("u_ot_zone") or item.get("environment") or default_zone)
        cls = str(item.get("sys_class_name") or item.get("os") or "ServiceNow CI")
        out.append(
            _make_candidate(
                source="servicenow",
                raw_id=str(item.get("sys_id") or item.get("id") or ""),
                name=str(item.get("name") or addr),
                address=addr,
                zone=zone,
                platform=cls,
                protocols=["RDP", "SSH"] if "win" in cls.lower() else ["SSH/SFTP"],
                criticality=int(item.get("criticality", 70)),
                gateway=default_gateway,
            )
        )
    return out


def normalize_csv(
    csv_text: str,
    *,
    default_zone: str = "ot-scada",
    default_gateway: str = "native-ssh-gateway",
) -> list[NormalizedAssetCandidate]:
    """Parse bulk CSV spreadsheet text into normalized Airlock assets."""
    cleaned = csv_text.strip()
    if not cleaned:
        return []
    reader = csv.DictReader(io.StringIO(cleaned))
    out: list[NormalizedAssetCandidate] = []
    for row in reader:
        name = str(row.get("name") or "").strip()
        addr = str(row.get("address") or "").strip()
        if not name and not addr:
            continue
        protos_raw = str(row.get("protocols") or "SSH/SFTP")
        protos = [p.strip() for p in re.split(r"[;|,]", protos_raw) if p.strip()]
        ro_raw = str(row.get("read_only") or "false").strip().lower()
        read_only = ro_raw in {"true", "1", "yes"}
        crit_raw = str(row.get("criticality") or "80").strip()
        serial_port_raw = str(row.get("serial_port") or "0").strip()
        out.append(
            _make_candidate(
                source="csv",
                raw_id=str(row.get("id") or ""),
                name=name or addr,
                address=addr or name,
                zone=str(row.get("zone") or default_zone),
                platform=str(row.get("platform") or "OT-Asset"),
                protocols=protos,
                criticality=int(crit_raw) if crit_raw.isdigit() else 80,
                read_only=read_only,
                gateway=str(row.get("gateway") or default_gateway),
                http_url=str(row.get("http_url") or ""),
                serial_host=str(row.get("serial_host") or ""),
                serial_port=int(serial_port_raw) if serial_port_raw.isdigit() else 0,
            )
        )
    return out


def normalize_json(
    payload: dict[str, Any] | list[dict[str, Any]] | None,
    *,
    default_zone: str = "ot-scada",
    default_gateway: str = "native-ssh-gateway",
) -> list[NormalizedAssetCandidate]:
    """Normalize generic JSON asset export payloads."""
    out: list[NormalizedAssetCandidate] = []
    for item in _extract_rows(payload, "assets", "items"):
        name = str(item.get("name") or "").strip()
        addr = str(item.get("address") or "").strip()
        if not name and not addr:
            continue
        protos = item.get("protocols")
        if isinstance(protos, str):
            proto_list = [p.strip() for p in protos.split(",") if p.strip()]
        elif isinstance(protos, list):
            proto_list = [str(p).strip() for p in protos if str(p).strip()]
        else:
            proto_list = ["SSH/SFTP"]
        out.append(
            _make_candidate(
                source="json",
                raw_id=str(item.get("id") or ""),
                name=name or addr,
                address=addr or name,
                zone=str(item.get("zone") or default_zone),
                platform=str(item.get("platform") or "OT-Asset"),
                protocols=proto_list,
                criticality=int(item.get("criticality", 80)),
                read_only=bool(item.get("read_only", False)),
                gateway=str(item.get("gateway") or default_gateway),
                http_url=str(item.get("http_url") or ""),
                serial_host=str(item.get("serial_host") or ""),
                serial_port=int(item.get("serial_port", 0) or 0),
            )
        )
    return out


def normalize_import_payload(
    *,
    source: ImportSourceKind,
    payload: dict[str, Any] | list[dict[str, Any]] | None = None,
    csv_text: str = "",
    default_zone: str = "ot-scada",
    default_gateway: str = "native-ssh-gateway",
) -> list[NormalizedAssetCandidate]:
    """Dispatch normalization for any supported OT discovery or CMDB source."""
    if source == "claroty":
        return normalize_claroty(
            payload, default_zone=default_zone, default_gateway=default_gateway
        )
    if source == "dragos":
        return normalize_dragos(
            payload, default_zone=default_zone, default_gateway=default_gateway
        )
    if source == "nozomi":
        return normalize_nozomi(payload, default_zone=default_zone, default_gateway=default_gateway)
    if source == "netbox":
        return normalize_netbox(payload, default_zone=default_zone, default_gateway=default_gateway)
    if source == "servicenow":
        return normalize_servicenow(
            payload, default_zone=default_zone, default_gateway=default_gateway
        )
    if source == "csv":
        return normalize_csv(csv_text, default_zone=default_zone, default_gateway=default_gateway)
    return normalize_json(payload, default_zone=default_zone, default_gateway=default_gateway)

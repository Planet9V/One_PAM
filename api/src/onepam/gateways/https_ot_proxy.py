"""Audited HTTPS Reverse Proxy for OT Web Consoles (DERMS, RTAC, Ignition, VTScada)."""

from __future__ import annotations

import ipaddress
import socket
from dataclasses import dataclass
from typing import Any
from urllib.parse import unquote, urljoin, urlparse

import httpx

from onepam.assets.store import AssetOut, AssetStore
from onepam.core.logging import get_logger
from onepam.core.retry import async_retry

_logger = get_logger(__name__)

_HOP_BY_HOP_HEADERS = frozenset(
    {
        "connection",
        "keep-alive",
        "proxy-authenticate",
        "proxy-authorization",
        "te",
        "trailers",
        "transfer-encoding",
        "upgrade",
        "set-cookie",
        "host",
        "content-length",
    }
)
_MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


class HTTPSProxyBlockedError(Exception):
    """Raised when SSRF policy, missing registration, or SIS read-only guard blocks proxy."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


@dataclass(frozen=True)
class ProxyResult:
    """Sanitized upstream HTTP response envelope returned by `HTTPSOTPortalProxy`."""

    status_code: int
    content_type: str
    body: bytes
    headers: dict[str, str]
    target_url: str


def _check_ip_safety(
    ip: ipaddress.IPv4Address | ipaddress.IPv6Address,
    *,
    label: str,
    explicitly_allowed: bool,
) -> None:
    """Reject link-local, multicast, unspecified, and non-allowlisted loopback IPs."""
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
        raise HTTPSProxyBlockedError(
            403, f"Blocked link-local/metadata/multicast IP target '{label}'."
        )
    if ip.is_loopback and not explicitly_allowed:
        raise HTTPSProxyBlockedError(403, f"Loopback target '{label}' requires explicit allowlist.")


def validate_ot_proxy_url(
    url: str,
    *,
    allowed_hosts: tuple[str, ...] = (),
) -> str:
    """Enforce SSRF protections on registered OT console URLs.

    Always rejects non-HTTP(S) schemes, embedded userinfo, link-local metadata
    (``169.254.0.0/16``, ``fe80::/10``), IPv4-mapped IPv6 bypasses, unspecified
    addresses, DNS-resolved loopback/metadata targets, and loopback targets unless
    explicitly present in ``allowed_hosts``.
    """
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"https", "http"}:
        raise HTTPSProxyBlockedError(403, f"Unsupported scheme '{parsed.scheme}' for OT proxy.")
    if parsed.username or parsed.password:
        raise HTTPSProxyBlockedError(403, "Embedded URL credentials are prohibited in OT proxy.")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise HTTPSProxyBlockedError(400, "Missing target hostname.")

    explicitly_allowed = host in {h.strip().lower() for h in allowed_hosts if h.strip()}
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        if host in {"localhost", "metadata.google.internal"} and not explicitly_allowed:
            raise HTTPSProxyBlockedError(403, f"Blocked restricted hostname '{host}'.") from None
        try:
            infos = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
            for info in infos:
                resolved_raw = info[4][0]
                resolved_ip = ipaddress.ip_address(resolved_raw)
                _check_ip_safety(
                    resolved_ip,
                    label=f"{host} -> {resolved_raw}",
                    explicitly_allowed=explicitly_allowed,
                )
        except OSError:
            pass
        return url.strip()

    _check_ip_safety(ip, label=host, explicitly_allowed=explicitly_allowed)
    return url.strip()


class HTTPSOTPortalProxy:
    """SSRF-guarded, audited HTTP/HTTPS reverse proxy for browser-only OT equipment."""

    def __init__(
        self,
        *,
        asset_store: AssetStore,
        allowed_hosts: tuple[str, ...] = (),
        verify_ssl: bool = True,
    ) -> None:
        self._asset_store = asset_store
        self._allowed_hosts = allowed_hosts
        self._verify_ssl = verify_ssl

    def _resolve_asset(self, asset_id: str) -> AssetOut:
        asset = self._asset_store.get_asset(asset_id)
        if asset is None or not asset.http_url:
            raise HTTPSProxyBlockedError(
                404,
                f"Asset '{asset_id}' does not expose a registered HTTPS OT console URL.",
            )
        validate_ot_proxy_url(asset.http_url, allowed_hosts=self._allowed_hosts)
        return asset

    async def forward(
        self,
        *,
        asset_id: str,
        method: str,
        subpath: str = "",
        query: str = "",
        headers: dict[str, str] | None = None,
        body: bytes = b"",
        auth_header: str = "",
        audit_service: Any = None,
        actor: str = "operator",
    ) -> ProxyResult:
        """Validate target safety, forward request with 3x retry, and audit mutations."""
        asset = self._resolve_asset(asset_id)
        upper_method = method.upper()
        if (asset.read_only or asset.zone.lower() == "ot-l1-sis") and (
            upper_method in _MUTATING_METHODS
        ):
            if audit_service is not None:
                await audit_service.record_event(
                    event_category="gateway",
                    actor=actor,
                    zone=asset.zone,
                    action="HTTPS_OT_PROXY_READ_ONLY_BLOCKED",
                    target=asset.id,
                    payload={"method": upper_method, "subpath": subpath},
                )
            raise HTTPSProxyBlockedError(
                403,
                f"Asset '{asset.id}' ({asset.zone}) is Read-Only; HTTP {upper_method} blocked.",
            )

        clean_sub = subpath.lstrip("/")
        unquoted_sub = unquote(clean_sub)
        decoded_sub = unquoted_sub.replace("\\", "/")
        if (
            "\\" in unquoted_sub
            or ".." in decoded_sub.split("/")
            or ".." in clean_sub.split("/")
        ):
            raise HTTPSProxyBlockedError(400, "Path traversal segments are prohibited.")
        base = asset.http_url.rstrip("/") + "/"
        target_url = urljoin(base, clean_sub)
        if query:
            target_url = f"{target_url}?{query}"

        req_headers = {
            k: v
            for k, v in (headers or {}).items()
            if k.lower() not in _HOP_BY_HOP_HEADERS
            and k.lower() not in {"cookie", "authorization", "proxy-authorization"}
        }
        if auth_header:
            req_headers["Authorization"] = auth_header

        async def _call() -> httpx.Response:
            async with httpx.AsyncClient(
                timeout=8.0,
                verify=self._verify_ssl,
                follow_redirects=False,
            ) as client:
                return await client.request(
                    method=upper_method,
                    url=target_url,
                    headers=req_headers,
                    content=body or None,
                )

        try:
            resp = await async_retry(
                _call,
                max_attempts=3,
                base_delay=0.15,
                operation_name="https_ot_proxy",
            )
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-https-proxy] Upstream error for {target_url}: {exc}")
            raise HTTPSProxyBlockedError(502, f"OT console unreachable: {exc}") from exc

        safe_resp_headers = {
            k: v
            for k, v in resp.headers.items()
            if k.lower() not in _HOP_BY_HOP_HEADERS
        }
        if audit_service is not None and upper_method in _MUTATING_METHODS:
            await audit_service.record_event(
                event_category="gateway",
                actor=actor,
                zone=asset.zone,
                action="HTTPS_OT_PROXY_MUTATION",
                target=asset.id,
                payload={
                    "method": upper_method,
                    "path": clean_sub,
                    "status_code": resp.status_code,
                },
            )
        return ProxyResult(
            status_code=resp.status_code,
            content_type=resp.headers.get("content-type", "application/octet-stream"),
            body=resp.content,
            headers=safe_resp_headers,
            target_url=target_url,
        )

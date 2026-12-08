"""CAS 2.0 / 3.0 ticket validation client using ``httpx`` and ``defusedxml``."""

from __future__ import annotations

import defusedxml.ElementTree as DefusedET
import httpx

from onepam.auth.connectors import AuthProviderConfig
from onepam.core.logging import get_logger
from onepam.core.retry import async_retry

_logger = get_logger(__name__)


class LiveCASAuthenticator:
    """Validates CAS service tickets against ``/serviceValidate`` with strict TLS & XXE guards."""

    def __init__(self, config: AuthProviderConfig, *, service_url: str) -> None:
        self.config = config
        self.service_url = service_url

    async def validate_ticket(self, ticket: str) -> str:
        """Validate a CAS ticket and return the authenticated username."""
        validate_url = f"{self.config.endpoint.rstrip('/')}/serviceValidate"

        async def _call() -> str:
            async with httpx.AsyncClient(timeout=8.0, verify=self.config.verify_ssl) as client:
                resp = await client.get(
                    validate_url,
                    params={"service": self.service_url, "ticket": ticket},
                )
                resp.raise_for_status()
                return resp.text

        try:
            xml_text = await async_retry(_call, max_attempts=3, operation_name="cas_validate")
            root = DefusedET.fromstring(xml_text.encode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] CAS validation failed: {exc}")
            raise ValueError(f"CAS validation error: {exc}") from exc

        for elem in root.iter():
            tag = elem.tag.split("}")[-1]
            if tag == "user" and elem.text and elem.text.strip():
                return elem.text.strip()
        raise ValueError("CAS authenticationFailure or missing user")

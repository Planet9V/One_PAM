"""Live LDAP / Active Directory authentication client powered by ``ldap3``."""

from __future__ import annotations

import asyncio
import ssl
from dataclasses import dataclass

from ldap3 import (
    ALL_ATTRIBUTES,
    ALL_OPERATIONAL_ATTRIBUTES,
    NONE,
    Connection,
    Server,
    ServerPool,
    Tls,
)
from ldap3.core.exceptions import LDAPException

from onepam.auth.connectors import AuthProviderConfig, LDAPConnector
from onepam.core.logging import get_logger

_logger = get_logger(__name__)


@dataclass(frozen=True, slots=True)
class LDAPAuthResult:
    """Verified LDAP / Active Directory login result with mapped RBAC role."""

    authenticated: bool
    username: str
    role: str
    groups: list[str]
    server_used: str = ""
    error: str = ""


class LiveLDAPAuthenticator:
    """Authenticates operators against primary/failover LDAPS servers using ``ldap3``."""

    def __init__(self, config: AuthProviderConfig, *, base_dn: str = "dc=eigenia,dc=local") -> None:
        self.config = config
        self.base_dn = base_dn
        self.helper = LDAPConnector(config, base_dn=base_dn)

    def _authenticate_sync(self, username: str, password: str) -> LDAPAuthResult:
        if not password or not password.strip():
            return LDAPAuthResult(
                authenticated=False,
                username=username,
                role="ReadOnly",
                groups=[],
                error="Empty or whitespace password rejected",
            )
        tls_cfg = Tls(
            validate=ssl.CERT_REQUIRED if self.config.verify_ssl else ssl.CERT_NONE,
            version=ssl.PROTOCOL_TLS_CLIENT,
        )
        pool = ServerPool(None, active=True, exhaust=True)
        for endpoint in self.helper.server_pool():
            use_ssl = endpoint.lower().startswith("ldaps://")
            clean = endpoint.removeprefix("ldaps://").removeprefix("ldap://")
            host, _, port_str = clean.partition(":")
            port = int(port_str) if port_str.isdigit() else (636 if use_ssl else 389)
            pool.add(
                Server(
                    host,
                    port=port,
                    use_ssl=use_ssl,
                    tls=tls_cfg if use_ssl else None,
                    get_info=NONE,
                )
            )

        user_dn = self.helper.build_user_dn(username)
        try:
            conn = Connection(
                pool,
                user=user_dn,
                password=password,
                auto_bind=True,
                receive_timeout=6,
            )
            try:
                conn.search(
                    search_base=user_dn,
                    search_filter="(objectClass=*)",
                    attributes=["memberOf", ALL_ATTRIBUTES, ALL_OPERATIONAL_ATTRIBUTES],
                )
                groups: list[str] = []
                if conn.entries and hasattr(conn.entries[0], "memberOf"):
                    groups = [str(g) for g in conn.entries[0].memberOf.values]
                role = self.helper.resolve_role_from_groups(groups)
                return LDAPAuthResult(
                    authenticated=True,
                    username=username,
                    role=role,
                    groups=groups,
                    server_used=str(conn.server.host),
                )
            finally:
                conn.unbind()
        except LDAPException as exc:
            _logger.warning(f"[onepam-api] LDAP bind failed for '{username}': {exc}")
            return LDAPAuthResult(
                authenticated=False,
                username=username,
                role="ReadOnly",
                groups=[],
                error=str(exc),
            )

    async def authenticate(self, username: str, password: str) -> LDAPAuthResult:
        """Perform non-blocking LDAP bind & group-role lookup on a worker thread."""
        return await asyncio.to_thread(self._authenticate_sync, username, password)

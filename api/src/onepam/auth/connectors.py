"""Enterprise IdP connectors: LDAP/AD, RADIUS Challenge MFA, OIDC PKCE, SAML 2.0, CAS."""

from __future__ import annotations

import base64
import hashlib
import os
import struct
from typing import Any, Literal
from urllib.parse import urlencode

import defusedxml.ElementTree as DefusedET
import httpx
from pydantic import BaseModel, Field, field_validator

from onepam.core.logging import get_logger
from onepam.core.retry import async_retry

_logger = get_logger(__name__)

ProviderKind = Literal["ldap", "radius", "oidc", "saml", "cas"]


class AuthProviderConfig(BaseModel):
    """Unified configuration schema for enterprise authentication connectors."""

    id: str
    name: str
    kind: ProviderKind
    enabled: bool = True
    verify_ssl: bool = True
    endpoint: str
    failover_endpoint: str = ""
    client_id: str = ""
    group_role_map: dict[str, str] = Field(default_factory=dict)
    mfa_challenge_enabled: bool = False
    idp_x509_cert_pem: str = ""
    token_endpoint: str = ""
    jwks_uri: str = ""
    issuer: str = ""
    radius_shared_secret: str = ""

    @field_validator(
        "idp_x509_cert_pem",
        "token_endpoint",
        "jwks_uri",
        "issuer",
        "radius_shared_secret",
        mode="before",
    )
    @classmethod
    def _coerce_none_to_empty(cls, value: Any) -> str:
        """Normalize optional None string fields to empty string."""
        return "" if value is None else str(value)


class LDAPConnector:
    """LDAP / Active Directory connector supporting LDAPS, failover, and AD group mapping."""

    def __init__(self, config: AuthProviderConfig, *, base_dn: str = "dc=eigenia,dc=local") -> None:
        """Initialize the LDAP/AD connector."""
        if not config.verify_ssl:
            _logger.warning(
                "[onepam-api] Warning: LDAP connector initialized with verify_ssl=False"
            )
        self.config = config
        self.base_dn = base_dn

    def build_user_dn(self, username: str) -> str:
        """Sanitize RDN characters and construct an LDAP distinguished name."""
        safe = (
            username.replace("\\", "\\\\")
            .replace(",", "\\,")
            .replace("+", "\\+")
            .replace('"', '\\"')
            .replace("<", "\\<")
            .replace(">", "\\>")
            .replace(";", "\\;")
            .replace("=", "\\=")
        )
        return f"cn={safe},ou=Users,{self.base_dn}"

    def resolve_role_from_groups(self, member_of_dns: list[str]) -> str:
        """Map nested AD security group DNs to the highest-privilege Airlock role."""
        priority = (
            "SystemAdmin",
            "SecurityAuditor",
            "Approver",
            "Dispatcher",
            "TechSupport",
            "Executive",
            "Operator",
            "ReadOnly",
        )
        matched: set[str] = set()
        for group_dn in member_of_dns:
            lowered = group_dn.lower()
            for pattern, role in self.config.group_role_map.items():
                if pattern.lower() in lowered:
                    matched.add(role)
        for role in priority:
            if role in matched:
                return role
        return "ReadOnly"

    def server_pool(self) -> list[str]:
        """Return ordered primary and failover LDAP/LDAPS endpoints."""
        servers = [self.config.endpoint]
        if self.config.failover_endpoint:
            servers.append(self.config.failover_endpoint)
        return servers


class RADIUSConnector:
    """RFC 2865 RADIUS client helper supporting Access-Request and Challenge-Response MFA."""

    ACCESS_REQUEST = 1
    ACCESS_ACCEPT = 2
    ACCESS_REJECT = 3
    ACCESS_CHALLENGE = 11

    def __init__(self, config: AuthProviderConfig, *, shared_secret: str) -> None:
        """Initialize RADIUS connector with primary/failover hosts and shared secret."""
        self.config = config
        self._secret = shared_secret.encode("utf-8")

    def build_access_request(
        self,
        *,
        username: str,
        password: str,
        packet_id: int = 1,
        state_attr: bytes = b"",
    ) -> bytes:
        """Encode a standard RFC 2865 UDP Access-Request packet."""
        authenticator = os.urandom(16)
        user_bytes = username.encode("utf-8")
        attrs = bytearray()
        attrs.extend(bytes([1, 2 + len(user_bytes)]) + user_bytes)

        # PAP User-Password (Attribute 2), XOR-obfuscated with MD5(secret + authenticator)
        pwd_bytes = password.encode("utf-8")
        pad_len = (16 - (len(pwd_bytes) % 16)) % 16 or (16 if not pwd_bytes else 0)
        padded = pwd_bytes + (b"\x00" * pad_len)
        encrypted = bytearray()
        prev_hash = hashlib.md5(self._secret + authenticator, usedforsecurity=False).digest()
        for offset in range(0, len(padded), 16):
            block = padded[offset : offset + 16]
            cipher_block = bytes(b ^ prev_hash[idx] for idx, b in enumerate(block))
            encrypted.extend(cipher_block)
            prev_hash = hashlib.md5(self._secret + cipher_block, usedforsecurity=False).digest()
        attrs.extend(bytes([2, 2 + len(encrypted)]) + encrypted)

        if state_attr:
            attrs.extend(bytes([24, 2 + len(state_attr)]) + state_attr)

        total_len = 20 + len(attrs)
        header = struct.pack(
            "!BBH16s", self.ACCESS_REQUEST, packet_id & 0xFF, total_len, authenticator
        )
        return header + bytes(attrs)

    @classmethod
    def parse_response_code(cls, packet: bytes) -> str:
        """Interpret an RFC 2865 response code into human-readable status."""
        if len(packet) < 20:
            raise ValueError("Truncated RADIUS packet")
        code = packet[0]
        if code == cls.ACCESS_ACCEPT:
            return "accept"
        if code == cls.ACCESS_CHALLENGE:
            return "challenge"
        if code == cls.ACCESS_REJECT:
            return "reject"
        return f"unknown:{code}"


class OIDCConnector:
    """OIDC / OAuth 2.0 connector enforcing S256 PKCE and strict TLS verification."""

    def __init__(self, config: AuthProviderConfig, *, redirect_uri: str) -> None:
        """Initialize the OIDC connector."""
        self.config = config
        self.redirect_uri = redirect_uri

    @staticmethod
    def generate_pkce_pair() -> tuple[str, str]:
        """Generate a high-entropy PKCE verifier and S256 code_challenge."""
        verifier = base64.urlsafe_b64encode(os.urandom(32)).rstrip(b"=").decode("ascii")
        digest = hashlib.sha256(verifier.encode("ascii")).digest()
        challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
        return verifier, challenge

    def build_authorize_url(self, *, auth_endpoint: str, state: str, code_challenge: str) -> str:
        """Build an OIDC Authorization Request URL with mandatory S256 PKCE."""
        params = urlencode(
            {
                "response_type": "code",
                "client_id": self.config.client_id,
                "redirect_uri": self.redirect_uri,
                "scope": "openid profile email groups",
                "state": state,
                "code_challenge": code_challenge,
                "code_challenge_method": "S256",
            }
        )
        return f"{auth_endpoint}?{params}"

    async def discover(self) -> dict[str, Any]:
        """Fetch OpenID Connect discovery metadata with 3x retry and TLS verification."""
        url = f"{self.config.endpoint.rstrip('/')}/.well-known/openid-configuration"

        async def _call() -> dict[str, Any]:
            async with httpx.AsyncClient(timeout=8.0, verify=self.config.verify_ssl) as client:
                resp = await client.get(url)
                resp.raise_for_status()
                return dict(resp.json())

        try:
            return await async_retry(_call, max_attempts=3, operation_name="oidc_discover")
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] OIDC discovery failed: {exc}")
            raise


class SAML2Connector:
    """Hardened SAML 2.0 SP connector using defusedxml against XXE & entity expansion."""

    def __init__(self, *, entity_id: str, acs_url: str, expected_issuer: str) -> None:
        """Initialize the SAML 2.0 Service Provider validator."""
        self.entity_id = entity_id
        self.acs_url = acs_url
        self.expected_issuer = expected_issuer

    def build_sp_metadata(self) -> str:
        """Generate SAML 2.0 Service Provider metadata XML."""
        return (
            f'<EntityDescriptor xmlns="urn:oasis:names:tc:SAML:2.0:metadata" '
            f'entityID="{self.entity_id}">'
            f'<SPSSODescriptor protocolSupportEnumeration="urn:oasis:names:tc:SAML:2.0:protocol">'
            f"<AssertionConsumerService "
            f'Binding="urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST" '
            f'Location="{self.acs_url}" index="1"/>'
            f"</SPSSODescriptor></EntityDescriptor>"
        )

    def parse_assertion(self, saml_xml: str) -> dict[str, str]:
        """Safely parse and validate a SAML response XML using ``defusedxml``.

        Args:
            saml_xml: Raw XML string (rejects DTD/XXE entities).

        Returns:
            dict[str, str]: Extracted ``issuer`` and ``subject`` NameID.

        Raises:
            ValueError: If XXE is detected, issuer mismatches, or NameID is missing.
        """
        try:
            root = DefusedET.fromstring(saml_xml.encode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"Unsafe or malformed SAML XML rejected: {exc}") from exc

        issuer = ""
        subject = ""
        for elem in root.iter():
            tag = elem.tag.split("}")[-1]
            if tag == "Issuer" and elem.text and not issuer:
                issuer = elem.text.strip()
            elif tag == "NameID" and elem.text and not subject:
                subject = elem.text.strip()

        if issuer != self.expected_issuer:
            raise ValueError(f"SAML Issuer '{issuer}' does not match '{self.expected_issuer}'")
        if not subject:
            raise ValueError("SAML Assertion missing Subject NameID")
        return {"issuer": issuer, "subject": subject}


class CASConnector:
    """CAS 2.0 / 3.0 XML serviceValidate ticket verification connector."""

    def __init__(self, config: AuthProviderConfig, *, service_url: str) -> None:
        """Initialize CAS connector."""
        self.config = config
        self.service_url = service_url

    @staticmethod
    def parse_validate_xml(xml_body: str) -> str:
        """Extract authenticated CAS username from ``serviceResponse`` XML safely."""
        try:
            root = DefusedET.fromstring(xml_body.encode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"Malformed CAS XML rejected: {exc}") from exc

        for elem in root.iter():
            if elem.tag.split("}")[-1] == "user" and elem.text:
                return elem.text.strip()
        raise ValueError("CAS authenticationFailure or missing user element")

    async def validate_ticket(self, ticket: str) -> str:
        """Validate a CAS service ticket over HTTPS with 3x retry."""
        endpoint = f"{self.config.endpoint.rstrip('/')}/serviceValidate"

        async def _call() -> str:
            async with httpx.AsyncClient(timeout=8.0, verify=self.config.verify_ssl) as client:
                resp = await client.get(
                    endpoint,
                    params={"service": self.service_url, "ticket": ticket},
                )
                resp.raise_for_status()
                return self.parse_validate_xml(resp.text)

        try:
            return await async_retry(_call, max_attempts=3, operation_name="cas_validate")
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] CAS ticket validation failed: {exc}")
            raise

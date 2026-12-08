"""Cryptographic SAML 2.0 XMLDSig assertion verification using ``defusedxml`` + ``signxml``."""

from __future__ import annotations

import base64

import defusedxml.ElementTree as DefusedET
from lxml import etree
from signxml import XMLVerifier

from onepam.auth.connectors import SAML2Connector
from onepam.core.logging import get_logger

_logger = get_logger(__name__)


class VerifiedSAMLValidator:
    """Enforces XXE rejection + cryptographic XMLDSig verification on SAML Responses."""

    def __init__(
        self,
        *,
        entity_id: str,
        acs_url: str,
        expected_issuer: str,
        idp_x509_cert_pem: str,
    ) -> None:
        self.connector = SAML2Connector(
            entity_id=entity_id,
            acs_url=acs_url,
            expected_issuer=expected_issuer,
        )
        self.idp_x509_cert_pem = idp_x509_cert_pem.strip()

    def verify_and_extract(self, *, saml_response_b64_or_xml: str) -> dict[str, str]:
        """Decode optional Base64 SAMLResponse, block XXE, verify XMLDSig, and extract Subject."""
        raw = saml_response_b64_or_xml.strip()
        if not raw.startswith("<"):
            raw = base64.b64decode(raw).decode("utf-8")

        # 1. Enforce defusedxml XXE/DTD entity expansion check first
        try:
            DefusedET.fromstring(raw.encode("utf-8"))
        except Exception as exc:  # noqa: BLE001
            raise ValueError(f"SAML XML rejected by defusedxml: {exc}") from exc

        # 2. Verify XMLDSig cryptographic signature against pinned IdP X.509 certificate
        if not self.idp_x509_cert_pem:
            raise ValueError("IdP X.509 certificate is required for SAML XMLDSig verification")
        try:
            doc = etree.fromstring(raw.encode("utf-8"))  # noqa: S320
            verified = XMLVerifier().verify(doc, x509_cert=self.idp_x509_cert_pem)
            verified_xml = etree.tostring(verified.signed_xml, encoding="unicode")
        except Exception as exc:  # noqa: BLE001
            _logger.warning(f"[onepam-api] SAML XMLDSig verification failed: {exc}")
            raise ValueError(f"SAML cryptographic signature invalid: {exc}") from exc

        # 3. Extract Issuer & Subject NameID from verified subtree
        return self.connector.parse_assertion(verified_xml)

"""TDD tests for Wave 3A: FIPS 140-3 crypto profile, Helm chart, and signed airgap bundle."""

from __future__ import annotations

import importlib.util
import ssl
from pathlib import Path

import pytest
import yaml
from fastapi.testclient import TestClient

from onepam.auth.tokens import issue_token
from onepam.core.config import AirlockSettings, generate_master_key
from onepam.core.crypto import hash_password, verify_password
from onepam.core.factory import create_app
from onepam.core.fips import (
    FIPSPolicyViolationError,
    assert_fips_hash_algorithm,
    enforce_fips_ssl_context,
    get_fips_status,
    run_fips_kat_self_test,
)

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load_airgap_module():
    path = REPO_ROOT / "scripts" / "build_airgap_bundle.py"
    spec = importlib.util.spec_from_file_location("build_airgap_bundle", path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _make_settings(*, fips_mode: bool = True) -> AirlockSettings:
    return AirlockSettings(
        allowed_hosts=["testserver", "localhost", "127.0.0.1"],
        master_key=generate_master_key(),
        auth_enforced=True,
        fips_mode=fips_mode,
        embed_base_url="",
        openbao_url="",
    )


def _admin_headers(settings: AirlockSettings) -> dict[str, str]:
    tok = issue_token(
        subject="admin",
        role="SystemAdmin",
        zones=["*"],
        master_key_b64=settings.master_key,
    )
    return {"Authorization": f"Bearer {tok}"}


def test_fips_crypto_profile_kdf_tls_and_kat_endpoints() -> None:
    """Verify PBKDF2-SHA256 FIPS password KDF, MD5/SHA1 rejection, TLS 1.2+, and /admin/fips."""
    fips_hash = hash_password("OT-FIPS-Strong!2026", fips_mode=True)
    assert fips_hash.startswith("$pbkdf2-sha256$600000$")
    assert verify_password("OT-FIPS-Strong!2026", fips_hash) is True
    assert verify_password("wrong-pass", fips_hash) is False

    std_hash = hash_password("OT-Std-Strong!2026", fips_mode=False)
    assert std_hash.startswith("$argon2id$")
    assert verify_password("OT-Std-Strong!2026", std_hash) is True

    assert assert_fips_hash_algorithm("sha256", fips_mode=True) == "sha256"
    with pytest.raises(FIPSPolicyViolationError):
        assert_fips_hash_algorithm("md5", fips_mode=True)
    with pytest.raises(FIPSPolicyViolationError):
        assert_fips_hash_algorithm("sha1", fips_mode=True)

    ctx = enforce_fips_ssl_context(ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT), fips_mode=True)
    assert ctx.minimum_version == ssl.TLSVersion.TLSv1_2

    kat = run_fips_kat_self_test(fips_mode=True)
    assert kat.passed is True
    assert len(kat.tests) == 4
    assert "PBKDF2" in get_fips_status(fips_mode=True).password_kdf

    settings = _make_settings(fips_mode=True)
    app = create_app(settings=settings)
    headers = _admin_headers(settings)
    with TestClient(app) as client:
        st = client.get("/api/v1/admin/fips/status", headers=headers)
        assert st.status_code == 200
        assert st.json()["fips_mode_enabled"] is True

        run_resp = client.post("/api/v1/admin/fips/self-test", headers=headers)
        assert run_resp.status_code == 200
        assert run_resp.json()["passed"] is True


def test_helm_chart_structure_and_security_defaults() -> None:
    """Verify Helm chart v2.4.0 metadata, FIPS values overlay, and rootless security templates."""
    helm_dir = REPO_ROOT / "deploy" / "helm" / "airlock"
    chart = yaml.safe_load((helm_dir / "Chart.yaml").read_text(encoding="utf-8"))
    values = yaml.safe_load((helm_dir / "values.yaml").read_text(encoding="utf-8"))
    fips_values = yaml.safe_load((helm_dir / "values-fips.yaml").read_text(encoding="utf-8"))

    assert chart["name"] == "airlock"
    assert chart["version"] == "2.5.0"
    assert values["podSecurityContext"]["runAsNonRoot"] is True
    assert values["containerSecurityContext"]["allowPrivilegeEscalation"] is False
    assert fips_values["airlock"]["fipsMode"] is True

    expected_templates = (
        "_helpers.tpl",
        "serviceaccount.yaml",
        "configmap.yaml",
        "secret.yaml",
        "api-deployment.yaml",
        "web-deployment.yaml",
        "guacd-deployment.yaml",
        "edge-deployment.yaml",
        "services.yaml",
        "ingress.yaml",
        "networkpolicy.yaml",
        "NOTES.txt",
    )
    for tpl in expected_templates:
        assert (helm_dir / "templates" / tpl).exists(), f"Missing Helm template {tpl}"


def test_airgap_bundle_build_sign_verify_and_tamper_detection(tmp_path: Path) -> None:
    """Verify offline signed bundle creation, Ed25519 + SHA256SUMS validation, and tamper fail."""
    airgap = _load_airgap_module()
    out_dir = tmp_path / "airgap-bundle"
    meta = airgap.build_bundle(repo_root=REPO_ROOT, output_dir=out_dir, version="2.5.0")
    assert Path(meta["archive"]).exists()
    assert airgap.verify_bundle(out_dir) is True

    # Mutating any file inside the signed offline bundle must fail verification
    target = out_dir / "helm" / "airlock" / "Chart.yaml"
    target.write_text(target.read_text(encoding="utf-8") + "\n# tampered\n", encoding="utf-8")
    with pytest.raises(ValueError, match="SHA-256 mismatch"):
        airgap.verify_bundle(out_dir)

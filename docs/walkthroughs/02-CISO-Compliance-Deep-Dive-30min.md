# Eigenia Airlock v2.1.0 — CISO & Compliance Deep-Dive (30-Minute Walkthrough)

**Audience:** CISO, Security Architecture, IAM Engineering, Internal Audit & OT GRC  
**Duration:** 30 Minutes  
**Reference Stack:** `docker/docker-compose.yml` + `docker/docker-compose.prod.yml` + `docker/docker-compose.ha.yml`  
**API Base:** `http://127.0.0.1:8600`

---

## Agenda & Timebox

| Block | Time | Technical Control Area | Verification Evidence |
| :--- | :--- | :--- | :--- |
| 1 | Min 0–5 | Four Single-Use ZSP Access Modes | `/api/v1/single-use/*`, OpenSSH CA certs, PG18 ledger |
| 2 | Min 5–11 | Phishing-Resistant MFA, Enterprise Federation & RBAC | WebAuthn FIDO2, TOTP, SAML 2.0, OIDC PKCE, RADIUS, LDAPS |
| 3 | Min 11–16 | Tamper-Evident Audit Chain & Merkle CDT Provenance | `SHA-256` chain verify, HMAC export, Ed25519 Merkle batch |
| 4 | Min 16–21 | Non-Blocking Multi-SIEM Telemetry Streaming | OCSF v1.3, Splunk HEC, Sentinel, Elastic, RFC 5424 TLS |
| 5 | Min 21–25 | Supply-Chain Governance & CycloneDX 1.6 SBOM Gate | `scripts/generate_sbom_and_check_licenses.py --check` |
| 6 | Min 25–30 | Fail-Closed Production Hardening & 2-Node HA (<30s RTO) | `docker-compose.prod.yml`, `docker-compose.ha.yml`, `ha_promote.sh` |

---

## 1. Four Single-Use Zero-Standing-Privilege (ZSP) Modes (Min 0–5)

Airlock eliminates static shared credentials across human operators, third-party vendors, and AI agents using `SingleUseAccessManager` (`api/src/onepam/accounts/single_use.py`) backed by PostgreSQL 18 (`pam_single_use_tokens`, `pam_guest_shares`) and atomic Redis locks:

1. **`connection_token`:** Issues an atomic one-time token (`sut_*` / `AL-*` password accepted by `NativeSSHGateway` and `/ws/terminal/{session_id}`). Consuming via `POST /api/v1/single-use/consume` marks the token spent; any replay returns HTTP `410 Gone`.
2. **`break_glass_rotate`:** Grants one-time elevated access and automatically triggers post-session credential rotation (`CredentialRotator`) on the target system (Linux `chpasswd`, PostgreSQL `pg_temp` role password, Cisco IE / RuggedCom switch, AD LDAPS, MSSQL, or OpenBao KV v2).
3. **`ephemeral_ssh_ca`:** Mints a short-lived binary OpenSSH `ssh-ed25519-cert-v01@openssh.com` user certificate (`SSHCAIssuer`) scoped to username, asset, and TTL (30–3600s).
4. **`guest_share_link`:** Issues a time-boxed vendor invitation (`POST /api/v1/single-use/shares`) protected by a 6-digit verification code and per-IP/share Redis rate limiting (`POST /api/v1/single-use/shares/join`, `DELETE /api/v1/single-use/shares/{share_id}`).

**Live Check:**
```bash
curl -fsS -X POST http://127.0.0.1:8600/api/v1/single-use/issue \
  -H "Content-Type: application/json" \
  -d '{"username":"marco","asset_id":"ast:scada-hmi","account_id":"acc:scada-admin","mode":"connection_token","ttl_seconds":120}'
```

---

## 2. Strong MFA, Enterprise Identity Federation & Scoped RBAC (Min 5–11)

### Multifactor & Local Hardening
- **Password Hashing & Lockout:** Argon2id local credentials with 5-password history, complexity rules, `HttpOnly` signed session cookies, and Redis-backed sliding-window brute-force lockout (`AIRLOCK_LOGIN_MAX_ATTEMPTS=5`, `AIRLOCK_LOGIN_WINDOW_SECONDS=300`) enforced alongside `LoginACL` CIDR/UTC time-window checks.
- **WebAuthn FIDO2 Passkeys (`/api/v1/auth/passkey/*`):** Full COSE public-key registration and assertion verification (`fido2`) with monotonic `sign_count` rollback protection to detect cloned authenticators.
- **RFC 6238 6-Digit TOTP (`/api/v1/auth/totp/enroll`, `/verify`):** AES-256-GCM encrypted TOTP seeds (`EnvelopeCrypto`) with single-use replay guard rejecting re-submitted codes within the same 30-second step.

### Enterprise Identity Connectors (`/api/v1/auth/providers`)
| Protocol | Implementation | Security Controls Verified | Route |
| :--- | :--- | :--- | :--- |
| **OIDC** | `authlib` (`LiveOIDCAuthenticator`) | S256 PKCE code challenge + JWKS `id_token` signature verification | `POST /api/v1/auth/oidc/pkce`, `/oidc/callback` |
| **SAML 2.0** | `signxml` + `defusedxml` (`VerifiedSAMLValidator`) | XMLDSig signature check, XXE-safe parsing, SP metadata XML | `GET /api/v1/auth/saml/metadata`, `POST /api/v1/auth/saml/acs` |
| **LDAPS / AD** | `ldap3` (`LiveLDAPAuthenticator`) | TLS-verified bind against Active Directory / LDAP directories | `POST /api/v1/auth/ldap/login` |
| **RADIUS** | `pyrad` (`LiveRADIUSAuthenticator`) | Challenge-Response (`Access-Challenge` -> `challenge_state`) MFA | `POST /api/v1/auth/radius/login` |
| **CAS 2.0/3.0** | `LiveCASAuthenticator` | Service ticket validation against configured CAS endpoint | `POST /api/v1/auth/cas/login` |

### 5-Role Zone-Scoped RBAC (`api/src/onepam/auth/rbac.py`)
- `SystemAdmin` (`*`)
- `SecurityAuditor` (`audits:read`, `audits:export`, `sessions:read`, `search:query`, `graph:read`, `sentinel:read`, `board:read`, `assets:read`, `vault:read`, `workflows:read`, `blueprint:export`)
- `Approver` (`jit:decide`, `sessions:read`, `workflows:read`, `graph:read`, `board:read`, `assets:read`, `search:query`)
- `Operator` (`sessions:connect`, `jit:request`, `sentinel:evaluate`, `single_use:issue`, `single_use:consume`, `assets:read`, `workflows:read`)
- `ReadOnly` (`sessions:read`, `graph:read`, `board:read`, `assets:read`, `workflows:read`)
- Both HTTP routes and WebSockets (`/ws/terminal/{session_id}`, `/ws/serial/{session_id}`, `/ws/rdp/{session_id}`) enforce `target_zone` scope checks (`4401`/`4403` on WebSocket failure).

---

## 3. Tamper-Evident Audit Chain & Merkle CDT Provenance (Min 11–16)

1. **SHA-256 Hash Chain (`AuditChainService`):** Every login, JIT decision, SSH/SFTP command, SFTP SHA-256 file quarantine, Historian query SHA-256, Guacamole ACL block, and rotation event is stored in PostgreSQL `audit_events` with canonical JSON hashing binding `prev_hash` to `event_hash` (starting from `0`×64 genesis).
2. **Chain Verification:**
   ```bash
   curl -fsS http://127.0.0.1:8600/api/v1/audits/verify
   ```
   Recomputes every link sequentially and reports tampered or broken links immediately.
3. **1-Click Signed Regulatory Bundles:**
   ```bash
   curl -fsS "http://127.0.0.1:8600/api/v1/audits/export?framework=NIS2"
   ```
   Supports `NIS2`, `ISO27001`, `SOC2`, `NERC_CIP`, `IEC62443`, and `AWIA_EPA`, signed with HMAC-SHA256 using `AIRLOCK_MASTER_KEY` and enriched by the active Sector Pack's `compliance_controls`.
4. **Eigenia Cyber Digital Twin (CDT) Provenance:**
   - Schema `eigenia.cdt.provenance.v1` assembles audit batches into SHA-256 Merkle roots signed by a deterministic HKDF-derived Ed25519 key (`GET /api/v1/audits/cdt-public-key`, `POST /api/v1/audits/cdt-flush`) for connected (`AIRLOCK_CDT_PROVENANCE_URL`) or air-gapped storage archival (`AIRLOCK_CDT_ARCHIVE_TO_STORAGE`).
5. **Encrypted Session Replays:** Terminal Asciinema `.cast` and Guacamole `.guac` streams are AES-256-GCM envelope-encrypted at rest (`StorageService`) with SHA-256 digests recorded in `audit_events` and `stored_files`.

---

## 4. Non-Blocking Multi-SIEM Telemetry Streaming (Min 16–21)

The `TelemetryShipper` (`api/src/onepam/core/telemetry.py`, `telemetry_formats.py`) ships events asynchronously from an in-memory queue so **external SIEM slowdowns or outages never block live OT/IT sessions**.

- **Standardized Formats:** OCSF v1.3 (`version: "1.3.0"`, `category_uid: 3/6`, `class_uid: 3002/6003`), RFC 5424 Syslog over TLS (`<PRI>1 ... [airlock@59820 ...]`), ArcSight `CEF:0`, and IBM QRadar `LEEF`.
- **Supported Sinks (configured via `docker/.env`):**
  - Webhook (`AIRLOCK_SIEM_WEBHOOK_URL` with `X-Airlock-SIEM-Signature: sha256=...`)
  - Syslog TLS (`AIRLOCK_SIEM_SYSLOG_HOST`, `AIRLOCK_SIEM_SYSLOG_PORT=6514`, `AIRLOCK_SIEM_SYSLOG_TLS=true`)
  - Splunk HEC (`AIRLOCK_SIEM_SPLUNK_HEC_URL`, `AIRLOCK_SIEM_SPLUNK_HEC_TOKEN`)
  - Elastic (`AIRLOCK_SIEM_ELASTIC_URL`, `AIRLOCK_SIEM_ELASTIC_API_KEY`)
  - Microsoft Sentinel (`AIRLOCK_SIEM_SENTINEL_WORKSPACE_ID`, `AIRLOCK_SIEM_SENTINEL_SHARED_KEY`)
  - Google Chronicle (`AIRLOCK_SIEM_CHRONICLE_ENDPOINT`, `AIRLOCK_SIEM_CHRONICLE_API_KEY`)
  - OpenTelemetry OTLP HTTP traces & logs (`AIRLOCK_OTEL_ENDPOINT`, `AIRLOCK_OTEL_LOGS_ENDPOINT`)
- **Prometheus Metrics:** `GET /metrics` exposes `airlock_siem_shipped_total`, `airlock_siem_dropped_total`, `airlock_audit_events_total`, `airlock_ha_is_primary`, and `airlock_ha_replication_lag_bytes`.

---

## 5. Supply-Chain Governance & CycloneDX 1.6 SBOM Gate (Min 21–25)

Eigenia Airlock v2.1.0 retired the GPLv3 `jumpserver/koko` sidecar, MinIO (AGPLv3), and Bitnami/Redis source risk in favor of a pure **Apache-2.0 / MIT / BSD / PostgreSQL** core:
- **SSH/SFTP Bastion:** Native Python `asyncssh` (`onepam.gateways.ssh_server`) + PG18 AES-256-GCM persistent Ed25519 host keys (`HostKeyStore`).
- **RDP/VNC Broker:** Apache-2.0 `guacamole/guacd:1.5.5` behind `GuacPolicyEnforcer`.
- **Cache/PubSub:** BSD-3-Clause `valkey/valkey:8-alpine`.
- **Optional S3 Storage & Vault:** Apache-2.0 `chrislusf/seaweedfs:latest` and MPL-2.0 `openbao/openbao:latest`.

**Run the Automated Supply-Chain Gate:**
```bash
python3 scripts/generate_sbom_and_check_licenses.py \
  --repo-root /Users/jim/One_PAM \
  --output /tmp/airlock-sbom.cdx.json \
  --check
```
Confirm output prints `CycloneDX 1.6 generated (... components, 0 violations)` and rejects `gplv3`, `gpl-3.0`, `agpl`, `sspl`, and `rsalv2` dependencies as well as forbidden container images (`jumpserver/koko`, `minio/minio`, `linuxserver/openssh-server`, `image: redis:`).

---

## 6. Fail-Closed Production Hardening & 2-Node HA (Min 25–30)

### Fail-Closed Production Overlay (`docker/docker-compose.prod.yml`)
When deployed with `docker compose -f docker/docker-compose.yml -f docker/docker-compose.prod.yml up -d`:
- Sets `AIRLOCK_PRODUCTION_MODE=true`, `AIRLOCK_AUTH_ENFORCED=true`, `AIRLOCK_HSTS_ENABLED=true`, `AIRLOCK_SANDBOX_FALLBACK_ENABLED=false`, and `AIRLOCK_NATIVE_SSH_GATEWAY_ENABLED=true`.
- `AirlockSettings.validate_production_security()` aborts startup if any default password (`AirlockAdmin!2026`), default bootstrap token (`airlock-bootstrap-token-dev`), short secret, wildcard CORS (`*`), or sandbox fallback is left enabled.
- Binds API (`8600`), Web (`4600`), and Native SSH (`2222`) cleanly, with API and Web defaulting to `127.0.0.1` behind TLS reverse proxy (`--profile tls` Caddy `:8443`).
- External OpenBao (`OpenBaoVault`) and SSH host-key fingerprint pinning (`verify_host_key_fingerprint`) fail closed rather than silently falling back.

### 2-Node Active-Passive HA (`docker/docker-compose.ha.yml`)
- **Zero Kubernetes complexity:** Uses PostgreSQL 18 synchronous physical WAL streaming replication (`wal_level=replica`, `wal_log_hints=on`, `hot_standby=on`, `synchronous_commit=on`) between **Node A (Active Primary)** and **Node B (Warm Standby)**.
- **Zero Split-Brain / Zero Dual-Rotator:** Node B keeps write services (`api`, `web`, `rotator`, `embedder`, `guacd`) stopped until promotion, preventing forked SHA-256 audit chains or duplicate password rotations.
- **Operational Scripts:**
  1. `scripts/ha_init_standby.sh <primary_ip>` — initializes Node B via `pg_basebackup -R`.
  2. `scripts/ha_promote.sh` — executes `pg_ctl promote` + starts `redis api web` and polls `/api/health` for **<30s RTO**.
  3. `scripts/ha_rejoin_standby.sh <new_primary_ip>` — fast `pg_rewind` re-attachment of the recovered node.
- **Health & Metrics Verification:** `GET /api/v1/ha/status` returns `ha_role`, `postgres_healthy`, `replication_lag_bytes`, `target_rto_seconds: 30`, and `dual_writer_protection: "standby-write-services-stopped"`.

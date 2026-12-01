# Eigenia Airlock v2.1.0 — Hands-On OT & CISO Lab Evaluation Guide (60-Minute Protocol)

**Target Audience:** OT Controls Engineers, Substation Automation Engineers, CISOs, Security Architects, Partner Integrators  
**Duration:** 60 Minutes (10 Structured Scenarios + Pass/Fail Scorecard)  
**Platform:** Eigenia Airlock v2.1.0 (Apache-2.0 Core · Zero GPLv3/AGPL/SSPL)

---

## 1. Lab Architecture & Prerequisites

The turnkey evaluation lab runs on a **single Linux VM (4 vCPU, 16 GB RAM, 100 GB SSD/NVMe)** using the base control plane (`docker/docker-compose.yml`) combined with the non-intrusive simulator overlay (`docker/docker-compose.lab.yml`):

```text
  Operator Browser / CLI ──► Eigenia Airlock Control Plane (16 GB Single-VM)
                             ├── Web Console (:4600) & FastAPI Control Plane (:8600)
                             ├── Native asyncssh SSH/SFTP Bastion (:2222 / :2224)
                             ├── PostgreSQL 18 (pgvector, ltree, audit_events) + Valkey 8
                             └── Apache-2.0 guacd (:4822) + Active 3-Tier AI Sentinel
                                       │
          ┌────────────────────────────┼────────────────────────────┬────────────────────────┐
          ▼                            ▼                            ▼                        ▼
  lab-substation-rtac          lab-serial-relay             lab-historian-pg         lab-hmi-portal
   OpenSSH (:2225)           RFC 2217 SEL-451 (:2217)       PG18 10k Tags (:5439)    HTTP HMI (:8088)
```

### Default Lab Port Map
| Service / Target | Container / Engine | Host Port | Protocol / Purpose |
| :--- | :--- | :--- | :--- |
| **Web Console** | `onepam-web` (Next.js 16) | `4600` | HTTP UI (`/graph`, `/workflows`, `/workspace`, `/packs`, `/sentinel`) |
| **Control Plane API** | `onepam-api` (FastAPI / Python 3.14) | `8600` | REST API (`/api/v1/*`), WebSockets (`/ws/terminal/*`, `/ws/serial/*`, `/ws/rdp/*`) |
| **Native SSH/SFTP Bastion** | `onepam-api` / `onepam-ssh-gateway` (`asyncssh`) | `2222` / `2224` | Wire SSH proxying + SFTP SHA-256 quarantine (`2222` on API prod, `2224` on `--profile gateway`) |
| **Lab RTAC Target** | `lab-substation-rtac` (`demo-target.Dockerfile`) | `2225` | Synthetic Linux/RTAC SSH target (`airlock-ops` / `DemoTarget!2026`) |
| **Lab Serial Relay** | `lab-serial-relay` (`serial_relay_sim.py`) | `2217` | TCP / Telnet RFC 2217 SEL-451 protective relay simulator |
| **Lab Historian PG18** | `lab-historian-pg` (`pgvector/pgvector:pg18`) | `5439` | External Historian (`substation_tags` 10k rows + `operator_sessions`) |
| **Lab HMI Portal** | `lab-hmi-portal` (`hmi_portal_sim.py`) | `8088` | HTTP OT portal (`GET /api/status`, `POST /api/setpoint`) |

### Prerequisites
- Docker Engine 24+ and Docker Compose v2 (`docker compose version`)
- Python 3.14+ (or `uv`) and OpenSSH client (`ssh`, `sftp`, `curl`, `jq`)
- Environment file initialized from template:
  ```bash
  cd /Users/jim/One_PAM
  cp -n docker/.env.example docker/.env
  ```

---

## 2. 60-Minute Hands-On Evaluation Protocol (10 Scenarios)

### Scenario 1 (Min 0–6): Deployment & CycloneDX 1.6 SBOM License Gate
**Objective:** Verify zero-bloat deployment and automated supply-chain compliance with zero GPLv3/AGPL/SSPL dependencies.

1. Run the CycloneDX 1.6 SBOM & license policy gate:
   ```bash
   python3 /Users/jim/One_PAM/scripts/generate_sbom_and_check_licenses.py \
     --repo-root /Users/jim/One_PAM --output /tmp/airlock-sbom.json --check
   ```
2. Validate and launch the full control plane + 4 lab simulators:
   ```bash
   docker compose -f docker/docker-compose.yml -f docker/docker-compose.lab.yml --env-file docker/.env up -d --build
   ```
3. Verify control plane readiness and gateway posture:
   ```bash
   curl -fsS http://127.0.0.1:8600/api/health
   curl -fsS http://127.0.0.1:8600/api/v1/gateways/status
   ```
**Pass Criteria:** SBOM reports `0 violations`; `/api/health` returns `"status": "ok"` (`postgres.healthy=true`, `pgvector=true`, `redis.healthy=true`); `/api/v1/gateways/status` confirms `"koko_retired": true` and `"license_posture": "Apache-2.0"`.

---

### Scenario 2 (Min 6–12): Passkey / TOTP / RBAC Enforcement
**Objective:** Confirm phishing-resistant MFA (WebAuthn FIDO2 Passkey + replay-guarded 6-digit TOTP) and 5-role zone-scoped RBAC.

1. Authenticate via `POST /api/v1/auth/login` (or `http://localhost:4600/login`).
2. Enroll and verify a 6-digit TOTP token:
   ```bash
   curl -fsS -X POST http://127.0.0.1:8600/api/v1/auth/totp/enroll \
     -H "Content-Type: application/json" -d '{"username":"admin"}'
   ```
   Verify via `POST /api/v1/auth/totp/verify` and confirm a replayed TOTP code in the same 30s window is rejected (`401`).
3. Exercise Passkey challenge/registration endpoints (`POST /api/v1/auth/passkey/challenge`, `/register`, `/login/challenge`, `/login/verify`) or inspect `GET /api/v1/auth/providers` (`OIDC`, `SAML 2.0`, `LDAPS`, `RADIUS`, `CAS`).
4. Verify RBAC boundaries (`ROLE_PERMISSIONS`): `ReadOnly` cannot invoke `POST /api/v1/packs/activate` (`assets:write`) or `GET /api/v1/audits/export` (`audits:export`) — returns `403`.
**Pass Criteria:** TOTP replay rejected with `401`; Passkey challenge issued with origin/sign-count validation; `ReadOnly` / out-of-zone calls blocked with `403` (`4403` on WebSockets).

---

### Scenario 3 (Min 12–17): Sector Pack Switching (`default_ci` / `electric_coop` / `critical_manufacturing` / `water_utility`)
**Objective:** Confirm single-tenant declarative Sector Packs reconfigure the `ltree` asset tree, privilege graph, Sentinel rules, and regulatory controls on the fly.

1. List bundled Sector Packs:
   ```bash
   curl -fsS http://127.0.0.1:8600/api/v1/packs
   ```
2. Switch across all four packs sequentially (`electric_coop` -> `critical_manufacturing` -> `water_utility` -> `default_ci`):
   ```bash
   for PACK in electric_coop critical_manufacturing water_utility default_ci; do
     curl -fsS -X POST http://127.0.0.1:8600/api/v1/packs/activate \
       -H "Content-Type: application/json" -d "{\"pack_id\":\"${PACK}\"}" | head -c 200
     echo ""
   done
   ```
3. Activate `electric_coop` for the substation exercises and inspect `GET /api/v1/graph/topology` and `GET /api/v1/assets/tree`.
**Pass Criteria:** Each pack activates cleanly (`200`), re-seeding `pam_asset_nodes` (`coop.*`, `plant.*`, `water.*`, `eigenia.*`), updating `safe_mode_zones`, and recording `SECTOR_PACK_ACTIVATED` in the audit ledger.

---

### Scenario 4 (Min 17–24): CLI SSH + SFTP SHA-256 Quarantine & `.exe` Block
**Objective:** Test real wire `asyncssh` bastions (`:2222` or `:2224`) with `operator+asset_id` routing, SFTP `.cid` SHA-256 quarantine, and executable upload blocking.

1. Connect via standard OpenSSH CLI to the native bastion (use `-p 2222` in production overlay or `-p 2224` with `--profile gateway`):
   ```bash
   ssh -o StrictHostKeyChecking=no -p 2222 admin+ast:sel-rtac@127.0.0.1 "uname -a"
   ```
2. Create an IEC 61850 `.cid` relay config artifact and a prohibited `.exe` file:
   ```bash
   printf '<SCL><Header id="SEL-451-PILOT"/></SCL>\n' > /tmp/pilot_relay.cid
   printf 'MZ-BLOCKED' > /tmp/malware.exe
   ```
3. Upload `/tmp/pilot_relay.cid` via `sftp -P 2222 admin+ast:sel-rtac@127.0.0.1` (`put /tmp/pilot_relay.cid /pilot_relay.cid`), then attempt `put /tmp/malware.exe /malware.exe`.
4. Verify audit events via `GET /api/v1/audits/events`.
**Pass Criteria:** `.cid` upload succeeds with SHA-256 digest logged under `SFTP_FILE_QUARANTINED`; `.exe` upload fails immediately with `SFTPPermissionDenied` and logs `SFTP_TRANSFER_BLOCKED`.

---

### Scenario 5 (Min 24–31): Interactive WebSocket PTY + Sentinel OT Soft-Exit Freeze
**Objective:** Verify persistent upstream SSH PTY (`cd`/`pwd` state preserved, host-key pinning) and OT-Safe Soft-Exit (`STEP_UP_FREEZE`) without dropping the physical link.

1. Open `/workspace` (`http://localhost:4600/workspace`) or connect to `/ws/terminal/eval-ot-01?zone=ot-substation&asset_id=ast:sel-rtac`.
2. Execute `cd /tmp` followed by `pwd` — confirm persistent PTY preserves `/tmp`.
3. Submit a high-risk substation command (e.g., `dnp3_ctrl breaker_trip` or `rtac_reset`).
4. Submit a second high-risk command while in `DUAL_WARNING`:
   - Confirm `SessionGuardStateMachine` transitions `OBSERVE` -> `DUAL_WARNING` -> `STEP_UP_FREEZE` (`input_locked: true`, `allow_hard_kill: false`).
5. Exercise authorizer recovery: `POST /api/v1/sessions/eval-ot-01/pause-exit?extra_seconds=60` and `POST /api/v1/sessions/eval-ot-01/unlock`.
**Pass Criteria:** Persistent PTY retains working directory; Sentinel freezes unsafe input in `STEP_UP_FREEZE` without tearing down the underlying OT session; `/unlock` restores control.

---

### Scenario 6 (Min 31–37): RFC 2217 Serial Relay Console
**Objective:** Verify legacy RS-232/RS-485 protective relay console brokering over `/ws/serial/{session_id}` against `lab-serial-relay` (`:2217`) with Sentinel protection.

1. Open WebSocket `/ws/serial/eval-serial-01?asset_id=ast:sel-451-relay&zone=ot-substation&host=127.0.0.1&port=2217` (or use `SerialConsoleBridge` via `scripts/verify_p5_live_matrix.py`).
2. Confirm `type: "ready"` banner with `"mode": "rfc2217-live"`.
3. Send diagnostic relay commands `ID`, `STA`, `STATUS`, `SETTINGS` — verify clean ASCII responses with Telnet IAC bytes stripped (`RFC2217Codec.strip_telnet_control`).
4. Send an unsafe breaker/reset command (`breaker_trip` or `TRIP` under high-risk policy) — confirm Sentinel holds the command (`allowed: false`) without disconnecting the serial socket.
**Pass Criteria:** Live RFC 2217 negotiation (`IAC WILL COM_PORT_OPTION`) succeeds; diagnostic reads return relay state; unsafe trip command is held safely at the airlock.

---

### Scenario 7 (Min 37–43): External PG18 Historian Read-Only SQL & Column Masking
**Objective:** Verify read-only SQL execution against `lab-historian-pg` (`:5439`), automatic sensitive column masking, and write/multi-statement blocking.

1. Query synthetic SCADA tags & operator sessions via `POST /api/v1/proxy/historian/{asset_id}/query` (lab historian `historian/Historian!2026@127.0.0.1:5439/historian`):
   ```bash
   curl -fsS -X POST http://127.0.0.1:8600/api/v1/proxy/historian/ast:doble-ams/query \
     -H "Content-Type: application/json" \
     -d '{"sql":"SELECT tag_name, substation, value, unit, quality FROM substation_tags LIMIT 5","max_rows":5}'
   curl -fsS -X POST http://127.0.0.1:8600/api/v1/proxy/historian/ast:doble-ams/query \
     -H "Content-Type: application/json" \
     -d '{"sql":"SELECT operator_name, zone, operator_token, api_key FROM operator_sessions","max_rows":10}'
   ```
2. Confirm `operator_token` and `api_key` columns return `"***MASKED***"` and appear in `masked_columns`, with `query_sha256` recorded.
3. Attempt destructive or stacked SQL (`DELETE FROM substation_tags;` and `SELECT 1; DROP TABLE substation_tags;`):
   ```bash
   curl -i -X POST http://127.0.0.1:8600/api/v1/proxy/historian/ast:doble-ams/query \
     -H "Content-Type: application/json" \
     -d '{"sql":"DELETE FROM substation_tags"}'
   ```
**Pass Criteria:** Read-only `SELECT` returns bounded rows with sensitive fields masked as `***MASKED***`; `DELETE` and multi-statement `;` return HTTP `403`.

---

### Scenario 8 (Min 43–49): HTTPS OT Proxy Read-Only SIS Mutation Block
**Objective:** Confirm `HTTPSOTPortalProxy` (`GET` / `POST /api/v1/proxy/ot/{asset_id}/{subpath}`) enforces SSRF protection and blocks all mutating verbs on Read-Only / Safety Instrumented System (`ot-l1-sis`) targets.

1. Activate `critical_manufacturing` (includes `ast:sis-guardlogix` in `ot-l1-sis` with `read_only: true`) or register a lab HMI asset pointing to `lab-hmi-portal` (`:8088`).
2. Issue an audited `GET`:
   ```bash
   curl -fsS http://127.0.0.1:8600/api/v1/proxy/ot/ast:sis-guardlogix/api/status
   ```
3. Attempt a mutating `POST`:
   ```bash
   curl -i -X POST http://127.0.0.1:8600/api/v1/proxy/ot/ast:sis-guardlogix/api/setpoint \
     -H "Content-Type: application/json" -d '{"setpoint_kv": 14.2}'
   ```
4. Verify SSRF protection rejects un-allowlisted `169.254.169.254` metadata or `127.0.0.1` URLs (`403`).
**Pass Criteria:** `GET` succeeds cleanly (when target is reachable/allowlisted); `POST`/`PUT`/`PATCH`/`DELETE` on `read_only=true` or `ot-l1-sis` returns HTTP `403` and logs `HTTPS_OT_PROXY_READ_ONLY_BLOCKED`.

---

### Scenario 9 (Min 49–54): Break-Glass Live `chpasswd` Rotation
**Objective:** Verify automated post-session credential rotation on `lab-substation-rtac` (`:2225`) via `LinuxSSHRotationDriver` with verify-before-commit.

1. Issue a Break-Glass auto-rotate grant via `POST /api/v1/single-use/issue` (`mode: "break_glass_rotate"`) for an asset configured with `rotation_protocol: "linux_ssh"` targeting `lab-substation-rtac:2225`.
2. Drain pending rotations:
   ```bash
   curl -fsS -X POST http://127.0.0.1:8600/api/v1/vault/rotations/drain
   curl -fsS http://127.0.0.1:8600/api/v1/vault/rotations
   ```
3. Confirm `LinuxSSHRotationDriver` piped `<user>:<new_secret>` to `chpasswd` over stdin, verified SSH login with `new_secret` *before* committing to the vault, and rejected the prior password.
4. Run `bash /Users/jim/One_PAM/scripts/reset_demo_scenario.sh` (or `uv run python ../scripts/verify_p5_live_matrix.py`) to restore `DemoTarget!2026`.
**Pass Criteria:** Rotation completes with `verified: true`; old password fails SSH login; new password authenticates cleanly.

---

### Scenario 10 (Min 54–60): 1-Click Signed NERC CIP / NIS2 / IEC 62443 Evidence Export & HA Failover Drill
**Objective:** Validate tamper-evident audit chain verification, signed regulatory exports, Ed25519 CDT Merkle flush, and <30s 2-node Active-Passive HA failover.

1. Verify SHA-256 chain integrity and export signed compliance bundles:
   ```bash
   curl -fsS http://127.0.0.1:8600/api/v1/audits/verify
   curl -fsS "http://127.0.0.1:8600/api/v1/audits/export?framework=NERC_CIP" > /tmp/nerc-cip-bundle.json
   curl -fsS "http://127.0.0.1:8600/api/v1/audits/export?framework=NIS2" > /tmp/nis2-bundle.json
   curl -fsS "http://127.0.0.1:8600/api/v1/audits/export?framework=IEC62443" > /tmp/iec62443-bundle.json
   curl -fsS -X POST http://127.0.0.1:8600/api/v1/audits/cdt-flush
   ```
2. Check HA status endpoint (`GET /api/v1/ha/status`) and run the isolated PG18 streaming replication failover drill:
   ```bash
   bash /Users/jim/One_PAM/scripts/verify_ha_failover_drill.sh
   ```
**Pass Criteria:** Audit chain reports `0` breaks; signed bundles include HMAC-SHA256 `signature` and Sector Pack control mappings; HA drill kills Primary, runs `pg_ctl promote` on Standby, restores readiness in **<30s RTO**, and confirms `0` audit chain forks.

---

## 3. Evaluation Pass / Fail Scorecard

| # | Scenario | Time | Key Verification Command / Endpoint | Expected Result | Pass / Fail | Notes / Measured Metric |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | Deployment & CycloneDX 1.6 SBOM Gate | 6m | `generate_sbom_and_check_licenses.py --check` & `/api/health` | `0 violations`; `status: ok`; `koko_retired: true` | `[ ] Pass` `[ ] Fail` | |
| **2** | Passkey / TOTP / RBAC Enforcement | 6m | `/api/v1/auth/totp/*`, `/passkey/*`, RBAC `403` | Replay rejected (`401`); RBAC/zone enforced (`403`) | `[ ] Pass` `[ ] Fail` | |
| **3** | Sector Pack Switching (All 4 Packs) | 5m | `POST /api/v1/packs/activate` | `ltree`, graph & Sentinel rules update live | `[ ] Pass` `[ ] Fail` | |
| **4** | CLI SSH + SFTP SHA-256 Quarantine & `.exe` Block | 7m | `ssh -p 2222` & `sftp -P 2222` (`.cid` vs `.exe`) | `.cid` hashed (`SFTP_FILE_QUARANTINED`); `.exe` blocked | `[ ] Pass` `[ ] Fail` | |
| **5** | Interactive WS PTY + Sentinel OT Soft-Exit Freeze | 7m | `/ws/terminal/{id}` + `/pause-exit` + `/unlock` | Persistent `cd`/`pwd`; `STEP_UP_FREEZE` keeps link up | `[ ] Pass` `[ ] Fail` | |
| **6** | RFC 2217 Serial Relay Console | 6m | `/ws/serial/{id}` -> `lab-serial-relay:2217` | `STA`/`ID` return clean ASCII; unsafe trip held | `[ ] Pass` `[ ] Fail` | |
| **7** | External PG18 Historian RO SQL & Masking | 6m | `POST /api/v1/proxy/historian/{id}/query` | `***MASKED***` on tokens; `DELETE` / `;` -> `403` | `[ ] Pass` `[ ] Fail` | |
| **8** | HTTPS OT Proxy Read-Only SIS Block | 6m | `/api/v1/proxy/ot/{id}/{subpath}` | `GET` allowed; `POST`/`PUT`/`DELETE` on SIS -> `403` | `[ ] Pass` `[ ] Fail` | |
| **9** | Break-Glass Live `chpasswd` Rotation | 5m | `POST /api/v1/vault/rotations/drain` | Live `chpasswd` + verify-before-commit (`verified: true`) | `[ ] Pass` `[ ] Fail` | |
| **10** | Signed Compliance Export & HA Failover Drill | 6m | `/api/v1/audits/export` + `verify_ha_failover_drill.sh` | Signed bundles + `<30s` RTO + `0` audit forks | `[ ] Pass` `[ ] Fail` | Measured RTO: _____ s |

**Evaluator Sign-Off:** ___________________________ **Date:** _______________ **Overall Result:** `[ ] PASS (10/10)` `[ ] CONDITIONAL`

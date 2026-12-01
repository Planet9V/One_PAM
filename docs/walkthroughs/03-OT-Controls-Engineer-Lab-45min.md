# Eigenia Airlock v2.1.0 — OT Controls & Substation Engineer Lab (45-Minute Walkthrough)

**Audience:** OT Controls Engineers, Substation Automation / Protection Engineers, SCADA Administrators, OT Systems Integrators  
**Duration:** 45 Minutes  
**Environment:** Single-VM 16 GB RAM Lab Stack (`docker/docker-compose.yml` + `docker/docker-compose.lab.yml`)  
**Lab Ports:** Web `4600` · API `8600` · Native SSH `2222`/`2224` · Lab RTAC `2225` · Lab Serial `2217` · Lab Historian PG18 `5439` · Lab HMI `8088`

---

## Lab Objectives & Timing

| Module | Time | Focus Area | Lab Target / Gateway |
| :--- | :--- | :--- | :--- |
| 1 | Min 0–7 | Modular Single-Tenant Sector Packs | `default_ci`, `electric_coop`, `critical_manufacturing`, `water_utility` |
| 2 | Min 7–16 | Native CLI SSH (`-p 2222`/`2224`) & SFTP `.cid` Quarantine | `NativeSSHGateway` -> `lab-substation-rtac` (`:2225`) |
| 3 | Min 16–23 | RFC 2217 Serial & Telnet Protective Relay Bridge | `/ws/serial/{session_id}` -> `lab-serial-relay` (`:2217`) |
| 4 | Min 23–31 | External Historian Read-Only SQL & Column Masking | `HistorianQueryProxy` -> `lab-historian-pg` (`:5439`) |
| 5 | Min 31–38 | Audited HTTPS OT Reverse Proxy & Read-Only SIS Guard | `HTTPSOTPortalProxy` -> `lab-hmi-portal` (`:8088`) |
| 6 | Min 38–45 | Post-Session Linux / Switch Live Credential Rotation | `LinuxSSHRotationDriver`, `NetworkSwitchSSHRotationDriver` |

---

## Module 1: Modular Single-Tenant Sector Packs (Min 0–7)

Instead of deploying dozens of unused protocols, Airlock activates **one declarative JSON Sector Pack** (`api/src/onepam/packs/*.json`) matching your physical facility:

| Pack ID | Sector | Key Zones (`safe_mode_zones`) | Pre-Mapped Assets & Threat Rules |
| :--- | :--- | :--- | :--- |
| `default_ci` | General Critical Infrastructure | `ot-scada`, `ot-dmz`, `scada`, `ot-substation`, `ot-derms`, `ot-wtp` | `ast:pg-core`, `ast:k8s-ctrl`, `ast:scada-hmi`, `ast:erp-mssql` |
| `electric_coop` | Electric Utility (G&T / Distribution Co-op) | `ot-substation`, `ot-ems`, `ot-derms`, `ot-dmz`, `ot-ami`, `ot-scada` | `ast:sel-rtac`, `ast:sel-451-relay`, `ast:derms-ctrl`, `ast:substation-ews`, `ast:doble-ams`, `ast:ami-headend`; blocks `dnp3_ctrl` / `iec61850_goose` / `breaker_trip` & `rtac_reset` / `clear_cid` |
| `critical_manufacturing` | Discrete & Continuous Manufacturing | `ot-l1-sis`, `ot-l2-plc`, `ot-l3-mes`, `ot-l35-dmz`, `ot-scada` | `ast:deltav-dcs`, `ast:plc-ews`, `ast:pi-historian`, `ast:sis-guardlogix` (`read_only: true`); blocks `plc_stop` / `clear_ladder` / `bypass_interlock` / `sis_write` |
| `water_utility` | Water & Wastewater (AWIA §1433) | `ot-wtp`, `ot-wwtp`, `ot-rtu`, `ot-dmz`, `ot-scada` | `ast:chlorine-dosing`, `ast:lift-station-rtu`, `ast:clearwell-lims`; blocks `modbus_write_coil` / `naocl_setpoint` / `chlorine_dose` |

### Hands-On Steps
1. Open **`http://localhost:4600/packs`** or list available packs via API:
   ```bash
   curl -fsS http://127.0.0.1:8600/api/v1/packs | python3 -m json.tool
   ```
2. Activate the **Electric Cooperative Community Pack**:
   ```bash
   curl -fsS -X POST http://127.0.0.1:8600/api/v1/packs/activate \
     -H "Content-Type: application/json" \
     -d '{"pack_id":"electric_coop"}'
   ```
3. Inspect `protocol_gaps`, `extra_rules`, and `compliance_controls` returned by `GET /api/v1/packs/active` and confirm `GET /api/v1/assets/tree` now reflects the `coop.*` PostgreSQL `ltree` hierarchy (`coop.ot_dmz`, `coop.ems_dms`, `coop.substation_scada`, `coop.derms`, `coop.ami_metering`).

---

## Module 2: Native CLI SSH (`-p 2222`/`2224`) & SFTP `.cid` Quarantine (Min 7–16)

Airlock v2.1.0 replaces the GPLv3 `jumpserver/koko` container with a native Apache-2.0 `asyncssh` bastion (`onepam.gateways.ssh_server`) backed by persistent AES-256-GCM encrypted Ed25519 host keys (`HostKeyStore` in PostgreSQL 18 `pam_gateway_host_keys`).

### Hands-On Steps
1. Confirm the native gateway is active (`GET /api/v1/gateways/status`):
   ```bash
   curl -fsS http://127.0.0.1:8600/api/v1/gateways/status | python3 -m json.tool
   ```
   Verify `"koko_retired": true`, `"license_posture": "Apache-2.0"`, and `"sftp_sha256_quarantine": true`.
2. **Bastion Username Routing:** `parse_bastion_target_username` routes either `operator+asset_id` or `operator@asset_id` (e.g., `admin+ast:sel-rtac`). Connect via standard OpenSSH CLI (port `2222` when `AIRLOCK_NATIVE_SSH_GATEWAY_ENABLED=true` on the API service, or port `2224` when running `--profile gateway`):
   ```bash
   ssh -o StrictHostKeyChecking=no -p 2222 admin+ast:sel-rtac@127.0.0.1 "uptime"
   ```
   Also test single-use token authentication by passing a `sut_*` / `AL-*` `one_time_ssh_password` issued via `/api/v1/single-use/issue`.
3. **SFTP Relay CID Staging & Executable Quarantine:**
   - Create a synthetic IEC 61850 `.cid` file (`feeder_451.cid`) and a forbidden executable (`payload.exe`):
     ```bash
     printf '<SCL><Header id="SEL451-FEEDER1"/></SCL>\n' > /tmp/feeder_451.cid
     printf 'MZ-TEST-BINARY' > /tmp/payload.exe
     ```
   - Upload `feeder_451.cid` via `sftp -P 2222 admin+ast:sel-rtac@127.0.0.1`:
     - `AirlockSFTPQuarantineServer` stages the bytes in memory (up to `max_upload_bytes = 25 MiB`), computes the **SHA-256 hex digest**, archives to encrypted storage (`quarantine/native-sftp/<hash>_feeder_451.cid`), and records **`SFTP_FILE_QUARANTINED`** in the hash-chained audit ledger (`GET /api/v1/audits/events`).
   - Attempt to upload `payload.exe` (or `.dll`, `.ps1`, `.bat`, `.cmd`, `.vbs`, `.msi`):
     - Blocked immediately on `open()` with `SFTPPermissionDenied` and logged as **`SFTP_TRANSFER_BLOCKED`** (mapped to NERC CIP-010-4 R1 baseline integrity).

---

## Module 3: RFC 2217 Serial & Telnet Protective Relay Bridge (Min 16–23)

Legacy protective relays (`ast:sel-451-relay`) and cellular lift-station RTUs (`ast:lift-station-rtu`) expose serial RS-232/RS-485 terminal servers speaking Telnet IAC + RFC 2217 `COM-PORT-OPTION` (option 44).

### Hands-On Steps
1. Inspect `SerialConsoleBridge` (`api/src/onepam/gateways/serial_bridge.py`) and the WebSocket route `/ws/serial/{session_id}`:
   - Negotiates `IAC WILL COM_PORT_OPTION (44)` and `SET-BAUDRATE` (`9600` baud default), strips Telnet IAC control sequences (`RFC2217Codec.strip_telnet_control`), and evaluates every operator line through Sentinel Tier-1A + `SessionGuardStateMachine`.
2. Connect to `/ws/serial/lab-relay-01?asset_id=ast:sel-451-relay&zone=ot-substation&host=lab-serial-relay&port=2217` (or `127.0.0.1:2217` from host verification scripts):
   - Send safe diagnostic commands: `ID`, `STA`, `STATUS`, `SETTINGS`.
   - Confirm clean ASCII relay telemetry returns (`allowed: true`, `guard_phase: "OBSERVE"`).
3. Send a high-risk command (e.g., `breaker_trip` or `rtac_reset`):
   - Confirm Sentinel + OT Safe-Mode returns `allowed: false`, transitions to `DUAL_WARNING` / `STEP_UP_FREEZE` (`[sentinel:...] Serial command held`), and **never forwards the destructive frame** to the relay socket while keeping the TCP bridge healthy.

---

## Module 4: External Historian Read-Only SQL & Column Masking (Min 23–31)

Controls and reliability engineers need tag history without direct database credentials or risk of mutating plant historians.

### Hands-On Steps
1. Review the lab historian target (`lab-historian-pg` on port `5439`, DB `historian`, user `historian`, password `Historian!2026`, seeded with 10,000 rows in `substation_tags` and sensitive `operator_token` / `api_key` columns in `operator_sessions`).
2. Register or target a PostgreSQL historian asset with `historian_engine: "postgresql"` and `historian_dsn_ref` pointing to a vaulted DSN (or run via `POST /api/v1/proxy/historian/{asset_id}/query`):
   ```bash
   curl -fsS -X POST http://127.0.0.1:8600/api/v1/proxy/historian/ast:doble-ams/query \
     -H "Content-Type: application/json" \
     -d '{"sql":"SELECT operator_name, zone, operator_token, api_key FROM operator_sessions","max_rows":10}' \
     | python3 -m json.tool
   ```
   - Verify `ExternalPostgresHistorianConnector` executes inside `conn.transaction(readonly=True)` with `default_transaction_read_only = on` and `statement_timeout = 5000ms`.
   - Verify any column matching `password|passwd|secret|token|ssn|api_key|credential|private_key|hash|salt` is returned as **`"***MASKED***"`** and listed in `masked_columns`, alongside `query_sha256`.
3. Test **Write & Injection Blocking** (`HistorianSQLGuard.validate_readonly`):
   - Send `DELETE FROM substation_tags;` or `SELECT 1; DROP TABLE substation_tags;`:
   - Confirm HTTP **`403 Forbidden`** is returned (`Write or administrative SQL keyword 'DELETE' blocked` / `Stacked multi-statement SQL queries are prohibited on OT historians`).
4. Note built-in support for **AVEVA PI Web API** (`PIWebAPIHistorianConnector`, HTTP `GET` only) and **Microsoft SQL Server** (`MSSQLHistorianConnector` via MIT `python-tds` with `READ UNCOMMITTED` + `ROWCOUNT`).

---

## Module 5: Audited HTTPS OT Reverse Proxy & Read-Only SIS Guard (Min 31–38)

Modern DERMS inverters, Ignition/VTScada web HMIs, and Safety Instrumented System (SIS) diagnostic portals run over HTTP/HTTPS inside isolated OT VLANs.

### Hands-On Steps
1. Review SSRF and Read-Only protections in `HTTPSOTPortalProxy` (`api/src/onepam/gateways/https_ot_proxy.py`):
   - `validate_ot_proxy_url` rejects non-HTTP(S) schemes, embedded credentials (`user:pass@`), link-local cloud metadata (`169.254.0.0/16`, `fe80::/10`), and un-allowlisted `localhost`/loopback targets (`AIRLOCK_HTTPS_PROXY_ALLOWED_HOSTS`).
   - Strips hop-by-hop headers and `Cookie`/`Set-Cookie` isolation across the proxy boundary.
2. Proxy a `GET` request to an operational web console (`GET /api/v1/proxy/ot/{asset_id}/api/status`):
   - Confirm JSON telemetry from `lab-hmi-portal` (`:8088`) returns HTTP `200` and is audited cleanly.
3. Switch to `critical_manufacturing` (which registers `ast:sis-guardlogix` with `zone: "ot-l1-sis"`, `read_only: true`) or mark an asset `read_only: true`:
   - Attempt a mutating `POST /api/v1/proxy/ot/ast:sis-guardlogix/api/setpoint` with `{"setpoint_kv": 14.2}`:
   - Confirm HTTP **`403 Forbidden`** (`Asset 'ast:sis-guardlogix' (ot-l1-sis) is Read-Only; HTTP POST blocked.`) and audit event **`HTTPS_OT_PROXY_READ_ONLY_BLOCKED`** recorded before any packet reaches the SIS endpoint.

---

## Module 6: Post-Session Linux & OT Switch Live Credential Rotation (Min 38–45)

After a break-glass maintenance window closes, Airlock rotates target credentials and **verifies login with the new password before overwriting the AES-256-GCM / OpenBao vault** (preventing locked-out RTACs or switches).

### Supported Live Rotation Drivers (`api/src/onepam/accounts/drivers.py` & `drivers_targets.py`)
- **`linux_ssh` (`LinuxSSHRotationDriver`):** Connects via `asyncssh` (with `verify_host_key_fingerprint` pinning), pipes `<user>:<new_secret>` to `chpasswd` (or `sudo -n chpasswd`) via stdin (never in process args), opens a fresh SSH verification connection with `new_secret`, and only then commits `mark_rotated()`.
- **`network_ssh` (`NetworkSwitchSSHRotationDriver`):** Supports **Cisco IE (IOS-XE)** (`configure terminal` -> `username <u > privilege 15 secret <pw>` -> `write memory`) and **Siemens RuggedCom ROS** (`admin` -> `users` -> `passwd <u> <pw> <pw>`), followed by live SSH re-login verification.
- **`ad_ldaps` (`ActiveDirectoryLDAPSRotationDriver`):** Modifies UTF-16LE `unicodePwd` strictly over TLS-verified `ldaps://` and verifies re-bind.
- **`postgres` / `mssql`:** Parameterized `pg_temp.airlock_rotate_pw` or `ALTER LOGIN` with verification.

### Hands-On Steps
1. Inspect `lab-substation-rtac` (`:2225`, username `airlock-ops`, initial password `DemoTarget!2026`).
2. Issue a `break_glass_rotate` grant (`POST /api/v1/single-use/issue`) for an asset configured with `rotation_protocol: "linux_ssh"` and trigger rotation drain (`POST /api/v1/vault/rotations/drain`).
3. Inspect `GET /api/v1/vault/rotations` to confirm `verified: true` and verify the old password no longer works on `:2225`, while the new vaulted secret authenticates cleanly.
4. Run `bash /Users/jim/One_PAM/scripts/reset_demo_scenario.sh` at the end of the lab to restore the pristine demo state.

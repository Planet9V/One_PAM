# Eigenia Airlock v2.6: Hands-On OT and CISO Lab Evaluation Guide (60 minutes)

**For:** OT controls engineers, substation automation engineers, CISOs, security architects, partner integrators
**Duration:** 60 minutes, 10 timed scenarios and a pass/fail scorecard
**Release:** Eigenia Airlock v2.6 (Apache-2.0, zero GPLv3, AGPL, or SSPL components)

What changed in **v2.6** from earlier releases: the lab overlay (`docker/docker-compose.lab.yml`) now includes **`lab-coop-plc`** (real 60 Hz 69kV/13.8kV grid physics exposing **Modbus TCP `5020`**, **DNP3 `20000`**, **OPC-UA `4840`**, **IEC 61850 `10200`**, and an SVG SCADA HMI on `8089`) and **`lab-traffic-gen`** (auto-registers assets & generates live OT/Sentinel telemetry), toggleable anytime via `./scripts/airlock-lab.sh`. The console adds a Role-First Workspace (`/workspace`), persistent **Ticket Desk** (`/tickets`), **4-Stage Visual Workflow Studio** (`/workflows`), **Zero-Dep Email Bus**, single-use **Guest Vendor Airlock** (`/share/[shareId]`), and toggleable **Airlock Concierge AI** (`/concierge`).

---

## 1. Lab architecture and prerequisites

One Linux VM (4 vCPU, 16 GB RAM, 100 GB SSD; sizing guidance for the lab, not a measured minimum) runs the control plane (`docker/docker-compose.yml`) with the simulator overlay (`docker/docker-compose.lab.yml`). No production asset is touched.

```text
  Evaluator browser and CLI ──► Eigenia Airlock control plane (Win11/WSL2, Linux, or Pi 5)
                                ├── Web console :4600 · API :8600 · Caddy TLS :443
                                ├── Native SSH/SFTP gateway :2224 (--profile gateway)
                                ├── Layer-7 OT Proxy (Modbus/DNP3/OPC-UA/IEC 61850) & Email Bus
                                └── PostgreSQL 18 (pgvector, ltree) · Valkey 8 · Sentinel & Concierge AI
                                          │
      ┌───────────────────────┬───────────┴──────────────┬──────────────────────┬────────────────────┐
      ▼                       ▼                          ▼                      ▼                    ▼
 lab-substation-rtac     lab-serial-relay           lab-historian-pg       lab-hmi-portal       lab-coop-plc (+ traffic-gen)
 OpenSSH :2225           RFC 2217 relay :2217       PG18, 10k tags :5439   HTTP HMI :8088       SVG HMI :8089 · Modbus :5020 · DNP3 :20000
```

> **Hardened Public Demo Mode:** When exposing a lab publicly (e.g., `demo.eigenia.nl`), layer [`docker/docker-compose.public-demo.yml`](../../docker/docker-compose.public-demo.yml) so **only ports `80` and `443` on Caddy** are open externally and all raw lab ports stay private inside `airlock_net`.

### Port map (Local Dev Overlay)

| Service | Container | Local Dev Port | Purpose |
| :--- | :--- | :--- | :--- |
| Web console | `onepam-web` | `4600` | `/`, `/workspace`, `/tickets`, `/workflows`, `/approvals`, `/concierge`, `/audits`, `/admin/*` |
| Control plane API | `onepam-api` | `8600` | REST `/api/v1/*`, WebSockets `/ws/terminal/*`, `/ws/serial/*`, `/ws/rdp/*` |
| Native SSH/SFTP gateway | `onepam-ssh-gateway` | `2224` | `--profile gateway`. Port `2222` is published only by `docker-compose.prod.yml` |
| Lab RTAC | `lab-substation-rtac` | `2225` | OpenSSH target, user `airlock-ops`, lab password `DemoTarget!2026` |
| Lab serial relay | `lab-serial-relay` | `2217` | Telnet RFC 2217 relay simulator (`ID`, `STA`, `STATUS`, `SETTINGS`, `TRIP`) |
| Lab historian | `lab-historian-pg` | `5439` | `substation_tags` (10,000 rows) and `operator_sessions` |
| Lab HMI | `lab-hmi-portal` | `8088` | `GET /api/status`, `POST /api/setpoint` |
| Lab Co-op PLC | `lab-coop-plc` | `8089`, `5020`, `20000`, `4840`, `10200` | Real 60 Hz substation HMI + Modbus TCP, DNP3, OPC-UA, IEC 61850 |
| Lab Traffic Generator | `lab-traffic-gen` | *(internal)* | Auto-registers lab assets & Vault accounts; generates continuous polling & Sentinel events |

### Prerequisites

- Docker Engine 24+ and Compose v2; `ssh`, `sftp`, `ssh-keygen`, `curl`, `jq`; Python 3.14+ or `uv`.
- In `docker/.env` (copied from `docker/.env.example`): a 32-byte base64 `AIRLOCK_MASTER_KEY`, your own `AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD` (12+ characters, upper, lower, digit, symbol) and **`AIRLOCK_AUTH_ENFORCED=true`**. The development default is `false`, which turns every caller into an administrator and makes the role checks meaningless.
- Lab passwords in this guide are the simulators' published defaults. Never reuse them.

Helper used below (run once per shell):

```bash
export AL=http://127.0.0.1:8600
TOKEN=$(curl -fsS -X POST $AL/api/v1/auth/login -H 'Content-Type: application/json' \
  -d "{\"username\":\"admin\",\"password\":\"$AIRLOCK_BOOTSTRAP_ADMIN_PASSWORD\"}" | jq -r .access_token)
api() { curl -fsS -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' "$@"; }
```

---

## 2. The 60-minute protocol

### Scenario 1 (min 0 to 6): Deploy, SBOM gate, health and diagnostics

1. Run the license gate, then start the stack, the simulators and the gateway and ops profiles:
   ```bash
   python3 scripts/generate_sbom_and_check_licenses.py --repo-root . --output /tmp/airlock-sbom.json --check
   docker compose -f docker/docker-compose.yml -f docker/docker-compose.lab.yml --env-file docker/.env \
     --profile gateway --profile ops up -d --build
   ```
2. Check health, setup state and diagnostics:
   ```bash
   curl -fsS $AL/api/health | jq '.status'
   curl -fsS $AL/api/v1/setup/status | jq '{setup_complete, checks}'
   api $AL/api/v1/admin/diagnostics | jq '{version, sbom_components, sbom_violations, ssh_host_fingerprint, ha}'
   ```

**Pass:** the gate prints `0 violations`; health is `ok`; diagnostics report the current release version and an SSH host fingerprint. `setup_complete` is `true` when bootstrap admin is seeded on start.
*Optional:* toggle the lab anytime post-install using `./scripts/airlock-lab.sh enable|status|disable`.

### Scenario 2 (min 6 to 12): Identity, MFA and roles

1. At `/admin/users`, create `auditor1` with role `ReadOnly`. Then open the seeded demo approver `elena` and set a new password and the `ReadOnly` role. Do not delete it: v2.2.0 re-creates a deleted `elena` with its built-in password on the next start.
2. Sign in as `auditor1` and try two privileged calls:
   ```bash
   RO=$(curl -fsS -X POST $AL/api/v1/auth/login -H 'Content-Type: application/json' \
     -d '{"username":"auditor1","password":"<auditor1 password>"}' | jq -r .access_token)
   curl -s -o /dev/null -w '%{http_code}\n' -X POST $AL/api/v1/packs/activate \
     -H "Authorization: Bearer $RO" -H 'Content-Type: application/json' -d '{"pack_id":"water_utility"}'
   curl -s -o /dev/null -w '%{http_code}\n' "$AL/api/v1/audits/export?framework=NIS2" -H "Authorization: Bearer $RO"
   ```
3. Enroll TOTP for `auditor1` (`POST /api/v1/auth/totp/enroll`, then `/verify`) and send the same code twice inside one 30-second window. Keep MFA off `admin` for this lab: the helper above sends no `totp_code`.
4. At `/account`, register a passkey on your own device, then delete it.
5. As `admin`, reset `auditor1`'s MFA at `/admin/users` (`POST /api/v1/auth/users/auditor1/reset-mfa`).

**Pass:** both ReadOnly calls `403`; the replayed TOTP code `401`; user create, update and MFA reset each appear in `/audits`.

### Scenario 3 (min 12 to 16): Sector packs

Switch packs before you register lab targets: activating a pack replaces the asset list in the console.

```bash
for P in critical_manufacturing water_utility default_ci electric_coop; do
  api -X POST $AL/api/v1/packs/activate -d "{\"pack_id\":\"$P\"}" | jq -r '.id // .pack_id // .status'
done
```

**Pass:** each call returns `200`; the asset tree, graph and Sentinel rules change with the pack; `SECTOR_PACK_ACTIVATED` is in the audit ledger. Finish on `electric_coop`.

### Scenario 4 (min 16 to 24): Register the lab targets in the admin console (new in 2.2)

Use `/admin/vault` and `/admin/assets`, or the API calls below. They mirror what `scripts/verify_p5_live_matrix.py` builds.

1. Pin the RTAC host key: `ssh-keyscan -p 2225 127.0.0.1 2>/dev/null | ssh-keygen -lf - -E sha256` and copy the `SHA256:...` value.
2. Vault the credentials (the historian DSN is a vaulted secret):
   ```bash
   api -X POST $AL/api/v1/vault/accounts -d '{"asset_id":"ast:lab-rtac","username":"root","secret":"DemoTarget!2026"}' | jq -r .id   # ROOT_ID
   api -X POST $AL/api/v1/vault/accounts -d '{"asset_id":"ast:lab-rtac","username":"airlock-ops","secret":"DemoTarget!2026"}' | jq -r .id   # OPS_ID
   api -X POST $AL/api/v1/vault/accounts -d '{"asset_id":"ast:lab-historian","username":"historian","secret":"postgresql://historian:Historian!2026@lab-historian-pg:5432/historian"}' | jq -r .id   # DSN_ID
   ```
3. Register four assets (same schema for each; values below):

   | `id` | `address` | `zone` | Key fields |
   | :--- | :--- | :--- | :--- |
   | `ast:lab-rtac` | `lab-substation-rtac:2222` | `ot-substation` | `protocols ["SSH/SFTP"]`, `ssh_host_key_fingerprint` from step 1, `rotation_protocol "linux_ssh"`, `rotation_meta {"reconciler_account_id":"<ROOT_ID>","reconciler_username":"root"}` |
   | `ast:lab-relay` | `lab-serial-relay:2217` | `ot-substation` | `serial_host "lab-serial-relay"`, `serial_port 2217` |
   | `ast:lab-historian` | `lab-historian-pg:5432` | `ot-ems` | `historian_engine "postgres"`, `historian_dsn_ref "<DSN_ID>"` |
   | `ast:lab-sis` | `lab-hmi-portal:8080` | `ot-dmz` | `http_url "http://lab-hmi-portal:8080"`, `read_only true` |

   ```bash
   api -X POST $AL/api/v1/assets -d '{"id":"ast:lab-rtac","node_id":"node-substation","name":"Lab RTAC",
     "address":"lab-substation-rtac:2222","zone":"ot-substation","gateway":"airlock-native-gw",
     "protocols":["SSH/SFTP"],"platform":"Linux/RTAC","criticality":95,
     "ssh_host_key_fingerprint":"SHA256:<pinned>","rotation_protocol":"linux_ssh",
     "rotation_meta":{"reconciler_account_id":"<ROOT_ID>","reconciler_username":"root"}}'
   ```
4. Restart the standalone gateway so it loads the new assets: `docker compose ... restart ssh-gateway`.

**Pass:** the four assets show in `/admin/assets` and in the graph; `GET /api/v1/assets/ast:lab-rtac/connect-profile` lists its protocols and vaulted accounts without secrets; `GET /api/v1/assets` shows the pinned fingerprint; secrets are never shown in the console.

### Scenario 5 (min 24 to 31): CLI SSH and SFTP: raw terminal, recording, quarantine (updated in 2.2)

1. Connect through the gateway with your Airlock password: `ssh -p 2224 admin+ast:lab-rtac@127.0.0.1`.
2. Run `top`, quit with `q`; open `vi`, type, leave with `:q!`; start `sleep 30` and stop it with `Ctrl+C`. Then type `rm -rf /tmp/x` and `rtac_reset`.
3. Upload a relay file and a blocked file:
   ```bash
   printf '<SCL><Header id="SEL-451-LAB"/></SCL>\n' > /tmp/lab.cid; printf 'MZ' > /tmp/lab.exe
   sftp -P 2224 admin+ast:lab-rtac@127.0.0.1 <<< $'put /tmp/lab.cid /tmp/lab.cid\nput /tmp/lab.exe /tmp/lab.exe'
   ```
4. Find and download the recording: `api $AL/api/v1/storage/files | jq -r '.[].object_key' | grep '\.cast$'`, then `GET /api/v1/storage/files/<key>/download`.

**Pass:** full-screen tools and `Ctrl+C` work; the risky commands are held with a Sentinel message; `lab.cid` reaches the RTAC and is logged with its SHA-256 (`SFTP_FILE_QUARANTINED`); `lab.exe` is refused (`SFTP_TRANSFER_BLOCKED`); the `.cast` downloads and replays.
*Optional:* sign in with an OpenSSH user certificate issued by the Airlock SSH CA instead of a password.

### Scenario 6 (min 31 to 37): Browser terminal, soft exit and the live authorizer console

1. Open `/workspace`, connect to `ast:lab-rtac`, run `cd /tmp` then `pwd`.
2. Type `breaker_trip`, then `rtac_reset`.
3. In a second window, open `/approvals` as admin. The session is listed (`GET /api/v1/sessions/active`). Press **Pause exit**, then **Unlock**.

**Pass:** the shell keeps `/tmp`; the guard moves `OBSERVE` to `DUAL_WARNING` to `STEP_UP_FREEZE` (`input_locked: true`, `allow_hard_kill: false`) while the RTAC link stays open; pause and unlock work from the console and are audited.

### Scenario 7 (min 37 to 41): Serial relay console

At `/gateways`, open the serial console on `ast:lab-relay`. Send `ID`, `STA`, `SETTINGS`, then `TRIP`.

**Pass:** the bridge negotiates RFC 2217 and returns clean text (Telnet control bytes stripped); `TRIP` is held at the gateway and the serial socket stays open.

### Scenario 8 (min 41 to 46): Historian SQL: masking, row limit, write block

```bash
api -X POST $AL/api/v1/proxy/historian/ast:lab-historian/query \
  -d '{"sql":"SELECT operator_name, zone, operator_token, api_key FROM operator_sessions","max_rows":10}' | jq '{masked_columns, rows: (.rows|length)}'
api -X POST $AL/api/v1/proxy/historian/ast:lab-historian/query \
  -d '{"sql":"SELECT * FROM substation_tags","max_rows":5}' | jq '.rows|length'
curl -s -o /dev/null -w '%{http_code}\n' -X POST $AL/api/v1/proxy/historian/ast:lab-historian/query \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"sql":"DELETE FROM substation_tags"}'
```

**Pass:** `operator_token` and `api_key` come back as `***MASKED***`; the unbounded `SELECT` returns 5 rows (v2.2 wraps it in an outer limit); `DELETE` and stacked statements return `403`.

### Scenario 9 (min 46 to 50): HTTPS OT proxy on a read-only safety system

```bash
api $AL/api/v1/proxy/ot/ast:lab-sis/api/status
curl -s -o /dev/null -w '%{http_code}\n' -X POST $AL/api/v1/proxy/ot/ast:lab-sis/api/setpoint \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"setpoint_kv":14.2}'
```

**Pass:** `GET` is proxied and audited, with Airlock's own token stripped before the request goes upstream; `POST`, `PUT`, `PATCH` and `DELETE` return `403` and log `HTTPS_OT_PROXY_READ_ONLY_BLOCKED`.

### Scenario 10 (min 50 to 60): Rotation, audit evidence and the failover drill

1. Rotate the RTAC account now (v2.2 per-account rotation): `api -X POST $AL/api/v1/vault/accounts/<OPS_ID>/rotate | jq`. Then `ssh -p 2225 airlock-ops@127.0.0.1` with the old lab password.
2. Verify the chain and export evidence:
   ```bash
   api $AL/api/v1/audits/verify | jq
   api "$AL/api/v1/audits/export?framework=NERC_CIP" > /tmp/nerc-cip.json
   api -X POST $AL/api/v1/audits/cdt-flush | jq
   ```
3. Run the isolated database failover drill and reset the lab: `bash scripts/verify_ha_failover_drill.sh`, then `bash scripts/reset_demo_scenario.sh`.

**Pass:** rotation reports `verified: true` and the old password is refused; the chain shows `0` breaks; the bundle carries a signature and the pack's control mappings; the drill promotes the standby with `0` audit forks. Record the measured time: this drill runs two PostgreSQL containers on one host, so it measures database promotion, not a two-host failover. The 30-second target for a two-host Keepalived failover is a pilot gate.

### Optional add-ons (outside the 60 minutes and the scorecard)

- **Tickets, 4-Stage Workflows & Outbound Email (`/tickets`, `/workflows`, `/admin/settings`):** Open a work order in Ticket Desk, bind it to a 4-stage workflow, configure SMTP/Resend/SendGrid in `/admin/settings`, click **Send Test Email**, and mint a single-use **Guest Vendor Airlock** URL (`/share/[shareId]`).
- **Toggleable Airlock Concierge AI (`/concierge`):** Connect Ollama (`qwen3:8b`) or OpenRouter in `/admin/settings`, verify multi-turn ticket/JIT preparation with human confirmation, and test disabling Concierge via the admin toggle.
- **Layer-7 OT Industrial Proxy (`/gateways`):** Open the live SVG Co-op Grid HMI (`lab-coop-plc`) and inspect Modbus TCP / DNP3 / OPC-UA / IEC 61850 proxy rules.
- **Browser RDP/VNC:** Bring a Windows or xrdp host, register it with `protocols ["RDP (guacd)"]` and a vaulted account, start `--profile rdp`, and verify clipboard/file filters and `.guac` replay download.
- **The default `ot-scada` rule:** Move `ast:lab-historian` to zone `ot-scada` and repeat a query — it is refused until a 4-eyes JIT request is approved.

---

## 3. Pass/fail scorecard

| # | Scenario | Time | Key check | Expected | Result | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Deploy, SBOM, health, diagnostics | 6m | SBOM gate, `/api/health`, `/api/v1/admin/diagnostics` | 0 violations; `ok`; `v2.6` | [ ] Pass [ ] Fail | |
| 2 | Identity, MFA, roles | 6m | ReadOnly calls, TOTP replay, MFA reset | `403`; `401`; audited | [ ] Pass [ ] Fail | |
| 3 | Sector packs | 4m | `POST /api/v1/packs/activate` | 4 packs switch, audited | [ ] Pass [ ] Fail | |
| 4 | Register lab targets | 8m | `/admin/vault`, `/admin/assets` | 4 assets, host key pinned | [ ] Pass [ ] Fail | |
| 5 | CLI SSH and SFTP | 7m | `ssh`/`sftp -P 2224`, `.cast` download | TUI works; `.exe` blocked; recording | [ ] Pass [ ] Fail | |
| 6 | Soft exit and live console | 6m | `/workspace`, `/approvals` | Freeze without drop; pause and unlock | [ ] Pass [ ] Fail | |
| 7 | Serial relay console | 4m | `/gateways` serial on `ast:lab-relay` | Clean text; `TRIP` held | [ ] Pass [ ] Fail | |
| 8 | Historian SQL | 5m | `/api/v1/proxy/historian/...` | Masked; 5-row limit; `DELETE` `403` | [ ] Pass [ ] Fail | |
| 9 | HTTPS proxy, read-only SIS | 4m | `/api/v1/proxy/ot/ast:lab-sis/...` | `GET` ok; writes `403` | [ ] Pass [ ] Fail | |
| 10 | Rotation, evidence, failover drill | 10m | `/vault/accounts/{id}/rotate`, `/audits/*`, drill | Verified rotation; 0 breaks; 0 forks | [ ] Pass [ ] Fail | Drill time: _____ s |

**Evaluator sign-off:** OT / controls lead ______________ CISO / security lead ______________ Date ________ Result: [ ] PASS (10/10) [ ] HOLD

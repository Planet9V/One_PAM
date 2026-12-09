# 07 · Role-Based Training Curriculum (`v2.6`)

This structured curriculum enables trainers, partners, and internal security teams to onboard stakeholders on **Eigenia Airlock (`v2.6`)** + the **Virtual Electric Co-op SCADA Lab** (e.g., `https://demo.eigenia.nl` or `https://training.eigenia.nl`).

---

## Curriculum Overview (4 Tracks)

| Track | Audience | Duration | Format | Certification Artifact |
| :--- | :--- | :--- | :--- | :--- |
| **Track 1** | Facility Managers, General Managers & Board | **30 min** | Live Guided Demo + Q&A | Executive Readiness Sign-off |
| **Track 2** | OT Controls Engineers & External Vendors | **2 hours** | Hands-on Lab (`demo.eigenia.nl`) | Completed Ticket + 4-Protocol Drill |
| **Track 3** | IT Security Managers, Approvers & Auditors | **2 hours** | Workflow Studio + Red-Team Freeze + Audit Export | 4-Stage Workflow + Compliance Bundle |
| **Track 4** | Platform Admins, DevOps & Systems Integrators | **4 hours** | CLI / Docker / HA / Security Hardening | Port-Locked Lab + HA Failover + Test Email |

---

## Track 1 — Executive & General Manager Briefing (30 Minutes)

**Objectives:** Understand OT outage risk from standing vendor VPNs, how Airlock guarantees zero bricking, and how audit defensibility reduces regulatory overhead.

| Time | Module | Exercises & Talking Points |
| :--- | :--- | :--- |
| `0:00–0:10` | **Why OT Needs an Airlock** | Standing vendor passwords vs Zero Standing Privilege; why blind SSH/RDP kills risk substation/PLC bricking; Apache-2.0 single-tenant sovereignty. |
| `0:10–0:20` | **Role-First Command Tour** | Sign in on `/` as Executive -> review live compliance score, active maintenance tickets, open vendor passes, and Access Map (`/graph`) choke points. |
| `0:20–0:30` | **Live Risk & ROI Demo** | Watch a simulated high-risk command trigger Dual Warning + Step-Up Freeze cleanly; inspect auto-generated NERC CIP / NIS2 report (`/audits`) & Multi-Site Fleet (`/fleet`). |

---

## Track 2 — OT Controls Engineer & Vendor Operations (2 Hours)

**Prerequisites:** Named login or single-use Guest Vendor Pass on `demo.eigenia.nl`.

| Module | Time | Hands-On Lab Objectives |
| :--- | :--- | :--- |
| **2.1 Sign-In, MFA & Workspace** | 20m | Sign in at `/login`, inspect `/workspace` plain-language view, enroll TOTP/Passkey at `/account`. |
| **2.2 Tickets & JIT Requests** | 25m | Open a Work Order (`/tickets`) for `Valley Co-op Substation North`, submit a 30-min access request (`/requests`), or ask **Airlock Concierge** (`/concierge`) to draft it. |
| **2.3 Live OT Protocol Connections** | 45m | Connect via `/workspace` & `/gateways` (zero raw passwords):<br>1. SSH into `lab-substation-rtac` & inspect `/opt/substation/*.cid` files<br>2. Open RFC 2217 Serial console (`lab-serial-relay`) -> run `ID`, `STA`, `STATUS`<br>3. Open proxied SVG Grid HMI (`lab-coop-plc`) & inspect feeder telemetry<br>4. Run read-only SQL in `lab-historian-pg` (`SELECT ... LIMIT 20`) & observe column masking / write block |
| **2.4 Vendor Airlock & Soft-Exit** | 30m | Generate a Single-Use Vendor Pass (`/share/<id>`), connect in an incognito window, test an SFTP EICAR AV block, and experience a live **Dual Warning + Step-Up Freeze** safely. |

**Track 2 Pass Criteria:** Candidate completes all 4 protocol sessions inside time-boxed JIT without requesting raw vault credentials, and recovers safely from a Soft-Exit freeze.

---

## Track 3 — IT Security Manager, Approver & Auditor (2 Hours)

**Prerequisites:** Approver + SecurityAuditor persona access.

| Module | Time | Hands-On Lab Objectives |
| :--- | :--- | :--- |
| **3.1 Visual 4-Stage Workflow Studio** | 30m | Open `/workflows` and construct a 4-stage policy workflow: Ticket Intake -> Gateway/Layer-7 Restrictions -> 4-Eyes Approver Routing -> Post-Session Rotation. |
| **3.2 4-Eyes Approval & Email Alerts** | 25m | Approve a pending engineer request in `/approvals`, verify requester/approver notification dispatch, and inspect 6 ACL rules in `/policies`. |
| **3.3 Sentinel Red-Team & Soft-Exit** | 35m | Use `/sandbox` or a live terminal to submit base64-encoded / destructive payloads (`rm -rf`, `cat ... | base64 -d | sh`, `DROP TABLE`, unauthorized Modbus write coils). Trigger Tier-1 De-obfuscation + Tier-2/3 Sentinel alerts, then execute **Observe & Warn -> Step-Up Freeze** from `/approvals`. |
| **3.4 Forensics, Replay & Compliance** | 30m | Run semantic transcript search in `/sessions`, download `.cast` replay, verify advisory-locked SHA-256 hash chain + CDT Merkle root in `/audits`, and export signed NERC CIP / IEC 62443 / NIS2 evidence. |

**Track 3 Pass Criteria:** Candidate blocks a multi-step disguised attack without dropping the RTAC link, verifies zero audit-chain breaks, and produces a signed compliance bundle.

---

## Track 4 — Platform Admin, DevOps & Systems Integrator (4 Hours)

**Prerequisites:** Shell access to Docker / Linux / WSL2 host with `One_PAM` repo.

| Module | Time | Hands-On Lab Objectives |
| :--- | :--- | :--- |
| **4.1 Hardened Home Lab / Server Install** | 60m | Deploy Core + Lab + `docker/docker-compose.public-demo.yml` + `Caddyfile.public`. Verify `docker ps` shows **ONLY TCP `80`/`443` exposed** while all SCADA ports stay internal. |
| **4.2 Identity, Email Bus & Concierge AI** | 60m | Run `/setup` (or check config), configure `/admin/settings` Email Bus (`Send Test Email`), connect local RTX 5060 Ti Ollama (`qwen3:8b`) or OpenRouter, toggle Concierge on/off, and inspect SCIM 2.0 kill-switch endpoint. |
| **4.3 Discovery, Vault Rotation & FIPS** | 60m | Import sample OT asset inventory in `/admin/assets`, pin SSH host fingerprint (`SHA256:...`), test target-first password rotation in `/admin/vault`, and run NIST CAVP / AES-256-GCM FIPS self-test (`POST /api/v1/admin/fips/self-test`). |
| **4.4 Backup, Restore, Edge & 2-Node HA** | 60m | Execute `scripts/backup_airlock.sh`, run `scripts/verify_ha_failover_drill.sh` (verify `< 30s` promotion without split-brain), configure outbound `docker-compose.edge.yml`, and verify `scripts/generate_sbom_and_check_licenses.py --check` prints `0 violations`. |

**Track 4 Pass Criteria:** Clean port-lockdown audit, successful test email, passing `verify_p5_live_matrix.py`, passing HA failover drill, and `0` copyleft license violations.

# Turnkey Malcolm `v26.12.0` OT Forensics & 5-Lab Cyber Range Integration

This directory integrates **Idaho National Laboratory / CISA Malcolm (`v26.12.0`)** directly with **Eigenia Airlock (`v2.6`)**, local GPU **Ollama (`qwen3:8b` + `qwen3-embedding:4b`)**, and all **5 Virtual OT Labs** on a single Docker Desktop (Windows + WSL2) or Linux workstation—with **zero physical SPAN switches, zero port collisions, and zero leaked secrets in Git**.

---

## 1. Master One-Command Cyber-Range Build, Provisioning & Verification

Launch the entire environment—**Airlock + All 5 Virtual OT Labs + 23-Container Malcolm + Automated PAM Provisioning + Live Equipment & Malcolm OpenSearch E2E Proof**—in one command:

```powershell
# Windows PowerShell
.\scripts\airlock-full-lab.ps1 up

# Re-run equipment access tests via Airlock & verify Malcolm OpenSearch anytime:
.\scripts\airlock-full-lab.ps1 verify

# Inspect full cyber-range status (Ollama + Airlock + 5 Labs + Bridges + Malcolm):
.\scripts\airlock-full-lab.ps1 status

# Clean shutdown (preserves databases & PCAPs):
.\scripts\airlock-full-lab.ps1 down
```
*(Linux / WSL2 equivalent: `./scripts/airlock-full-lab.sh {up|provision|verify|status|down}`.)*

---

## 2. Custom 23-Container Airlock OT-Complete Malcolm Profile (Default `up`)

Tailored specifically for Airlock + Multi-Vendor OT Cyber Ranges:

* **Excluded Bloat (4 containers dropped — saves ~4–5 GB RAM & 20-min DB migrations):**
  * No `keycloak` (uses fast `NGINX_AUTH_MODE=basic` + `htadmin` on `https://127.0.0.1:9443`)
  * No `netbox` or `postgres` (`NETBOX_MODE=disabled`; Airlock maintains the authoritative PG18 asset graph)
  * No duplicate `pcap-capture` (`arkime-live` writes live PCAPs directly)
* **Included & Active (23 containers · ~13–17 GB RAM):**
  1. **Live Multi-Bridge OT Capture (`network_mode: host`):** `zeek-live` (`ZEEK_PORTS_MODBUS=502/tcp,5020/tcp,5021/tcp,5022/tcp,5023/tcp` + ICSNPP OT analyzers), `suricata-live` (live ICS/ET IDS signatures), and `arkime-live` (live full-PCAP session capture) tapping **`airlock_net`**, **`purdue_l1_plc`**, **`purdue_l2_hmi`**, and **`purdue_l3_ops`**.
  2. **Offline PCAP Upload & Historical Analysis:** `upload` (`https://127.0.0.1:9443/upload/` + SFTP `127.0.0.1:8022`), `pcap-monitor`, offline `zeek`, offline `suricata`, and offline `arkime`.
  3. **Cleartext Supplier/Vendor File Carving & Malware/Entropy Pipeline (HTTP / SMB / FTP / TFTP):** `ZEEK_EXTRACTOR_MODE=all` -> `filescan` + `strelka-frontend` + `strelka-manager` + `strelka-backend` (ClamAV + YARA + archive unpackers) + `freq` + `valkey` + `valkey-cache`.
  4. **Unified Search, Dashboards & Airlock RFC-5424 SIEM Correlation:** `opensearch`, `logstash`, `filebeat` (`127.0.0.1:5514` & internal `malcolm-syslog:5514`), `dashboards`, `dashboards-helper`, `api`, `htadmin`, and `nginx-proxy` (`https://127.0.0.1:9443`).

*(Lightweight 12-container `up-lite` and 27-container `up-full` remain available via `.\scripts\airlock-malcolm.ps1 up-lite` / `up-full`.)*

---

## 3. Directory & Script Map

| File / Directory | Purpose |
| :--- | :--- |
| [`stack/`](stack/) | Vendored Apache-2.0 **Malcolm `v26.12.0`** runtime skeleton (`docker-compose.yml`, `config/*.env.example`, rules, maps, `scripts/`, `LICENSE.txt`, `NOTICE.txt`). All generated secrets, certs, `.env` files, PCAPs, and databases are excluded by [`stack/.gitignore`](stack/.gitignore). |
| [`docker-compose.airlock-overlay.yml`](docker-compose.airlock-overlay.yml) | Co-hosting overlay (`127.0.0.1:9443` portal, `127.0.0.1:9200` OpenSearch proxy, `127.0.0.1:5514` TCP/UDP Syslog ingest). |
| [`../../scripts/airlock-full-lab.ps1`](../../scripts/airlock-full-lab.ps1) / [`../../scripts/airlock-full-lab.sh`](../../scripts/airlock-full-lab.sh) | Master full-stack builder, provisioner, and E2E verifier across Ollama, Airlock, all 5 OT labs, and Malcolm. |
| [`../../scripts/provision_and_verify_full_lab.py`](../../scripts/provision_and_verify_full_lab.py) | Automated API provisioner (`full_5_lab_cyber_range`, Vault creds, 6 Layer-7 OT proxy listeners, 6-Gate `AIRLOCK-READY-*` certificates) + live equipment access & Malcolm OpenSearch validator. |
| [`../../scripts/airlock-malcolm.ps1`](../../scripts/airlock-malcolm.ps1) / [`../../scripts/airlock-malcolm.sh`](../../scripts/airlock-malcolm.sh) | Standalone Malcolm controller & dynamic `br-*` lab bridge binder (`sync-bridges`). |

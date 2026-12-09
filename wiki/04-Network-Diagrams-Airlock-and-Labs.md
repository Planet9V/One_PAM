# 04 · Network Diagrams: Production Airlock, Home Lab Split-DNS, Virtual SCADA Lab & HA

This chapter provides reference network topologies for every supported **Eigenia Airlock (`v2.6`)** deployment model.

---

## 1. Production OT Deployment (Purdue Level 0–5 with Outbound `airlock-edge`)

Zero inbound ports are ever opened from IT/Internet into the OT plant or remote substation DMZ. Each remote substation runs `docker/docker-compose.edge.yml`, dialing outbound over WebSocket TLS (`TCP/443`).

```mermaid
flowchart LR
    subgraph L5["Enterprise / Corporate IT (Level 4-5)"]
        User["OT Engineer / Vendor\nBrowser or CLI"]
        IdP["Entra ID / Okta / LDAPS\nOIDC + SAML + SCIM 2.0"]
        SIEM["SOC SIEM / ITSM\nSplunk · Elastic · Sentinel · Jira"]
    end

    subgraph DMZ["Control Plane / Plant DMZ (Level 3.5)"]
        Airlock["Eigenia Airlock Control Plane\nCaddy :443 + API :8600 + PG18 + Sentinel"]
        Vault["Envelope Vault / OpenBao\nTarget-First Rotator"]
        Airlock <--> Vault
    end

    subgraph OT["Remote Substation / Plant OT Zone (Level 0-2)"]
        Edge["airlock-edge Connector\nOutbound WSS TLS/443 Only\nAllowed CIDRs Guarded"]
        RTAC["SEL RTAC / Linux Gateway (:22)"]
        PLC["Co-op PLC / IEDs\nModbus :502 | DNP3 :20000 | OPC-UA :4840 | IEC 61850 :102"]
        HMI["SCADA HMI / EWS\nRDP :3389 | HTTPS :443 | Serial :2217"]
        Edge --> RTAC
        Edge --> PLC
        Edge --> HMI
    end

    User -->|"HTTPS/WSS :443\nMFA + 4-Eyes JIT"| Airlock
    Airlock <-->|"Pinned SSO / SCIM"| IdP
    Airlock -->|"OCSF/CEF/Syslog TLS + Tickets"| SIEM
    Edge -->|"Outbound TLS :443 Tunnel\n(Zero Inbound OT Firewall Rules)"| Airlock
```

---

## 2. Hybrid Split-DNS Topology (Railway Commercial Sites + Jim's Home Lab)

Commercial websites (`airlock`, `grid`, `factory`, `water`) and `@eigenia.nl` email stay hosted on Railway & your mail provider, while interactive demos and customer training (`demo.eigenia.nl` / `training.eigenia.nl`) route via `A` record to your workstation's static IP with **only ports `80` and `443` forwarded**.

```mermaid
flowchart TB
    Internet["Public Internet & Evaluators"]

    subgraph DNS["eigenia.nl Authoritative DNS"]
        D_Web["CNAME: airlock / grid / factory / water\n-> *.up.railway.app"]
        D_Mail["MX / SPF / DKIM / DMARC\n-> Existing @eigenia.nl Mail Provider"]
        D_Demo["A Record: demo.eigenia.nl\n(and optional training.eigenia.nl)\n-> Static Public IP"]
    end

    subgraph Railway["Railway Cloud (Commercial Presence)"]
        R_Sites["Commercial Product Sites\nairlock-web | airlock-grid |\nairlock-factory | airlock-water"]
        R_API["Lead Capture & Marketing API\nairlock-api + pgvector"]
        R_Sites --> R_API
    end

    subgraph HomeLab["Jim's Home Lab (Win11 + WSL2 Mirrored | RTX 5060 Ti 16GB | 192GB RAM)"]
        Router["Edge Router + Windows Firewall\nONLY TCP 80 (ACME) & TCP 443 (HTTPS) Open"]
        Caddy["onepam-caddy (:80/:443)\nAuto Let's Encrypt TLS"]
        AirlockLab["Core Airlock Control Plane + Virtual SCADA Lab\n(api:8600, web:3000, db:5432, redis:6379, lab-*: ALL CLOSED TO WAN)"]
        Ollama["Host Ollama on RTX 5060 Ti\n127.0.0.1:11434 (qwen3:8b + qwen3-embedding:0.6b)"]
        Malcolm["Malcolm Passive OT Sensor + Cyber Digital Twin\nSniffs internal Docker bridge airlock_net + ingests CDT Merkle batches"]

        Router --> Caddy --> AirlockLab
        AirlockLab <-->|"http://host.docker.internal:11434/v1"| Ollama
        AirlockLab <-->|"Internal Bridge Only (Zero WAN Ports)"| Malcolm
    end

    Internet --> DNS
    D_Web --> Railway
    D_Mail --> Internet
    D_Demo --> Router
```

---

## 3. Virtual Electric Co-op SCADA Lab Internal Network (`airlock_net`)

All simulator targets share the isolated `airlock_net` Docker bridge defined in [`docker/docker-compose.lab.yml`](../docker/docker-compose.lab.yml). In hardened public-demo mode ([`docker/docker-compose.public-demo.yml`](../docker/docker-compose.public-demo.yml)), **all direct host ports on these containers are stripped (`!reset []`)** so visitors can only reach them through Airlock's authenticated gateways.

```mermaid
flowchart TB
    User["Authenticated Evaluator / Trainer\nhttps://demo.eigenia.nl"] --> Caddy["onepam-caddy (:443)"]
    Caddy --> Web["onepam-web (:3000)"]
    Caddy --> API["onepam-api (:8600)"]

    subgraph Net["Private Docker Bridge: airlock_net (Zero Public Exposure)"]
        API -->|"SSH-2 Host-Pinned Bastion"| RTAC["lab-substation-rtac\nAlpine OpenSSH :2222\n/opt/substation/*.cid & CIP-010 hashes"]
        API -->|"RFC 2217 Bridge"| Relay["lab-serial-relay\nSEL-451 Relay Console :2217"]
        API -->|"Masked Read-Only SQL Proxy"| Hist["lab-historian-pg\nPG18 Historian :5432 (10k tags)"]
        API -->|"SSRF-Guarded HTTPS OT Proxy"| HMI["lab-hmi-portal\nSubstation Control Portal :8080"]
        API -->|"Layer-7 OT Proxy\n(Modbus/DNP3/OPC-UA/IEC 61850)"| PLC["lab-coop-plc\nValley Co-op 69kV/13.8kV Grid Physics\nHMI :8080 | Modbus :5020 | DNP3 :20000 |\nOPC-UA :4840 | IEC 61850 :10200"]
        Gen["lab-traffic-gen\nAuto-registers Lab Assets & Vault Secrets;\nGenerates Live OT Polling & Sentinel Alerts"] --> API
        Gen --> PLC
        Gen --> RTAC
        Gen --> Relay
    end
```

---

## 4. 2-Node Active-Passive High Availability (Raspberry Pi 5 or x86)

Zero Kubernetes required — configured via [`docker/docker-compose.ha.yml`](../docker/docker-compose.ha.yml), [`scripts/ha_init_standby.sh`](../scripts/ha_init_standby.sh), [`scripts/ha_promote.sh`](../scripts/ha_promote.sh), [`scripts/ha_rejoin_standby.sh`](../scripts/ha_rejoin_standby.sh), and [`docker/keepalived/`](../docker/keepalived).

```mermaid
flowchart LR
    Clients["OT Operators & edge Nodes\nConnect via Keepalived Floating VIP"] --> VIP["VRRP Floating VIP (:443)"]

    subgraph NodeA["Node A — Primary (Pi 5 8GB NVMe or Linux Server)"]
        CaddyA["Caddy :443"]
        AppA["API :8600 + Web :3000 + SSH"]
        DBA["PostgreSQL 18 Primary\nwal_level=replica, synchronous_commit=on"]
        CaddyA --> AppA --> DBA
    end

    subgraph NodeB["Node B — Standby (Pi 5 8GB NVMe or Linux Server)"]
        AppB["API / Web STOPPED\n(Zero Split-Brain Guarantee)"]
        DBB["PostgreSQL 18 Hot Standby\nContinuous WAL Streaming via pg_basebackup"]
    end

    VIP -->|"Active Route"| CaddyA
    DBA -->|"TCP :5432 Private LAN\nSynchronous WAL Replication"| DBB
    VIP -.->|"Failover < 30s\nha_promote.sh starts API/Web"| AppB
```

---

## 5. Consolidated Port & Firewall Matrix

| Service | Local Dev (`docker-compose.yml`) | Home Lab Public (`public-demo.yml`) | Fail-Closed Prod (`prod.yml`) | OT Target / Substation |
| :--- | :--- | :--- | :--- | :--- |
| **Caddy HTTPS / ACME** | `8443` (`--profile tls`) | **`80`, `443` OPEN** | `80`, `443` (external LB/Caddy) | N/A |
| **Web Console (`web`)** | `4600` (`0.0.0.0`) | **Closed to WAN** | `127.0.0.1:4600` | N/A |
| **FastAPI (`api`)** | `8600` (`0.0.0.0`) | **Closed to WAN** | `127.0.0.1:8600` | N/A |
| **Native SSH Gateway** | `2224` (`--profile gateway`) | Closed *(or optional `2224`)* | `2222` (if enabled) | Outbound via Edge or DMZ |
| **PostgreSQL 18 / Valkey** | Bridge only (`5432`/`6379` HA) | **Closed to WAN** | Bridge only (`5432` HA LAN only) | N/A |
| **Ollama GPU AI** | `127.0.0.1:11434` (Host) | **`127.0.0.1:11434` ONLY** | Host / Private LAN | N/A |
| **Virtual SCADA Lab (`lab-*`)** | `2225, 2217, 5439, 8088, 8089, 5020, 20000, 4840, 10200` | **ALL CLOSED TO WAN** *(Airlock-proxied only)* | Disabled | Real OT stays behind `airlock-edge` |

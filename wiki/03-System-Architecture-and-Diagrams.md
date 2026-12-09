# 03 · System Architecture and Diagrams

This document details the runtime components, data model, and end-to-end execution flow of **Eigenia Airlock (`v2.6`)**.

---

## 1. High-Level Control Plane & Gateway Architecture

```mermaid
flowchart TB
    Users["Engineers, Approvers, Vendors & Auditors\n(Passkey / TOTP / OIDC / SAML / LDAPS / Guest Pass)"]
    Caddy["Caddy TLS 1.3 Reverse Proxy (:80 / :443)\nZero-Exposure Public Airlock"]

    subgraph CP["Eigenia Airlock Control Plane (Apache-2.0)"]
        Web["Next.js Web Console (:3000)\nRole Workspace, Workflow Studio, Ticket Desk,\nAirlock Concierge, HTML5 Terminal & Guacamole RDP"]
        API["FastAPI Control Plane (:8600)\nRBAC, 6 Policy Engines, Vault Crypto, Ticket & Workflow Engine,\nAdvisory-Locked Audit Ledger, Outbound Email Bus"]
        Concierge["Airlock Concierge Crew\n(Toggleable Multi-Agent Assistant + Tool Confirmation)"]
        Sentinel["3-Tier AI Sentinel\nT1 De-obfuscator -> T2 pgvector Guard -> T3 Sequence Monitor\n+ OT Soft-Exit (Warn / Dual Warn / Step-Up Freeze)"]
        DB["PostgreSQL 18 (pgvector + ltree)\nUsers, Assets, Vault, Tickets, Workflows,\nJIT Grants, Hash-Chained Audits"]
        Redis["Valkey 8\nWebSocket Coordination, Locks & Rate Limits"]
        Vault["Envelope Vault (AES-256-GCM / FIPS PBKDF2)\n+ Optional OpenBao KMS + Target-First Rotator"]
        Store["Encrypted Replay Archive\nPostgreSQL or SeaweedFS S3 (.cast / .guac)"]
    end

    subgraph GW["Native Protocol Brokers & Tunnels"]
        SSH["SSH-2 / SFTP Bastion (:2222/:2224)\nOpenSSH User Certs + AV/CDR Scanner"]
        Guac["Apache guacd (:4822)\nHTML5 RDP / VNC + Vault Injection"]
        OTGW["Serial RFC 2217 | HTTPS OT Proxy | Historian SQL\nNative PG/MSSQL Wire | Layer-7 Modbus/DNP3/OPC-UA/IEC 61850"]
        Edge["Outbound airlock-edge Broker\nWSS TLS/443 Reverse Tunnel (Zero Inbound OT Ports)"]
    end

    subgraph EXT["AI, Telemetry & Target Zones"]
        LLM["Ollama / vLLM (RTX 5060 Ti)\nor OpenRouter / OpenAI / Anthropic / Gemini"]
        SIEM["SIEM, CDT Merkle Batches & Email\nSplunk/Elastic/Sentinel/Syslog | CDT | SMTP/Resend"]
        OT["Protected OT & Virtual SCADA Lab\nRTACs, PLCs, Relays, HMIs, Historians, DBs"]
    end

    Users --> Caddy --> Web
    Caddy --> API
    Web --> API
    API --> Concierge
    API --> Sentinel
    API --> DB
    API --> Redis
    API --> Vault
    API --> Store
    Concierge --> LLM
    Sentinel --> LLM
    API --> SIEM
    API --> SSH
    API --> Guac
    API --> OTGW
    API --> Edge
    SSH --> OT
    Guac --> OT
    OTGW --> OT
    Edge --> OT
```

---

## 2. Core Domain Model (PostgreSQL 18 + `ltree` + `pgvector`)

```mermaid
erDiagram
    PAM_USERS ||--o{ CHANGE_TICKETS : submits_or_owns
    PAM_USERS ||--o{ JIT_GRANTS : requests_or_approves
    PAM_USERS ||--o{ PAM_SESSIONS : operates
    PAM_USERS ||--o{ CONCIERGE_THREADS : interacts_with
    PAM_ASSETS ||--o{ VAULT_ACCOUNTS : contains
    PAM_ASSETS ||--o{ CHANGE_TICKETS : targets
    PAM_ASSETS ||--o{ JIT_GRANTS : scopes
    WORKFLOW_DEFINITIONS ||--o{ CHANGE_TICKETS : routes
    CHANGE_TICKETS ||--o{ JIT_GRANTS : authorizes
    JIT_GRANTS ||--o{ GUEST_SHARES : mints_for_vendor
    JIT_GRANTS ||--o{ PAM_SESSIONS : unlocks
    PAM_SESSIONS ||--o{ AUDIT_EVENTS : emits
    PAM_SESSIONS ||--o{ SESSION_EMBEDDINGS : indexes

    PAM_USERS {
        string id PK
        string username
        string email
        string role
        string[] zones
        boolean mfa_enabled
        timestamp revoked_before
    }
    PAM_ASSETS {
        string id PK
        string name
        string zone_ltree
        string address
        string[] protocols
        string rotation_protocol
        string edge_node_id
    }
    VAULT_ACCOUNTS {
        string id PK
        string asset_id FK
        string username
        bytea ciphertext_envelope
        timestamp rotated_at
    }
    CHANGE_TICKETS {
        string id PK
        string title
        string status
        string priority
        string workflow_id FK
        string requester_id FK
        string target_asset_id FK
    }
    WORKFLOW_DEFINITIONS {
        string id PK
        string name
        jsonb stages_4_config
        boolean require_four_eyes
    }
    JIT_GRANTS {
        string id PK
        string ticket_id FK
        string user_id FK
        string asset_id FK
        string status
        timestamp expires_at
    }
    GUEST_SHARES {
        string id PK
        string jit_grant_id FK
        string token_hash
        boolean single_use
        timestamp expires_at
    }
    PAM_SESSIONS {
        string id PK
        string protocol
        string status
        string soft_exit_state
        string replay_sha256
    }
    AUDIT_EVENTS {
        bigint seq PK
        string event_type
        string prev_hash
        string event_hash
        string merkle_batch_id
    }
```

---

## 3. End-to-End 4-Stage Privileged Session Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Eng as Controls Engineer / Vendor
    participant Concierge as Airlock Concierge AI (Optional)
    participant API as FastAPI + Policy & Workflow Engine
    participant Email as Outbound Email Bus & ChatOps
    actor Approver as IT Security Manager (4-Eyes)
    participant Broker as Protocol Gateway + 3-Tier Sentinel
    participant Target as OT Asset / Substation PLC / RTAC

    Eng->>API: 1. Sign in via Passkey/TOTP/SSO (or Guest Pass /share/id)
    Eng->>Concierge: 2. Optional: Request work order & access via chat
    Concierge->>API: Draft ticket & JIT preview (waits for human confirm)
    Eng->>API: 3. Confirm Work Order (/tickets) & JIT Access Request
    API->>API: Match 4-Stage Workflow + evaluate 6 Policy ACLs
    API->>Email: Notify assigned Approvers & Requester (SMTP/Resend/SendGrid)
    Approver->>API: 4. Review ticket & risk score -> Approve 4-Eyes JIT grant
    API->>Email: Send approved link (or single-use Vendor Airlock URL)
    Eng->>Broker: 5. Launch terminal / RDP / Serial / HTTPS / Layer-7 OT proxy
    API->>Target: Retrieve envelope secret / mint OpenSSH cert (never sent to user)
    Broker->>Target: Open brokered session with host-key pinning
    loop Every Keystroke, Query & OT Frame
        Eng->>Broker: Command / SQL / Modbus or DNP3 payload
        Broker->>Broker: Tier-1 De-obfuscate -> Tier-2 Vector -> Tier-3 Sequence
        alt High Risk Without Brick Kill
            Broker->>Eng: Dual Warning + Countdown
            Approver->>Broker: Trigger Step-Up Freeze (locks input, preserves PLC link)
        else Permitted
            Broker->>Target: Forward safe command
        end
    end
    Eng->>Broker: Close session (or JIT timer expires)
    Broker->>API: Finalize encrypted .cast/.guac archive + advisory-locked audit hash
    API->>Target: Target-First Credential Rotation + OpenBao lease revoke
```

---

## 4. Key Codebase Architectural Layers

| Layer | Backend Modules (`api/src/onepam/`) | Design Invariant |
| :--- | :--- | :--- |
| **Control Plane Bootstrap** | `core/factory.py`, `core/config.py`, `core/state.py`, `core/runtime_settings.py` | Fail-closed config checks (`AIRLOCK_PRODUCTION_MODE`), live-reloaded runtime settings persisted encrypted in PostgreSQL |
| **Identity, RBAC & SCIM** | `auth/*`, `scim/*` | Phishing-resistant WebAuthn/TOTP + replay protection, pinned SSO validation, RFC 7643/7644 SCIM kill-switch (`revoked_before`) |
| **Vault, KMS & FIPS** | `accounts/*`, `core/crypto.py`, `core/kms.py`, `core/fips.py` | Envelope AES-256-GCM encryption, optional FIPS 140-3 PBKDF2-HMAC-SHA256 (600k) + KAT self-tests, target-first rotation |
| **Workflows, Ticketing & Email** | `workflows/ticketing.py`, `workflows/service.py`, `workflows/chatops.py`, `notifications/service.py` | Built-in PostgreSQL ticketing + external ITSM sync, 4-stage workflow routing, zero-dependency async `SMTP`/`Resend`/`SendGrid` delivery |
| **AI Concierge & Sentinel** | `concierge/*`, `sentinel/*`, `ai/*`, `search/*` | Toggleable multi-session Concierge with strict confirm-before-write tools; 3-Tier Sentinel + `pgvector` HNSW search |
| **Protocol Gateways & Edge** | `gateways/*`, `edge/*`, `koko_bridge/*` | Native SSH-2/SFTP+AV/CDR, HTML5 Guacamole, Serial RFC 2217, HTTPS OT proxy, Historian SQL, PG/MSSQL wire proxy, Layer-7 OT proxy, outbound `airlock-edge` |
| **Audit, Fleet & Sector Packs** | `audits/*`, `fleet/*`, `packs/*`, `importers/*`, `solutions/*` | Advisory-locked SHA-256 audit chain + CDT Merkle batches, multi-site fleet rollup, hot-swappable sector packs, passive OT importers |

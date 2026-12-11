# Third-Party Open-Source Licenses & Attribution (`Eigenia Airlock / One_PAM`)

Eigenia Airlock (`onepam-api`, `eigenia-airlock-web`) and **Eigenia OneWay** are licensed under the **Mozilla Public License Version 2.0 (`MPL-2.0`)** (`LICENSE`, `NOTICE`).
This document records all runtime container images and core application dependencies for supply-chain transparency.

## Runtime Infrastructure Containers (`docker/docker-compose.yml`)

| Service | Image | License | Notes |
| --- | --- | --- | --- |
| `db` | `pgvector/pgvector:pg18` | PostgreSQL License (Permissive) | Relational state, `ltree`, partitioned audits, HNSW vector search |
| `redis` | `valkey/valkey:8-alpine` | **BSD-3-Clause** (Linux Foundation) | Replaced `redis:7` (`RSALv2/SSPLv1`); 100% RESP wire-compatible |
| `storage` (`--profile storage`) | `chrislusf/seaweedfs:latest` | **Apache-2.0** | Replaced `minio/minio` (`AGPLv3`); S3 API compatible |
| `guacd` (`--profile rdp`) | `guacamole/guacd:1.5.5` | **Apache-2.0** | Agentless HTML5 RDP/VNC proxy |
| `vault` (`--profile vault`) | `openbao/openbao:latest` | **MPL-2.0** | External fail-closed KMS/dynamic lease vault |
| `caddy` (`--profile tls`) | `caddy:2-alpine` | **Apache-2.0** | Reverse proxy & automated TLS termination |
| `target-ssh` (`--profile demo-targets`) | `docker/demo-target.Dockerfile` (`alpine:3.21` + `openssh-server`) | MIT / **BSD** | Replaced `lscr.io/linuxserver/openssh-server` (`GPLv3`) |
| `ssh-gateway` (`--profile gateway`) | `docker/api.Dockerfile` (`onepam.gateways.ssh_server`) | **Apache-2.0** (`EPL-2.0` `asyncssh`) | Native Apache-2.0 `asyncssh` SSH/SFTP bastion; **retired `jumpserver/koko:v5.2.1-ce` (`GPLv3`)** |

## Core Backend Python Dependencies (`api/pyproject.toml`)

- **Permissive (MIT / BSD / Apache-2.0 / PSFL):** `alembic`, `argon2-cffi`, `asyncpg`, `authlib`, `cryptography`, `defusedxml`, `fastapi`, `fido2`, `httpx`, `networkx`, `opentelemetry-api`, `opentelemetry-sdk`, `opentelemetry-exporter-otlp-proto-http`, `opentelemetry-instrumentation-fastapi`, `pgvector`, `pydantic`, `pydantic-settings`, `pyotp`, `pyrad`, `redis`, `signxml`, `sqlalchemy`, `uvicorn`.
- **Weak Copyleft (`EPL-2.0`):** `asyncssh` (used unmodified under the Eclipse Public License 2.0 option).
- **Library Copyleft (`LGPL-3.0`):** `ldap3` (unmodified dynamic dependency for enterprise LDAP/Active Directory authentication).

## Frontend Web Dependencies (`web/package.json`)

- All runtime npm dependencies (`next`, `react`, `react-dom`, `@xyflow/react`, `@dagrejs/dagre`, `@xterm/xterm`, `@tanstack/react-query`, `@simplewebauthn/browser`, `lucide-react`, `@radix-ui/*`, `qrcode`, `clsx`, `tailwind-merge`, `class-variance-authority`) are MIT or ISC licensed, except `guacamole-common-js` (`Apache-2.0`), reporting `0` npm audit advisories.

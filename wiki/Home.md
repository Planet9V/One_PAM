# Eigenia Airlock (`v2.6`) — Documentation Wiki & Developer Portal

Welcome to the official engineering, operations, and training wiki for **Eigenia Airlock (`v2.6`)** — open-core Apache-2.0 Privileged Access Management (PAM) built for critical infrastructure.

---

## Find What You Need by Role

| Your Role / Goal | Start Here | Key Companion Guides |
| :--- | :--- | :--- |
| **Deploy to Jim's Home Lab (RTX 5060 Ti / Static IP)** | [INSTALL_JIMS_HOME_LAB.md](../INSTALL_JIMS_HOME_LAB.md) | [Network Diagrams](04-Network-Diagrams-Airlock-and-Labs.md) · [`docker-compose.public-demo.yml`](../docker/docker-compose.public-demo.yml) |
| **Executives, Sales & Evaluation Leaders** | [01 · Introduction & Platform Overview](01-Introduction-and-Platform-Overview.md) | [2-Page Tech Spec PDF](../docs/product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf) · [4-Page Brochure PDF](../docs/product-sheet/Eigenia-Airlock-Executive-One-Pager.pdf) |
| **Controls Engineers, Approvers, Ticket Desk, Vendors & Auditors** | [05 · Tutorials: Using Airlock by Persona](05-Tutorials-Using-Airlock.md) | [02 · Complete Site Map & Console Guide](02-Site-Map-and-Console-Guide.md) |
| **Security Architects, CISO & Network Engineers** | [03 · System Architecture & Diagrams](03-System-Architecture-and-Diagrams.md) | [04 · Network Diagrams (Production, Lab, Split-DNS, HA)](04-Network-Diagrams-Airlock-and-Labs.md) |
| **Platform Admins & Systems Integrators** | [06 · Implementation Guide (Airlock + Lab + Pi 5 HA)](06-Implementation-Guide-Airlock-with-Lab.md) | [60-Min Lab Evaluation Guide](../docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md) |
| **Instructors & Customer Training Teams** | [07 · Role-Based Training Curriculum (4 Tracks)](07-Training-Curriculum.md) | [Field Walkthroughs](../docs/walkthroughs/01-Executive-Board-Preview-15min.md) |
| **Software Engineers & Contributors** | [08 · Developer Team Guide (Principal + Zero-to-Hero)](08-Developer-Team-Guide.md) | [CONTRIBUTING.md](../CONTRIBUTING.md) · [`catalogue.json`](catalogue.json) |

---

## Wiki Table of Contents

1. **[01 · Introduction and Platform Overview](01-Introduction-and-Platform-Overview.md)** — Why Airlock exists, core safety invariants, and what changed from `v2.1` through `v2.6`.
2. **[02 · Complete Site Map and Console Guide](02-Site-Map-and-Console-Guide.md)** — All 29 Next.js App Router views, 9 RBAC roles, multi-subdomain commercial routing, and 28 FastAPI router modules.
3. **[03 · System Architecture and Diagrams](03-System-Architecture-and-Diagrams.md)** — Full Mermaid component architecture, PostgreSQL domain ER diagram, and end-to-end 4-stage privileged session sequence diagram.
4. **[04 · Network Diagrams: Airlock and Virtual SCADA Labs](04-Network-Diagrams-Airlock-and-Labs.md)** — Purdue Level 0–5 OT topology, Hybrid Railway + Home-Lab Split-DNS, Electric Co-op SCADA Lab internal network, 2-Node Pi 5 HA, and firewall port matrix.
5. **[05 · Tutorials: Using Airlock](05-Tutorials-Using-Airlock.md)** — Step-by-step workflows for Controls Engineers, IT Security Managers/Approvers, Vendors, Ticket Desk, Facility/General Managers, Auditors, and Airlock Concierge AI.
6. **[06 · Implementation Guide: Airlock with Virtual Lab](06-Implementation-Guide-Airlock-with-Lab.md)** — Deployment sizing, Docker/Home Lab/Prod/Pi 5 HA/Helm/Air-Gap/Edge options, `/setup`, SSO + SCIM, Email Bus, OT importers, Vault rotation, and lab lifecycle.
7. **[07 · Training Curriculum](07-Training-Curriculum.md)** — 4 structured certification tracks (Executive 30m, Controls Engineer & Vendor 2h, Security/Approver/Auditor 2h, Admin/DevOps 4h) with hands-on drills and pass/fail scorecards.
8. **[08 · Developer Team Guide](08-Developer-Team-Guide.md)** — Principal-level architecture insights, full `api/` & `web/` file map, extension recipes (routes, migrations, Concierge tools, UI panels), and CI/CD gates.
9. **[catalogue.json](catalogue.json)** — Machine-readable wiki index following `wiki-architect` structure.

---

## Quick Operational Links

- **Live Demo Endpoint:** `https://demo.eigenia.nl` (routed to Jim's Home Lab static IP once DNS A-record is cut over per [`INSTALL_JIMS_HOME_LAB.md`](../INSTALL_JIMS_HOME_LAB.md))
- **Commercial Vertical Sites (Railway):** `https://airlock.eigenia.nl`, `https://grid.eigenia.nl`, `https://factory.eigenia.nl`, `https://water.eigenia.nl`
- **Root Repository Manual:** [README.md](../README.md) · **Contributor Guide:** [CONTRIBUTING.md](../CONTRIBUTING.md)

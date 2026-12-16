# Eigenia Airlock (`One_PAM` · `v2.8`) — Documentation Wiki & Role Portal

Welcome to the official operations, administration, and developer wiki for **Eigenia Airlock (`v2.8`)** — open-source (**`MPL-2.0`**) AI-guarded Privileged Access Management, Visual ITIL OT Access Process Builder, and Bundled Vendor Airlock for critical infrastructure.

---

## Find What You Need by Role

| Your Role / Goal | Start Here | Key Companion Guides |
| :--- | :--- | :--- |
| **Facility Operators, Approvers, Vendors & Auditors (Users)** | [05 · Tutorials: Using Airlock by Persona](05-Tutorials-Using-Airlock.md) | [02 · Complete Site Map & Console Guide](02-Site-Map-and-Console-Guide.md) · [Capabilities Matrix](../CAPABILITIES.md) |
| **System Administrators & OT Integrators** | [06 · Implementation & System Admin Guide](06-Implementation-Guide-Airlock-with-Lab.md) | [Home Lab Install](../INSTALL_JIMS_HOME_LAB.md) · [Network Diagrams](04-Network-Diagrams-Airlock-and-Labs.md) |
| **Developers, Architects & Contributors** | [08 · Developer Team Guide (Principal + Zero-to-Hero)](08-Developer-Team-Guide.md) | [CONTRIBUTING.md](../CONTRIBUTING.md) · [ITIL Spec](../docs/superpowers/specs/2026-12-16-itil-process-builder-design.md) · [`catalogue.json`](catalogue.json) |
| **Security Architects, CISO & Network Engineers** | [03 · System Architecture & Diagrams](03-System-Architecture-and-Diagrams.md) | [04 · Network Diagrams (Production, Lab, Split-DNS, HA)](04-Network-Diagrams-Airlock-and-Labs.md) |
| **Executives, Sales & Evaluation Leaders** | [01 · Introduction & Platform Overview](01-Introduction-and-Platform-Overview.md) | [Capabilities Matrix](../CAPABILITIES.md) · [2-Page Tech Spec PDF](../docs/product-sheet/Eigenia-Airlock-Product-Spec-Sheet.pdf) |
| **Instructors & Customer Training Teams** | [07 · Role-Based Training Curriculum (4 Tracks)](07-Training-Curriculum.md) | [60-Min Lab Evaluation Guide](../docs/lab-evaluation/Airlock-Lab-Evaluation-Guide.md) · [Field Walkthroughs](../docs/walkthroughs/01-Executive-Board-Preview-15min.md) |

---

## Wiki Table of Contents

1. **[01 · Introduction and Platform Overview](01-Introduction-and-Platform-Overview.md)** — Why Airlock exists, OT safety invariants, and full capability evolution from `v2.1` through `v2.8`.
2. **[02 · Complete Site Map and Console Guide](02-Site-Map-and-Console-Guide.md)** — All 35 Next.js App Router views, 9 RBAC roles + Approval Groups, 5-view `CollectionExplorer`, multi-subdomain routing, and 29 FastAPI router modules.
3. **[03 · System Architecture and Diagrams](03-System-Architecture-and-Diagrams.md)** — Full Mermaid component architecture, PostgreSQL domain ER diagram, and end-to-end privileged session sequence diagram.
4. **[04 · Network Diagrams: Airlock and Virtual SCADA Labs](04-Network-Diagrams-Airlock-and-Labs.md)** — Purdue Level 0–5 OT topology, Hybrid Railway + Home-Lab Split-DNS, multi-sector SCADA Labs, Malcolm SOC, 2-Node Pi 5 HA, and firewall port matrix.
5. **[05 · Tutorials: Using Airlock](05-Tutorials-Using-Airlock.md)** — Step-by-step guides for Controls Engineers, ITIL Process Studio (`Design` & `Watch Live`), Approvers (`priya` / `elena`), Bundled Multi-Asset Vendors (`/share`), Ticket Desk, Auditors, 5-View CollectionExplorer, and Concierge AI.
6. **[06 · Implementation & System Administrator Guide](06-Implementation-Guide-Airlock-with-Lab.md)** — Deployment sizing, Docker/Home Lab/Prod/Pi 5 HA/Helm/Air-Gap/Edge options, `/setup`, `/admin/labs` (5 live OT labs), `/admin/settings` (Gemini, OpenRouter, DeepSeek, OpenAI, Anthropic, Ollama), Email Bus, Approval Groups, SSO/SCIM, and Malcolm SOC.
7. **[07 · Training Curriculum](07-Training-Curriculum.md)** — 4 structured certification tracks (Executive 30m, Controls Engineer & Vendor 2h, Security/Approver/Auditor 2h, Admin/DevOps 4h) with hands-on drills and scorecards.
8. **[08 · Developer Team Guide](08-Developer-Team-Guide.md)** — Principal-level architecture insights, full `api/` & `web/` file map, extension recipes (routes, migrations, Concierge tools, ITIL process blocks, `CollectionExplorer` views), and CI/CD gates.
9. **[catalogue.json](catalogue.json)** — Machine-readable wiki index.

---

## Quick Links

- **Root README:** [README.md](../README.md) · **Full Capabilities Matrix:** [CAPABILITIES.md](../CAPABILITIES.md) · **Contributor Guide:** [CONTRIBUTING.md](../CONTRIBUTING.md)
- **Local Console:** `http://localhost:4600` · **ITIL Process Studio:** `http://localhost:4600/workflows` · **5-Lab Manager:** `http://localhost:4600/admin/labs` · **API Swagger Docs:** `http://localhost:8600/docs` · **Live Capabilities JSON:** `http://localhost:8600/api/v1/capabilities`

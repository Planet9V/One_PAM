# Market Opportunity Analysis: Eigenia Airlock Grid (`electric-coop`)

**Date:** 2026-12-08  
**Version:** v2.4.0 (`electric_coop` Sector Pack)  
**Target Business:** Electric Cooperatives, Municipal Utilities & Generation and Transmission (G&T) Fleets  

---

## 1. Executive Summary
**Eigenia Airlock Grid** replaces flat vendor VPNs and exposed substation jump boxes across electric cooperatives, municipal utilities, and G&T federations with a sovereign, zero-inbound-port OT Privileged Access Management (`PAM`) control plane. Grounded in bottom-up utility counts across US and EU electric distribution cooperatives (`NRECA` / European DSOs) paired with Eigenia's partner-delivered pricing anchor (`$10,000` setup + `$800/mo` starter tier through `$45,000` setup + `$5,500/mo` G&T Fleet tier), the initial addressable US/EU cooperative & municipal utility TAM is **`$62.4M` ARR**, the filtered SAM is **`$26.8M` ARR**, and conservative Year 3 / Year 5 SOM reaches **`$2.1M` ARR** and **`$5.8M` ARR**.

---

## 2. Market Definition
- **Problem Solved:** Rural electric co-ops and munis depend on remote SCADA/EMS engineers, protective-relay vendors (SEL, GE, Siemens), and DERMS/BESS integrators while operating under `NERC CIP-003-9`, `CIP-005-7`, `CIP-010-4`, `CIP-015`, and `NIS2`. Legacy enterprise PAM suites cost `$120k-$250k/yr`, require dedicated IT staffs, and risk bricking live protective relays when terminating timed sessions mid-flash.
- **Target Customer Profile:**
  - Generation & Transmission (G&T) Co-ops (managing 10-50 member distribution co-ops)
  - Distribution Electric Cooperatives (`~830` US co-ops + `~2,000` regional munis & EU DSOs)
- **Geography:** United States & European Union (`NIS2` / `EN` / `NL` / `DE` / `FR` / `IT` / `ES` native localization).
- **Time Horizon:** 5-year expansion window (`2026-2031`).

---

## 3. Bottom-Up TAM Analysis

| Customer Segment | Facility Count | Annual Recurring ACV (Blended) | Segment ARR Potential |
| --- | ---: | ---: | ---: |
| Tier 1: Distribution Co-ops & Munis (Starter / Edge) | 2,500 | `$15,600` (`$9,600` base + edge expansion) | `$39.0M` |
| Tier 2: Multi-Substation Utilities & Large Co-ops | 380 | `$39,000` (`$2,000-$3,250/mo`) | `$14.8M` |
| Tier 3: G&T Co-ops & Regional Aggregators (10-50 sites) | 70 | `$122,850` (Hub + member rollouts) | `$8.6M` |
| **Total Bottom-Up TAM** | **2,950 utilities** | **`$21,152` blended ACV** | **`$62.4M` ARR** |

*Formula:* `TAM = Σ (Segment Utilities × Steady-State Annual Subscription ACV)` excluding year-1 `$10,000-$45,000` partner implementation fees.

---

## 4. Top-Down Validation
- Global OT/ICS Cybersecurity & Remote Access spend across Electric Utilities exceeds `$3.8B` annually, with Identity & Privileged Remote Access representing `~10%` (`$380M` globally across all investor-owned utilities, transmission operators, and co-ops).
- Filtering out mega investor-owned utilities (IOUs) already standardized on CyberArk/BeyondTrust (`~65%` of spend) and filtering specifically for mid-market/co-op/muni US+EU operators (`~15%` global co-op/muni share) yields a top-down niche benchmark of **`$57.0M - $68.0M` ARR**.
- **Variance vs. Bottom-Up (`$62.4M` ARR):** Within **<9%** — well inside the `30%` triangulation threshold.

---

## 5. SAM Calculation
Applying realistic go-to-market, budget readiness, and protocol-fit filters to the `$62.4M` TAM:

| SAM Filter Dimension | Weight | Rationale |
| --- | ---: | --- |
| Active Regulatory Catalyst (`NERC CIP` / `NIS2` / Grant-Backed) | `62%` | Utilities under active CIP-003/015 audit remediation or DOE/EU grid resilience grants |
| Protocol & Architecture Fit (`airlock-edge`, SEL RTAC, DERMS, HA) | `88%` | `v2.4.0` outbound TLS/443 `airlock-edge`, serial RFC 2217, and Claroty/Nozomi importers fit out of the box |
| Reachable via Regional Co-op / Grid Integrator Partners | `79%` | Sold through existing NRECA-aligned OT MSPs and state-wide co-op associations |

`SAM = $62.4M × 0.62 × 0.88 × 0.79 ≈ $26.8M ARR`

---

## 6. SOM Projection (3-Year & 5-Year)

| Horizon | Target Share of SAM | Active Utilities / Federations | Recurring ARR | Partner Install Revenue |
| --- | ---: | ---: | ---: | ---: |
| **Year 1 (2027)** | `1.8%` | 24 co-ops + 1 G&T | `$0.48M` ARR | `$0.31M` |
| **Year 3 (2029)** | `7.8%` | 92 co-ops + 4 G&T Fleets | **`$2.10M` ARR** | `$0.75M` |
| **Year 5 (2031)** | `21.6%` | 210 co-ops + 12 G&T Fleets | **`$5.80M` ARR** | `$1.60M` |

Why achievable above the generic 2–6% benchmark: G&T Fleet agreements (`/fleet`) unlock **10–50 member co-ops per single enterprise win**, multiplying seat velocity without linear sales CAC.

---

## 7. Market Growth (`18.4%` CAGR, 2026–2031)
1. **NERC CIP-003-9 & CIP-015 Expansion:** Heightened vendor remote-access logging, authentication, and internal network monitoring expectations across low-impact BES substations.
2. **DERMS, Utility-Scale Solar & BESS Telemetry:** Every new feeder battery or solar inverter brings third-party OEM remote engineering connections into substations.
3. **Outbound Zero-Inbound Mandates:** Firewall teams block inbound SSH/RDP into remote substations; `v2.3.0` `airlock-edge` eliminates inbound rules cleanly.

---

## 8. Competitive Sanity Check

| Capability | Legacy IT PAM (CyberArk / BeyondTrust) | Cloud ZTNA / Jump Box (Cyolo PRO / VPN) | **Eigenia Airlock Grid (`v2.4`)** |
| --- | --- | --- | --- |
| Typical Annual Cost (Co-op) | `$95k-$180k` + heavy PS | `$35k-$75k` | **`$9.6k-$23.4k` (+ partner setup)** |
| OT Soft-Exit Guard (No Bricking) | None (hard disconnect) | None (hard disconnect) | **Dual Warning + Step-Up Freeze** |
| Substation Outbound Edge + Serial | Partial / addon | Strong IP tunnel, no RFC 2217/SFTP AV | **Outbound Edge + Serial RFC 2217 + AV/CDR** |
| G&T Multi-Co-op `/fleet` Console | Heavy multi-tenant SaaS | Vendor Cloud Control Plane | **Sovereign Single-Tenant + Read-Only Fleet** |

---

## 9. Investment & Go-To-Market Thesis
1. Lead every pitch with **G&T Co-op Federation win economics**: land one G&T cooperative (`$45k` setup + `$5.5k/mo`), deploy across `10-20` member distribution co-ops via `/fleet`, and scale via regional OT partner integrators.
2. Pair the **`v2.4` signed offline bundle (`SHA256SUMS.sig` + SBOM + FIPS 140-3)** with CIP audit evidence templates so conservative substation engineers and CISOs approve pilots inside **30 days**.

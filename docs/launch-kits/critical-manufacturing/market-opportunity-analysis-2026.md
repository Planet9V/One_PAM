# Market Opportunity Analysis: Eigenia Airlock Factory (`critical-manufacturing`)

**Date:** 2026-12-08  
**Version:** v2.4.0 (`critical_manufacturing` Sector Pack)  
**Target Business:** Discrete, Process & Precision Manufacturing (Purdue Levels L0–L4)  

---

## 1. Executive Summary
**Eigenia Airlock Factory** eliminates flat OEM vendor VPNs, shared TeamViewer sessions, and unmonitored PLC engineering workstations across regulated manufacturing plants. Grounded in bottom-up US/EU mid-market and regulated manufacturing plant counts (`~14,500` target facilities subject to `IEC 62443`, `NIS2`, automotive/aerospace `TISAX`/`CMMC`, or pharma `FDA/GMP` controls) and Eigenia's plant pricing ladder (`$10,000` setup + `$800/mo` Starter through `$55,000` setup + `$6,800/mo` Global Fleet), the initial addressable TAM is **`$185.0M` ARR**, SAM is **`$54.0M` ARR**, and conservative Year 3 / Year 5 SOM is **`$3.4M` ARR** and **`$9.2M` ARR**.

---

## 2. Market Definition
- **Problem Solved:** Machine builders and robotics OEMs constantly remote into plant HMIs (`Ignition`, `FactoryTalk`), `DeltaV` DCS stations, `Studio 5000`/`TIA Portal` engineering laptops, and Safety Instrumented Systems (`GuardLogix SIS`). Flat VPNs fail `IEC 62443-3-3` & `NIS2` audits, while unverified `.acd`/`.l5x` firmware transfers carry ransomware directly into L2 PLC cells.
- **Target Customer Profile:**
  - Automotive, aerospace, defense-industrial-base, semiconductor, pharma, and precision chemical facilities (`150-5,000` employees per operating division).
- **Geography:** North America & European Union (`EN`, `NL`, `DE`, `FR`, `IT`, `ES`).

---

## 3. Bottom-Up TAM Analysis

| Customer Segment | Target Plants (US + EU) | Steady-State Annual ACV | Segment ARR Potential |
| --- | ---: | ---: | ---: |
| Tier 1: Single-Site IDMZ Plants (OEM Pass + RDP + AV/CDR) | 11,200 | `$9,600` (`$800/mo`) | `$107.5M` |
| Tier 2: Multi-Cell Plants (Claroty/Dragos Sync + DB Wire Proxy) | 2,700 | `$21,500` (`~$1,800/mo`) | `$58.1M` |
| Tier 3: Global Industrial Divisions (Multi-Plant Fleet + FIPS) | 600 | `$32,333` (`Fleet Hub Tier`) | `$19.4M` |
| **Total Bottom-Up TAM** | **14,500 facilities** | **`$12,758` blended ACV** | **`$185.0M` ARR** |

*Formula:* `TAM = Σ (Regulated Plants × Annual Subscription ACV)` excluding year-1 partner onboarding fees.

---

## 4. Top-Down Validation
- Global Industrial/OT Remote Access & PAM for Manufacturing sits at `~$740M` ARR within the `$2.4B` OT cybersecurity market (driven by Claroty xDome Secure Access, Cyolo PRO, Dispel, and industrial VPN replacements).
- Restricting to North American + EU addressable regulated manufacturing facilities (`~48%` global share) and excluding ultra-bespoke conglomerate internal tooling leaves **`$160M - $210M` ARR** top-down.
- **Variance vs. Bottom-Up (`$185.0M` ARR):** Within **<12%** (well inside the `30%` threshold).

---

## 5. SAM Calculation

| SAM Filter Dimension | Weight | Rationale |
| --- | ---: | --- |
| Near-Term Mandate (`NIS2`, `IEC 62443`, `CMMC` / Insurer Mandate) | `54%` | Plants facing active cyber-insurance renewals or EU/US compliance timelines in 2026-2029 |
| Architectural Readiness (IDMZ / Claroty / Dragos / Entra ID Present) | `72%` | `v2.4` passive OT importers & SCIM 2.0 drop directly into existing Claroty/Dragos/Okta stacks |
| Channel Reachability (Rockwell/Siemens OT SI Partners) | `75%` | Sold through regional automation & OT cybersecurity systems integrators |

`SAM = $185.0M × 0.54 × 0.72 × 0.75 ≈ $54.0M ARR`

---

## 6. SOM Projection (3-Year & 5-Year)

| Horizon | Share of SAM | Active Plants & Multi-Site Fleets | Recurring ARR | Partner Services |
| --- | ---: | ---: | ---: | ---: |
| **Year 1 (2027)** | `1.5%` | 52 plants + 2 regional hubs | `$0.82M` ARR | `$0.65M` |
| **Year 3 (2029)** | `6.3%` | 165 plants + 12 multi-plant fleets | **`$3.40M` ARR** | `$1.90M` |
| **Year 5 (2031)** | `17.0%` | 380 plants + 34 multi-plant fleets | **`$9.20M` ARR** | `$4.20M` |

---

## 7. Market Growth (`21.2%` CAGR, 2026–2031)
1. **EU NIS2 & IEC 62443 Supply-Chain Mandates:** Direct liability requires strict per-session authentication, MFA, and tamper-evident video logs for external machine vendors.
2. **SFTP Firmware Hygiene (`AV/CDR`) & Read-Only SIS Locks:** Ransomware targeting engineering workstations makes inline SFTP binary scanning (`v2.4.0`) and L1 SIS read-only locks mandatory.
3. **Zero-Scan Passive Onboarding:** Replacing 3-day spreadsheet imports with 10-minute Claroty/Dragos/Nozomi synchronization (`v2.3.0`).

---

## 8. Competitive Sanity Check

| Capability | TeamViewer / Vendor VPNs | Claroty xDome Secure Access | **Eigenia Airlock Factory (`v2.4`)** |
| --- | --- | --- | --- |
| Read-Only Safety SIS Proxy | None | Partial policy | **Enforced HTTPS/Proxy Read-Only Lock** |
| Inline SFTP Malware / Binary CDR | None | Limited | **Built-in CDR + ClamAV + ICAP RESPMOD** |
| Sovereign Data & Local AI Models | Vendor SaaS telemetry | Vendor SaaS control | **100% On-Prem + Ollama/vLLM/OpenRouter** |
| SCADA/Historian Wire DB Proxy | None | Limited | **Native PG/MSSQL Wire & AVEVA PI Masking** |

---

## 9. Investment & Go-To-Market Thesis
1. Position **Eigenia Airlock Factory** as the natural execution companion to **Claroty, Dragos, and Nozomi**: keep passive OT IDS sensors untouched and plug `v2.4` in as the zero-trust action layer with `10`-minute inventory sync.
2. Bundle the **Signed Air-Gap + FIPS 140-3 Helm option** for aerospace, semiconductor, and defense supply-chain facilities requiring strict sovereign control.

# Market Opportunity Analysis: Eigenia Airlock Water (`water-utility`)

**Date:** 2026-12-08  
**Version:** v2.4.0 (`water_utility` Sector Pack)  
**Target Business:** Municipal Water & Wastewater Treatment Utilities & Regional Water Authorities  

---

## 1. Executive Summary
**Eigenia Airlock Water** safeguards public-health life-safety systems—chemical disinfection dosing HMIs, treatment plant SCADA, cellular lift-station RTUs, and LIMS databases—without breaking municipal budgets. Modeled from US/EU mid-to-large municipal water/wastewater systems (`~4,900` target systems serving `>10,000` residents) and Eigenia's accessible public-sector pricing (`$10,000` setup + `$800/mo` Municipal Starter to `$40,000` setup + `$4,800/mo` Regional Authority Fleet), the initial TAM is **`$58.2M` ARR**, SAM is **`$21.4M` ARR**, and conservative Year 3 / Year 5 SOM is **`$1.8M` ARR** and **`$4.9M` ARR**.

---

## 2. Market Definition
- **Problem Solved:** Municipal water utilities have experienced repeated public compromises involving remote desktop tools on treatment HMIs and chemical dosing controllers. Small municipal IT teams lack `$150k/yr` enterprise PAM budgets and need simple turnkey protection across cellular RTUs (`SCADAPack`), treatment HMIs (`VTScada`/`Wonderware`), and `AWIA §1433` / `EPA Sanitary Survey CYB-4` documentation.
- **Target Customer Profile:**
  - Municipal water & wastewater districts serving `10,000-500,000+` residents
  - Regional Water Authorities & Water-Focused MSSPs managing multi-plant districts
- **Geography:** United States (`EPA`/`AWIA`) & European Union (`NIS2` Critical Entities Directive).

---

## 3. Bottom-Up TAM Analysis

| Customer Segment | Target Water Districts (US + EU) | Steady-State Annual ACV | Segment ARR Potential |
| --- | ---: | ---: | ---: |
| Tier 1: Municipal Plant Core (Dosing Gate + RDP/Serial + AWIA) | 4,150 | `$9,600` (`$800/mo`) | `$39.8M` |
| Tier 2: Distributed Lift-Station Edge + LIMS Wire DB Proxy | 640 | `$19,800` (`$1,650/mo`) | `$12.7M` |
| Tier 3: Regional Water Authorities & MSSPs (10-50 sites) | 110 | `$51,800` (`Fleet Hub Tier`) | `$5.7M` |
| **Total Bottom-Up TAM** | **4,900 utilities** | **`$11,878` blended ACV** | **`$58.2M` ARR** |

---

## 4. Top-Down Validation
- North American & European municipal water/wastewater OT security spend totals `~$520M` annually, with secure remote access & vendor governance accounting for `~11%` (`~$57.2M` ARR across mid-to-large systems excluding tiny rural `(<3,300` pop) manual wells).
- **Variance vs. Bottom-Up (`$58.2M` ARR):** Within **<2%** — tight triangulation confirming realistic pricing & facility counts.

---

## 5. SAM Calculation

| SAM Filter Dimension | Weight | Rationale |
| --- | ---: | --- |
| `AWIA §1433` 5-Year Recertification / `EPA CYB-4` / `NIS2` Pressure | `60%` | Utilities under active recertification deadlines or federal/state cyber grants |
| Remote Telemetry & Vendor Maintenance Exposure (`SCADAPack` / HMI) | `84%` | Facilities utilizing external SCADA integrators or cellular lift-station telemetry |
| Reachable via Regional Water Associations / Municipal MSSPs | `73%` | Covered by engineering firms, state rural water associations & municipal MSPs |

`SAM = $58.2M × 0.60 × 0.84 × 0.73 ≈ $21.4M ARR`

---

## 6. SOM Projection (3-Year & 5-Year)

| Horizon | Share of SAM | Active Water Districts & Regional Fleets | Recurring ARR | Partner Install Revenue |
| --- | ---: | ---: | ---: | ---: |
| **Year 1 (2027)** | `1.9%` | 36 districts + 1 Authority Fleet | `$0.41M` ARR | `$0.40M` |
| **Year 3 (2029)** | `8.4%` | 125 districts + 5 Regional Authorities | **`$1.80M` ARR** | `$1.10M` |
| **Year 5 (2031)** | `22.9%` | 310 districts + 14 Regional Authorities | **`$4.90M` ARR** | `$2.40M` |

---

## 7. Market Growth (`19.6%` CAGR, 2026–2031)
1. **EPA Sanitary Survey & AWIA Recertification:** Mandatory cyber hygiene reviews require MFA, unique vendor logins, and complete session records.
2. **Cellular Lift-Station Outbound Hardening:** Eliminating exposed cellular modems by upgrading lift stations to `airlock-edge` outbound TLS/443 tunnels (`v2.3.0`).
3. **Regional MSSP Consolidation:** Small municipalities adopt Airlock through regional shared authorities powered by the `v2.4.0` `/fleet` console.

---

## 8. Competitive Sanity Check

| Capability | Shared Cellular Modem / VPN | Legacy Enterprise PAM | **Eigenia Airlock Water (`v2.4`)** |
| --- | --- | --- | --- |
| Annual Price for Municipal Budget | Low security (`~$2k`) | Prohibitive (`$100k+`) | **`$9,600/yr` + `$10k` local setup** |
| Chemical Dosing 4-Eyes Gate | None | Generic ticket only | **Asset-Scoped 4-Eyes + Coil Guard** |
| Cellular Lift-Station Zero-Inbound | Exposed IPs | Requires heavy MPLS/VM | **Outbound `airlock-edge` + RFC 2217 Serial** |
| AWIA §1433 / EPA Audit Export | Manual logs | Custom reporting | **One-Click Signed Compliance Bundle** |

---

## 9. Investment & Go-To-Market Thesis
1. Partner with municipal engineering consultancies and regional water associations that already design SCADA upgrades: position **Airlock Water** at `$10k` install + `$800/mo` as a turnkey line item in SCADA modernization capex.
2. Lead technical demos with the **Chemical Dosing 4-Eyes Gate + LIMS Wire DB Proxy + Lift-Station Edge** triad—directly neutralizing the three highest-profile water utility attack paths in under 15 minutes.

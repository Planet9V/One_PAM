# Eigenia Airlock — AE & SDR Sales Playbook & Battlecards

**Product Line:** Eigenia Airlock v2.6 (Core, Grid, Factory, Water)  
**Live Sandbox:** `https://demo.eigenia.nl` · **Contact:** `sales@eigenia.nl`  
**Rule #1 of Airlock Positioning:** Speak in plain human outcomes. Never talk about database internals, proxies, or software plumbing. Talk about **keeping the plant running, stopping blind vendor access, pausing an unsafe keystroke in one click, and handing auditors a signed binder in five seconds.**

---

## 1. The One-Sentence Pitch (Steve Jobs Clarity)

> **"Eigenia Airlock is a live glass door in front of your substations, plant lines, and water controls—no VPNs, no shared passwords, and one button that freezes unsafe typing without dropping a live controller."**

---

## 2. Buyer Persona Cards (5 Core Decision Makers)

### Persona 1: The Plant Manager *(Manufacturing / Water Treatment Plant)*
- **What keeps them up at night:** An unplanned line stoppage ($50k–$500k/hour) or a contaminated treatment run caused by an outside contractor clicking the wrong screen—or an IT security tool killing a connection mid-update.
- **What they secretly hate about legacy tools:** Six-month IT rollouts, vendors complaining they cannot connect, and finger-pointing between corporate IT and plant operations.
- **What makes them say "yes":** *"You see every outside vendor inside your plant on one screen, and you can pause them safely without stopping the line."*
- **Buying Trigger:** Recent OEM vendor incident, unplanned downtime, cyber-insurance renewal questionnaire, or new plant expansion.
- **Success Metric:** Zero unplanned downtime from remote maintenance; under 2 minutes for an approved vendor to start work.

### Persona 2: The Controls Engineer *(Substation OT, PLC/SCADA, Process Controls)*
- **What keeps them up at night:** IT security teams forcing rigid session timeouts that sever live engineering links mid-firmware flash and brick a $40,000 substation relay or halt a safety controller.
- **What they secretly hate about legacy tools:** Corporate jump boxes that drop serial connections, block emergency break-glass during a storm, or require jumping through five VPN hoops at 2:00 AM.
- **What makes them say "yes":** **Pause Safely (Soft-Freeze)**—unsafe commands stop at the glass while the controller connection stays rock-solid; plus **WAN-down break-glass** that still logs everything cleanly.
- **Buying Trigger:** Relay firmware campaign, DERMS/solar integration, or a frustrating audit finding on shared engineering laptops.
- **Success Metric:** Zero bricked controllers, zero dropped connections, and clean browser access to HMIs and serial consoles.

### Persona 3: The CISO *(IT/OT Security Leader)*
- **What keeps them up at night:** Shared vendor VPNs with flat network access, contractors whose accounts stay active months after a project ends, and Palo Alto Networks' $25B CyberArk buyout turning next year's renewal into a forced ELA tax.
- **What they secretly hate about legacy tools:** $600k–$1.46M five-year bills, dedicated staff just to babysit Windows vaults, black-box software they cannot inspect, and vendor lock-in.
- **What makes them say "yes":** Zero standing passwords, instant contractor kill-switch when they leave the directory, file malware/executable scrubbing before files touch a PLC, and **66%–85% lower 5-year TCO** on inspectable Apache-2.0 software.
- **Buying Trigger:** Upcoming CyberArk / BeyondTrust / Delinea renewal (6–9 months out), board OT risk review, or NIS2 / NERC CIP / AWIA deadline.
- **Success Metric:** 100% of external vendor sessions MFA-gated, recorded, and tied to an approved ticket within 30 days.

### Persona 4: The Utility GM / COO *(Electric Co-Op GM, Water Authority Director, VP Operations)*
- **What keeps them up at night:** Front-page ransomware headlines at neighboring utilities, board liability under federal/EU rules, and enterprise security quotes that cost more than a substation upgrade.
- **What they secretly hate about legacy tools:** Silicon Valley "per-seat" rent that punishes growth, and remote consultants who disappear after billing $65,000 for setup.
- **What makes them say "yes":** **Predictable local pricing** (`$10,000` local partner install + `$800/month`), backed by regional partners who show up on-site—and a Fleet view if they oversee 10–50 member co-ops or districts.
- **Buying Trigger:** Board budget cycle, federal/state cyber grant availability, or peer utility outage.
- **Success Metric:** Board-ready compliance posture delivered within discretionary budget (`<$25k` Year 1) and zero disruption to field crews.

### Persona 5: The Auditor *(NERC CIP, IEC 62443, AWIA/EPA, NIS2, Cyber-Insurance Assessor)*
- **What keeps them up at night:** Missing proof—utilities claiming "we have MFA and approvals" while handing over incomplete spreadsheets, unverified screenshots, and shared contractor logins.
- **What they secretly hate about legacy tools:** Three weeks of manual log stitching across firewall logs, ticket tools, and vendor emails.
- **What makes them say "yes":** **One-Click Evidence Binder**—a tamper-evident, hash-chained record linking the approved work ticket, two-person sign-off, video/terminal replay, and scanned file checksums in one signed download.
- **Buying Trigger:** Scheduled NERC CIP / EPA Sanitary Survey / ISO / TISAX audit or annual insurance underwriting.
- **Success Metric:** Audit evidence pulled in under 60 seconds with zero gaps in chain of custody.

---

## 3. MEDDIC Discovery Questions (OT + ELA-Escape Edition)

| MEDDIC Pillar | Exact Question to Ask | Strong Answer (Green Light) | Red Flag (Disqualify / Reframe) |
| :--- | :--- | :--- | :--- |
| **M — Metrics** | *"When your CyberArk / BeyondTrust / VPN renewal hits, or when an audit lands, what number does your CFO or board need to see drop—5-year spend, vendor login time, or audit prep hours?"* | *"Our CyberArk quote jumped 10% and requires 1 FTE; we need to cut $400k+ over 5 years."* / *"We spend 3 weeks prepping EPA/CIP logs."* | *"Cost doesn't matter; corporate pays for everything."* (Pivot to OT safety/Soft-Freeze pain instead.) |
| **E — Economic Buyer** | *"Who signs off on an $18k–$45k operational safety investment—and who gets called first if a plant line or treatment dosing screen goes down at 2 AM?"* | Names the Plant Manager, Utility GM, COO, or VP IT/OT with direct sign-off below $25k–$50k. | Only talking to a junior analyst who has never met the Plant Manager or CISO. |
| **D — Decision Criteria** | *"If you ran a 30-day side-by-side pilot tomorrow, what are the 3 things Airlock has to prove so your controls engineers and security team both sign off?"* | *"Must work with our relays/PLCs without dropping sessions, require zero open substation ports, and export CIP/IEC/AWIA proof."* | *"Must use our exact corporate legacy agent on every PLC."* (Educate why PLCs cannot run agents.) |
| **D — Decision Process** | *"Walk me through the steps between a successful 30-day Shadow Pilot on one site and canceling your legacy renewal or approving a rollout."* | Clear timeline tied to renewal notice date (60–90 days before expiration) or audit date. | *"We'll look at it after next year's ERP migration."* |
| **I — Identify Pain** | *"Right now, if an outside vendor is logged into a live controller and starts typing something risky, what happens—do you have to yank the plug and risk bricking it, or do you not even see it?"* | *"Honestly, they're on a VPN or TeamViewer and we have no live visibility—or IT kills the session."* | *"We have zero outside vendors."* (Verify: OEMs, UPS, HVAC, metering, or relay techs almost always exist.) |
| **C — Champion** | *"If we spin up the 30-second Live Glass demo with your team this week and import your OT asset list in 10 minutes, will you introduce us to the Plant Manager / GM next Tuesday?"* | Commits to a concrete calendar invite with the operational leader. | *"Send me a PDF and I'll forward it around."* |

---

## 4. Top-12 Objection Battlecard

### CyberArk & Palo Alto Networks ($25B ELA)

**1. "We already have CyberArk, and Palo Alto Networks is bundling it into our enterprise ELA."**
- **Say This:** *"That's exactly why we're talking. Megacaps don't spend $25 billion to lower your bill—they bundle to lock you into 7–12% annual hikes and vendor-hosted clouds. Keep CyberArk in corporate IT if you want, or run a 30-day Shadow Pilot with Airlock in your plants and substations first. On 50 operators and 250 assets, Airlock frees **$1.25 million** over 5 years—and unlike CyberArk, it won't brick a live substation relay when a timer expires."*
- **Proof Point:** `$214,000` vs. `$1,460,000` normalized 5-year TCO (`85%` reduction); 15-minute install vs. 120–180 days.

**2. "Our corporate team says CyberArk is the safe, standard choice for audits."**
- **Say This:** *"Auditors don't grade you on brand names—they grade you on proof: MFA, dual approval, unique vendor accountability, and tamper-evident recordings. CyberArk takes 6 months and a full-time administrator to produce that for OT. Airlock delivers a signed, one-click NERC CIP, IEC 62443, or AWIA binder in 90 seconds—without touching a single PLC."*
- **Proof Point:** Native one-click signed compliance exports + tamper-evident hash-chained ledger.

**3. "We're locked into a CyberArk renewal for another 8 months."**
- **Say This:** *"Eight months is the sweet spot. Most legacy contracts require a 60-to-90-day non-renewal notice. Start a low-cost `$10k` pilot in one plant or substation now, prove it alongside your existing vault in 30 days, and walk into your renewal window with a signed savings sheet worth $400k–$1.25M."*
- **Proof Point:** 10-minute passive asset import from Claroty, Dragos, Nozomi, NetBox, or ServiceNow.

### BeyondTrust & Delinea

**4. "We already use BeyondTrust PRA for vendor remote access."**
- **Say This:** *"BeyondTrust is built for IT helpdesks—named-seat pricing, appliance sprawl, and hard disconnects when sessions time out. Ask your controls engineers what happens if BeyondTrust cuts a connection mid-relay flash. Airlock gives you **Pause Safely (Soft-Freeze)**, outbound-only substation edge tunnels with zero open ports, and flat site pricing with zero seat fees—saving **$404,000** over 5 years."*
- **Proof Point:** `$214,000` vs. `$618,000` 5-year TCO (`65%` reduction); native industrial protocol inspection.

**5. "Delinea Secret Server is much cheaper than CyberArk—why switch from Delinea?"**
- **Say This:** *"Delinea looks cheaper on Day 1 until you add the required Windows servers, commercial database licenses, and ongoing administration—which pushes 5-year TCO to **$614,500**. More importantly, Delinea is a corporate password vault, not a live OT airlock. It doesn't give plant managers Live Glass, doesn't freeze unsafe PLC commands safely, and doesn't scrub vendor firmware uploads for hidden malware."*
- **Proof Point:** `$214,000` vs. `$614,500` 5-year TCO (`65%` reduction); zero paid OS/DB stack required.

### JumpServer (DIY Open Source)

**6. "Why shouldn't we just deploy free JumpServer Community ourselves?"**
- **Say This:** *"Free software is only free if your engineers' time is worthless—and if your compliance team doesn't read software licenses. JumpServer relies on restrictive copyleft components that trigger procurement red flags, lacks OT Soft-Freeze (it hard-kills sessions), has zero Modbus/DNP3/OPC-UA awareness, and forces your small team to maintain complex multi-container plumbing without an SLA. Airlock is 100% Apache-2.0 clean, installs in 15 minutes, and gives you a regional OT partner who picks up the phone."*
- **Proof Point:** Clean CycloneDX zero-copyleft bill of materials; DIY upkeep burns ~$225k in hidden 5-yr engineering labor (`$246k` TCO) with zero OT safety guardrails.

### VPNs, TeamViewer & Status Quo

**7. "Our firewall VPN with MFA already works and costs us nothing extra."**
- **Say This:** *"A VPN is a front-door key, not a chaperone. Once an outside contractor passes your VPN, they sit directly on your network with no live visibility, no two-person approval on chemical dosing or breakers, no session video, and no file malware check. Every major water and manufacturing breach in the last three years walked straight through a 'working' VPN."*
- **Proof Point:** Single-Use Vendor Pass eliminates VPN clients, standing accounts, and lateral network exposure completely.

**8. "Our OEM machine builders refuse to change—they insist on TeamViewer or their own VPN."**
- **Say This:** *"Vendors love Airlock once they try it because there is nothing to install. They click one time-boxed browser link you text or email them, work on the exact HMI or controller they were approved for, and disappear when the timer ends. No client software, no firewall tickets, no shared passwords."*
- **Proof Point:** Zero-install browser Single-Use Vendor Pass (`/share`), synchronized live with Live Glass.

### Operational, Budget & Trust Objections

**9. "We can't risk an automated security tool dropping a live relay or PLC session."**
- **Say This:** *"Neither can we—that's the entire reason Airlock exists. Legacy tools drop the wire when a timer hits zero or a rule triggers. Airlock triggers **Pause Safely (Soft-Freeze)**: we lock the unsafe keyboard input at the glass while keeping the physical connection to the controller 100% alive until your engineer verifies or resumes."*
- **Proof Point:** Demonstrated live in 15 seconds on `demo.eigenia.nl` (Water Plant Clearwell Soft-Freeze).

**10. "Our substations and lift stations are remote, have tiny cellular links, or are completely air-gapped."**
- **Say This:** *"Airlock was built for substations and pump stations, not headquarters. Remote sites dial **outbound-only** over a standard encrypted web port—zero inbound firewall holes—and run on anything from a small Linux box to a 2-node Raspberry Pi 5 pair. For air-gapped sites, we ship cryptographically signed offline update bundles."*
- **Proof Point:** Outbound Edge Connector + `<30s` 2-node HA failover + signed offline air-gap bundles.

**11. "Apache-2.0 open-core sounds like a hobby project—can it pass regulated audits?"**
- **Say This:** *"Closed black-box code didn't stop the biggest PAM breaches of the last three years—it just hid them. Our code is 100% inspectable under Apache-2.0, ships with an automated software bill of materials, supports FIPS 140-3 validated cryptography, and is deployed and supported locally by certified regional OT engineering partners."*
- **Proof Point:** FIPS 140-3 self-test profile + signed compliance bundles for NERC CIP, IEC 62443, AWIA/EPA, and NIS2.

**12. "We don't have budget for a big security project until next fiscal year."**
- **Say This:** *"You don't need a big project budget. Airlock starts at **$10,000** for full local partner installation and **$800/month**—less than two hours of unplanned factory downtime and well inside most GM or Plant Manager approval limits. Better yet, if you're replacing a legacy VPN or PAM renewal, it pays for itself in Quarter 1."*
- **Proof Point:** `$19,600` total Year-1 investment (`$10k` setup + `$9.6k` subscription) vs. `$175k+` Year-1 for CyberArk.

---

## 5. The 30-Second Live Glass Demo Script

**Goal:** Never show settings pages or architecture slides. Open `https://demo.eigenia.nl` (signed in as Elena, Facility/OT Lead) and run the built-in **30-Second Live Glass Challenge** live on screen.

| Time | Screen Action | Exact Words to Say |
| :--- | :--- | :--- |
| **0:00 – 0:08** | Point to the **Airlock Live Glass** panel on the Home screen. Click **"Start Water Plant Demo"**. | *"Look at the screen. Every external contractor inside your facility shows up right here on one live glass window. No menus, no guesswork—just who is inside, which machine they're touching, and a ticking clock."* |
| **0:08 – 0:18** | Live session appears (Water Plant Clearwell Dosing HMI). Click **"Pause Safely (Soft-Freeze)"**. | *"Now watch what happens if that vendor starts doing something risky, or you just need a moment to check. Legacy tools yank the cable and risk bricking the controller. With one click—Pause Safely—their keyboard freezes at the glass while the controller stays safely online."* |
| **0:18 – 0:25** | Point to the amber frozen badge. Click **"+15 Min"** or **"Resume"** to show instant human control. | *"Your engineer stays in complete control. Verify the work order, grant 15 more minutes in one tap, or close the airlock cleanly when the job is done."* |
| **0:25 – 0:30** | Click **"Open Evidence Binder"** to show the tamper-evident audit log. | *"And when your regulator or insurer asks who touched that dosing screen six months ago? One click gives them the signed, tamper-evident binder. Thirty seconds—from zero visibility to full audit proof."* |

**Killer Closing Question:** *"If we put this in front of your top three outside vendors on a single plant or substation for 30 days, which machine would you put behind Live Glass first?"*

---

## 6. 4-Touch Outbound Cadence per Vertical

### Vertical A: Electric Co-Ops & Substations (**Airlock Grid**)
*Target Personas: Co-op GM/COO, CIO, Substation OT Engineer | Anchor: NERC CIP-003/015, Zero Inbound Ports, No Bricked Relays*

- **Touch 1 (Day 1 — Email: The Relay-Safety Hook)**
  - **Subject:** `Bricking an SEL relay vs. pausing a vendor safely`
  - **Body:** *"Hi [Name] — When an outside relay tech or DERMS vendor logs into a substation, most co-ops face an ugly choice: leave a shared VPN wide open, or buy a $150k IT vault that cuts sessions mid-flash. We built Eigenia Airlock Grid specifically for co-ops: outbound-only substation tunnels (zero open firewall ports), a 'Pause Safely' freeze that never drops a live relay, and one-click NERC CIP-003/015 evidence—starting at $10k installed + $800/mo through regional OT partners. Worth a 30-second look at Live Glass?"*
- **Touch 2 (Day 4 — Phone + Voicemail)**
  - *"Hi [Name], calling from Eigenia about Airlock Grid. Quick question: when your outside SCADA or BESS vendors connect to substations right now, how are you logging sessions for CIP-003/015 without opening inbound firewall ports? I sent a 30-second interactive demo link—no sales pitch, just click 'Pause Safely' and see how it works."*
- **Touch 3 (Day 8 — LinkedIn / Short Email: G&T Federation & CyberArk Contrast)**
  - *"If your G&T or cyber insurer is pushing an enterprise PAM quote after the $25B Palo Alto / CyberArk deal, look at the math: 10–50 member co-ops under one read-only Fleet view, strictly isolated keys, and 66%–85% lower 5-year TCO. Here's our 2-page Grid spec sheet."*
- **Touch 4 (Day 12 — Breakup / Direct Challenge)**
  - *"Should I close your file for Q1, or do you want to test Airlock Grid on one test substation for 30 days? Setup takes 15 minutes and zero firewall changes."*

---

### Vertical B: Critical Manufacturing (**Airlock Factory**)
*Target Personas: Plant Manager, Controls Director, Plant CISO | Anchor: Kill OEM TeamViewer/VPNs, Safety SIS Lock, IEC 62443 / NIS2*

- **Touch 1 (Day 1 — Email: Stop OEM VPN Sprawl)**
  - **Subject:** `Getting OEM machine builders off TeamViewer & flat VPNs`
  - **Body:** *"Hi [Name] — One hour of unplanned line downtime costs $50k–$500k, yet most plants still let outside machine builders into HMIs and PLCs over flat VPNs or shared remote-desktop tools. Eigenia Airlock Factory replaces VPN clients with a single-use browser link, locks safety systems to read-only, scrubs firmware uploads for hidden malware before they touch a PLC, and produces IEC 62443 / NIS2 proof automatically—from $10k setup + $800/mo. Want to see the 30-second Live Glass demo?"*
- **Touch 2 (Day 4 — Phone + Voicemail)**
  - *"Hi [Name], reaching out because if you already run Claroty, Dragos, or Nozomi for visibility, Airlock Factory plugs into your existing asset list in 10 minutes with zero network scanning—and turns that visibility into actual contractor control. Let's grab 10 minutes to test it on one production cell."*
- **Touch 3 (Day 8 — CyberArk / BeyondTrust ELA-Escape Note)**
  - *"With Palo Alto Networks rolling CyberArk into massive multi-year ELAs, manufacturing IT/OT teams are quietly moving plant access onto sovereign, Apache-2.0 Airlock nodes—freeing $400k to $1.25M over 5 years while keeping controls engineers happy. Can I share the 5-year TCO breakdown?"*
- **Touch 4 (Day 12 — Breakup / 90-Second Map Offer)**
  - *"Last note—if you want to see how fast we map and lock down one HMI/PLC cell in 90 seconds from a visual Access Map, reply 'MAP' and I'll send a private sandbox link for your controls lead."*

---

### Vertical C: Municipal Water & Wastewater (**Airlock Water**)
*Target Personas: Water Utility Director, SCADA Superintendent, Municipal CISO | Anchor: 4-Eyes Dosing Gate, Lift-Station Edge, AWIA §1433 / EPA CYB-4*

- **Touch 1 (Day 1 — Email: Life-Safety Dosing Protection)**
  - **Subject:** `Two-person sign-off on chemical dosing — for $800/mo`
  - **Body:** *"Hi [Name] — Municipal water districts shouldn't have to choose between exposed cellular lift-station modems and $150,000/year corporate security tools. Eigenia Airlock Water puts a 4-eyes approval gate in front of chemical dosing HMIs, locks down cellular lift stations with zero open inbound ports, and exports signed AWIA §1433 and EPA Sanitary Survey evidence in one click—at $10k local partner install and $800/mo. Open to seeing our 30-second Water Plant Live Glass demo?"*
- **Touch 2 (Day 4 — Phone + Voicemail)**
  - *"Hi [Name], calling about AWIA recertification and EPA CYB-4 prep. Airlock Water gives your SCADA team a live window into every outside integrator touching treatment controls—with a 'Pause Safely' button so you never drop a live pump controller. Worth 10 minutes this week?"*
- **Touch 3 (Day 8 — LinkedIn / Regional Authority Angle)**
  - *"Managing multiple districts or lift stations? Airlock Water's Fleet view lets regional authorities and municipal MSPs monitor 10–50 plants from one screen while keeping every municipality's data strictly sovereign—at 85% less than legacy enterprise PAM."*
- **Touch 4 (Day 12 — Breakup / Grant-Ready One-Pager)**
  - *"Closing the loop—if you're scoping SCADA upgrades or state cyber grants for next quarter, I've attached our 2-page Water spec sheet (`$10k` setup / `$800/mo`) so you have a turnkey line item ready."*

# Clearwell Safety at 2:00 AM: Protecting Water Utilities Under AWIA Without a $150K PAM Budget

Every municipal water and wastewater utility has the same nightmare—and it is no longer theoretical.

Over the past four years, the highest-profile compromises in North American and European water treatment did not come from exotic zero-day exploits. They came from exposed remote desktop tools, shared operator passwords, and unprotected cellular modems sitting directly on treatment plant HMIs and chemical dosing controllers.

When an attacker reaches a clearwell disinfection screen or a caustic dosing setpoint, it stops being an IT ticket. It becomes a public-health emergency.

Regulators responded with **America's Water Infrastructure Act (AWIA §1433)** recertifications, **EPA Sanitary Survey (CYB-4)** cyber reviews, and **EU NIS2** critical-entity rules. Inspectors now expect MFA on every remote session, unique accountable logins for outside SCADA integrators, strict change oversight on dosing controls, and complete audit logs.

The problem? Most municipal water districts have a two-person IT team and a tight ratepayer budget. Enterprise PAM vendors walk in quoting **$120,000 to $250,000 a year**—money that would rather pay for pump rehabilitation or treatment upgrades.

**Eigenia Airlock Water** closes that gap.

---

## Guarding the Three Highest-Risk Targets in Water & Wastewater

### 1. Chemical Disinfection & Clearwell Dosing HMIs
When a SCADA integrator needs to tune chlorine dosing or clearwell telemetry on VTScada or Wonderware, nobody should ever enter unapproved.

Airlock puts a **4-Eyes Approval Gate** in front of critical treatment assets. The vendor requests access against a maintenance ticket, two authorized utility leads approve the exact window in one click, and the operator watches the session live through **Airlock Live Glass**.

If a technician opens the wrong dosing screen or enters an unexpected command, clicking **Pause Safely (Soft-Freeze)** locks remote input instantly—without dropping the controller connection mid-calibration.

### 2. Cellular Lift-Station RTUs
Dozens of remote lift stations and booster pumps sit miles from the main treatment plant on cellular links. Exposed static IPs or port-forwarded modems are an open invitation on public scanners.

Airlock deploys an outbound-only edge connector at remote stations that dials *out* to your sovereign control plane over encrypted HTTPS/443—eliminating exposed inbound cellular ports while supporting both web HMIs and serial RTU maintenance cleanly.

### 3. Water-Quality Lab & Historian Databases
Outside analysts and reporting tools often need read-only access to water-quality LIMS and historian records. Airlock's database wire proxy enforces strict read-only permissions and masks sensitive operational fields—so reporting never turns into an unintended write path.

---

## Real-Time Control Built for Plant Operators, Not Just Security Analysts

Municipal utility managers do not have time to learn complex SIEM query languages at 2:00 AM.

Airlock speaks plain English. When no outside integrator is connected, your dashboard shows one unmistakable line:

> *"All plant airlocks closed — zero external hands on your controls."*

When a Siemens or local SCADA contractor enters the **Water Plant Clearwell** window, their Live Glass card lights up with who they are, why they are there, how many minutes remain, and two simple buttons: **Pause Safely (Soft-Freeze)** or **+15 Min**.

When the window closes, every keystroke, screen recording, and dual sign-off lands automatically in a tamper-evident **Evidence Binder**—ready for one-click **AWIA §1433** and **EPA Sanitary Survey** export.

---

## Municipal Economics: $10K Setup + $800/Month

Security built for public utilities has to respect municipal procurement and ratepayer budgets.

- **Municipal Plant Core:** **$10,000** local setup + **$800/month** ($9,600/year)—a clean, predictable line item inside SCADA modernization projects, roughly **90% below** legacy enterprise PAM suites.
- **Regional Water Authority & Multi-District Fleet:** Allows regional authorities and municipal MSSPs to monitor 10–50 smaller districts from one read-only Fleet view while keeping every utility's data sovereign.
- **Zero Per-User Seat Fees:** Add plant operators, rotating SCADA integrators, and seasonal contractors without triggering surprise license overages.

---

## See the Clearwell Live Glass Demo in 30 Seconds

Before your next AWIA recertification or EPA sanitary survey, watch how **Water Plant Clearwell** protection feels in real life:

1. Open **[demo.eigenia.nl](https://demo.eigenia.nl)** and launch the **Water Plant Clearwell** simulation.
2. Watch the live contractor window appear and click **Pause Safely (Soft-Freeze)**.
3. Grant **+15 Min** and inspect the signed **Evidence Binder** created automatically.

Clearwell safety should never depend on trusting a shared password or a $150,000 enterprise suite.

**Explore Airlock Water:** [water.eigenia.nl](https://water.eigenia.nl)  
**Run the 30-second Clearwell demo:** [demo.eigenia.nl](https://demo.eigenia.nl)  
**Request a utility pilot:** `sales@eigenia.nl`

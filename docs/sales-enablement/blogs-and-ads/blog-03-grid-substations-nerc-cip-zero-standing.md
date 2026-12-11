# Zero-Standing Substation Access: NERC CIP Compliance Without Bricking a Single Relay

Every rural electric cooperative, municipal utility, and Generation & Transmission (G&T) operator lives inside the same impossible squeeze.

On one side, your grid depends on remote specialists: SCADA engineers, protective relay vendors, and solar or battery integrators who keep feeders online across hundreds of square miles of territory. Nobody has the staff to drive three hours to a remote substation every time an RTAC needs diagnostics.

On the other side, **NERC CIP-003-9, CIP-005-7, CIP-010-4, CIP-015**, and **NIS2** leave zero room for shared vendor passwords, flat VPN tunnels, or unmonitored remote desktop sessions.

And sitting right in the middle is the reality legacy enterprise security vendors ignore: **a co-op cannot spend $150,000 a year on PAM, and a substation engineer cannot let an IT security tool drop a protective relay connection mid-flash.**

**Eigenia Airlock Grid** was built for the realities of substation operations.

---

## Three Ways Traditional Remote Access Fails Substations

### 1. Inbound Ports on Remote Firewalls
Traditional jump boxes and legacy VPNs expect the central office to reach *into* the substation—or require opening inbound ports across remote LTE and fiber links. Every open inbound port is an invitation on the public internet, and firewall teams hate maintaining exceptions across dozens of unmanned sites.

### 2. Standing Access With Zero Context
Once a relay vendor has VPN credentials, those credentials often stay valid for months. When a NERC CIP auditor asks who touched a low-impact or medium-impact cyber asset last Tuesday, teams spend days piecing together firewall logs, emails, and memory.

### 3. Hard Disconnects Mid-Operation
IT-grade session tools terminate connections abruptly when timers expire or alerts trigger. If an engineer is updating settings on a protective relay or RTAC, a sudden drop can corrupt state and force an emergency truck roll.

---

## How Airlock Grid Secures Every Substation

### Outbound-Only Edge Links (Zero Inbound Ports)
Airlock Grid drops a lightweight, outbound-only edge connector inside the substation—running on an existing VM, industrial gateway, or compact ARM64 appliance. It dials *out* over encrypted HTTPS/443 to your sovereign Airlock control plane.

- **Zero inbound firewall rules** at remote substations.
- **Full protocol coverage** across SSH/SFTP, browser-based RDP/VNC for HMIs, HTTPS web portals, and serial console connections for legacy RTUs and relays.

### Dual-Human (4-Eyes) Just-in-Time Approval
No vendor holds standing access to a feeder or RTAC. When maintenance is needed, the request ties directly to a work order or change ticket. Two authorized people—such as the SCADA lead and operations manager—approve a time-boxed window using passkeys or mobile authenticator codes.

Even better: **single-use access tokens expire the moment they are consumed**. Replay is impossible.

### Live Glass & Soft-Freeze Protection
While the vendor works, your dispatch or SCADA lead watches through **Airlock Live Glass**. If an unsafe command appears or a technician reaches for the wrong breaker group, **Soft-Freeze** locks keyboard and command input immediately **without dropping the physical relay connection**. Your engineer steps in, checks the work, grants +15 minutes if needed, or closes the window cleanly.

### One-Click NERC CIP & NIS2 Evidence Bundles
Every session produces a complete video replay, command log, file-transfer scan record, and dual-approval trail stamped into a tamper-evident hash chain. When audit season hits, you export a signed compliance bundle mapped directly to **NERC CIP-003-9, CIP-005-7, CIP-010-4, CIP-015**, and **NIS2** in one click—not three weeks of spreadsheet forensics.

---

## Built for G&T Federations and Standalone Co-Ops Alike

Large G&T cooperatives face a unique challenge: they support 10 to 50 independent member distribution co-ops, each with its own local sovereignty and budget.

Airlock Grid includes a read-only **Fleet Console** built specifically for G&T hubs and regional OT service providers. Member co-ops keep full local control of their own sovereign Airlock instance, while the G&T team sees health, active sessions, and compliance posture across the federation from one screen.

And the economics fit cooperative budgets—not Fortune 500 IT budgets:

- **Starter Co-Op / Substation Core:** **$10,000** local setup + **$800/month** ($9,600/year).
- **Multi-Substation & G&T Fleet Tiers:** Transparent flat-rate tiers with **zero per-user seat taxes** and an included **Electric Co-Op SCADA Lab** so your team can test relay and breaker guardrails safely before touching production.

---

## Prove It in 30 Days Without Touching Production

Deploy Airlock Grid on a single 16 GB Linux VM in your OT DMZ or lab network. Connect one test RTAC, one serial RTU, and one HMI. Run a live 4-eyes vendor session, trigger a Soft-Freeze, and export a signed NERC CIP evidence bundle.

No cloud lock-in. No multi-tier Windows/SQL sprawl. Just clean, provable substation control.

**See the Grid platform:** [grid.eigenia.nl](https://grid.eigenia.nl)  
**Try the live demo:** [demo.eigenia.nl](https://demo.eigenia.nl)  
**Request a Co-Op Pilot Charter:** `sales@eigenia.nl`

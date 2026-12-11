# Kill the Vendor VPN: How to Let Machine Builders Fix Line PLCs Without Exposing Your Plant

Every plant manager knows the 3:00 AM tradeoff.

A packaging cell or robotic weld line stops cold. Production is bleeding $12,000 an hour. The only person who can diagnose the fault lives four time zones away at the OEM machine builder.

So what happens? Someone hands the contractor a shared VPN account, opens a TeamViewer screen, or lets them jump straight onto an engineering laptop inside the control zone.

The line starts moving again at 3:45 AM. Everybody goes back to sleep.

And three months later, a cyber insurer, an **IEC 62443** assessor, or a **NIS2** auditor asks one question nobody can answer:

*"When that vendor logged in last quarter, what stopped them from reaching your Safety Instrumented System—and what scanned the firmware file they uploaded to your PLC?"*

---

## Why Flat Vendor VPNs Break Modern Manufacturing

A VPN was designed to put a remote laptop *onto* a network. That is the exact opposite of what a factory needs.

When a machine builder connects through a traditional VPN or shared screen-sharing tool, three dangerous things happen at once:

1. **Lateral reachability:** One stolen contractor laptop on hotel Wi-Fi inherits a network route straight toward HMIs, DCS workstations, historians, and neighboring production lines.
2. **Unscanned firmware uploads:** OEM technicians routinely copy `.acd`, `.l5x`, or project archive files into engineering workstations. Without inline malware scanning and binary checks, a compromised vendor laptop becomes a ransomware delivery truck aimed directly at Level 2 control cells.
3. **Zero accountability:** Shared vendor accounts hide which individual touched a controller. When something breaks two shifts later, there is no video replay and no record tied to a maintenance work order.

---

## Enter Vendor Airlock: One Machine, Zero Menus, Complete Glass

**Eigenia Airlock Factory** replaces flat vendor VPNs and ad-hoc TeamViewer sessions with a **Vendor Airlock** built specifically for manufacturing plants.

Here is what changes for the OEM technician:

- **Nothing to install.** They click a time-boxed, single-use browser link authenticated with MFA.
- **Zero navigation menus.** They cannot browse your site inventory, see other lines, or pivot across subnets.
- **One assigned machine and a ticking timer.** They land directly on the approved Ignition/FactoryTalk HMI or engineering workstation—and nothing else.

And here is what changes for the Plant Manager and Controls Lead:

- **Live Glass Oversight:** You watch active contractor windows on one screen in real time. If an engineer spots something off, **Pause Safely (Soft-Freeze)** freezes vendor keyboard and mouse input immediately without dropping the PLC engineering link mid-download.
- **Inline Malware & Firmware Hygiene:** Every file pushed through SFTP or browser transfer passes inline antivirus and content inspection before it touches your engineering workstation.
- **Read-Only Safety Locks:** Safety Instrumented Systems (SIS) and historian portals stay behind enforced read-only locks—vendors can read diagnostics without ever modifying safety logic.
- **10-Minute Asset Onboarding:** Already running **Claroty, Dragos, or Nozomi**? Airlock syncs your passive OT asset inventory in minutes—no disruptive active scanning on fragile control networks, and zero three-day spreadsheets.

---

## Keep Your Production Data Inside Your Four Walls

Many industrial remote-access tools demand that your plant telemetry, session metadata, and control plane live inside a multi-tenant vendor cloud. For automotive, aerospace, defense supply chain, pharma, and semiconductor facilities, shipping plant control traffic through a third-party cloud is a non-starter.

Eigenia Airlock Factory runs **100% sovereign on your own DMZ hardware**—whether that is a single Linux server, a two-node high-availability pair, or a completely air-gapped enclave. And if you enable AI session monitoring or operator assistance, it runs cleanly on local models inside your perimeter or approved private endpoints—with strict human confirmation before any action touches equipment.

---

## Pricing Built for Plant P&Ls

You should not need a corporate IT mega-contract just to lock down OEM vendor access on Line 3.

Airlock Factory starts at **$10,000** local setup + **$800/month** ($9,600/year) for single-plant IDMZ protection—including browser-based RDP/VNC, SSH/SFTP malware scanning, Vendor Airlock links, and one-click **IEC 62443 / NIS2** evidence bundles. Multi-plant divisions scale cleanly to unified Fleet visibility without per-vendor seat taxes.

---

## Close the Backdoor Before Your Next Audit—or Your Next Fault

Replace one shared VPN account this month. Put Airlock Factory in front of one test HMI or PLC engineering station in a 30-day DMZ pilot, invite a machine builder through a single-use Vendor Airlock link, and watch the session through **Live Glass**.

Your OEM gets faster troubleshooting. Your controls team gets zero bricking risk. And your plant finally gets zero standing vendor access.

**Explore Airlock Factory:** [factory.eigenia.nl](https://factory.eigenia.nl)  
**Test Live Glass in 30 seconds:** [demo.eigenia.nl](https://demo.eigenia.nl)  
**Schedule a plant pilot:** `sales@eigenia.nl`

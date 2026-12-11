# Airlock Grid — Electric Co-Ops & Substations Explainer Script

- **Asset:** `airlock-grid-explainer.mp4`
- **Target Duration:** ~60–68 seconds (6 scenes, 1920×1080 @ 30fps, H.264 + AAC)
- **Voice:** `/usr/bin/say -v Daniel -r 168` (mastered `-16 LUFS` over subtle `-28 dB` ambient pad)
- **Messaging Focus:** Zero-inbound substation tunnels · SEL relay safety (Soft-Freeze) · NERC CIP-003/010/015 & NIS2 · G&T Multi-Co-op Fleet Ops

---

## Scene 1 — Hook: Substations Can't Afford Exposed VPNs
- **Layout:** Hero Dark Glass Title + Grid Site Hero (`site-grid-hero.png`)
- **Duration Target:** ~10s
- **Lower-Third Caption:** Zero-inbound-port remote substation access for co-ops, munis, and G&T fleets.
- **Narration:**
  > Electric cooperatives rely on remote relay engineers and battery integrators across dozens of substations. Yet flat vendor VPNs fail NERC CIP audits, and blind disconnects risk bricking protective relays.

## Scene 2 — Architecture: Outbound Edge, Zero Inbound Ports
- **Layout:** Live UI Bezel (`airlock-machines.png` + `airlock-access-map.png`)
- **Duration Target:** ~11s
- **Lower-Third Caption:** Outbound-only substation tunnels bridge SSH, RDP, and serial ports safely.
- **Narration:**
  > Eigenia Airlock Grid replaces inbound firewall rules with outbound-only substation tunnels. Engineers reach protective relays, HMIs, and serial consoles cleanly without ever exposing a substation IP.

## Scene 3 — Safety: Soft-Freeze Protects Live Relays
- **Layout:** Dual Live Glass Split (`airlock-live-glass-active.png` -> `airlock-live-glass-frozen.png`)
- **Duration Target:** ~11s
- **Lower-Third Caption:** Dual warnings and Soft-Freeze prevent accidental breaker trips or relay wipes.
- **Narration:**
  > While vendors work, Live Glass watches every command. If someone attempts a dangerous breaker trip or relay wipe, Soft-Freeze pauses the write cleanly so your operator stays in full control.

## Scene 4 — Compliance: NERC CIP & NIS2 Evidence in One Click
- **Layout:** Audit Evidence Bezel (`airlock-evidence-binder.png`) + Compliance Chips
- **Duration Target:** ~10s
- **Lower-Third Caption:** Built-in malware scanning and signed SHA-256 relay file hashes for CIP-010.
- **Narration:**
  > Every relay setting transfer is scanned for malware and cryptographically hashed before it touches substation hardware, producing signed NERC CIP and NIS2 audit binders in one click.

## Scene 5 — Scale & TCO: Built for G&T Fleets & Lean Co-Op Budgets
- **Layout:** Market & TCO Chart Showcase (`chart-5yr-tco-escape.png` + `chart-tam-sam-som.png`)
- **Duration Target:** ~11s
- **Lower-Third Caption:** Monitor 10–50 member co-ops from one Fleet glass pane—at 85% lower TCO.
- **Narration:**
  > Generation and Transmission teams monitor up to fifty member co-ops from one read-only Fleet console—keeping keys isolated per co-op while escaping hundred-thousand-dollar IT PAM renewals.

## Scene 6 — Call to Action: Ready for Your Substation Pilot
- **Layout:** Grid Finale Card (`$10k setup + $800/mo` · `grid.eigenia.nl` · `demo.eigenia.nl`)
- **Duration Target:** ~10s
- **Lower-Third Caption:** Airlock Grid: $10k setup + $800/mo · Book a 30-day pilot at demo.eigenia.nl
- **Narration:**
  > Deploy as a signed offline bundle, container, or rugged edge node starting at eight hundred dollars a month. Test Airlock Grid live today at demo dot eigenia dot nl.

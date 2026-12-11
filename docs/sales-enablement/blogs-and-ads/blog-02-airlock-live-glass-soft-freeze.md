# Airlock Live Glass & Soft-Freeze: Watch Every Vendor, Pause Safely, Never Brick a Controller

Walk into almost any control room and ask a simple question:

*"Is an outside vendor connected to your plant right now?"*

In most facilities, nobody at the plant can answer that in five seconds. They have to call IT, check a VPN log, guess which contractor borrowed a shared laptop, or hope the integration firm remembered to disconnect after lunch.

Worse: when an IT security tool finally *does* spot something suspicious in a remote session, it reacts the only way it knows how. It pulls the plug. It kills the connection cold.

Ask any substation engineer or plant controls lead what happens when you yank a remote connection while firmware is halfway through writing to a protective relay or PLC. You don't prevent an outage—you cause one.

We built **Airlock Live Glass** and **Soft-Freeze** to end both problems forever.

---

## Seeing Inside the Airlock in Real Time

Remote access should never feel like a dark tunnel where vendors disappear and come back hours later with a billing invoice.

**Airlock Live Glass** gives facility managers, control-room leads, and security teams a clean, live glass window into every active privileged session across the site.

When all external access is closed, your dashboard says so plainly:

> *"All plant airlocks closed — zero external hands on your controls."*

The moment a contractor, OEM technician, or engineer opens an approved window into a substation relay, a water plant clearwell, or a packaging line PLC, their Live Glass card appears automatically:

- **Who** is inside and **which company** they represent
- **Which single machine** they are touching—and nothing else
- **The exact work order or change ticket** tied to the session
- **A live countdown timer** showing minutes remaining in the window
- **Instant human controls** right on the card

You do not need a security degree to read it. A plant manager can glance at one screen and know exactly who has hands on the equipment, why they are there, and when their window closes.

---

## Why Hard-Kill Is the Wrong Answer for OT

Traditional IT security was built for office endpoints and cloud servers. If a user types something dangerous over SSH or RDP, the security gateway drops the TCP socket immediately.

On an industrial floor, hard-killing a session mid-operation is reckless:

1. **Corrupted controller state:** Interrupting a PLC download or relay configuration write leaves the device half-programmed.
2. **Lost operator visibility:** The remote technician does not know whether the plant dropped them or the network failed, tempting them to reconnect via an unmonitored cellular backup.
3. **Engineering pushback:** After one mid-flash disconnect ruins a maintenance window, controls engineers quietly ban security tools from critical cells.

Real operational safety requires a smarter pause button.

---

## How Soft-Freeze Works in 30 Seconds

Instead of yanking the cord out of the wall, **Airlock Soft-Freeze** separates **human input** from the **equipment transport**.

Here is what happens the moment an anomaly fires—or the moment a plant manager clicks **Pause Safely (Soft-Freeze)** on a Live Glass card:

1. **Keyboard and command input locks instantly at the airlock.** The contractor cannot type another command, click another HMI button, or push another file.
2. **The underlying machine link stays alive.** Your PLC, dosing controller, or substation relay does not suffer an abrupt socket drop mid-transaction.
3. **Both sides see clear status.** The facility manager sees the session move cleanly into a paused amber state, and the vendor's browser window freezes with a clear notice explaining why work is paused.
4. **A human decides what happens next.** Once the plant lead checks in with the technician, one tap either resumes the window, grants **+15 minutes** if legitimate troubleshooting is running long, or triggers a clean, deliberate termination.

You get complete control over unsafe actions with **zero risk of bricking live machinery**.

---

## What the Vendor Sees: One Machine, Zero Distractions

Control works both ways. Outside contractors hate fighting multi-hop jump hosts and cryptic IT portals just as much as plant managers hate worrying about lateral movement.

Inside **Vendor Airlock**, an approved contractor sees:

- **Zero navigation menus**
- **Zero internal network discovery**
- **One assigned machine**
- **One ticking timer**

They fix the drive fault, calibrate the sensor, or inspect the clearwell trend—while you watch through the glass. When the timer hits zero, the airlock closes. Everything that happened is automatically stamped into a tamper-evident **Evidence Binder** with full video replay and command history.

---

## Test Live Glass Yourself in 30 Seconds

You don't need to install anything or schedule a three-week architecture review to feel the difference.

Open our live sandbox at **[demo.eigenia.nl](https://demo.eigenia.nl)** and run the **30-Second Live Glass Challenge**:

1. Click **Start Water Plant Demo** to open a live Siemens contractor window on the **Water Plant Clearwell**.
2. Click **Pause Safely (Soft-Freeze)** and watch input lock cleanly while the plant link remains intact.
3. Click **+15 Min** and open the **Evidence Binder** to inspect the signed, auditor-ready record generated automatically.

It takes half a minute to see why plant operators actually want Airlock on their floor—and why they finally stop bypassing security.

**Try Live Glass right now:** [demo.eigenia.nl](https://demo.eigenia.nl)  
**Explore the full platform:** [airlock.eigenia.nl](https://airlock.eigenia.nl)

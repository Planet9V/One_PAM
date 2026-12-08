"""Virtual Electric Co-op Substation Physics, Multi-Protocol Wire Simulator & SVG SCADA HMI.

Pure Python stdlib (zero third-party/copyleft dependencies) simulating:
- 60 Hz 69kV / 13.8kV distribution co-op substation physics loop
- Modbus/TCP RTU server (FC 01 Read Coils, FC 03 Read Holding Registers, FC 05/06 Write)
- DNP3 Outstation TCP server (0x01 READ, 0x04 OPERATE, 0x0D COLD_RESTART)
- OPC-UA binary TCP server (HEL/ACK, ReadRequest 631, WriteRequest 673)
- IEC 61850 TPKT MMS TCP server (GetNameList/Read, Operate)
- Visual SVG Single-Line Substation SCADA HMI + JSON API (`/ui`, `/api/status`, `/api/setpoint`)
- Optional co-hosted RFC-2217 SEL-451 serial relay simulator (`LAB_RUN_SERIAL_RELAY=true`)
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import math
import os
import signal
import struct
import sys
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import UTC, datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

SUBSTATION_SVG_HTML = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Valley Electric Co-op · Substation North SCADA HMI</title>
<style>
  :root { color-scheme: dark; }
  body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
         background:#0b1120; color:#e2e8f0; }
  .wrap { max-width:1180px; margin:0 auto; padding:20px; }
  header { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between;
           gap:12px; border-bottom:1px solid #1e293b; padding-bottom:14px; margin-bottom:18px; }
  .brand { font-size:18px; font-weight:700; display:flex; align-items:center; gap:10px; }
  .pill { font-size:11px; padding:3px 9px; border-radius:999px; font-weight:600;
          background:#0f172a; border:1px solid #334155; color:#38bdf8; }
  .kpis { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:12px;
          margin-bottom:18px; }
  .kpi { background:#111827; border:1px solid #1f2937; border-radius:10px; padding:12px 14px; }
  .kpi .lbl { font-size:11px; color:#94a3b8; text-transform:uppercase; letter-spacing:.05em; }
  .kpi .val { font-size:22px; font-weight:700; font-family:ui-monospace,monospace; margin-top:4px; }
  .grid { display:grid; grid-template-columns:2fr 1fr; gap:16px; }
  @media (max-width:900px) { .grid { grid-template-columns:1fr; } }
  .panel { background:#111827; border:1px solid #1f2937; border-radius:10px; padding:14px; }
  .panel h2 { font-size:13px; text-transform:uppercase; letter-spacing:.05em; color:#94a3b8;
              margin:0 0 10px 0; }
  .events { font-family:ui-monospace,monospace; font-size:11.5px; max-height:310px;
            overflow-y:auto; display:flex; flex-direction:column; gap:6px; }
  .ev { background:#0f172a; border:1px solid #1e293b; border-radius:6px; padding:7px 9px; }
  .ok { color:#34d399; } .warn { color:#fbbf24; } .bad { color:#f87171; }
  .proto-row { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; font-size:11.5px; }
  .ctrl-row { display:flex; flex-wrap:wrap; gap:8px; margin-top:12px; }
  button { background:#1e293b; color:#e2e8f0; border:1px solid #334155; border-radius:6px;
           padding:6px 11px; font-size:12px; cursor:pointer; font-weight:600; }
  button:hover { background:#334155; }
  .status-msg { font-size:12px; margin-top:8px; color:#94a3b8; min-height:18px; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <div class="brand">
        <span style="color:#e85a0c;">&#9889;</span>
        <span id="stationName">Valley Electric Co-op · Substation North (69kV / 13.8kV)</span>
      </div>
      <div style="font-size:12px;color:#94a3b8;margin-top:4px;">
        Virtual Electric Co-op SCADA Lab · Guarded by Eigenia Airlock OT Proxy
      </div>
    </div>
    <div style="display:flex;gap:8px;align-items:center;">
      <span class="pill" id="modePill">MODE: AUTO</span>
      <span class="pill" style="color:#34d399;">LIVE TELEMETRY</span>
    </div>
  </header>

  <div class="kpis">
    <div class="kpi"><div class="lbl">13.8kV Bus Voltage</div><div class="val" id="busKv">--</div></div>
    <div class="kpi"><div class="lbl">Grid Frequency</div><div class="val" id="freqHz">--</div></div>
    <div class="kpi"><div class="lbl">Feeder Load</div><div class="val" id="loadMw">--</div></div>
    <div class="kpi"><div class="lbl">Transformer T1 Oil</div><div class="val" id="xfmrTemp">--</div></div>
    <div class="kpi"><div class="lbl">Backup Diesel Gen</div><div class="val" id="genState">--</div></div>
  </div>

  <div class="grid">
    <div class="panel">
      <h2>Single-Line Substation Diagram (IEEE / Co-op Feeder 01)</h2>
      <svg viewBox="0 0 740 310" width="100%" style="background:#0f172a;border-radius:8px;">
        <line x1="70" y1="35" x2="670" y2="35" stroke="#38bdf8" stroke-width="4"/>
        <text x="80" y="24" fill="#38bdf8" font-size="12" font-family="monospace">69.0 kV TRANSMISSION INCOMING BUS</text>
        <line x1="370" y1="35" x2="370" y2="75" stroke="#94a3b8" stroke-width="3"/>

        <rect id="brk52aBox" x="345" y="75" width="50" height="30" rx="5" fill="#166534" stroke="#34d399" stroke-width="2"/>
        <text id="brk52aTxt" x="370" y="95" text-anchor="middle" fill="#fff" font-size="11" font-family="monospace">52A CLS</text>

        <line x1="370" y1="105" x2="370" y2="128" stroke="#94a3b8" stroke-width="3"/>
        <circle cx="370" cy="144" r="16" fill="none" stroke="#f59e0b" stroke-width="2.5"/>
        <circle cx="370" cy="166" r="16" fill="none" stroke="#f59e0b" stroke-width="2.5"/>
        <text x="398" y="158" fill="#fbbf24" font-size="11" font-family="monospace">T1 69/13.8kV 30MVA</text>

        <line x1="370" y1="182" x2="370" y2="210" stroke="#94a3b8" stroke-width="3"/>
        <line x1="90" y1="210" x2="650" y2="210" stroke="#e85a0c" stroke-width="5"/>
        <text x="100" y="200" fill="#fb923c" font-size="12" font-family="monospace">13.8 kV DISTRIBUTION BUS A</text>

        <line x1="180" y1="210" x2="180" y2="238" stroke="#94a3b8" stroke-width="3"/>
        <rect id="brk52bBox" x="152" y="238" width="56" height="28" rx="5" fill="#166534" stroke="#34d399" stroke-width="2"/>
        <text id="brk52bTxt" x="180" y="256" text-anchor="middle" fill="#fff" font-size="11" font-family="monospace">52B CLS</text>
        <text x="180" y="286" text-anchor="middle" fill="#cbd5e1" font-size="11" font-family="monospace">North Valley Feeder</text>

        <line x1="370" y1="210" x2="370" y2="238" stroke="#94a3b8" stroke-width="3"/>
        <rect id="brk52cBox" x="342" y="238" width="56" height="28" rx="5" fill="#166534" stroke="#34d399" stroke-width="2"/>
        <text id="brk52cTxt" x="370" y="256" text-anchor="middle" fill="#fff" font-size="11" font-family="monospace">52C CLS</text>
        <text x="370" y="286" text-anchor="middle" fill="#cbd5e1" font-size="11" font-family="monospace">Grain Co-op &amp; Pumps</text>

        <line x1="560" y1="210" x2="560" y2="238" stroke="#94a3b8" stroke-width="3"/>
        <rect id="genBox" x="505" y="238" width="110" height="32" rx="6" fill="#1e293b" stroke="#64748b" stroke-width="2"/>
        <text id="genTxt" x="560" y="258" text-anchor="middle" fill="#cbd5e1" font-size="11" font-family="monospace">DIESEL STANDBY</text>
      </svg>

      <div class="proto-row">
        <span class="pill">Modbus TCP :5020</span>
        <span class="pill">DNP3 Outstation :20000</span>
        <span class="pill">OPC-UA :4840</span>
        <span class="pill">IEC 61850 MMS :10200</span>
        <span class="pill">SEL-451 RFC2217 :2217</span>
      </div>

      <div class="ctrl-row">
        <button type="button" onclick="sendSetpoint({kv:13.85})">Trim Bus +0.05 kV</button>
        <button type="button" onclick="sendSetpoint({breaker_52a:'OPEN'})">Test Trip 52A (Blocked if Read-Only Proxy)</button>
        <button type="button" onclick="sendSetpoint({breaker_52a:'CLOSED'})">Reset 52A CLOSED</button>
      </div>
      <div class="status-msg" id="actionStatus">Polling substation telemetry every 2s...</div>
    </div>

    <div class="panel">
      <h2>Protocol &amp; Telemetry Event Log</h2>
      <div class="events" id="eventsList"></div>
    </div>
  </div>
</div>
<script>
async function refreshTelemetry() {
  try {
    const res = await fetch("./api/status", { cache: "no-store" });
    if (!res.ok) return;
    const d = await res.json();
    document.getElementById("stationName").textContent = d.station || "Valley Electric Co-op";
    document.getElementById("modePill").textContent = "MODE: " + (d.mode || "AUTO");
    document.getElementById("busKv").textContent = Number(d.bus_kv).toFixed(2) + " kV";
    document.getElementById("freqHz").textContent = Number(d.freq_hz || 60).toFixed(2) + " Hz";
    document.getElementById("loadMw").textContent = Number(d.load_mw || 22.4).toFixed(1) + " MW";
    document.getElementById("xfmrTemp").textContent = Number(d.transformer_temp_c || 58.2).toFixed(1) + " °C";
    document.getElementById("genState").textContent = d.diesel_gen_running ? "RUNNING" : "STANDBY";
    document.getElementById("genState").style.color = d.diesel_gen_running ? "#fbbf24" : "#34d399";

    const paintBreaker = (boxId, txtId, label, state) => {
      const open = String(state).toUpperCase() === "OPEN";
      const box = document.getElementById(boxId);
      const txt = document.getElementById(txtId);
      box.setAttribute("fill", open ? "#991b1b" : "#166534");
      box.setAttribute("stroke", open ? "#f87171" : "#34d399");
      txt.textContent = label + " " + (open ? "OPN" : "CLS");
    };
    paintBreaker("brk52aBox", "brk52aTxt", "52A", d.breaker_52a);
    paintBreaker("brk52bBox", "brk52bTxt", "52B", d.breaker_52b || "CLOSED");
    paintBreaker("brk52cBox", "brk52cTxt", "52C", d.breaker_52c || "CLOSED");

    const list = document.getElementById("eventsList");
    const evs = Array.isArray(d.events) ? d.events : [];
    list.innerHTML = evs.slice(0, 16).map(ev =>
      '<div class="ev"><div><strong>' + ev.protocol + '</strong> · ' + ev.operation +
      '</div><div style="color:#94a3b8">' + ev.detail + ' (' + ev.ts.slice(11,19) + 'Z)</div></div>'
    ).join("") || '<div class="ev">Waiting for Modbus/DNP3/HMI events...</div>';
  } catch (e) {}
}

async function sendSetpoint(payload) {
  const el = document.getElementById("actionStatus");
  try {
    const res = await fetch("./api/setpoint", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.status === 403) {
      el.textContent = "Blocked (HTTP 403): Eigenia Airlock Read-Only OT Guard prevented write!";
      el.style.color = "#f87171";
      return;
    }
    const body = await res.json();
    el.textContent = res.ok
      ? "Applied setpoint: 52A=" + (body.breaker_52a || "") + " setpoint=" + body.setpoint_kv + "kV"
      : "HMI rejected: " + (body.error || res.status);
    el.style.color = res.ok ? "#34d399" : "#fbbf24";
    refreshTelemetry();
  } catch (err) {
    el.textContent = "Request error: " + err;
  }
}

refreshTelemetry();
setInterval(refreshTelemetry, 2000);
</script>
</body>
</html>
"""


@dataclass
class CoopSubstationPhysics:
    """Thread-safe 60Hz Electric Co-op substation telemetry, breaker, and event state."""

    station: str = "Valley Electric Co-op · Substation North"
    zone: str = "ot-scada"
    primary_kv: float = 69.04
    bus_kv: float = 13.82
    setpoint_kv: float = 13.80
    freq_hz: float = 60.00
    load_mw: float = 22.4
    transformer_temp_c: float = 58.2
    breaker_52a: str = "CLOSED"
    breaker_52b: str = "CLOSED"
    breaker_52c: str = "CLOSED"
    diesel_gen_running: bool = False
    mode: str = "AUTO"
    events: deque[dict[str, str]] = field(default_factory=lambda: deque(maxlen=40))
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)
    _tick: int = 0

    def record_event(self, protocol: str, operation: str, detail: str) -> None:
        """Append a structured OT protocol or breaker transition event."""
        with self._lock:
            self.events.appendleft(
                {
                    "ts": datetime.now(UTC).isoformat(),
                    "protocol": protocol,
                    "operation": operation,
                    "detail": detail,
                }
            )

    def step(self) -> None:
        """Advance power-flow physics simulation by one 2-second tick."""
        with self._lock:
            self._tick += 1
            wave = math.sin(self._tick / 4.0)
            self.freq_hz = round(60.0 + 0.02 * wave, 3)
            self.load_mw = round(
                (22.4 + 3.2 * wave) * (0.35 if self.breaker_52a == "OPEN" else 1.0),
                2,
            )
            self.bus_kv = round(
                self.setpoint_kv + 0.03 * math.cos(self._tick / 3.0)
                if self.breaker_52a == "CLOSED" or self.diesel_gen_running
                else 0.0,
                2,
            )
            self.transformer_temp_c = round(56.0 + 0.35 * self.load_mw, 1)
            self.diesel_gen_running = self.breaker_52a == "OPEN"

    def read_coils(self) -> list[bool]:
        """Return Modbus coil booleans: [52A Closed, 52B Closed, 52C Closed, Diesel Gen]."""
        with self._lock:
            return [
                self.breaker_52a == "CLOSED",
                self.breaker_52b == "CLOSED",
                self.breaker_52c == "CLOSED",
                self.diesel_gen_running,
            ]

    def read_holding_registers(self) -> list[int]:
        """Return scaled integer telemetry registers for Modbus FC 03 polling."""
        with self._lock:
            return [
                max(0, int(round(self.bus_kv * 100))),
                max(0, int(round(self.freq_hz * 100))),
                max(0, int(round(self.load_mw * 10))),
                max(0, int(round(self.transformer_temp_c * 10))),
                max(0, int(round(self.setpoint_kv * 100))),
            ]

    def write_coil(self, addr: int, on: bool) -> str:
        """Apply a Modbus FC 05 Write Single Coil operation."""
        with self._lock:
            state_str = "CLOSED" if on else "OPEN"
            if addr in (0, 1):
                self.breaker_52a = state_str
                self.diesel_gen_running = self.breaker_52a == "OPEN"
                target = "Breaker 52A"
            elif addr == 2:
                self.breaker_52b = state_str
                target = "Breaker 52B"
            else:
                self.breaker_52c = state_str
                target = "Breaker 52C"
        desc = f"{target} -> {state_str}"
        self.record_event("Modbus/TCP", "Write Single Coil (0x05)", desc)
        return desc

    def write_register(self, addr: int, val: int) -> str:
        """Apply a Modbus FC 06 Write Single Register operation."""
        with self._lock:
            if addr == 4:
                self.setpoint_kv = round(max(12.0, min(15.0, val / 100.0)), 2)
                detail = f"Voltage setpoint -> {self.setpoint_kv} kV"
            else:
                detail = f"Holding reg[{addr}] = {val}"
        self.record_event("Modbus/TCP", "Write Register (0x06)", detail)
        return detail

    def snapshot(self) -> dict[str, Any]:
        """Return JSON-serializable substation telemetry snapshot."""
        with self._lock:
            return {
                "station": self.station,
                "zone": self.zone,
                "primary_kv": self.primary_kv,
                "bus_kv": self.bus_kv,
                "setpoint_kv": self.setpoint_kv,
                "freq_hz": self.freq_hz,
                "load_mw": self.load_mw,
                "transformer_temp_c": self.transformer_temp_c,
                "breaker_52a": self.breaker_52a,
                "breaker_52b": self.breaker_52b,
                "breaker_52c": self.breaker_52c,
                "diesel_gen_running": self.diesel_gen_running,
                "mode": self.mode,
                "events": list(self.events),
            }

    def apply_setpoint(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Apply HMI voltage setpoint or breaker state update."""
        changed: list[str] = []
        with self._lock:
            if "kv" in payload:
                self.setpoint_kv = round(float(payload["kv"]), 2)
                changed.append(f"setpoint={self.setpoint_kv}kV")
            elif "setpoint_kv" in payload:
                self.setpoint_kv = round(float(payload["setpoint_kv"]), 2)
                changed.append(f"setpoint={self.setpoint_kv}kV")
            if "breaker_52a" in payload:
                self.breaker_52a = str(payload["breaker_52a"]).upper()
                self.diesel_gen_running = self.breaker_52a == "OPEN"
                changed.append(f"52A={self.breaker_52a}")
            if "breaker_52b" in payload:
                self.breaker_52b = str(payload["breaker_52b"]).upper()
                changed.append(f"52B={self.breaker_52b}")
            if "breaker_52c" in payload:
                self.breaker_52c = str(payload["breaker_52c"]).upper()
                changed.append(f"52C={self.breaker_52c}")
            res = {
                "ok": True,
                "station": self.station,
                "setpoint_kv": self.setpoint_kv,
                "breaker_52a": self.breaker_52a,
                "diesel_gen_running": self.diesel_gen_running,
            }
        self.record_event("HMI-HTTP", "POST /api/setpoint", ", ".join(changed) or "no-op")
        return res


def handle_modbus_frame(physics: CoopSubstationPhysics, frame: bytes) -> bytes:
    """Process one Modbus/TCP MBAP+PDU request frame against ``physics``."""
    if len(frame) < 8:
        return b""
    tx_id, proto_id, _length, unit_id, fc = struct.unpack("!HHHBB", frame[:8])
    if proto_id != 0:
        return b""

    if fc == 0x01 and len(frame) >= 12:
        addr, qty = struct.unpack("!HH", frame[8:12])
        coils = physics.read_coils()
        bitmask = 0
        for idx in range(min(8, max(1, qty))):
            if addr + idx < len(coils) and coils[addr + idx]:
                bitmask |= 1 << idx
        physics.record_event("Modbus/TCP", "Read Coils (0x01)", f"addr={addr} qty={qty}")
        return struct.pack("!HHHBBBB", tx_id, 0, 4, unit_id, 0x01, 1, bitmask)

    if fc == 0x03 and len(frame) >= 12:
        addr, qty = struct.unpack("!HH", frame[8:12])
        regs = physics.read_holding_registers()
        selected = [regs[addr + i] if addr + i < len(regs) else 0 for i in range(max(1, min(16, qty)))]
        byte_cnt = len(selected) * 2
        pdu = struct.pack("!BB", 0x03, byte_cnt) + b"".join(struct.pack("!H", r) for r in selected)
        physics.record_event("Modbus/TCP", "Read Registers (0x03)", f"addr={addr} qty={qty}")
        return struct.pack("!HHHB", tx_id, 0, 1 + len(pdu), unit_id) + pdu

    if fc == 0x05 and len(frame) >= 12:
        addr, val = struct.unpack("!HH", frame[8:12])
        physics.write_coil(addr, val == 0xFF00)
        return frame[:12]

    if fc == 0x06 and len(frame) >= 12:
        addr, val = struct.unpack("!HH", frame[8:12])
        physics.write_register(addr, val)
        return frame[:12]

    return struct.pack("!HHHBBB", tx_id, 0, 3, unit_id, (fc & 0x7F) | 0x80, 0x01)


def handle_dnp3_frame(physics: CoopSubstationPhysics, frame: bytes) -> bytes:
    """Process one DNP3 Outstation TCP frame against ``physics``."""
    if len(frame) < 10 or frame[0] != 0x05 or frame[1] != 0x64:
        return b""
    fc = frame[9]
    if fc == 0x01:
        physics.record_event("DNP3", "READ (0x01)", f"bus={physics.bus_kv}kV 52A={physics.breaker_52a}")
        return struct.pack("<BBBBHHBBHH", 0x05, 0x64, 12, 0x44, 2, 1, 0xC0, 0x81, int(physics.bus_kv * 100), 1 if physics.breaker_52a == "CLOSED" else 0)
    if fc in (0x03, 0x04, 0x05, 0x06):
        physics.write_coil(0, physics.breaker_52a != "CLOSED")
        physics.record_event("DNP3", f"CONTROL (0x{fc:02X})", f"52A={physics.breaker_52a}")
        return struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0x44, 2, 1, 0xC0, 0x81)
    if fc in (0x0D, 0x0E):
        physics.record_event("DNP3", f"RESTART (0x{fc:02X})", "Warm/Cold restart ack")
        return struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0x44, 2, 1, 0xC0, 0x81)
    return struct.pack("<BBBBHHBB", 0x05, 0x64, 8, 0x44, 2, 1, 0xC0, 0x81)


def handle_opcua_frame(physics: CoopSubstationPhysics, frame: bytes) -> bytes:
    """Process an OPC-UA binary TCP frame cleanly."""
    if len(frame) < 8:
        return b""
    msg_type = frame[:3].decode("ascii", errors="replace")
    if msg_type == "HEL":
        physics.record_event("OPC-UA", "HEL/ACK", "Session channel opened")
        return b"ACKF" + struct.pack("<IIIII", 28, 65536, 65536, 16777216, 4096) + b"\x00" * 4
    node_id = struct.unpack("<H", frame[26:28])[0] if len(frame) >= 28 else 631
    if node_id == 673:
        physics.record_event("OPC-UA", "WriteRequest (673)", f"Setpoint={physics.setpoint_kv}kV")
    else:
        physics.record_event("OPC-UA", f"ReadRequest ({node_id})", f"bus_kv={physics.bus_kv}")
    return b"MSGF" + struct.pack("<IIIII", 24, 1, 1, 1, 1) + struct.pack("<BBH", 0x01, 0x00, 634)


def handle_iec61850_frame(physics: CoopSubstationPhysics, frame: bytes) -> bytes:
    """Process an IEC 61850 TPKT/MMS frame cleanly."""
    if len(frame) < 5 or frame[0] != 0x03 or frame[1] != 0x00:
        return b""
    txt = frame[4:].decode("utf-8", errors="ignore")
    if "operate" in txt.lower():
        physics.write_coil(0, physics.breaker_52a != "CLOSED")
        physics.record_event("IEC 61850", "MMS:Operate", f"XCBR1 -> {physics.breaker_52a}")
        body = f"MMS:OperateAck 52A={physics.breaker_52a}".encode()
    else:
        physics.record_event("IEC 61850", "MMS:GetNameList", "Returned XCBR1, MMXU1 logical nodes")
        body = b"MMS:NameList XCBR1,MMXU1"
    return struct.pack("!BBH", 0x03, 0x00, 4 + len(body)) + body


async def _start_tcp_server(
    host: str,
    port: int,
    handler_fn: Any,
    physics: CoopSubstationPhysics,
) -> asyncio.Server:
    async def _client(r: asyncio.StreamReader, w: asyncio.StreamWriter) -> None:
        try:
            while True:
                data = await r.read(4096)
                if not data:
                    break
                reply = handler_fn(physics, data)
                if reply:
                    w.write(reply)
                    await w.drain()
        except Exception:  # noqa: BLE001
            pass
        finally:
            with contextlib.suppress(Exception):
                w.close()
                await w.wait_closed()

    return await asyncio.start_server(_client, host=host, port=port)


def create_coop_http_server(
    *,
    host: str = "0.0.0.0",
    port: int = 8080,
    physics: CoopSubstationPhysics | None = None,
) -> tuple[ThreadingHTTPServer, CoopSubstationPhysics]:
    """Create the Substation HMI HTTP/SVG server bound to ``CoopSubstationPhysics``."""
    state = physics or CoopSubstationPhysics()

    class _CoopHMIHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            _ = format, args

        def _send_bytes(self, status_code: int, ctype: str, body: bytes) -> None:
            self.send_response(status_code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _send_json(self, status_code: int, body: dict[str, Any]) -> None:
            self._send_bytes(status_code, "application/json", json.dumps(body).encode("utf-8"))

        def do_GET(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            accept = (self.headers.get("Accept") or "").lower()
            if path == "/ui" or (path == "/" and "text/html" in accept):
                self._send_bytes(
                    200,
                    "text/html; charset=utf-8",
                    SUBSTATION_SVG_HTML.encode("utf-8"),
                )
                return
            if path in {"/", "/health", "/api/status"}:
                self._send_json(200, state.snapshot())
                return
            self._send_json(404, {"error": f"Unknown endpoint: {path}"})

        def do_POST(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            if path != "/api/setpoint":
                self._send_json(404, {"error": f"Unknown endpoint: {path}"})
                return
            try:
                content_len = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(max(0, content_len))
                payload = json.loads(raw.decode("utf-8") or "{}")
                if not isinstance(payload, dict):
                    raise ValueError("JSON body must be an object")
                self._send_json(200, state.apply_setpoint(payload))
            except (ValueError, TypeError, json.JSONDecodeError) as exc:
                self._send_json(400, {"error": f"Invalid setpoint JSON: {exc}"})

    return ThreadingHTTPServer((host, port), _CoopHMIHandler), state


async def run_coop_substation_async(
    *,
    bind_host: str = "0.0.0.0",
    http_port: int = 8080,
    modbus_port: int = 5020,
    dnp3_port: int = 20000,
    opcua_port: int = 4840,
    iec61850_port: int = 10200,
    serial_port: int | None = None,
) -> None:
    """Start Electric Co-op substation physics loop, OT TCP protocols, and SVG HMI."""
    physics = CoopSubstationPhysics()
    physics.record_event("System", "BOOT", "Substation North 69kV/13.8kV online")

    http_srv, _ = create_coop_http_server(host=bind_host, port=http_port, physics=physics)
    threading.Thread(target=http_srv.serve_forever, daemon=True).start()

    servers = [
        await _start_tcp_server(bind_host, modbus_port, handle_modbus_frame, physics),
        await _start_tcp_server(bind_host, dnp3_port, handle_dnp3_frame, physics),
        await _start_tcp_server(bind_host, opcua_port, handle_opcua_frame, physics),
        await _start_tcp_server(bind_host, iec61850_port, handle_iec61850_frame, physics),
    ]

    if serial_port:
        try:
            from serial_relay_sim import RelaySimulatorState, handle_serial_client

            relay_state = RelaySimulatorState("SEL-451-COOP-01")
            servers.append(
                await asyncio.start_server(
                    lambda r, w: handle_serial_client(r, w, relay_state),
                    host=bind_host,
                    port=serial_port,
                )
            )
        except Exception as exc:  # noqa: BLE001
            print(f"[lab-coop-substation] Optional serial start warning: {exc}", file=sys.stderr)

    print(
        f"[lab-coop-substation] SVG HMI :{http_port} | Modbus :{modbus_port} | "
        f"DNP3 :{dnp3_port} | OPC-UA :{opcua_port} | IEC61850 :{iec61850_port} | "
        f"Serial :{serial_port or 'disabled'}",
        flush=True,
    )

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        with contextlib.suppress(NotImplementedError):
            loop.add_signal_handler(sig, stop_event.set)

    try:
        while not stop_event.is_set():
            physics.step()
            with contextlib.suppress(asyncio.TimeoutError):
                await asyncio.wait_for(stop_event.wait(), timeout=2.0)
    finally:
        for srv in servers:
            srv.close()
            with contextlib.suppress(Exception):
                await srv.wait_closed()
        http_srv.shutdown()
        http_srv.server_close()


def main() -> int:
    """CLI entrypoint for the Virtual Electric Co-op Substation Simulator."""
    bind_host = os.environ.get("LAB_BIND_HOST", "0.0.0.0")
    http_port = int(os.environ.get("PORT", os.environ.get("LAB_HTTP_PORT", "8080")))
    modbus_port = int(os.environ.get("LAB_MODBUS_PORT", "5020"))
    dnp3_port = int(os.environ.get("LAB_DNP3_PORT", "20000"))
    opcua_port = int(os.environ.get("LAB_OPCUA_PORT", "4840"))
    iec61850_port = int(os.environ.get("LAB_IEC61850_PORT", "10200"))
    run_serial = os.environ.get("LAB_RUN_SERIAL_RELAY", "false").lower() == "true"
    serial_port = int(os.environ.get("LAB_SERIAL_PORT", "2217")) if run_serial else None
    asyncio.run(
        run_coop_substation_async(
            bind_host=bind_host,
            http_port=http_port,
            modbus_port=modbus_port,
            dnp3_port=dnp3_port,
            opcua_port=opcua_port,
            iec61850_port=iec61850_port,
            serial_port=serial_port,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

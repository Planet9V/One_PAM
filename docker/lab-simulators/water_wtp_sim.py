"""Dockerized Municipal Water Treatment Plant (MITRE Aloha + EPANET/WWTP) Digital Twin.

Models a 10,000 L potable water & chemical dosing basin using pure Python stdlib
for zero-hardware Docker/WSL2 deployment behind Eigenia Airlock + Malcolm:

- Continuous hydraulic and water-quality physics (tank volume L, intake valve %,
  booster pumps P1/P2, chlorine dosing mg/L, pH, turbidity NTU, chemical dosing
  interlock, low-level protection, and alarm/trip state).
- Real Modbus/TCP server on port ``5022`` (FC01 Read Coils, FC03 Read Holding
  Registers, FC05 Write Single Coil, FC06 Write Single Register).
- Lightweight BACnet/IP UDP responder on port ``47808`` returning BVLC-framed
  telemetry so Malcolm Zeek/Suricata and BACnet audits capture realistic traffic.
- Interactive dark-mode SVG Web HMI and JSON control/config API on port ``8082``
  (``/ui``, ``/api/status``, ``/health``, ``POST /api/control``,
  ``POST /api/config``, ``POST /api/scenario``).
"""

from __future__ import annotations

import asyncio
import json
import os
import signal
import socket
import struct
import sys
import threading
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any


@dataclass
class WaterTreatmentPhysics:
    """Thread-safe 10,000 L water treatment basin model mapped to Modbus coils/registers."""

    tank_level_liters: float = 6400.0
    intake_valve_pct: int = 55
    pump_p1_running: bool = True
    pump_p2_running: bool = False
    chlorine_dose_mg_l: float = 1.8
    ph_level: float = 7.25
    turbidity_ntu: float = 0.28
    dosing_interlock_enabled: bool = True
    overflow_tripped: bool = False
    active_scenario: str = "nominal_wtp"
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def step(self) -> None:
        """Advance hydraulic level and chemical dosing quality one tick under lock."""
        with self._lock:
            inflow_lpm = self.intake_valve_pct * 3.8
            outflow_lpm = (135.0 if self.pump_p1_running else 0.0) + (
                135.0 if self.pump_p2_running else 0.0
            )
            delta = (inflow_lpm - outflow_lpm) * 0.25
            self.tank_level_liters = max(250.0, min(10000.0, self.tank_level_liters + delta))

            if self.dosing_interlock_enabled and self.chlorine_dose_mg_l > 4.0:
                self.chlorine_dose_mg_l = 4.0

            target_ph = max(6.0, min(8.6, 7.35 - (self.chlorine_dose_mg_l - 1.5) * 0.12))
            self.ph_level += (target_ph - self.ph_level) * 0.3

            if self.tank_level_liters >= 9500.0:
                self.overflow_tripped = True
                if self.dosing_interlock_enabled:
                    self.intake_valve_pct = min(self.intake_valve_pct, 15)
            elif self.tank_level_liters <= 8800.0 and self.overflow_tripped:
                self.overflow_tripped = False

            if self.tank_level_liters <= 900.0 and self.dosing_interlock_enabled:
                self.pump_p1_running = False
                self.pump_p2_running = False

    def read_coil(self, addr: int) -> int:
        """Return 0/1 coil state for coil index *addr*."""
        with self._lock:
            mapping = {
                0: 1 if self.pump_p1_running else 0,
                1: 1 if self.pump_p2_running else 0,
                2: 1 if self.dosing_interlock_enabled else 0,
                3: 1 if self.overflow_tripped else 0,
            }
            return mapping.get(addr, 0)

    def write_coil(self, addr: int, value: bool) -> None:
        """Mutate pump or safety-interlock coil *addr* cleanly under lock."""
        with self._lock:
            if addr == 0:
                self.pump_p1_running = value
            elif addr == 1:
                self.pump_p2_running = value
            elif addr == 2:
                self.dosing_interlock_enabled = value
            elif addr == 3 and not value:
                self.overflow_tripped = False
                self.tank_level_liters = min(self.tank_level_liters, 7000.0)
                self.chlorine_dose_mg_l = 1.8

    def read_register(self, addr: int) -> int:
        """Return scaled integer register value for holding register *addr*."""
        with self._lock:
            mapping = {
                0: int(round(self.tank_level_liters)),
                1: int(self.intake_valve_pct),
                2: int(round(self.chlorine_dose_mg_l * 100)),
                3: int(round(self.ph_level * 100)),
                4: int(round(self.turbidity_ntu * 100)),
                5: 2 if self.overflow_tripped else (1 if self.chlorine_dose_mg_l > 3.5 else 0),
            }
            return max(0, min(65535, mapping.get(addr, 0)))

    def write_register(self, addr: int, value: int) -> None:
        """Update valve or chlorine setpoint register *addr* clamped to bounds."""
        raw = int(value)
        with self._lock:
            if addr == 0:
                self.tank_level_liters = max(250.0, min(10000.0, float(raw)))
            elif addr == 1:
                self.intake_valve_pct = max(0, min(100, raw))
            elif addr == 2:
                self.chlorine_dose_mg_l = max(0.0, min(10.0, raw / 100.0))
            elif addr == 4:
                self.turbidity_ntu = max(0.05, min(5.0, raw / 100.0))

    def apply_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Apply validated parameter overrides to the water treatment plant twin."""
        with self._lock:
            if "tank_level_liters" in payload:
                self.tank_level_liters = max(250.0, min(10000.0, float(payload["tank_level_liters"])))
            if "intake_valve_pct" in payload:
                self.intake_valve_pct = max(0, min(100, int(payload["intake_valve_pct"])))
            if "pump_p1_running" in payload:
                self.pump_p1_running = bool(payload["pump_p1_running"])
            if "pump_p2_running" in payload:
                self.pump_p2_running = bool(payload["pump_p2_running"])
            if "chlorine_dose_mg_l" in payload:
                self.chlorine_dose_mg_l = max(0.0, min(10.0, float(payload["chlorine_dose_mg_l"])))
            if "turbidity_ntu" in payload:
                self.turbidity_ntu = max(0.05, min(5.0, float(payload["turbidity_ntu"])))
            if "dosing_interlock_enabled" in payload:
                self.dosing_interlock_enabled = bool(payload["dosing_interlock_enabled"])
            if payload.get("reset"):
                self.tank_level_liters = 6400.0
                self.intake_valve_pct = 55
                self.pump_p1_running = True
                self.pump_p2_running = False
                self.chlorine_dose_mg_l = 1.8
                self.turbidity_ntu = 0.28
                self.overflow_tripped = False
                self.active_scenario = "nominal_wtp"
        self.step()
        return self.to_dict()

    def apply_scenario(self, scenario: str) -> dict[str, Any]:
        """Load a curated municipal water utility scenario preset."""
        presets: dict[str, dict[str, Any]] = {
            "nominal_wtp": {
                "tank_level_liters": 6400.0,
                "intake_valve_pct": 55,
                "pump_p1_running": True,
                "pump_p2_running": False,
                "chlorine_dose_mg_l": 1.8,
                "turbidity_ntu": 0.28,
                "dosing_interlock_enabled": True,
                "reset": True,
            },
            "chemical_overdose_attempt": {
                "tank_level_liters": 7100.0,
                "intake_valve_pct": 60,
                "pump_p1_running": True,
                "pump_p2_running": True,
                "chlorine_dose_mg_l": 4.8,
                "turbidity_ntu": 0.42,
                "dosing_interlock_enabled": False,
            },
            "pump_cavitation_surge": {
                "tank_level_liters": 9580.0,
                "intake_valve_pct": 95,
                "pump_p1_running": False,
                "pump_p2_running": False,
                "chlorine_dose_mg_l": 2.1,
                "turbidity_ntu": 1.45,
                "dosing_interlock_enabled": True,
            },
            "epa_audit_readonly": {
                "tank_level_liters": 6250.0,
                "intake_valve_pct": 50,
                "pump_p1_running": True,
                "pump_p2_running": False,
                "chlorine_dose_mg_l": 1.5,
                "turbidity_ntu": 0.19,
                "dosing_interlock_enabled": True,
            },
        }
        chosen = scenario.strip()
        if chosen not in presets:
            raise ValueError(f"Unknown water scenario '{scenario}'")
        self.apply_config(presets[chosen])
        with self._lock:
            self.active_scenario = chosen
        return self.to_dict()

    def to_dict(self) -> dict[str, Any]:
        """Serialize basin hydraulics, chemical dosing, and alarm status as JSON."""
        with self._lock:
            if self.overflow_tripped:
                alarm = "OVERFLOW_TRIP"
            elif self.chlorine_dose_mg_l > 3.8:
                alarm = "DOSING_ALARM"
            elif self.tank_level_liters <= 1100.0:
                alarm = "LOW_LEVEL_TRIP"
            else:
                alarm = "NOMINAL"
            return {
                "plant": "Municipal Water Treatment Twin (MITRE Aloha + EPANET/WWTP)",
                "sector": "water",
                "purdue_level": "Level 2 SCADA / Level 1 OpenPLC+BACnet",
                "active_scenario": self.active_scenario,
                "tank_level_liters": round(self.tank_level_liters, 1),
                "tank_level_pct": round((self.tank_level_liters / 10000.0) * 100.0, 1),
                "intake_valve_pct": self.intake_valve_pct,
                "pump_p1_running": self.pump_p1_running,
                "pump_p2_running": self.pump_p2_running,
                "chlorine_dose_mg_l": round(self.chlorine_dose_mg_l, 2),
                "ph_level": round(self.ph_level, 2),
                "turbidity_ntu": round(self.turbidity_ntu, 2),
                "dosing_interlock_enabled": self.dosing_interlock_enabled,
                "overflow_tripped": self.overflow_tripped,
                "alarm_state": alarm,
            }


def handle_modbus_frame(frame: bytes, physics: WaterTreatmentPhysics) -> bytes:
    """Decode one Modbus/TCP MBAP+PDU frame and encode the simulator response."""
    if len(frame) < 8:
        return b""
    tx_id, proto_id, _length, unit_id = struct.unpack(">HHHB", frame[:7])
    pdu = frame[7:]
    if not pdu:
        return b""
    func = pdu[0]

    def _wrap(resp_pdu: bytes) -> bytes:
        header = struct.pack(">HHHB", tx_id, proto_id, len(resp_pdu) + 1, unit_id)
        return header + resp_pdu

    if func == 0x01 and len(pdu) >= 5:
        start, count = struct.unpack(">HH", pdu[1:5])
        count = max(1, min(32, count))
        byte_cnt = (count + 7) // 8
        buf = bytearray(byte_cnt)
        for idx in range(count):
            if physics.read_coil(start + idx):
                buf[idx // 8] |= 1 << (idx % 8)
        return _wrap(bytes([0x01, byte_cnt]) + bytes(buf))

    if func == 0x03 and len(pdu) >= 5:
        start, count = struct.unpack(">HH", pdu[1:5])
        count = max(1, min(32, count))
        regs = [physics.read_register(start + idx) for idx in range(count)]
        payload = struct.pack(f">{count}H", *regs)
        return _wrap(bytes([0x03, len(payload)]) + payload)

    if func == 0x05 and len(pdu) >= 5:
        addr, raw_val = struct.unpack(">HH", pdu[1:5])
        physics.write_coil(addr, raw_val == 0xFF00)
        physics.step()
        return _wrap(pdu[:5])

    if func == 0x06 and len(pdu) >= 5:
        addr, raw_val = struct.unpack(">HH", pdu[1:5])
        physics.write_register(addr, raw_val)
        physics.step()
        return _wrap(pdu[:5])

    return _wrap(bytes([func | 0x80, 0x01]))


def _render_hmi_html(data: dict[str, Any]) -> str:
    """Render a self-contained dark-mode SVG Water Treatment Plant HMI."""
    color = (
        "#EF4444"
        if data["alarm_state"] in {"OVERFLOW_TRIP", "LOW_LEVEL_TRIP"}
        else ("#F59E0B" if data["alarm_state"] == "DOSING_ALARM" else "#10B981")
    )
    fill_h = max(6, min(96, int(data["tank_level_pct"] * 0.96)))
    fill_y = 136 - fill_h
    p1 = "RUN" if data["pump_p1_running"] else "STOP"
    p2 = "RUN" if data["pump_p2_running"] else "STOP"
    interlock = "ARMED" if data["dosing_interlock_enabled"] else "BYPASSED"
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Municipal Water Treatment Twin HMI — Aloha / OpenPLC</title>
  <style>
    body {{
      font-family: ui-sans-serif, system-ui, sans-serif;
      background: #0b1220; color: #e5e7eb; margin: 0; padding: 24px;
    }}
    .card {{
      max-width: 900px; margin: 0 auto; background: #111827;
      border: 1px solid #374151; border-radius: 12px; padding: 20px;
    }}
    .grid {{
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px; margin: 16px 0;
    }}
    .kpi {{
      background: #0f172a; border: 1px solid #1f2937;
      border-radius: 8px; padding: 12px;
    }}
    .label {{ font-size: 11px; text-transform: uppercase; color: #9ca3af; }}
    .val {{ font-size: 20px; font-weight: 700; margin-top: 4px; color: #f9fafb; }}
    .badge {{
      display: inline-block; padding: 4px 10px; border-radius: 999px;
      font-size: 12px; font-weight: 700; background: {color}; color: #0b1220;
    }}
  </style>
</head>
<body>
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <div>
        <h1 style="margin:0;font-size:20px;">Municipal Water Treatment Twin (10,000 L Clearwell)</h1>
        <p style="margin:4px 0 0;font-size:13px;color:#9ca3af;">
          Scenario: {data["active_scenario"]} · Modbus/TCP + BACnet/IP Guarded by Eigenia Airlock
        </p>
      </div>
      <span class="badge">{data["alarm_state"]}</span>
    </div>
    <div class="grid">
      <div class="kpi">
        <div class="label">Basin Volume</div>
        <div class="val">{data["tank_level_liters"]} L ({data["tank_level_pct"]}%)</div>
      </div>
      <div class="kpi">
        <div class="label">Chlorine Dose</div>
        <div class="val">{data["chlorine_dose_mg_l"]} mg/L</div>
      </div>
      <div class="kpi">
        <div class="label">pH / Turbidity</div>
        <div class="val">{data["ph_level"]} / {data["turbidity_ntu"]} NTU</div>
      </div>
      <div class="kpi">
        <div class="label">Pumps / Intake</div>
        <div class="val">{p1} · {p2} ({data["intake_valve_pct"]}%)</div>
      </div>
    </div>
    <svg viewBox="0 0 760 175" width="100%"
         style="background:#090d16;border-radius:8px;border:1px solid #1f2937;">
      <rect x="40" y="62" width="130" height="40" rx="6"
            fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="105" y="86" text-anchor="middle" fill="#e2e8f0" font-size="12">
        Intake ({data["intake_valve_pct"]}%)
      </text>
      <line x1="170" y1="82" x2="285" y2="82" stroke="#38bdf8" stroke-width="4"/>
      <rect x="285" y="28" width="190" height="114" rx="10"
            fill="#0f172a" stroke="{color}" stroke-width="3"/>
      <rect x="291" y="{fill_y}" width="178" height="{fill_h}" rx="4" fill="#0284c7" opacity="0.55"/>
      <text x="380" y="72" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="bold">
        CLEARWELL {data["tank_level_liters"]} L
      </text>
      <text x="380" y="94" text-anchor="middle" fill="{color}" font-size="12">
        Cl2 {data["chlorine_dose_mg_l"]} mg/L · pH {data["ph_level"]}
      </text>
      <text x="380" y="114" text-anchor="middle" fill="#94a3b8" font-size="11">
        Dosing SIS: {interlock}
      </text>
      <line x1="475" y1="82" x2="585" y2="82" stroke="#10b981" stroke-width="4"/>
      <rect x="585" y="62" width="135" height="40" rx="6"
            fill="#1e293b" stroke="#10b981" stroke-width="2"/>
      <text x="652" y="86" text-anchor="middle" fill="#e2e8f0" font-size="12">
        P1:{p1} / P2:{p2}
      </text>
    </svg>
  </div>
</body>
</html>"""


def create_water_http_server(
    host: str = "0.0.0.0",
    port: int = 8082,
    physics: WaterTreatmentPhysics | None = None,
) -> tuple[ThreadingHTTPServer, WaterTreatmentPhysics]:
    """Create the Municipal Water Treatment HTTP/SVG HMI and admin control server."""
    state = physics or WaterTreatmentPhysics()

    class _Handler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            return None

        def _send_json(self, code: int, body: dict[str, Any]) -> None:
            raw = json.dumps(body).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _read_json(self) -> dict[str, Any]:
            length = int(self.headers.get("Content-Length", "0") or 0)
            parsed = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
            if not isinstance(parsed, dict):
                raise ValueError("JSON body must be an object")
            return parsed

        def do_GET(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            if path in {"/api/status", "/health"}:
                self._send_json(200, state.to_dict())
                return
            html = _render_hmi_html(state.to_dict()).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            self.wfile.write(html)

        def do_POST(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            try:
                payload = self._read_json()
                if path == "/api/scenario":
                    self._send_json(200, state.apply_scenario(str(payload.get("scenario", ""))))
                    return
                if path in {"/api/control", "/api/config"}:
                    self._send_json(200, state.apply_config(payload))
                    return
            except (ValueError, TypeError, json.JSONDecodeError) as exc:
                self._send_json(400, {"detail": str(exc)})
                return
            self._send_json(404, {"detail": f"Not found: {path}"})

    return ThreadingHTTPServer((host, port), _Handler), state


async def _start_modbus_server(
    host: str, port: int, physics: WaterTreatmentPhysics
) -> asyncio.base_events.Server:
    """Start the async Modbus/TCP server for OpenPLC-compatible water polling."""

    async def _handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            while True:
                header = await reader.readexactly(7)
                _tx, _proto, length, _unit = struct.unpack(">HHHB", header)
                rem = await reader.readexactly(max(0, length - 1))
                resp = handle_modbus_frame(header + rem, physics)
                if resp:
                    writer.write(resp)
                    await writer.drain()
        except (asyncio.IncompleteReadError, ConnectionResetError, BrokenPipeError):
            pass
        finally:
            writer.close()

    return await asyncio.start_server(_handle_client, host, port)


def _start_bacnet_udp_thread(host: str, port: int, physics: WaterTreatmentPhysics) -> None:
    """Serve lightweight BVLC BACnet/IP responses on UDP port 47808 in a daemon thread."""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind((host, port))

    def _loop() -> None:
        while True:
            try:
                _data, addr = sock.recvfrom(1024)
                body = json.dumps(physics.to_dict()).encode("utf-8")
                bvlc = struct.pack(">BBH", 0x81, 0x0A, 4 + len(body)) + body
                sock.sendto(bvlc, addr)
            except OSError:
                break

    threading.Thread(target=_loop, daemon=True).start()


async def _run_all() -> None:
    http_port = int(os.environ.get("WATER_HMI_PORT", "8082"))
    modbus_port = int(os.environ.get("WATER_MODBUS_PORT", "5022"))
    bacnet_port = int(os.environ.get("WATER_BACNET_PORT", "47808"))
    physics = WaterTreatmentPhysics()

    http_srv, _ = create_water_http_server(host="0.0.0.0", port=http_port, physics=physics)
    threading.Thread(target=http_srv.serve_forever, daemon=True).start()
    _start_bacnet_udp_thread("0.0.0.0", bacnet_port, physics)
    mb_srv = await _start_modbus_server("0.0.0.0", modbus_port, physics)

    async def _ticker() -> None:
        while True:
            physics.step()
            await asyncio.sleep(2.0)

    ticker_task = asyncio.create_task(_ticker())
    try:
        async with mb_srv:
            await mb_srv.serve_forever()
    finally:
        ticker_task.cancel()
        http_srv.shutdown()


def main() -> int:
    """Run the Municipal Water Treatment Plant digital twin."""
    signal.signal(signal.SIGTERM, lambda _s, _f: sys.exit(0))
    asyncio.run(_run_all())
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(0) from None

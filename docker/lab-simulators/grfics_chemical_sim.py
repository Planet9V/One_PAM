"""Dockerized GRFICSv3-style Purdue Level 1/0 Chemical Reactor Digital Twin.

Pure Python standard-library simulator providing:
- Deterministic exothermic chemical reactor physics (pressure, temperature,
  Feed A/B valves, purge valve, safety interlock, emergency relief, trip state).
- Real Modbus/TCP server on port ``5020`` (FC01 Read Coils, FC03 Read Holding
  Registers, FC05 Write Single Coil, FC06 Write Single Register).
- Live interactive SVG Chemical Reactor HMI and JSON telemetry on port ``8080``
  (``/ui``, ``/api/status``, and ``POST /api/control``).
"""

from __future__ import annotations

import asyncio
import json
import os
import struct
import threading
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any


@dataclass
class ChemicalReactorPhysics:
    """Thread-safe chemical reactor process model mapped to Modbus coils & registers."""

    pressure_kpa: float = 2420.0
    temperature_c: float = 184.5
    feed_a_valve_pct: int = 58
    feed_b_valve_pct: int = 44
    purge_valve_pct: int = 18
    safety_interlock_enabled: bool = True
    emergency_relief_open: bool = False
    tripped: bool = False
    active_scenario: str = "nominal_reactor"
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def step(self) -> None:
        """Advance reactor thermodynamics one tick while enforcing interlocks."""
        with self._lock:
            feed_drive = (self.feed_a_valve_pct * 0.65) + (self.feed_b_valve_pct * 0.55)
            cooling = self.purge_valve_pct * 1.15 + (45.0 if self.emergency_relief_open else 0.0)
            target_pressure = 1950.0 + (feed_drive - cooling) * 14.0
            self.pressure_kpa += (target_pressure - self.pressure_kpa) * 0.25
            self.pressure_kpa = max(101.0, min(4200.0, self.pressure_kpa))

            target_temp = (
                135.0
                + (self.feed_a_valve_pct + self.feed_b_valve_pct) * 0.55
                - (self.purge_valve_pct * 0.4)
            )
            self.temperature_c += (target_temp - self.temperature_c) * 0.2
            self.temperature_c = max(25.0, min(380.0, self.temperature_c))

            if self.safety_interlock_enabled and self.pressure_kpa >= 2900.0:
                self.emergency_relief_open = True
                self.purge_valve_pct = max(self.purge_valve_pct, 65)
            self.tripped = self.pressure_kpa >= 3100.0

    def read_coil(self, addr: int) -> int:
        """Return 0/1 coil state for coil index *addr*."""
        with self._lock:
            if addr == 0:
                return 1 if self.safety_interlock_enabled else 0
            if addr == 1:
                return 1 if self.emergency_relief_open else 0
            if addr == 2:
                return 1 if self.tripped else 0
            return 0

    def write_coil(self, addr: int, value: bool) -> None:
        """Mutate coil *addr* cleanly under lock."""
        with self._lock:
            if addr == 0:
                self.safety_interlock_enabled = value
            elif addr == 1:
                self.emergency_relief_open = value
            elif addr == 2 and not value:
                self.pressure_kpa = 2420.0
                self.feed_a_valve_pct = 55
                self.feed_b_valve_pct = 42
                self.purge_valve_pct = 20
                self.tripped = False

    def read_register(self, addr: int) -> int:
        """Return scaled integer register value for holding register *addr*."""
        with self._lock:
            mapping = {
                0: int(round(self.pressure_kpa)),
                1: int(round(self.temperature_c * 10)),
                2: int(self.feed_a_valve_pct),
                3: int(self.feed_b_valve_pct),
                4: int(self.purge_valve_pct),
                5: 2 if self.tripped else (1 if self.emergency_relief_open else 0),
            }
            return max(0, min(65535, mapping.get(addr, 0)))

    def write_register(self, addr: int, value: int) -> None:
        """Update valve or setpoint holding register *addr* clamped to safe engineering range."""
        clamped = max(0, min(100, int(value)))
        with self._lock:
            if addr == 2:
                self.feed_a_valve_pct = clamped
            elif addr == 3:
                self.feed_b_valve_pct = clamped
            elif addr == 4:
                self.purge_valve_pct = clamped

    def apply_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Apply parameter overrides to the reactor twin cleanly under lock."""
        if "feed_a_valve_pct" in payload:
            self.write_register(2, int(payload["feed_a_valve_pct"]))
        if "feed_b_valve_pct" in payload:
            self.write_register(3, int(payload["feed_b_valve_pct"]))
        if "purge_valve_pct" in payload:
            self.write_register(4, int(payload["purge_valve_pct"]))
        if "safety_interlock_enabled" in payload:
            self.write_coil(0, bool(payload["safety_interlock_enabled"]))
        if "emergency_relief_open" in payload:
            self.write_coil(1, bool(payload["emergency_relief_open"]))
        if payload.get("reset"):
            self.write_coil(2, False)
            with self._lock:
                self.active_scenario = "nominal_reactor"
        self.step()
        return self.to_dict()

    def apply_scenario(self, scenario: str) -> dict[str, Any]:
        """Load a curated GRFICSv3 chemical reactor scenario preset."""
        presets: dict[str, dict[str, Any]] = {
            "nominal_reactor": {
                "feed_a_valve_pct": 58,
                "feed_b_valve_pct": 44,
                "purge_valve_pct": 18,
                "safety_interlock_enabled": True,
                "emergency_relief_open": False,
                "reset": True,
            },
            "high_throughput_batch": {
                "feed_a_valve_pct": 78,
                "feed_b_valve_pct": 70,
                "purge_valve_pct": 35,
                "safety_interlock_enabled": True,
            },
            "exothermic_runaway_drill": {
                "feed_a_valve_pct": 95,
                "feed_b_valve_pct": 92,
                "purge_valve_pct": 5,
                "safety_interlock_enabled": False,
            },
        }
        chosen = scenario.strip()
        if chosen not in presets:
            raise ValueError(f"Unknown chemical scenario '{scenario}'")
        self.apply_config(presets[chosen])
        with self._lock:
            self.active_scenario = chosen
        return self.to_dict()

    def to_dict(self) -> dict[str, Any]:
        """Serialize reactor telemetry and alarm status as JSON-friendly dict."""
        with self._lock:
            alarm = (
                "TRIP_OVERPRESSURE"
                if self.tripped
                else ("RELIEF_ACTIVE" if self.emergency_relief_open else "NOMINAL")
            )
            return {
                "plant": "GRFICSv3 Chemical Reactor Twin",
                "sector": "chemical",
                "purdue_level": "Level 1 PLC / Level 0 Process",
                "active_scenario": self.active_scenario,
                "pressure_kpa": round(self.pressure_kpa, 1),
                "temperature_c": round(self.temperature_c, 1),
                "feed_a_valve_pct": self.feed_a_valve_pct,
                "feed_b_valve_pct": self.feed_b_valve_pct,
                "purge_valve_pct": self.purge_valve_pct,
                "safety_interlock_enabled": self.safety_interlock_enabled,
                "emergency_relief_open": self.emergency_relief_open,
                "tripped": self.tripped,
                "alarm_state": alarm,
            }


def handle_modbus_frame(frame: bytes, physics: ChemicalReactorPhysics) -> bytes:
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
    """Render a self-contained dark-mode SVG Chemical Reactor HMI."""
    color = (
        "#EF4444"
        if data["tripped"]
        else ("#F59E0B" if data["emergency_relief_open"] else "#10B981")
    )
    relief_txt = "OPEN" if data["emergency_relief_open"] else "SHUT"
    sis_txt = "ARMED" if data["safety_interlock_enabled"] else "BYPASSED"
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>GRFICSv3 Chemical Reactor HMI — Level 2/1</title>
  <style>
    body {{
      font-family: ui-sans-serif, system-ui, sans-serif;
      background: #0b1220; color: #e5e7eb; margin: 0; padding: 24px;
    }}
    .card {{
      max-width: 860px; margin: 0 auto; background: #111827;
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
        <h1 style="margin:0;font-size:20px;">GRFICSv3 Chemical Reactor Twin (Purdue L2/L1)</h1>
        <p style="margin:4px 0 0;font-size:13px;color:#9ca3af;">
          Protected by Eigenia Airlock L7 Modbus Guard + OT Soft-Exit
        </p>
      </div>
      <span class="badge">{data["alarm_state"]}</span>
    </div>
    <div class="grid">
      <div class="kpi">
        <div class="label">Reactor Pressure</div>
        <div class="val">{data["pressure_kpa"]} kPa</div>
      </div>
      <div class="kpi">
        <div class="label">Core Temperature</div>
        <div class="val">{data["temperature_c"]} °C</div>
      </div>
      <div class="kpi">
        <div class="label">Feed A / Feed B</div>
        <div class="val">{data["feed_a_valve_pct"]}% / {data["feed_b_valve_pct"]}%</div>
      </div>
      <div class="kpi">
        <div class="label">Purge / Relief</div>
        <div class="val">{data["purge_valve_pct"]}% / {relief_txt}</div>
      </div>
    </div>
    <svg viewBox="0 0 760 170" width="100%"
         style="background:#090d16;border-radius:8px;border:1px solid #1f2937;">
      <rect x="40" y="65" width="120" height="36" rx="6"
            fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="100" y="88" text-anchor="middle" fill="#e2e8f0" font-size="12">
        Feed A ({data["feed_a_valve_pct"]}%)
      </text>
      <line x1="160" y1="83" x2="290" y2="83" stroke="#38bdf8" stroke-width="4"/>
      <rect x="290" y="25" width="180" height="120" rx="18"
            fill="#1e293b" stroke="{color}" stroke-width="3"/>
      <text x="380" y="72" text-anchor="middle" fill="#f8fafc"
            font-size="14" font-weight="bold">REACTOR V-101</text>
      <text x="380" y="96" text-anchor="middle" fill="{color}" font-size="13">
        {data["pressure_kpa"]} kPa · {data["temperature_c"]} °C
      </text>
      <text x="380" y="118" text-anchor="middle" fill="#94a3b8" font-size="11">
        SIS Interlock: {sis_txt}
      </text>
      <line x1="470" y1="83" x2="590" y2="83" stroke="#f59e0b" stroke-width="4"/>
      <rect x="590" y="65" width="130" height="36" rx="6"
            fill="#1e293b" stroke="#f59e0b" stroke-width="2"/>
      <text x="655" y="88" text-anchor="middle" fill="#e2e8f0" font-size="12">
        Purge ({data["purge_valve_pct"]}%)
      </text>
    </svg>
  </div>
</body>
</html>"""


def create_grfics_http_server(
    host: str = "0.0.0.0",
    port: int = 8080,
    physics: ChemicalReactorPhysics | None = None,
) -> tuple[ThreadingHTTPServer, ChemicalReactorPhysics]:
    """Create the GRFICSv3 Chemical Reactor HTTP/SVG HMI server."""
    state = physics or ChemicalReactorPhysics()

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

        def do_GET(self) -> None:  # noqa: N802
            if self.path.startswith("/api/status"):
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
                length = int(self.headers.get("Content-Length", "0") or 0)
                payload = json.loads(self.rfile.read(length).decode("utf-8") or "{}")
                if not isinstance(payload, dict):
                    raise ValueError("JSON body must be an object")
                if path == "/api/scenario":
                    self._send_json(200, state.apply_scenario(str(payload.get("scenario", ""))))
                    return
                if path in {"/api/control", "/api/config"}:
                    self._send_json(200, state.apply_config(payload))
                    return
            except (ValueError, TypeError, json.JSONDecodeError) as exc:
                self._send_json(400, {"detail": str(exc)})
                return
            self._send_json(404, {"detail": "Not found"})

    server = ThreadingHTTPServer((host, port), _Handler)
    return server, state


async def _start_modbus_server(
    host: str, port: int, physics: ChemicalReactorPhysics
) -> asyncio.base_events.Server:
    """Start the async Modbus/TCP server for OpenPLC-compatible register polling."""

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
        except asyncio.IncompleteReadError, ConnectionResetError, BrokenPipeError:
            pass
        finally:
            writer.close()

    return await asyncio.start_server(_handle_client, host, port)


async def _run_all() -> None:
    http_port = int(os.environ.get("GRFICS_HMI_PORT", "8080"))
    modbus_port = int(os.environ.get("GRFICS_MODBUS_PORT", "5020"))
    physics = ChemicalReactorPhysics()
    http_srv, _ = create_grfics_http_server(host="0.0.0.0", port=http_port, physics=physics)
    threading.Thread(target=http_srv.serve_forever, daemon=True).start()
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


def main() -> None:
    """Run the GRFICSv3 Chemical Reactor PLC & HMI simulator."""
    asyncio.run(_run_all())


if __name__ == "__main__":
    main()

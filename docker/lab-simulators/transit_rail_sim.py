"""Dockerized Metro Rail Interlocking & OCPP 2.0.1 EV Bus Depot Digital Twin.

Combines a 2D metro track/signaling emulator (inspired by ``bitvijays/Metro_emulator``
and ``LiuYuancheng/Railway_Control-OT-Cyber-Attack``) with an EV transit bus-depot
OCPP 2.0.1 load-management controller (inspired by ``citrineos/citrineos-core``):

- Closed-loop dual-train movement kinematics, turnout switch ``SW-101``, block
  signals ``SIG-A`` / ``SIG-B``, Automatic Train Protection (ATP) interlocking,
  emergency all-stop, and 4-charger EV depot curtailment telemetry.
- Real Modbus/TCP server on port ``5023`` (FC01 Read Coils, FC03 Read Holding
  Registers, FC05 Write Single Coil, FC06 Write Single Register).
- Interactive dark-mode SVG Metro Track + EV Depot HMI, admin config endpoints, and
  OCPP 2.0.1 JSON API on port ``8083`` (``/ui``, ``/api/status``, ``/health``,
  ``POST /api/control``, ``POST /api/config``, ``POST /api/scenario``,
  ``GET /api/ocpp/status``, ``POST /api/ocpp/command``).
"""

from __future__ import annotations

import asyncio
import json
import os
import signal
import struct
import sys
import threading
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any


@dataclass
class TransitRailDepotPhysics:
    """Thread-safe metro rail interlocking and OCPP EV bus depot simulator."""

    train1_pos_m: int = 120
    train1_speed_kmh: int = 62
    train2_pos_m: int = 740
    train2_speed_kmh: int = 58
    switch_101_reversed: bool = False
    signal_a: str = "GREEN"
    signal_b: str = "GREEN"
    atp_interlock_enabled: bool = True
    emergency_stop: bool = False
    active_chargers: int = 4
    depot_load_limit_kw: int = 480
    depot_load_kw: float = 312.0
    curtailment_active: bool = False
    active_scenario: str = "nominal_commuter"
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def step(self) -> None:
        """Advance train movement, ATP conflict interlocking, and EV depot load one tick."""
        with self._lock:
            if self.emergency_stop:
                self.train1_speed_kmh = 0
                self.train2_speed_kmh = 0
                self.signal_a = "RED"
                self.signal_b = "RED"
            else:
                self.train1_pos_m = (self.train1_pos_m + max(1, self.train1_speed_kmh // 3)) % 1000
                self.train2_pos_m = (self.train2_pos_m + max(1, self.train2_speed_kmh // 3)) % 1000
                conflict_gap = abs(self.train1_pos_m - self.train2_pos_m) < 120
                if self.switch_101_reversed and self.atp_interlock_enabled:
                    self.signal_a = "YELLOW"
                    self.signal_b = "RED"
                    self.train2_speed_kmh = min(self.train2_speed_kmh, 20)
                elif self.switch_101_reversed and conflict_gap:
                    self.signal_a = "RED"
                    self.signal_b = "RED"
                    if self.atp_interlock_enabled:
                        self.emergency_stop = True
                        self.train1_speed_kmh = 0
                        self.train2_speed_kmh = 0
                else:
                    self.signal_a = "GREEN"
                    self.signal_b = "GREEN"

            raw_kw = self.active_chargers * 96.0
            self.curtailment_active = raw_kw > self.depot_load_limit_kw
            self.depot_load_kw = min(raw_kw, float(self.depot_load_limit_kw)) if self.curtailment_active else raw_kw

    def read_coil(self, addr: int) -> int:
        """Return 0/1 coil state for coil index *addr*."""
        with self._lock:
            mapping = {
                0: 1 if self.switch_101_reversed else 0,
                1: 1 if self.atp_interlock_enabled else 0,
                2: 1 if self.emergency_stop else 0,
                3: 1 if self.curtailment_active else 0,
            }
            return mapping.get(addr, 0)

    def write_coil(self, addr: int, value: bool) -> None:
        """Update switch, ATP interlock, or emergency-stop coil *addr* under lock."""
        with self._lock:
            if addr == 0:
                self.switch_101_reversed = value
            elif addr == 1:
                self.atp_interlock_enabled = value
            elif addr == 2:
                self.emergency_stop = value
                if not value:
                    self.train1_speed_kmh = 60
                    self.train2_speed_kmh = 56
                    self.signal_a = "GREEN"
                    self.signal_b = "GREEN"

    def read_register(self, addr: int) -> int:
        """Return scaled integer register value for holding register *addr*."""
        with self._lock:
            mapping = {
                0: self.train1_pos_m,
                1: self.train1_speed_kmh,
                2: self.train2_pos_m,
                3: self.train2_speed_kmh,
                4: self.active_chargers,
                5: self.depot_load_limit_kw,
                6: int(round(self.depot_load_kw)),
            }
            return max(0, min(65535, mapping.get(addr, 0)))

    def write_register(self, addr: int, value: int) -> None:
        """Update speed, active chargers, or load-limit register *addr* clamped safely."""
        raw = int(value)
        with self._lock:
            if addr == 1:
                self.train1_speed_kmh = max(0, min(120, raw))
            elif addr == 3:
                self.train2_speed_kmh = max(0, min(120, raw))
            elif addr == 4:
                self.active_chargers = max(0, min(8, raw))
            elif addr == 5:
                self.depot_load_limit_kw = max(80, min(1200, raw))

    def apply_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Apply validated parameter overrides to rail signaling and OCPP EV depot."""
        with self._lock:
            if "train1_speed_kmh" in payload:
                self.train1_speed_kmh = max(0, min(120, int(payload["train1_speed_kmh"])))
            if "train2_speed_kmh" in payload:
                self.train2_speed_kmh = max(0, min(120, int(payload["train2_speed_kmh"])))
            if "switch_101_reversed" in payload:
                self.switch_101_reversed = bool(payload["switch_101_reversed"])
            if "atp_interlock_enabled" in payload:
                self.atp_interlock_enabled = bool(payload["atp_interlock_enabled"])
            if "emergency_stop" in payload:
                self.emergency_stop = bool(payload["emergency_stop"])
            if "active_chargers" in payload:
                self.active_chargers = max(0, min(8, int(payload["active_chargers"])))
            if "depot_load_limit_kw" in payload:
                self.depot_load_limit_kw = max(80, min(1200, int(payload["depot_load_limit_kw"])))
            if payload.get("reset"):
                self.train1_pos_m = 120
                self.train2_pos_m = 740
                self.train1_speed_kmh = 62
                self.train2_speed_kmh = 58
                self.switch_101_reversed = False
                self.atp_interlock_enabled = True
                self.emergency_stop = False
                self.active_chargers = 4
                self.depot_load_limit_kw = 480
                self.active_scenario = "nominal_commuter"
        self.step()
        return self.to_dict()

    def apply_scenario(self, scenario: str) -> dict[str, Any]:
        """Load a curated transit rail or EV fleet charging scenario preset."""
        presets: dict[str, dict[str, Any]] = {
            "nominal_commuter": {
                "train1_speed_kmh": 62,
                "train2_speed_kmh": 58,
                "switch_101_reversed": False,
                "atp_interlock_enabled": True,
                "emergency_stop": False,
                "active_chargers": 4,
                "depot_load_limit_kw": 480,
                "reset": True,
            },
            "switch_hijack_attempt": {
                "train1_speed_kmh": 74,
                "train2_speed_kmh": 68,
                "switch_101_reversed": True,
                "atp_interlock_enabled": True,
                "emergency_stop": False,
                "active_chargers": 4,
                "depot_load_limit_kw": 480,
            },
            "depot_peak_curtailment": {
                "train1_speed_kmh": 55,
                "train2_speed_kmh": 55,
                "switch_101_reversed": False,
                "atp_interlock_enabled": True,
                "emergency_stop": False,
                "active_chargers": 6,
                "depot_load_limit_kw": 350,
            },
            "emergency_all_stop": {
                "train1_speed_kmh": 0,
                "train2_speed_kmh": 0,
                "switch_101_reversed": True,
                "atp_interlock_enabled": True,
                "emergency_stop": True,
                "active_chargers": 2,
                "depot_load_limit_kw": 300,
            },
        }
        chosen = scenario.strip()
        if chosen not in presets:
            raise ValueError(f"Unknown transit scenario '{scenario}'")
        self.apply_config(presets[chosen])
        with self._lock:
            self.active_scenario = chosen
        return self.to_dict()

    def ocpp_status(self) -> dict[str, Any]:
        """Return OCPP 2.0.1 EVSE station status summary for the transit bus depot."""
        snap = self.to_dict()
        evses = [
            {
                "evse_id": f"EVSE-0{idx + 1}",
                "status": "Charging" if idx < snap["active_chargers"] else "Available",
                "limit_kw": round(snap["depot_load_kw"] / max(1, snap["active_chargers"]), 1)
                if idx < snap["active_chargers"]
                else 0.0,
            }
            for idx in range(6)
        ]
        return {
            "csms": "CitrineOS OCPP 2.0.1 Transit Depot",
            "active_chargers": snap["active_chargers"],
            "depot_load_kw": snap["depot_load_kw"],
            "depot_load_limit_kw": snap["depot_load_limit_kw"],
            "curtailment_active": snap["curtailment_active"],
            "evses": evses,
        }

    def to_dict(self) -> dict[str, Any]:
        """Serialize rail interlocking, signals, and EV depot load telemetry as JSON."""
        with self._lock:
            if self.emergency_stop:
                alarm = "EMERGENCY_ALL_STOP"
            elif self.switch_101_reversed:
                alarm = "SWITCH_CONFLICT_HOLD"
            elif self.curtailment_active:
                alarm = "DEPOT_CURTAILMENT"
            else:
                alarm = "NOMINAL"
            return {
                "plant": "Metro Rail & EV Bus Depot Twin (Metro_emulator + CitrineOS)",
                "sector": "transportation",
                "purdue_level": "Level 2 SCADA+CSMS / Level 1 Rail ATP PLC",
                "active_scenario": self.active_scenario,
                "train1_pos_m": self.train1_pos_m,
                "train1_speed_kmh": self.train1_speed_kmh,
                "train2_pos_m": self.train2_pos_m,
                "train2_speed_kmh": self.train2_speed_kmh,
                "switch_101_reversed": self.switch_101_reversed,
                "signal_a": self.signal_a,
                "signal_b": self.signal_b,
                "atp_interlock_enabled": self.atp_interlock_enabled,
                "emergency_stop": self.emergency_stop,
                "active_chargers": self.active_chargers,
                "depot_load_limit_kw": self.depot_load_limit_kw,
                "depot_load_kw": round(self.depot_load_kw, 1),
                "curtailment_active": self.curtailment_active,
                "alarm_state": alarm,
            }


def handle_modbus_frame(frame: bytes, physics: TransitRailDepotPhysics) -> bytes:
    """Decode one Modbus/TCP MBAP+PDU frame and return the rail PLC response."""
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
    """Render a self-contained dark-mode SVG Metro Signaling & EV Depot HMI."""
    color = (
        "#EF4444"
        if data["emergency_stop"]
        else ("#F59E0B" if data["switch_101_reversed"] or data["curtailment_active"] else "#10B981")
    )
    sw = "REVERSE" if data["switch_101_reversed"] else "NORMAL"
    atp = "ARMED" if data["atp_interlock_enabled"] else "BYPASSED"
    t1_x = 40 + int((data["train1_pos_m"] / 1000.0) * 620)
    t2_x = 40 + int((data["train2_pos_m"] / 1000.0) * 620)
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Metro Rail &amp; OCPP EV Depot Twin HMI</title>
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
        <h1 style="margin:0;font-size:20px;">Metro Rail Interlocking &amp; OCPP EV Bus Depot HMI</h1>
        <p style="margin:4px 0 0;font-size:13px;color:#9ca3af;">
          Scenario: {data["active_scenario"]} · Protected by Eigenia Airlock L7 + Malcolm
        </p>
      </div>
      <span class="badge">{data["alarm_state"]}</span>
    </div>
    <div class="grid">
      <div class="kpi">
        <div class="label">Train 1 / Train 2</div>
        <div class="val">{data["train1_speed_kmh"]} / {data["train2_speed_kmh"]} km/h</div>
      </div>
      <div class="kpi">
        <div class="label">Switch SW-101 / ATP</div>
        <div class="val">{sw} · {atp}</div>
      </div>
      <div class="kpi">
        <div class="label">Signals A / B</div>
        <div class="val">{data["signal_a"]} / {data["signal_b"]}</div>
      </div>
      <div class="kpi">
        <div class="label">OCPP Depot Load</div>
        <div class="val">{data["depot_load_kw"]} / {data["depot_load_limit_kw"]} kW</div>
      </div>
    </div>
    <svg viewBox="0 0 760 175" width="100%"
         style="background:#090d16;border-radius:8px;border:1px solid #1f2937;">
      <line x1="40" y1="55" x2="720" y2="55" stroke="#334155" stroke-width="5"/>
      <line x1="40" y1="115" x2="720" y2="115" stroke="#334155" stroke-width="5"/>
      <line x1="340" y1="55" x2="420" y2="115"
            stroke="{'#f59e0b' if data['switch_101_reversed'] else '#1e293b'}"
            stroke-width="4" stroke-dasharray="6 4"/>
      <rect x="{t1_x}" y="41" width="58" height="24" rx="5" fill="#38bdf8"/>
      <text x="{t1_x + 29}" y="57" text-anchor="middle" fill="#0b1220" font-size="11" font-weight="bold">
        T1 ({data["train1_pos_m"]}m)
      </text>
      <rect x="{t2_x}" y="101" width="58" height="24" rx="5" fill="#a78bfa"/>
      <text x="{t2_x + 29}" y="117" text-anchor="middle" fill="#0b1220" font-size="11" font-weight="bold">
        T2 ({data["train2_pos_m"]}m)
      </text>
      <text x="380" y="156" text-anchor="middle" fill="#94a3b8" font-size="11">
        EV Chargers Active: {data["active_chargers"]}/6 · SW-101: {sw} · ATP: {atp}
      </text>
    </svg>
  </div>
</body>
</html>"""


def create_transit_http_server(
    host: str = "0.0.0.0",
    port: int = 8083,
    physics: TransitRailDepotPhysics | None = None,
) -> tuple[ThreadingHTTPServer, TransitRailDepotPhysics]:
    """Create the Metro Rail & OCPP Depot HTTP/SVG HMI and admin control server."""
    state = physics or TransitRailDepotPhysics()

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
            if path == "/api/ocpp/status":
                self._send_json(200, state.ocpp_status())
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
                if path in {"/api/control", "/api/config", "/api/ocpp/command"}:
                    self._send_json(200, state.apply_config(payload))
                    return
            except (ValueError, TypeError, json.JSONDecodeError) as exc:
                self._send_json(400, {"detail": str(exc)})
                return
            self._send_json(404, {"detail": f"Not found: {path}"})

    return ThreadingHTTPServer((host, port), _Handler), state


async def _start_modbus_server(
    host: str, port: int, physics: TransitRailDepotPhysics
) -> asyncio.base_events.Server:
    """Start the async Modbus/TCP server for rail ATP interlocking telemetry."""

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


async def _run_all() -> None:
    http_port = int(os.environ.get("TRANSIT_HMI_PORT", "8083"))
    modbus_port = int(os.environ.get("TRANSIT_MODBUS_PORT", "5023"))
    physics = TransitRailDepotPhysics()

    http_srv, _ = create_transit_http_server(host="0.0.0.0", port=http_port, physics=physics)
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


def main() -> int:
    """Run the Metro Rail & OCPP EV Depot digital twin."""
    signal.signal(signal.SIGTERM, lambda _s, _f: sys.exit(0))
    asyncio.run(_run_all())
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(0) from None

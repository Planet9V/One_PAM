"""Dockerized Energy Substation EMS & IEC 61850 / DNP3 Digital Twin Simulator.

Models an electric utility transmission/distribution substation (``json-scada`` +
IEC 61850 style IEDs) using pure Python stdlib so it runs identically in CI tests
and on Docker/WSL2 hosts alongside Eigenia Airlock and Malcolm OT forensics:

- Closed-loop substation electrical physics (bus voltage kV, grid frequency Hz,
  feeder loads MW, DER solar generation MW, LTC transformer tap position, breakers
  52A/52B, GOOSE protection interlock, auto-recloser, and alarm/trip states).
- Real Modbus/TCP server on port ``5021`` (FC01 Read Coils, FC03 Read Holding
  Registers, FC05 Write Single Coil, FC06 Write Single Register).
- Lightweight DNP3 (port ``20001``) and IEC 61850 MMS/GOOSE (port ``10201``)
  TCP telemetry listeners for protocol-depth and Malcolm verification.
- Interactive dark-mode SVG single-line HMI and JSON control/config API on port
  ``8081`` (``/ui``, ``/api/status``, ``/health``, ``POST /api/control``,
  ``POST /api/config``, ``POST /api/scenario``).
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
class EnergySubstationPhysics:
    """Thread-safe substation EMS & IEC 61850 physics model mapped to Modbus coils/registers."""

    bus_voltage_kv: float = 138.0
    distribution_kv: float = 13.80
    frequency_hz: float = 60.00
    feeder_load_mw: float = 42.5
    der_solar_mw: float = 9.4
    tap_position: int = 0
    breaker_52a_closed: bool = True
    breaker_52b_closed: bool = True
    goose_protection_enabled: bool = True
    auto_recloser_enabled: bool = True
    wan_latency_ms: int = 24
    tripped: bool = False
    active_scenario: str = "nominal_grid"
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def step(self) -> None:
        """Advance substation electrical physics one tick while enforcing GOOSE protection."""
        with self._lock:
            net_mw = max(0.0, self.feeder_load_mw - (self.der_solar_mw * 0.85))
            if not self.breaker_52a_closed and not self.breaker_52b_closed:
                self.distribution_kv = 0.0
                self.frequency_hz = 59.95
            else:
                tap_boost = 1.0 + (self.tap_position * 0.00625)
                load_sag = (net_mw / 120.0) * 0.45
                target_dist_kv = max(9.5, min(16.5, (13.80 * tap_boost) - load_sag))
                self.distribution_kv += (target_dist_kv - self.distribution_kv) * 0.35
                target_freq = 60.00 - max(0.0, (net_mw - 50.0) * 0.004)
                self.frequency_hz += (target_freq - self.frequency_hz) * 0.3

            overload_condition = (
                self.feeder_load_mw >= 88.0
                or self.distribution_kv >= 15.2
                or (self.breaker_52a_closed and self.distribution_kv <= 11.4)
            )
            if self.goose_protection_enabled and overload_condition:
                self.breaker_52a_closed = False
                self.tripped = True
            elif not self.goose_protection_enabled and overload_condition:
                self.tripped = True
            elif self.auto_recloser_enabled and self.tripped and self.feeder_load_mw < 78.0:
                self.tripped = False
                self.breaker_52a_closed = True

    def read_coil(self, addr: int) -> int:
        """Return 0/1 coil state for coil index *addr*."""
        with self._lock:
            mapping = {
                0: 1 if self.breaker_52a_closed else 0,
                1: 1 if self.breaker_52b_closed else 0,
                2: 1 if self.goose_protection_enabled else 0,
                3: 1 if self.auto_recloser_enabled else 0,
                4: 1 if self.tripped else 0,
            }
            return mapping.get(addr, 0)

    def write_coil(self, addr: int, value: bool) -> None:
        """Update breaker or protection coil *addr* cleanly under lock."""
        with self._lock:
            if addr == 0:
                self.breaker_52a_closed = value
            elif addr == 1:
                self.breaker_52b_closed = value
            elif addr == 2:
                self.goose_protection_enabled = value
            elif addr == 3:
                self.auto_recloser_enabled = value
            elif addr == 4 and not value:
                self.tripped = False
                self.feeder_load_mw = min(self.feeder_load_mw, 55.0)
                self.breaker_52a_closed = True
                self.breaker_52b_closed = True

    def read_register(self, addr: int) -> int:
        """Return scaled integer register value for holding register *addr*."""
        with self._lock:
            mapping = {
                0: int(round(self.bus_voltage_kv * 10)),
                1: int(round(self.distribution_kv * 100)),
                2: int(round(self.frequency_hz * 100)),
                3: int(round(self.feeder_load_mw * 10)),
                4: int(round(self.der_solar_mw * 10)),
                5: self.tap_position + 8,  # offset +8 so -8..+8 stays non-negative (0..16)
                6: self.wan_latency_ms,
                7: 2 if self.tripped else (0 if self.breaker_52a_closed else 1),
            }
            return max(0, min(65535, mapping.get(addr, 0)))

    def write_register(self, addr: int, value: int) -> None:
        """Update substation setpoint register *addr* clamped to engineering bounds."""
        raw = int(value)
        with self._lock:
            if addr == 3:
                self.feeder_load_mw = max(0.0, min(150.0, raw / 10.0))
            elif addr == 4:
                self.der_solar_mw = max(0.0, min(80.0, raw / 10.0))
            elif addr == 5:
                signed_tap = raw - 8 if raw <= 16 else max(-8, min(8, raw))
                self.tap_position = max(-8, min(8, signed_tap))
            elif addr == 6:
                self.wan_latency_ms = max(1, min(2000, raw))

    def apply_config(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Apply validated parameter overrides to the live substation digital twin."""
        with self._lock:
            if "feeder_load_mw" in payload:
                self.feeder_load_mw = max(0.0, min(150.0, float(payload["feeder_load_mw"])))
            if "der_solar_mw" in payload:
                self.der_solar_mw = max(0.0, min(80.0, float(payload["der_solar_mw"])))
            if "tap_position" in payload:
                self.tap_position = max(-8, min(8, int(payload["tap_position"])))
            if "bus_voltage_kv" in payload:
                self.bus_voltage_kv = max(69.0, min(230.0, float(payload["bus_voltage_kv"])))
            if "breaker_52a_closed" in payload:
                self.breaker_52a_closed = bool(payload["breaker_52a_closed"])
            if "breaker_52b_closed" in payload:
                self.breaker_52b_closed = bool(payload["breaker_52b_closed"])
            if "goose_protection_enabled" in payload:
                self.goose_protection_enabled = bool(payload["goose_protection_enabled"])
            if "auto_recloser_enabled" in payload:
                self.auto_recloser_enabled = bool(payload["auto_recloser_enabled"])
            if "wan_latency_ms" in payload:
                self.wan_latency_ms = max(1, min(2000, int(payload["wan_latency_ms"])))
            if payload.get("reset"):
                self.tripped = False
                self.breaker_52a_closed = True
                self.breaker_52b_closed = True
                self.feeder_load_mw = 42.5
                self.tap_position = 0
                self.active_scenario = "nominal_grid"
        self.step()
        return self.to_dict()

    def apply_scenario(self, scenario: str) -> dict[str, Any]:
        """Load a curated substation operational or fault scenario preset."""
        presets: dict[str, dict[str, Any]] = {
            "nominal_grid": {
                "bus_voltage_kv": 138.0,
                "feeder_load_mw": 42.5,
                "der_solar_mw": 9.4,
                "tap_position": 0,
                "breaker_52a_closed": True,
                "breaker_52b_closed": True,
                "goose_protection_enabled": True,
                "auto_recloser_enabled": True,
                "wan_latency_ms": 24,
                "reset": True,
            },
            "peak_summer_load": {
                "bus_voltage_kv": 136.4,
                "feeder_load_mw": 79.0,
                "der_solar_mw": 14.2,
                "tap_position": 4,
                "breaker_52a_closed": True,
                "breaker_52b_closed": True,
                "goose_protection_enabled": True,
                "auto_recloser_enabled": False,
                "wan_latency_ms": 48,
            },
            "goose_false_trip": {
                "bus_voltage_kv": 138.2,
                "feeder_load_mw": 92.0,
                "der_solar_mw": 4.0,
                "tap_position": 6,
                "breaker_52a_closed": False,
                "breaker_52b_closed": True,
                "goose_protection_enabled": True,
                "auto_recloser_enabled": False,
                "wan_latency_ms": 65,
            },
            "cellular_wan_degraded": {
                "bus_voltage_kv": 137.5,
                "feeder_load_mw": 58.0,
                "der_solar_mw": 7.5,
                "tap_position": 2,
                "breaker_52a_closed": True,
                "breaker_52b_closed": True,
                "goose_protection_enabled": True,
                "auto_recloser_enabled": True,
                "wan_latency_ms": 340,
            },
        }
        chosen = scenario.strip()
        if chosen not in presets:
            raise ValueError(f"Unknown energy scenario '{scenario}'")
        self.apply_config(presets[chosen])
        with self._lock:
            self.active_scenario = chosen
        return self.to_dict()

    def to_dict(self) -> dict[str, Any]:
        """Serialize substation telemetry, coil states, and alarm state as JSON."""
        with self._lock:
            alarm = (
                "TRIP_GOOSE_LOCKOUT"
                if self.tripped
                else ("BREAKER_52A_OPEN" if not self.breaker_52a_closed else "NOMINAL")
            )
            return {
                "plant": "Energy Substation EMS (JSON-SCADA + IEC 61850)",
                "sector": "energy",
                "purdue_level": "Level 2 EMS / Level 1 IED",
                "active_scenario": self.active_scenario,
                "bus_voltage_kv": round(self.bus_voltage_kv, 2),
                "distribution_kv": round(self.distribution_kv, 2),
                "frequency_hz": round(self.frequency_hz, 2),
                "feeder_load_mw": round(self.feeder_load_mw, 2),
                "der_solar_mw": round(self.der_solar_mw, 2),
                "tap_position": self.tap_position,
                "breaker_52a_closed": self.breaker_52a_closed,
                "breaker_52b_closed": self.breaker_52b_closed,
                "goose_protection_enabled": self.goose_protection_enabled,
                "auto_recloser_enabled": self.auto_recloser_enabled,
                "wan_latency_ms": self.wan_latency_ms,
                "tripped": self.tripped,
                "alarm_state": alarm,
            }


def handle_modbus_frame(frame: bytes, physics: EnergySubstationPhysics) -> bytes:
    """Decode one Modbus/TCP MBAP+PDU frame and return the simulator response."""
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
    """Render a self-contained dark-mode SVG Substation Single-Line HMI."""
    color = (
        "#EF4444"
        if data["tripped"]
        else ("#F59E0B" if not data["breaker_52a_closed"] else "#10B981")
    )
    b52a = "CLOSED" if data["breaker_52a_closed"] else "OPEN"
    b52b = "CLOSED" if data["breaker_52b_closed"] else "OPEN"
    goose = "ARMED" if data["goose_protection_enabled"] else "BYPASSED"
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Energy Substation EMS HMI — IEC 61850 / DNP3</title>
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
        <h1 style="margin:0;font-size:20px;">Energy Substation EMS HMI (JSON-SCADA + IEC 61850)</h1>
        <p style="margin:4px 0 0;font-size:13px;color:#9ca3af;">
          Scenario: {data["active_scenario"]} · Guarded by Eigenia Airlock L7 + Malcolm Forensics
        </p>
      </div>
      <span class="badge">{data["alarm_state"]}</span>
    </div>
    <div class="grid">
      <div class="kpi">
        <div class="label">HV / Dist Bus</div>
        <div class="val">{data["bus_voltage_kv"]} / {data["distribution_kv"]} kV</div>
      </div>
      <div class="kpi">
        <div class="label">Grid Frequency</div>
        <div class="val">{data["frequency_hz"]} Hz</div>
      </div>
      <div class="kpi">
        <div class="label">Feeder / Solar DER</div>
        <div class="val">{data["feeder_load_mw"]} / {data["der_solar_mw"]} MW</div>
      </div>
      <div class="kpi">
        <div class="label">Tap / WAN RTT</div>
        <div class="val">{data["tap_position"]:+d} / {data["wan_latency_ms"]} ms</div>
      </div>
    </div>
    <svg viewBox="0 0 760 175" width="100%"
         style="background:#090d16;border-radius:8px;border:1px solid #1f2937;">
      <rect x="35" y="60" width="145" height="44" rx="8"
            fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
      <text x="107" y="80" text-anchor="middle" fill="#e2e8f0" font-size="12" font-weight="bold">
        138 kV Infeed
      </text>
      <text x="107" y="96" text-anchor="middle" fill="#94a3b8" font-size="11">
        {data["bus_voltage_kv"]} kV
      </text>
      <line x1="180" y1="82" x2="290" y2="82" stroke="{color}" stroke-width="4"/>
      <rect x="290" y="30" width="180" height="110" rx="14"
            fill="#1e293b" stroke="{color}" stroke-width="3"/>
      <text x="380" y="68" text-anchor="middle" fill="#f8fafc" font-size="13" font-weight="bold">
        XFMR T1 (Tap {data["tap_position"]:+d})
      </text>
      <text x="380" y="92" text-anchor="middle" fill="{color}" font-size="12">
        52A: {b52a} · 52B: {b52b}
      </text>
      <text x="380" y="114" text-anchor="middle" fill="#94a3b8" font-size="11">
        GOOSE: {goose}
      </text>
      <line x1="470" y1="82" x2="575" y2="82" stroke="#10b981" stroke-width="4"/>
      <rect x="575" y="60" width="150" height="44" rx="8"
            fill="#1e293b" stroke="#10b981" stroke-width="2"/>
      <text x="650" y="80" text-anchor="middle" fill="#e2e8f0" font-size="12" font-weight="bold">
        13.8 kV Feeders
      </text>
      <text x="650" y="96" text-anchor="middle" fill="#94a3b8" font-size="11">
        {data["feeder_load_mw"]} MW Load
      </text>
    </svg>
  </div>
</body>
</html>"""


def create_energy_http_server(
    host: str = "0.0.0.0",
    port: int = 8081,
    physics: EnergySubstationPhysics | None = None,
) -> tuple[ThreadingHTTPServer, EnergySubstationPhysics]:
    """Create the Energy Substation EMS HTTP/SVG HMI and admin control server."""
    state = physics or EnergySubstationPhysics()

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
    host: str, port: int, physics: EnergySubstationPhysics
) -> asyncio.base_events.Server:
    """Start the async Modbus/TCP server on port *port*."""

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


async def _start_protocol_banner_server(
    host: str, port: int, proto_label: str, physics: EnergySubstationPhysics
) -> asyncio.base_events.Server:
    """Expose lightweight DNP3 / IEC 61850 TCP responder for protocol verification."""

    async def _handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            snap = physics.to_dict()
            banner = json.dumps({"protocol": proto_label, **snap}).encode("utf-8") + b"\n"
            writer.write(banner)
            await writer.drain()
            await reader.read(256)
        except OSError:
            pass
        finally:
            writer.close()

    return await asyncio.start_server(_handle_client, host, port)


async def _run_all() -> None:
    http_port = int(os.environ.get("ENERGY_HMI_PORT", "8081"))
    modbus_port = int(os.environ.get("ENERGY_MODBUS_PORT", "5021"))
    dnp3_port = int(os.environ.get("ENERGY_DNP3_PORT", "20001"))
    iec61850_port = int(os.environ.get("ENERGY_IEC61850_PORT", "10201"))
    physics = EnergySubstationPhysics()

    http_srv, _ = create_energy_http_server(host="0.0.0.0", port=http_port, physics=physics)
    threading.Thread(target=http_srv.serve_forever, daemon=True).start()
    mb_srv = await _start_modbus_server("0.0.0.0", modbus_port, physics)
    dnp3_srv = await _start_protocol_banner_server("0.0.0.0", dnp3_port, "DNP3", physics)
    mms_srv = await _start_protocol_banner_server("0.0.0.0", iec61850_port, "IEC-61850-MMS", physics)

    async def _ticker() -> None:
        while True:
            physics.step()
            await asyncio.sleep(2.0)

    ticker_task = asyncio.create_task(_ticker())
    try:
        async with mb_srv, dnp3_srv, mms_srv:
            await asyncio.gather(
                mb_srv.serve_forever(),
                dnp3_srv.serve_forever(),
                mms_srv.serve_forever(),
            )
    finally:
        ticker_task.cancel()
        http_srv.shutdown()


def main() -> int:
    """Run the Energy Substation EMS digital twin."""
    signal.signal(signal.SIGTERM, lambda _s, _f: sys.exit(0))
    asyncio.run(_run_all())
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        raise SystemExit(0) from None

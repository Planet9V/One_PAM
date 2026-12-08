"""Stdlib Python HTTP Server simulating a Substation HMI / RTAC Web Portal."""

from __future__ import annotations

import json
import os
import signal
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any


class HMIState:
    """Thread-safe in-memory state for the simulated Substation HMI portal."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.station = "Substation-North-RTAC"
        self.zone = "ot-l1-sis"
        self.breaker_52a = "CLOSED"
        self.bus_kv = 13.82
        self.setpoint_kv = 13.80
        self.freq_hz = 60.0
        self.mode = "AUTO"

    def snapshot(self) -> dict[str, Any]:
        """Return a JSON-serializable snapshot of current substation HMI telemetry."""
        with self._lock:
            return {
                "station": self.station,
                "zone": self.zone,
                "breaker_52a": self.breaker_52a,
                "bus_kv": self.bus_kv,
                "setpoint_kv": self.setpoint_kv,
                "freq_hz": self.freq_hz,
                "mode": self.mode,
            }

    def apply_setpoint(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Update voltage setpoint or breaker state from a JSON POST payload."""
        with self._lock:
            if "kv" in payload:
                self.setpoint_kv = float(payload["kv"])
            elif "setpoint_kv" in payload:
                self.setpoint_kv = float(payload["setpoint_kv"])
            if "breaker_52a" in payload:
                self.breaker_52a = str(payload["breaker_52a"]).upper()
            return {
                "ok": True,
                "station": self.station,
                "setpoint_kv": self.setpoint_kv,
                "breaker_52a": self.breaker_52a,
            }


def build_hmi_handler(state: HMIState) -> type[BaseHTTPRequestHandler]:
    """Create a BaseHTTPRequestHandler bound to a shared HMIState instance."""

    class _HMIHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            _ = format, args

        def _send_json(self, status_code: int, body: dict[str, Any]) -> None:
            raw = json.dumps(body).encode("utf-8")
            self.send_response(status_code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self) -> None:  # noqa: N802
            path = self.path.split("?", 1)[0]
            accept = (self.headers.get("Accept") or "").lower()
            if path == "/ui" or (path == "/" and "text/html" in accept):
                try:
                    from coop_grid_plc_sim import SUBSTATION_SVG_HTML

                    html = SUBSTATION_SVG_HTML.encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(html)))
                    self.end_headers()
                    self.wfile.write(html)
                    return
                except Exception:  # noqa: BLE001
                    pass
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
            except ValueError:
                self._send_json(400, {"error": "Invalid Content-Length header"})
                return
            raw_body = self.rfile.read(max(0, content_len))
            try:
                payload = json.loads(raw_body.decode("utf-8") or "{}")
                if not isinstance(payload, dict):
                    raise ValueError("JSON body must be an object")
                result = state.apply_setpoint(payload)
            except (ValueError, TypeError, json.JSONDecodeError) as exc:
                self._send_json(400, {"error": f"Invalid setpoint JSON: {exc}"})
                return
            self._send_json(200, result)

    return _HMIHandler


def create_hmi_server(
    host: str = "0.0.0.0",
    port: int = 8080,
    state: HMIState | None = None,
) -> ThreadingHTTPServer:
    """Create a ThreadingHTTPServer serving the Substation HMI simulator."""
    hmi_state = state or HMIState()
    return ThreadingHTTPServer((host, port), build_hmi_handler(hmi_state))


def main() -> int:
    """Run the Substation HMI Portal HTTP simulator."""
    host = os.environ.get("HMI_SIM_HOST", "0.0.0.0")
    port = int(os.environ.get("HMI_SIM_PORT", "8080"))
    server = create_hmi_server(host=host, port=port)

    def _handle_sig(_signum: int, _frame: Any) -> None:
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)
    print(f"[lab-hmi-portal] Substation HMI simulator listening on {host}:{port}", flush=True)
    try:
        server.serve_forever()
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:  # noqa: BLE001
        print(f"[lab-hmi-portal] Fatal error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc

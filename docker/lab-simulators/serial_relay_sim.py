"""Stdlib Python TCP/RFC-2217 SEL-451 Substation Relay Simulator."""

from __future__ import annotations

import asyncio
import contextlib
import os
import signal
import sys

IAC = 255
DONT = 254
DO = 253
WONT = 252
WILL = 251
SB = 250
SE = 240
COM_PORT_OPTION = 44


def parse_telnet_stream(data: bytes) -> tuple[bytes, list[bytes]]:
    """Separate Telnet/RFC-2217 IAC control frames from ASCII serial payload bytes."""
    payload = bytearray()
    responses: list[bytes] = []
    idx = 0
    length = len(data)
    while idx < length:
        byte = data[idx]
        if byte != IAC:
            payload.append(byte)
            idx += 1
            continue
        if idx + 1 >= length:
            break
        cmd = data[idx + 1]
        if cmd == IAC:
            payload.append(IAC)
            idx += 2
        elif cmd in (WILL, WONT, DO, DONT):
            if idx + 2 < length:
                opt = data[idx + 2]
                if cmd == WILL:
                    responses.append(bytes([IAC, DO, opt]))
                elif cmd == DO:
                    responses.append(bytes([IAC, WILL, opt]))
                idx += 3
            else:
                break
        elif cmd == SB:
            se_idx = data.find(bytes([IAC, SE]), idx + 2)
            if se_idx == -1:
                break
            sub = data[idx + 2 : se_idx]
            if len(sub) >= 2 and sub[0] == COM_PORT_OPTION and sub[1] == 1:
                # Acknowledge SET-BAUDRATE (cmd 1 -> server response cmd 101)
                ack = bytes([IAC, SB, COM_PORT_OPTION, 101]) + sub[2:] + bytes([IAC, SE])
                responses.append(ack)
            idx = se_idx + 2
        else:
            idx += 2
    return bytes(payload), responses


class RelaySimulatorState:
    """In-memory state for a single SEL-451 relay simulator instance."""

    def __init__(self, station_id: str = "SEL-451-01") -> None:
        self.station_id = station_id
        self.breaker_52a = "CLOSED"
        self.group = 1

    def handle_command(self, raw_cmd: str) -> tuple[str, bool]:
        """Evaluate an ASCII relay console command and return (response, should_close)."""
        cmd = raw_cmd.strip()
        upper = cmd.upper()
        if not upper:
            return "", False
        if upper in {"STA", "STATUS"}:
            return (
                f"{self.station_id} SUBSTATION RELAY STATUS: OK | "
                f"52A={self.breaker_52a} | IA=412.4A IB=410.1A IC=411.8A | FREQ=60.00HZ",
                False,
            )
        if upper == "ID":
            return (
                f"FID={self.station_id}-R305-V0-Z009004-D20260115 "
                "PARTNO=0451515XC1X3X21 BFID=SL-451-5-R305",
                False,
            )
        if upper == "SETTINGS":
            return (
                f"GROUP={self.group} CTR=1200/5 PTR=230000/115 "
                "50P1P=6.00 51P1P=1.20 51P1C=U3 51P1TD=2.50",
                False,
            )
        if upper == "TRIP":
            self.breaker_52a = "OPEN"
            return (
                f"{self.station_id} TRIP EXECUTED | 52A={self.breaker_52a} | "
                "TARGET=TRIP_COIL_1",
                False,
            )
        if upper in {"CLOSE", "RESET"}:
            self.breaker_52a = "CLOSED"
            return f"{self.station_id} RESET OK | 52A={self.breaker_52a}", False
        if upper in {"EXIT", "QUIT", "LOGOUT"}:
            return f"{self.station_id} SESSION CLOSED", True
        return f"{self.station_id} UNKNOWN COMMAND: {cmd}", False


async def handle_relay_client(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
    state: RelaySimulatorState,
) -> None:
    """Handle one TCP/RFC-2217 serial console client stream."""
    line_buf = ""
    pending_iac_replies: list[bytes] = []
    try:
        while True:
            chunk = await reader.read(4096)
            if not chunk:
                break
            ascii_bytes, iac_replies = parse_telnet_stream(chunk)
            pending_iac_replies.extend(iac_replies)
            if not ascii_bytes:
                continue
            decoded = ascii_bytes.decode("utf-8", errors="replace")
            line_buf += decoded.replace("\r\n", "\n").replace("\r", "\n")
            while "\n" in line_buf:
                line, line_buf = line_buf.split("\n", 1)
                response, should_close = state.handle_command(line)
                out_frame = b"".join(pending_iac_replies)
                pending_iac_replies.clear()
                if response:
                    out_frame += (response + "\r\n").encode("utf-8")
                if out_frame:
                    writer.write(out_frame)
                    await writer.drain()
                if should_close:
                    return
    except (ConnectionResetError, BrokenPipeError):
        return
    finally:
        writer.close()
        with contextlib.suppress(Exception):
            await writer.wait_closed()


async def start_relay_server(
    host: str = "0.0.0.0",
    port: int = 2217,
    state: RelaySimulatorState | None = None,
) -> asyncio.Server:
    """Start the asyncio TCP/RFC-2217 relay simulator server."""
    relay_state = state or RelaySimulatorState()
    return await asyncio.start_server(
        lambda r, w: handle_relay_client(r, w, relay_state),
        host,
        port,
    )


async def _serve_forever() -> None:
    host = os.environ.get("SERIAL_SIM_HOST", "0.0.0.0")
    port = int(os.environ.get("SERIAL_SIM_PORT", "2217"))
    server = await start_relay_server(host=host, port=port)
    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        with contextlib.suppress(NotImplementedError):
            loop.add_signal_handler(sig, stop_event.set)
    print(f"[lab-serial-relay] SEL-451 RFC-2217 simulator listening on {host}:{port}", flush=True)
    async with server:
        await stop_event.wait()


if __name__ == "__main__":
    try:
        asyncio.run(_serve_forever())
    except Exception as exc:  # noqa: BLE001
        print(f"[lab-serial-relay] Fatal error: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc

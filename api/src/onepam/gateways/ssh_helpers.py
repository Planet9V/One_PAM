"""Helper functions and incremental ANSI PTY parser for the native SSH/SFTP bastion."""

from __future__ import annotations

import json


def parse_bastion_target_username(raw_username: str) -> tuple[str, str | None]:
    """Parse ``operator@asset_id`` or ``operator+asset_id`` into ``(operator, asset_id)``."""
    raw = raw_username.strip()
    for sep in ("+", "@"):
        if sep in raw:
            left, right = raw.split(sep, 1)
            if left.strip() and right.strip():
                return left.strip(), right.strip()
    return raw or "operator", None


def encode_cast_payload(
    *,
    session_id: str,
    start_ts: float,
    frames: list[tuple[float, str]],
    width: int = 100,
    height: int = 28,
) -> bytes:
    """Encode interactive SSH frames into an Asciinema v2 ``.cast`` payload."""
    header = json.dumps(
        {
            "version": 2,
            "width": width,
            "height": height,
            "timestamp": int(start_ts),
            "title": f"Eigenia Airlock {session_id}",
        }
    )
    lines = [header]
    for offset, text in frames:
        lines.append(json.dumps([round(max(0.0, offset), 3), "o", text]))
    return ("\n".join(lines) + "\n").encode("utf-8")


def _parse_airlock_cert_key_id(key_id: str) -> tuple[str, str]:
    """Extract ``(cert_user, cert_asset)`` from ``airlock:<user>:<asset>:<serial>``."""
    if not key_id.startswith("airlock:"):
        return "", ""
    parts = key_id.split(":", 2)
    if len(parts) < 3:
        return "", ""
    cert_user = parts[1]
    rest = parts[2]
    if ":" in rest:
        cert_asset, _serial = rest.rsplit(":", 1)
        return cert_user, cert_asset
    return cert_user, ""


class _PTYLineBuffer:
    """Incremental ANSI-aware PTY input parser separating CSI sequences from command text."""

    def __init__(self) -> None:
        self.line: list[str] = []
        self._esc_state = ""
        self._esc_buf: list[str] = []
        self._last_was_cr = False

    def feed(self, chunk: str) -> list[tuple[str, str]]:
        """Consume a raw input chunk and yield ``(event_kind, payload)`` tokens.

        Event kinds:
            - ``passthrough``: Complete ANSI CSI/SS3/Esc sequence or control char for upstream.
            - ``char``: Printable character appended to shadow line buffer.
            - ``backspace``: Erase character (`\\x7f` or `\\x08`).
            - ``ctrl_c``: Interrupt (`\\x03`), clears shadow line buffer.
            - ``commit``: Line submitted via `\\r` or `\\n` (`payload` is command text).
        """
        events: list[tuple[str, str]] = []
        for ch in chunk:
            if self._esc_state == "ESC":
                self._esc_buf.append(ch)
                if ch == "[":
                    self._esc_state = "CSI"
                elif ch == "O":
                    self._esc_state = "SS3"
                else:
                    seq = "".join(self._esc_buf)
                    self._esc_buf.clear()
                    self._esc_state = ""
                    events.append(("passthrough", seq))
                continue

            if self._esc_state == "CSI":
                self._esc_buf.append(ch)
                if 0x40 <= ord(ch) <= 0x7E:
                    seq = "".join(self._esc_buf)
                    self._esc_buf.clear()
                    self._esc_state = ""
                    events.append(("passthrough", seq))
                continue

            if self._esc_state == "SS3":
                self._esc_buf.append(ch)
                seq = "".join(self._esc_buf)
                self._esc_buf.clear()
                self._esc_state = ""
                events.append(("passthrough", seq))
                continue

            if ch == "\x1b":
                self._last_was_cr = False
                self._esc_state = "ESC"
                self._esc_buf = [ch]
                continue

            if ch == "\r":
                self._last_was_cr = True
                cmd = "".join(self.line).strip()
                self.line.clear()
                events.append(("commit", cmd))
                continue

            if ch == "\n":
                if self._last_was_cr:
                    self._last_was_cr = False
                    continue
                cmd = "".join(self.line).strip()
                self.line.clear()
                events.append(("commit", cmd))
                continue

            self._last_was_cr = False
            if ch == "\x03":
                self.line.clear()
                events.append(("ctrl_c", ch))
            elif ch in ("\x7f", "\x08"):
                if self.line:
                    self.line.pop()
                events.append(("backspace", ch))
            elif ord(ch) < 0x20:
                events.append(("passthrough", ch))
            else:
                self.line.append(ch)
                events.append(("char", ch))
        return events

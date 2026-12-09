"""Guacamole wire instruction parser & Policy ACL enforcement for RDP/VNC gateways."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class GuacInstruction:
    """Single decoded Apache Guacamole wire instruction."""

    opcode: str
    args: tuple[str, ...]
    raw: str


class GuacInstructionParser:
    """Incremental parser for length-prefixed Guacamole protocol frames (``len.val,...;``)."""

    def __init__(self) -> None:
        self._buf = ""

    def feed(self, chunk: str) -> list[GuacInstruction]:
        """Parse any complete instructions in ``chunk`` while buffering partial tail data."""
        self._buf += chunk
        instructions: list[GuacInstruction] = []
        pos = 0
        text = self._buf
        n = len(text)

        while pos < n:
            start = pos
            elements: list[str] = []
            incomplete = False
            while True:
                dot = text.find(".", pos)
                if dot == -1:
                    incomplete = True
                    break
                len_str = text[pos:dot]
                if not len_str.isdigit():
                    # Desynchronized stream: advance cleanly to next semicolon
                    semi = text.find(";", start)
                    if semi == -1:
                        self._buf = ""
                        return instructions
                    pos = semi + 1
                    elements = []
                    start = pos
                    continue
                elem_len = int(len_str)
                val_start = dot + 1
                val_end = val_start + elem_len
                if val_end >= n:
                    incomplete = True
                    break
                elements.append(text[val_start:val_end])
                sep = text[val_end]
                pos = val_end + 1
                if sep == ";":
                    if elements:
                        instructions.append(
                            GuacInstruction(
                                opcode=elements[0],
                                args=tuple(elements[1:]),
                                raw=text[start:pos],
                            )
                        )
                    break
                if sep != ",":
                    incomplete = True
                    break
            if incomplete:
                self._buf = text[start:]
                return instructions
        self._buf = ""
        return instructions


class GuacPolicyEnforcer:
    """Enforces ClipboardACL & FileTransferACL directly on Guacamole wire instructions."""

    def __init__(
        self,
        *,
        allow_copy: bool = True,
        allow_paste: bool = True,
        allow_upload: bool = True,
        allow_download: bool = True,
    ) -> None:
        self.allow_copy = allow_copy
        self.allow_paste = allow_paste
        self.allow_upload = allow_upload
        self.allow_download = allow_download
        self._client_parser = GuacInstructionParser()
        self._server_parser = GuacInstructionParser()
        self._blocked_client_streams: set[str] = set()
        self._blocked_server_streams: set[str] = set()

    @staticmethod
    def _filter_stream(
        instructions: list[GuacInstruction],
        blocked_streams: set[str],
        *,
        allow_clipboard: bool,
        allow_file: bool,
        clipboard_violation: str,
        file_violation: str,
    ) -> tuple[str, list[str]]:
        """Drop disallowed clipboard/file headers and their orphan ``blob`` / ``end`` frames."""
        allowed_raw: list[str] = []
        blocked: list[str] = []
        for instr in instructions:
            stream_id = instr.args[0] if instr.args else ""
            if instr.opcode == "clipboard" and not allow_clipboard:
                if stream_id:
                    blocked_streams.add(stream_id)
                blocked.append(clipboard_violation)
                continue
            if instr.opcode == "file" and not allow_file:
                if stream_id:
                    blocked_streams.add(stream_id)
                blocked.append(file_violation)
                continue
            if instr.opcode in {"blob", "end"} and stream_id in blocked_streams:
                if instr.opcode == "end":
                    blocked_streams.discard(stream_id)
                continue
            allowed_raw.append(instr.raw)
        return "".join(allowed_raw), blocked

    def filter_client_chunk(self, chunk: str) -> tuple[str, list[str]]:
        """Filter browser -> guacd frames, blocking disallowed clipboard/file transfers."""
        return self._filter_stream(
            self._client_parser.feed(chunk),
            self._blocked_client_streams,
            allow_clipboard=self.allow_paste,
            allow_file=self.allow_upload,
            clipboard_violation="clipboard_paste",
            file_violation="file_upload",
        )

    def filter_server_chunk(self, chunk: str) -> tuple[str, list[str]]:
        """Filter guacd -> browser frames, blocking disallowed copy/download instructions."""
        return self._filter_stream(
            self._server_parser.feed(chunk),
            self._blocked_server_streams,
            allow_clipboard=self.allow_copy,
            allow_file=self.allow_download,
            clipboard_violation="clipboard_copy",
            file_violation="file_download",
        )

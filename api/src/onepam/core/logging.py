"""Zero-dependency structured JSON logging correlated with OpenTelemetry traces."""

from __future__ import annotations

import json
import sys
from datetime import UTC, datetime
from typing import Any

_LEVEL_PRIORITY: dict[str, int] = {
    "DEBUG": 10,
    "INFO": 20,
    "WARNING": 30,
    "WARN": 30,
    "ERROR": 40,
    "CRITICAL": 50,
}

_ACTIVE_THRESHOLD: int = _LEVEL_PRIORITY["INFO"]


def configure_logging(level: str = "INFO") -> None:
    """Set the process-wide minimum log threshold for ``StructuredLogger``.

    Args:
        level: Case-insensitive log level name (``DEBUG``, ``INFO``, ``WARNING``, ``ERROR``).
    """
    global _ACTIVE_THRESHOLD
    normalized = (level or "INFO").strip().upper()
    _ACTIVE_THRESHOLD = _LEVEL_PRIORITY.get(normalized, _LEVEL_PRIORITY["INFO"])


def _current_trace_id() -> str:
    """Return the active 32-hex OpenTelemetry trace ID when tracing is active."""
    try:
        from opentelemetry import trace  # noqa: PLC0415

        span = trace.get_current_span()
        ctx = span.get_span_context() if span is not None else None
        if ctx is not None and ctx.is_valid and ctx.trace_id:
            return f"{ctx.trace_id:032x}"
    except Exception:  # noqa: BLE001
        return ""
    return ""


class StructuredLogger:
    """Minimal JSON line logger emitting structured telemetry to ``sys.stderr``."""

    def __init__(self, name: str) -> None:
        """Initialize a structured logger bound to ``name``.

        Args:
            name: Module or component logger name (typically ``__name__``).
        """
        self.name = name

    def _emit(self, level: str, event: str, **fields: Any) -> None:
        """Serialize a structured JSON record and write it atomically to ``stderr``."""
        if _LEVEL_PRIORITY.get(level, 20) < _ACTIVE_THRESHOLD:
            return
        record: dict[str, Any] = {
            "ts": datetime.now(UTC).isoformat(),
            "level": level,
            "logger": self.name,
            "event": event,
            "trace_id": _current_trace_id(),
        }
        for key, value in fields.items():
            if value is not None:
                record[key] = value
        try:
            line = json.dumps(record, ensure_ascii=True, default=str)
        except Exception:  # noqa: BLE001
            line = json.dumps(
                {
                    "ts": record["ts"],
                    "level": level,
                    "logger": self.name,
                    "event": str(event),
                    "trace_id": "",
                },
                ensure_ascii=True,
            )
        sys.stderr.write(line + "\n")
        sys.stderr.flush()

    def debug(self, event: str, **fields: Any) -> None:
        """Emit a ``DEBUG`` level structured log record."""
        self._emit("DEBUG", event, **fields)

    def info(self, event: str, **fields: Any) -> None:
        """Emit an ``INFO`` level structured log record."""
        self._emit("INFO", event, **fields)

    def warning(self, event: str, **fields: Any) -> None:
        """Emit a ``WARNING`` level structured log record."""
        self._emit("WARNING", event, **fields)

    def error(self, event: str, **fields: Any) -> None:
        """Emit an ``ERROR`` level structured log record."""
        self._emit("ERROR", event, **fields)


def get_logger(name: str) -> StructuredLogger:
    """Return a ``StructuredLogger`` instance for ``name``.

    Args:
        name: Module or subsystem identifier.

    Returns:
        StructuredLogger: Structured JSON logger bound to ``name``.
    """
    return StructuredLogger(name)

"""Typed control-plane errors for fail-closed persistence and runtime checks."""

from __future__ import annotations


class ControlPlaneStorageError(RuntimeError):
    """Raised when required persistent control-plane storage is unavailable.

    Attributes:
        subsystem: Identifier of the failing control-plane store or guard.
        operation: Specific read or write operation that failed.
        cause: Underlying exception or availability reason.
    """

    def __init__(self, *, subsystem: str, operation: str, cause: str) -> None:
        """Initialize a fail-closed persistent storage error.

        Args:
            subsystem: Subsystem name (e.g., ``auth_store``, ``totp_replay``).
            operation: Operation being performed when persistence failed.
            cause: Short summary of the underlying failure.
        """
        self.subsystem = subsystem
        self.operation = operation
        self.cause = cause
        super().__init__(
            f"Persistent storage failure in {subsystem}.{operation}: {cause}"
        )

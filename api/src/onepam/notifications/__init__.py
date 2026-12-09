"""Zero-dependency email and multi-channel notification bus for Eigenia Airlock."""

from onepam.notifications.service import (
    DeliveryResult,
    NotificationService,
    build_notification_service,
)

__all__ = ["DeliveryResult", "NotificationService", "build_notification_service"]

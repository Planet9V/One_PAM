import { describe, expect, it } from "vitest";
import { translations } from "../../locales/translations";
import { getSectionTabs, PRIMARY_NAV_GROUPS } from "../navigation";
import * as api from "../api";

describe("Slice 2 Ticket Desk, Notifications, and Vendor Portal API contracts", () => {
  it("exports ticket desk, notification test/log, ITSM probe, and vendor session clients", () => {
    expect(typeof api.fetchTickets).toBe("function");
    expect(typeof api.createTicketApi).toBe("function");
    expect(typeof api.closeTicketApi).toBe("function");
    expect(typeof api.testItsmProviderApi).toBe("function");
    expect(typeof api.sendTestNotificationEmailApi).toBe("function");
    expect(typeof api.fetchNotificationDeliveriesApi).toBe("function");
    expect(typeof api.fetchSessionAlertsApi).toBe("function");
    expect(typeof api.fetchVendorShareSession).toBe("function");
  });

  it("includes tickets in the requests/work-orders hub tabs", () => {
    const adminTabs = getSectionTabs("tickets", null, false);
    expect(adminTabs.some((t) => t.id === "tickets" && t.href === "/tickets")).toBe(true);
    expect(PRIMARY_NAV_GROUPS.length).toBeGreaterThanOrEqual(2);
    expect(translations.en.tabTickets).toBeTruthy();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  confirmConciergeAction,
  createConciergeThread,
  fetchConciergeStatus,
  rejectConciergeAction,
  sendConciergeMessage,
  type UserCreatePayload,
} from "../api";
import { formatConciergeFields, formatConciergeToolLabel } from "../conciergeFormat";

describe("conciergeApi helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls concierge status, threads, messages, and confirm/reject endpoints cleanly", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          enabled: true,
          provider: "ollama",
          model: "qwen3:8b",
          specialists: [],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          thread_id: "thr-1",
          username: "marcus",
          role: "Operator",
          specialist: "field_concierge",
          title: "Pump 4",
          created_at: "2026-12-08T00:00:00Z",
          updated_at: "2026-12-08T00:00:00Z",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          thread: { thread_id: "thr-1" },
          user_message: { message_id: "m1" },
          assistant_message: { message_id: "m2", content: "Ready to open ticket." },
          proposed_actions: [{ action_id: "act-1", status: "pending_confirmation" }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ action_id: "act-1", status: "executed", result: { ticket_ref: "WO-1" } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ action_id: "act-2", status: "rejected", result: {} }),
      });

    vi.stubGlobal("fetch", fetchMock);

    const status = await fetchConciergeStatus();
    expect(status.enabled).toBe(true);

    const thread = await createConciergeThread({ specialist: "field_concierge", title: "Pump 4" });
    expect(thread.thread_id).toBe("thr-1");

    const turn = await sendConciergeMessage("thr-1", "Open ticket for Pump 4");
    expect(turn.proposed_actions[0].action_id).toBe("act-1");

    const confirmed = await confirmConciergeAction("act-1");
    expect(confirmed.status).toBe("executed");

    const rejected = await rejectConciergeAction("act-2");
    expect(rejected.status).toBe("rejected");

    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("formats action arguments and outcomes into human-readable labels without raw JSON", () => {
    const rows = formatConciergeFields({
      asset_id: "ast-plc-west",
      vendor_email: "field@siemens.example",
      ttl_minutes: 45,
      email_status: "sent",
      empty_skip: "",
    });
    expect(rows.map((r) => r.label)).toEqual([
      "Target System",
      "Vendor Email",
      "Duration (min)",
      "Email Delivery",
    ]);
    expect(formatConciergeToolLabel("list_assets")).toBe("Systems Checked");
    expect(formatConciergeToolLabel("list_tickets")).toBe("Work Orders Checked");

    const userPayload: UserCreatePayload = {
      username: "dana",
      password: "StrongPassword!123",
      role: "Dispatcher",
      zones: ["ot-scada"],
      email: "dana@plant.example",
      persona: "dispatcher",
    };
    expect(userPayload.email).toBe("dana@plant.example");
    expect(userPayload.persona).toBe("dispatcher");
  });
});

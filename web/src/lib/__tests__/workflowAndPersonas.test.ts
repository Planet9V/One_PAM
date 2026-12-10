import { describe, expect, it } from "vitest";
import {
  buildFourStageWorkflowPayload,
  COMMAND_SAFETY_PRESETS,
  GUARDRAIL_ENGINE_LABELS,
  PERSONA_WORKSPACES,
  resolvePersonaWorkspace,
  simulateWorkflowSteps,
  workflowToFourStageDraft,
} from "../workflowStudio";

describe("workflowStudio & 8-persona helpers", () => {
  it("compiles a 4-stage workflow draft with entry, approvals, session, and exit stages", () => {
    const payload = buildFourStageWorkflowPayload({
      id: "wf-pump-maint",
      name: "Pump Maintenance",
      zone: "ot-scada",
      require_ticket: true,
      require_mfa_step_up: true,
      require_dual_approval: true,
      chatops_channel: "#ot-approvals",
      ttl_minutes: 45,
      break_glass_auto_rotate: true,
    });

    expect(payload.id).toBe("wf-pump-maint");
    expect(payload.require_ticket).toBe(true);
    expect(payload.require_mfa_step_up).toBe(true);
    expect(payload.require_dual_approval).toBe(true);
    expect(payload.break_glass_auto_rotate).toBe(true);
    expect(payload.ttl_minutes).toBe(45);
    expect(payload.nodes).toHaveLength(4);
    expect(payload.edges).toHaveLength(3);

    const roundtrip = workflowToFourStageDraft(payload);
    expect(roundtrip.require_ticket).toBe(true);
    expect(roundtrip.ttl_minutes).toBe(45);

    const steps = simulateWorkflowSteps(roundtrip);
    expect(steps).toHaveLength(4);
    expect(steps[0].outcome).toContain("Work Order");
    expect(steps[1].outcome).toContain("Two distinct approvers");
    expect(steps[2].outcome).toContain("45 minutes");
    expect(steps[3].outcome).toContain("rotation");
  });

  it("uses plain-English guardrail titles without internal ACL class names", () => {
    const allText = Object.values(GUARDRAIL_ENGINE_LABELS)
      .map((item) => `${item.title} ${item.subtitle}`)
      .join(" ");
    expect(allText).not.toMatch(/CommandFilterACL|AssetAccessACL|FileTransferACL|LoginACL|ltree/i);
    expect(COMMAND_SAFETY_PRESETS.length).toBeGreaterThanOrEqual(3);
  });

  it("provides dedicated workspaces for all 8 plant & enterprise personas", () => {
    expect(PERSONA_WORKSPACES).toHaveLength(8);
    expect(resolvePersonaWorkspace("Dispatcher").id).toBe("dispatcher");
    expect(resolvePersonaWorkspace("TechSupport").id).toBe("tech_support");
    expect(resolvePersonaWorkspace("Executive").id).toBe("executive");
    expect(resolvePersonaWorkspace("Auditor").id).toBe("auditor");
    expect(resolvePersonaWorkspace("VendorGuest").id).toBe("vendor_preview");
    expect(resolvePersonaWorkspace("Operator", "facility_manager").id).toBe("facility_manager");
  });
});

describe("RBAC SystemAdmin & SecurityAuditor persona mapping", () => {
  it("resolves SystemAdmin to security_manager and SecurityAuditor to auditor", () => {
    expect(resolvePersonaWorkspace("SystemAdmin").id).toBe("security_manager");
    expect(resolvePersonaWorkspace("SecurityAuditor").id).toBe("auditor");
  });
});

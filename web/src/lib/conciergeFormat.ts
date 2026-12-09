const FIELD_LABELS: Record<string, string> = {
  asset_id: "Target System",
  zone: "Security Zone",
  workflow_id: "Approval Workflow",
  ticket_ref: "Work Order",
  reason: "Purpose",
  vendor_name: "Vendor",
  vendor_email: "Vendor Email",
  assignee_email: "Assignee Email",
  ttl_minutes: "Duration (min)",
  share_id: "Pass ID",
  share_url: "Vendor Link",
  verification_code: "6-Digit PIN",
  email_status: "Email Delivery",
  request_id: "Access Request",
  decision: "Decision",
  approvers: "Approvers",
  acl_id: "Guardrail ID",
  pattern: "Pattern",
  chatops_channel: "Alert Channel",
  provider: "Provider",
  status: "Status",
  title: "Title",
  name: "Name",
};

export interface FormattedFieldChip {
  key: string;
  label: string;
  value: string;
}

/**
 * Convert raw Concierge action arguments or outcome objects into clean labeled UI rows.
 */
export function formatConciergeFields(
  record: Record<string, unknown> | undefined | null
): FormattedFieldChip[] {
  if (!record) return [];
  const entries: FormattedFieldChip[] = [];
  for (const [key, raw] of Object.entries(record)) {
    if (raw === undefined || raw === null || raw === "") continue;
    const label =
      FIELD_LABELS[key] ??
      key
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
    let value: string;
    if (Array.isArray(raw)) {
      value = raw.length > 0 ? raw.map(String).join(", ") : "None";
    } else if (typeof raw === "boolean") {
      value = raw ? "Yes" : "No";
    } else {
      value = String(raw);
    }
    entries.push({ key, label, value });
  }
  return entries;
}

const TOOL_LABELS: Record<string, string> = {
  list_assets: "Systems Checked",
  list_tickets: "Work Orders Checked",
  list_workflows_and_requests: "Workflows & Approvals",
  list_active_sessions: "Live Sessions",
  search_audits: "Audit Trail",
  llm_planner: "AI Planner",
};

/**
 * Convert an internal Concierge tool identifier into a human-readable badge label.
 */
export function formatConciergeToolLabel(toolName: unknown): string {
  const raw = String(toolName ?? "tool");
  return (
    TOOL_LABELS[raw] ??
    raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

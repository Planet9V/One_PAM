"use client";

import React, { useMemo, useState } from "react";
import { Download, Inbox, RefreshCw } from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useSolutionLeadsQuery,
  useUpdateSolutionLeadStatusMutation,
} from "@/hooks/useAirlockQueries";
import type { SolutionLeadStatus } from "@/lib/api";

const STATUS_OPTIONS: SolutionLeadStatus[] = [
  "new",
  "contacted",
  "pilot_scheduled",
  "qualified",
  "archived",
];

function badgeVariantForStatus(status: SolutionLeadStatus) {
  if (status === "qualified" || status === "pilot_scheduled") return "success" as const;
  if (status === "contacted") return "info" as const;
  if (status === "archived") return "default" as const;
  return "accent" as const;
}

export function AdminLeadsPanel() {
  const leadsQuery = useSolutionLeadsQuery();
  const updateStatus = useUpdateSolutionLeadStatusMutation();
  const [verticalFilter, setVerticalFilter] = useState<string>("all");
  const [errorMsg, setErrorMsg] = useState("");

  const leads = useMemo(() => {
    const items = leadsQuery.data ?? [];
    if (verticalFilter === "all") return items;
    return items.filter((l) => l.slug === verticalFilter);
  }, [leadsQuery.data, verticalFilter]);

  function handleExportCsv() {
    const rows = [
      ["id", "vertical", "brand", "organization", "contact_name", "email", "site_count", "status", "created_at"],
      ...leads.map((l) => [
        l.id,
        l.slug,
        l.brand_name,
        l.organization,
        l.contact_name,
        l.email,
        String(l.site_count),
        l.status,
        l.created_at,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "airlock-pilot-leads.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleStatusChange(leadId: string, status: SolutionLeadStatus) {
    setErrorMsg("");
    try {
      await updateStatus.mutateAsync({ leadId, status });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Inbox className="size-4 text-dutchOrange" />
            Pilot &amp; Demo Lead Inbox ({leads.length})
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["all", "All Verticals"],
                ["electric-coop", "Airlock Grid"],
                ["critical-manufacturing", "Airlock Factory"],
                ["water-utility", "Airlock Water"],
              ] as const
            ).map(([val, label]) => (
              <Button
                key={val}
                type="button"
                size="sm"
                variant={verticalFilter === val ? "default" : "outline"}
                onClick={() => setVerticalFilter(val)}
              >
                {label}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={leads.length === 0}
              onClick={handleExportCsv}
            >
              <Download className="size-3.5" data-icon="inline-start" />
              Export CSV
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void leadsQuery.refetch()}
            >
              <RefreshCw className="size-3.5" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {errorMsg && (
            <Alert variant="destructive">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          )}
          <DataState
            isLoading={leadsQuery.isLoading}
            error={leadsQuery.error}
            isEmpty={leads.length === 0}
            emptyLabel="No pilot requests received yet from Grid, Factory, or Water sites."
            onRetry={() => void leadsQuery.refetch()}
          >
            <div className="grid gap-3">
              {leads.map((lead) => (
                <div
                  key={lead.id}
                  className="flex flex-col gap-2 rounded border border-hairline bg-subtle p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-primary">
                        {lead.organization}
                      </span>
                      <Badge variant="info">{lead.brand_name}</Badge>
                      <Badge variant={badgeVariantForStatus(lead.status)}>{lead.status}</Badge>
                    </div>
                    <span className="font-mono text-[11px] text-muted">{lead.created_at}</span>
                  </div>
                  <p className="text-secondary">
                    {lead.contact_name} ({lead.role_title}) ·{" "}
                    <a href={`mailto:${lead.email}`} className="underline">
                      {lead.email}
                    </a>{" "}
                    · {lead.site_count} sites
                  </p>
                  {lead.notes && <p className="text-muted">Notes: {lead.notes}</p>}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {STATUS_OPTIONS.map((st) => (
                      <Button
                        key={st}
                        type="button"
                        size="sm"
                        variant={lead.status === st ? "default" : "outline"}
                        disabled={updateStatus.isPending}
                        onClick={() => void handleStatusChange(lead.id, st)}
                      >
                        {st}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </DataState>
        </CardContent>
      </Card>
    </div>
  );
}

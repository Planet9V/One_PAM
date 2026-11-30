"use client";

import React, { useEffect, useState } from "react";
import { Shield, Terminal, Wifi, Clipboard, FolderLock, KeyRound, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/context/LanguageContext";
import { fetchAllPolicies, PolicyBundlesResponse, upsertCommandAcl } from "@/lib/api";

export function PolicyAclsPanel() {
  const { t } = useLanguage();
  const [policies, setPolicies] = useState<PolicyBundlesResponse | null>(null);
  const [cmdName, setCmdName] = useState("");
  const [cmdPattern, setCmdPattern] = useState("");
  const [cmdZone, setCmdZone] = useState("ot-scada");
  const [cmdDecision, setCmdDecision] = useState<"deny" | "require_approval" | "allow">("deny");
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const loadPolicies = async () => {
    try {
      const data = await fetchAllPolicies();
      setPolicies(data);
    } catch {
      setStatusMsg("Authenticate to inspect or manage ACL policy engines.");
    }
  };

  useEffect(() => {
    void loadPolicies();
  }, []);

  const handleCreateCommandAcl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmdName.trim() || !cmdPattern.trim()) return;
    setSaving(true);
    setStatusMsg("");
    try {
      await upsertCommandAcl({
        id: `cmd-${Date.now()}`,
        name: cmdName.trim(),
        zone: cmdZone.trim() || "*",
        pattern: cmdPattern.trim(),
        decision: cmdDecision,
        priority: 10,
        enabled: true,
      });
      setCmdName("");
      setCmdPattern("");
      setStatusMsg("CommandFilterACL saved and applied to KoKo + Terminal WS.");
      await loadPolicies();
    } catch {
      setStatusMsg("Failed to save CommandFilterACL (requires assets:write permission).");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>{t("policiesTitle")}</CardTitle>
              <CardDescription>{t("policiesSubtitle")}</CardDescription>
            </div>
            <Badge variant="accent">6 ACL Engines Active</Badge>
          </div>
        </CardHeader>
        <CardContent className="gap-4">
          <form
            onSubmit={handleCreateCommandAcl}
            className="grid gap-3 rounded-lg border border-hairline bg-canvas p-4 md:grid-cols-5"
          >
            <Input
              placeholder="Rule Name (e.g. Block Reboot)"
              value={cmdName}
              onChange={(e) => setCmdName(e.target.value)}
            />
            <Input
              placeholder="Regex (e.g. \\breboot\\b)"
              value={cmdPattern}
              onChange={(e) => setCmdPattern(e.target.value)}
            />
            <Input
              placeholder="Zone (ot-scada or *)"
              value={cmdZone}
              onChange={(e) => setCmdZone(e.target.value)}
            />
            <div className="flex items-center gap-1.5">
              {(["deny", "require_approval", "allow"] as const).map((choice) => (
                <Button
                  key={choice}
                  type="button"
                  size="sm"
                  variant={cmdDecision === choice ? "default" : "outline"}
                  onClick={() => setCmdDecision(choice)}
                >
                  {choice}
                </Button>
              ))}
            </div>
            <Button type="submit" disabled={saving || !cmdName.trim() || !cmdPattern.trim()}>
              <Plus className="size-4" data-icon="inline-start" />
              Add Command ACL
            </Button>
          </form>

          {statusMsg && <p className="text-xs text-muted">{statusMsg}</p>}
        </CardContent>
      </Card>

      {policies && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <KeyRound className="size-4 text-dutchOrange" />
                AssetPermission ({policies.asset_permissions.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              {policies.asset_permissions.map((r) => (
                <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <span>{r.subject}</span>
                    <Badge variant="success">{r.ltree_prefix}</Badge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-muted">{r.actions.join(", ")}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Wifi className="size-4 text-dutchOrange" />
                LoginACL ({policies.login_acls.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              {policies.login_acls.map((r) => (
                <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <span>{r.name}</span>
                    <Badge variant="info">{r.utc_hour_start}:00-{r.utc_hour_end}:59 UTC</Badge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-muted">
                    allow={r.allow_cidrs.join(",")}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Shield className="size-4 text-dutchOrange" />
                AssetAccessACL ({policies.access_acls.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              {policies.access_acls.map((r) => (
                <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <span>{r.name}</span>
                    <Badge variant="warning">{r.zone}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    MFA={String(r.require_step_up_mfa)} · Dual={String(r.require_dual_approval)} ·
                    Rotate={String(r.auto_rotate_after_close)}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Terminal className="size-4 text-dutchOrange" />
                CommandFilterACL ({policies.command_acls.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              {policies.command_acls.map((r) => (
                <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <span>{r.name}</span>
                    <Badge variant={r.decision === "deny" ? "danger" : "warning"}>
                      {r.decision}
                    </Badge>
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-muted">
                    /{r.pattern}/ ({r.zone})
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Clipboard className="size-4 text-dutchOrange" />
                ClipboardACL ({policies.clipboard_acls.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              {policies.clipboard_acls.map((r) => (
                <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <span>{r.name}</span>
                    <Badge variant="default">{r.zone}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    copy={String(r.allow_copy)} · paste={String(r.allow_paste)} · max={r.max_chars}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <FolderLock className="size-4 text-dutchOrange" />
                FileTransferACL ({policies.file_acls.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="gap-2">
              {policies.file_acls.map((r) => (
                <div key={r.id} className="rounded border border-hairline bg-canvas p-2 text-xs">
                  <div className="flex items-center justify-between font-medium">
                    <span>{r.name}</span>
                    <Badge variant="default">{r.zone}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    upload={String(r.allow_upload)} · download={String(r.allow_download)} ·{" "}
                    {r.max_file_mb} MB
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useState } from "react";
import { Check, Copy, Send, Sparkles } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { useCopilotMutation } from "@/hooks/useAirlockQueries";
import { isApproverOrAdmin } from "@/lib/navigation";

const OPERATOR_PROMPTS = [
  { label: "Check PLC Telemetry", question: "SCADA PLC telemetry heartbeat", zone: "ot-scada" },
  { label: "Substation Approval Steps", question: "How do I request 4-eyes substation approval?", zone: "ot-scada" },
  { label: "Blocked Command Help", question: "Why was my Modbus write command blocked?", zone: "ot-scada" },
];

const ADMIN_PROMPTS = [
  { label: "Ticket Workflow Setup", question: "How to require a work order ticket for 4-eyes approval", zone: "ot-scada" },
  { label: "Database Lock Check", question: "Database locks blocking maintenance queries", zone: "eu-prod" },
  { label: "Audit Trail Verification", question: "Verify audit log integrity before compliance export", zone: "eu-prod" },
];

export function AiAssistantDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { principal } = useAuth();
  const copilotMutation = useCopilotMutation();
  const [question, setQuestion] = useState("");
  const [zone, setZone] = useState("ot-scada");
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const isApprover = isApproverOrAdmin(principal);
  const prompts = isApprover ? ADMIN_PROMPTS : OPERATOR_PROMPTS;

  const submitQuestion = (q?: string, z?: string) => {
    const targetQ = (q ?? question).trim();
    const targetZ = z ?? zone;
    if (!targetQ) return;
    if (q !== undefined) setQuestion(q);
    if (z !== undefined) setZone(z);
    copilotMutation.mutate({ question: targetQ, zone: targetZ });
  };

  const handleCopy = (cmd: string) => {
    void navigator.clipboard?.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 1500);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-dutchOrange" />
            Airlock Assistant
          </DialogTitle>
          <DialogDescription>
            Ask plain-English questions about connecting, requesting ticketed access, or diagnosing
            OT safety blocks. Never exposes passwords or private keys.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5">
            {prompts.map((item) => (
              <Button
                key={item.label}
                type="button"
                size="sm"
                variant="outline"
                className="cursor-pointer text-xs"
                onClick={() => submitQuestion(item.question, item.zone)}
              >
                {item.label}
              </Button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitQuestion();
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about approvals, OT safety rules, or troubleshooting..."
              aria-label="Ask Airlock Assistant"
            />
            <Button
              type="submit"
              size="sm"
              disabled={copilotMutation.isPending || !question.trim()}
              className="cursor-pointer"
            >
              <Send className="size-3.5" data-icon="inline-start" />
              {copilotMutation.isPending ? "Thinking..." : "Ask"}
            </Button>
          </form>

          {copilotMutation.error && (
            <Alert variant="destructive">
              <AlertDescription>
                {copilotMutation.error instanceof Error
                  ? copilotMutation.error.message
                  : "Assistant could not answer right now."}
              </AlertDescription>
            </Alert>
          )}

          {copilotMutation.data ? (
            <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-primary">
                  {copilotMutation.data.runbook_title}
                </span>
                <Badge variant="info">{copilotMutation.data.zone}</Badge>
              </div>
              <p className="leading-relaxed text-secondary">{copilotMutation.data.guidance}</p>
              {copilotMutation.data.diagnostic_commands.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium text-muted">
                    Suggested Safe Checks
                  </span>
                  {copilotMutation.data.diagnostic_commands.map((cmd) => (
                    <div
                      key={cmd}
                      className="flex items-center justify-between gap-2 rounded border border-hairline bg-surface px-2.5 py-1.5"
                    >
                      <code className="truncate font-mono text-[11px] text-primary">{cmd}</code>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 shrink-0 cursor-pointer px-2 text-[10px]"
                        onClick={() => handleCopy(cmd)}
                      >
                        {copiedCmd === cmd ? (
                          <Check className="size-3 text-success" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-hairline bg-subtle/50 p-4 text-xs text-muted">
              Pick a quick topic above or type any operational question to get approved guidance.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

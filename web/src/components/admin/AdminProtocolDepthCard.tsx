"use client";

import React, { useEffect, useState } from "react";
import { Database, FileScan, Plus, Save, Trash2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  useCreateDbWireSessionMutation,
  useDbWireSessionsQuery,
  useSftpAvConfigQuery,
  useStopDbWireSessionMutation,
  useTestSftpAvScanMutation,
  useUpdateSftpAvConfigMutation,
} from "@/hooks/useAirlockQueries";
import type { SftpAvVerdictItem } from "@/lib/api";

export function AdminProtocolDepthCard() {
  const avQuery = useSftpAvConfigQuery();
  const updateAv = useUpdateSftpAvConfigMutation();
  const testAv = useTestSftpAvScanMutation();
  const dbSessionsQuery = useDbWireSessionsQuery();
  const startDbSession = useCreateDbWireSessionMutation();
  const stopDbSession = useStopDbWireSessionMutation();

  const [engine, setEngine] = useState<"builtin" | "clamav" | "icap">("builtin");
  const [avHost, setAvHost] = useState("127.0.0.1");
  const [avPort, setAvPort] = useState("3310");
  const [scanFilename, setScanFilename] = useState("relay_settings.cid");
  const [scanText, setScanText] = useState("<SCL>clean-substation-config</SCL>");
  const [scanVerdict, setScanVerdict] = useState<SftpAvVerdictItem | null>(null);

  const [dbEngine, setDbEngine] = useState<"postgres" | "mssql">("postgres");
  const [dbTargetHost, setDbTargetHost] = useState("127.0.0.1");
  const [dbTargetPort, setDbTargetPort] = useState("5432");
  const [dbZone, setDbZone] = useState("ot-scada");
  const [notice, setNotice] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!avQuery.data) return;
    setEngine(avQuery.data.engine);
    setAvHost(avQuery.data.endpoint_host);
    setAvPort(String(avQuery.data.endpoint_port));
  }, [avQuery.data]);

  async function handleSaveAv(e: React.FormEvent) {
    e.preventDefault();
    setNotice("");
    setErrorMsg("");
    try {
      await updateAv.mutateAsync({
        enabled: true,
        engine,
        endpoint_host: avHost.trim() || "127.0.0.1",
        endpoint_port: Number(avPort) || 3310,
        icap_service: avQuery.data?.icap_service || "avscan",
        fail_closed: true,
        block_executables_in_ot: true,
        timeout_seconds: avQuery.data?.timeout_seconds || 5.0,
      });
      setNotice(`Saved SFTP AV/CDR scanner engine: ${engine}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleTestScan() {
    setNotice("");
    setErrorMsg("");
    try {
      const verdict = await testAv.mutateAsync({
        filename: scanFilename.trim() || "artifact.cid",
        text: scanText,
      });
      setScanVerdict(verdict);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleStartDbProxy(e: React.FormEvent) {
    e.preventDefault();
    setNotice("");
    setErrorMsg("");
    try {
      const session = await startDbSession.mutateAsync({
        engine: dbEngine,
        target_host: dbTargetHost.trim() || "127.0.0.1",
        target_port: Number(dbTargetPort) || (dbEngine === "postgres" ? 5432 : 1433),
        zone: dbZone.trim() || "ot-scada",
        read_only: true,
      });
      setNotice(
        `Started ${session.engine} wire-protocol proxy on ${session.listen_host}:${session.listen_port}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  const dbSessions = dbSessionsQuery.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      {errorMsg && (
        <Alert variant="destructive">
          <AlertDescription>{errorMsg}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <FileScan className="size-4 text-dutchOrange" />
            SFTP AV / CDR Scanning Hook (Built-in / ClamAV / ICAP)
          </CardTitle>
          <Badge variant="success">Fail-Closed Quarantine</Badge>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-xs">
          <form onSubmit={(e) => void handleSaveAv(e)} className="grid gap-3 md:grid-cols-4">
            <Field>
              <FieldLabel>Scanner Engine</FieldLabel>
              <Select
                value={engine}
                onValueChange={(v) => setEngine(v as "builtin" | "clamav" | "icap")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="builtin">Built-in EICAR &amp; Binary CDR</SelectItem>
                  <SelectItem value="clamav">ClamAV clamd INSTREAM</SelectItem>
                  <SelectItem value="icap">ICAP RFC 3507 RESPMOD</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Scanner Host</FieldLabel>
              <Input value={avHost} onChange={(e) => setAvHost(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Scanner Port</FieldLabel>
              <Input value={avPort} onChange={(e) => setAvPort(e.target.value)} />
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={updateAv.isPending} className="w-full">
                <Save className="size-3.5" data-icon="inline-start" />
                Save Hook
              </Button>
            </div>
          </form>

          <div className="grid gap-3 rounded border border-hairline bg-subtle p-3 md:grid-cols-3">
            <Field>
              <FieldLabel>Test Artifact Filename</FieldLabel>
              <Input value={scanFilename} onChange={(e) => setScanFilename(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Test Payload Text</FieldLabel>
              <Input value={scanText} onChange={(e) => setScanText(e.target.value)} />
            </Field>
            <div className="flex items-end">
              <Button
                type="button"
                variant="outline"
                disabled={testAv.isPending}
                onClick={() => void handleTestScan()}
                className="w-full"
              >
                <FileScan className="size-3.5" data-icon="inline-start" />
                Run Test Scan
              </Button>
            </div>
          </div>

          {scanVerdict && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-hairline bg-subtle px-3 py-2">
              <span className="font-mono text-primary">
                {scanVerdict.filename}: {scanVerdict.detail}
              </span>
              <Badge variant={scanVerdict.clean ? "success" : "danger"}>
                {scanVerdict.verdict}
              </Badge>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Database className="size-4 text-dutchOrange" />
            Native PostgreSQL / MSSQL Wire-Protocol Proxy ({dbSessions.length})
          </CardTitle>
          <Badge variant="info">psql · DBeaver · SSMS</Badge>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-xs">
          <form onSubmit={(e) => void handleStartDbProxy(e)} className="grid gap-3 md:grid-cols-5">
            <Field>
              <FieldLabel>Wire Engine</FieldLabel>
              <Select
                value={dbEngine}
                onValueChange={(v) => setDbEngine(v as "postgres" | "mssql")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="postgres">PostgreSQL v3 Wire</SelectItem>
                  <SelectItem value="mssql">MSSQL TDS Wire</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel>Target DB Host</FieldLabel>
              <Input value={dbTargetHost} onChange={(e) => setDbTargetHost(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Target Port</FieldLabel>
              <Input value={dbTargetPort} onChange={(e) => setDbTargetPort(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Security Zone</FieldLabel>
              <Input value={dbZone} onChange={(e) => setDbZone(e.target.value)} />
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={startDbSession.isPending} className="w-full">
                <Plus className="size-3.5" data-icon="inline-start" />
                Start Listener
              </Button>
            </div>
          </form>

          {dbSessions.length > 0 && (
            <div className="grid gap-2 md:grid-cols-2">
              {dbSessions.map((sess) => (
                <div
                  key={sess.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-hairline bg-subtle p-2.5"
                >
                  <div className="font-mono">
                    <span className="font-semibold text-primary">
                      {sess.engine}://{sess.listen_host}:{sess.listen_port}
                    </span>{" "}
                    <span className="text-muted">
                      -&gt; {sess.target_host}:{sess.target_port} (allow={sess.queries_allowed},
                      block={sess.queries_blocked})
                    </span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={stopDbSession.isPending}
                    onClick={() => void stopDbSession.mutateAsync(sess.id)}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

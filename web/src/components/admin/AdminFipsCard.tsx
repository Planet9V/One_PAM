"use client";

import React, { useState } from "react";
import { KeyRound, Play, ShieldCheck } from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useFipsStatusQuery,
  useKMSRoundtripMutation,
  useKMSStatusQuery,
  useRunFipsSelfTestMutation,
} from "@/hooks/useAirlockQueries";
import type { FipsSelfTestResponse, KmsRoundtripResponse } from "@/lib/api";

export function AdminFipsCard() {
  const fipsQuery = useFipsStatusQuery();
  const kmsQuery = useKMSStatusQuery();
  const selfTest = useRunFipsSelfTestMutation();
  const kmsRoundtrip = useKMSRoundtripMutation();
  const [katResult, setKatResult] = useState<FipsSelfTestResponse | null>(null);
  const [kmsResult, setKmsResult] = useState<KmsRoundtripResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  async function handleRunKat() {
    setErrorMsg("");
    try {
      const res = await selfTest.mutateAsync();
      setKatResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleRunKmsTest() {
    setErrorMsg("");
    try {
      const res = await kmsRoundtrip.mutateAsync();
      setKmsResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }

  const status = fipsQuery.data;
  const kms = kmsQuery.data;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <ShieldCheck className="size-4 text-dutchOrange" />
          FIPS 140-3 Cryptographic Profile &amp; Known-Answer Self-Tests
        </CardTitle>
        <div className="flex items-center gap-2">
          <Badge variant={status?.fips_mode_enabled ? "success" : "default"}>
            {status?.fips_mode_enabled ? "FIPS 140-3 Active" : "Standard Profile"}
          </Badge>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={selfTest.isPending}
            onClick={() => void handleRunKat()}
          >
            <Play className="size-3.5" data-icon="inline-start" />
            {selfTest.isPending ? "Testing..." : "Run FIPS KAT Self-Test"}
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
          isLoading={fipsQuery.isLoading}
          error={fipsQuery.error}
          isEmpty={!status}
          emptyLabel="FIPS cryptographic status unavailable."
          onRetry={() => fipsQuery.refetch()}
        >
          {status && (
            <div className="grid gap-3 md:grid-cols-3 text-xs">
              <div className="rounded border border-hairline bg-subtle p-3">
                <span className="text-muted">Password KDF</span>
                <p className="mt-1 font-mono font-semibold text-primary">{status.password_kdf}</p>
              </div>
              <div className="rounded border border-hairline bg-subtle p-3">
                <span className="text-muted">OpenSSL Provider</span>
                <p className="mt-1 truncate font-mono text-[11px] text-primary">
                  {status.openssl_version}
                </p>
              </div>
              <div className="rounded border border-hairline bg-subtle p-3">
                <span className="text-muted">Minimum TLS &amp; Approved Suite</span>
                <p className="mt-1 font-mono text-[11px] text-primary">
                  {status.minimum_tls_version} · {status.approved_algorithms.slice(0, 4).join(", ")}
                </p>
              </div>
            </div>
          )}
        </DataState>

        {katResult && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-hairline bg-subtle px-3 py-2 text-xs">
            <span className="font-semibold text-primary">
              KAT Vector Suite: {katResult.passed ? "ALL PASSED" : "FAILED"}
            </span>
            <div className="flex flex-wrap gap-1">
              {katResult.tests.map((t) => (
                <Badge key={t.primitive} variant={t.passed ? "success" : "danger"}>
                  {t.primitive}
                </Badge>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 rounded border border-hairline bg-subtle p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-primary">
              <KeyRound className="size-3.5 text-dutchOrange" />
              External KMS / HSM Auto-Unseal ({kms?.provider ?? "local"})
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={kms?.auto_unseal_ready ? "success" : "default"}>
                {kms?.auto_unseal_ready ? "Ready" : "Pending Config"}
              </Badge>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={kmsRoundtrip.isPending}
                onClick={() => void handleRunKmsTest()}
              >
                <Play className="size-3.5" data-icon="inline-start" />
                {kmsRoundtrip.isPending ? "Wrapping..." : "Test KMS Wrap/Unwrap"}
              </Button>
            </div>
          </div>
          {kms && (
            <p className="text-muted">
              Key: <span className="font-mono text-primary">{kms.key_id}</span> — {kms.detail}
            </p>
          )}
          {kmsResult && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
              <span className="font-mono text-primary">
                {kmsResult.detail} ({kmsResult.latency_ms}ms)
              </span>
              <Badge variant={kmsResult.passed ? "success" : "danger"}>
                {kmsResult.passed ? "ROUNDTRIP OK" : "FAILED"}
              </Badge>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

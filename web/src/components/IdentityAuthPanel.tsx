"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, KeyRound, QrCode, Shield } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  useAuthProvidersQuery,
  useEnrollTotpMutation,
  useVerifyTotpMutation,
} from "@/hooks/useAirlockQueries";

export function IdentityAuthPanel() {
  const providersQuery = useAuthProvidersQuery();
  const enrollTotp = useEnrollTotpMutation();
  const verifyTotp = useVerifyTotpMutation();

  const [username, setUsername] = useState("admin");
  const [totpCode, setTotpCode] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  const enrollment = enrollTotp.data;

  useEffect(() => {
    if (!enrollment?.otpauth_uri) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(enrollment.otpauth_uri, {
      width: 164,
      margin: 1,
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error("[onepam-web] QR render failed:", err));
  }, [enrollment?.otpauth_uri]);

  return (
    <AirlockPanel
      icon={<QrCode className="size-4 text-dutchOrange" />}
      title="Enterprise Identity & Built-In 6-Digit Phone Authenticator"
      description="Enroll Google/Microsoft Authenticator via RFC 6238 QR codes + manage LDAP/AD, RADIUS Challenge, OIDC PKCE, SAML 2.0, and Passkeys."
      badges={<Badge variant="info">RFC 6238 TOTP · FIDO2 · IdP Matrix</Badge>}
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-4 lg:col-span-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <KeyRound className="size-3.5 text-dutchOrange" />
            Built-In 6-Digit Phone Authenticator (TOTP QR)
          </div>

          <div className="flex items-end gap-2">
            <Field className="flex-1">
              <FieldLabel>Operator Account</FieldLabel>
              <Input value={username} onChange={(e) => setUsername(e.target.value)} />
            </Field>
            <Button
              type="button"
              size="sm"
              disabled={enrollTotp.isPending}
              onClick={() => enrollTotp.mutate(username)}
            >
              Generate QR
            </Button>
          </div>

          {enrollment && (
            <div className="flex flex-col gap-3 rounded-md border border-hairline bg-surface p-3">
              <div className="flex flex-wrap items-center gap-4">
                {qrDataUrl && (
                  <div className="overflow-hidden rounded border border-hairline bg-white p-1.5">
                    <img
                      src={qrDataUrl}
                      alt="TOTP QR Code"
                      width={164}
                      height={164}
                      className="block"
                    />
                  </div>
                )}
                <div className="flex flex-1 flex-col gap-1 text-xs">
                  <span className="font-semibold text-primary">
                    Scan with Google / Microsoft Authenticator
                  </span>
                  <span className="font-mono text-[11px] text-muted">
                    secret={enrollment.secret_masked}
                  </span>
                  <span className="text-[11px] text-secondary">
                    Backup codes ({enrollment.recovery_codes.length}):{" "}
                    {enrollment.recovery_codes.slice(0, 3).join(", ")}...
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Input
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="Enter 6-digit phone code..."
                  maxLength={6}
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={verifyTotp.isPending || totpCode.trim().length !== 6}
                  onClick={() => verifyTotp.mutate({ username, code: totpCode.trim() })}
                >
                  Verify 6-Digit
                </Button>
              </div>

              {verifyTotp.data?.verified && (
                <Alert variant="info">
                  <AlertDescription className="flex items-center gap-1.5">
                    <CheckCircle2 className="size-3.5 text-success" />
                    6-digit Phone Authenticator active for {verifyTotp.data.username}.
                  </AlertDescription>
                </Alert>
              )}
              {verifyTotp.error && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {verifyTotp.error instanceof Error ? verifyTotp.error.message : "Invalid code"}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 lg:col-span-7">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary">
            <Shield className="size-3.5 text-dutchOrange" />
            Configured Enterprise Identity Providers (Strict TLS · Zero Paywalls)
          </div>
          <DataState
            isLoading={providersQuery.isLoading}
            error={providersQuery.error}
            onRetry={() => providersQuery.refetch()}
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              {(providersQuery.data ?? []).map((prov) => (
                <div
                  key={prov.id}
                  className="flex flex-col gap-1.5 rounded-md border border-hairline bg-subtle p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-primary">{prov.name}</span>
                    <Badge variant="accent">{prov.kind.toUpperCase()}</Badge>
                  </div>
                  <p className="truncate font-mono text-[10px] text-muted">{prov.endpoint}</p>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant={prov.verify_ssl ? "success" : "danger"}>
                      {prov.verify_ssl ? "TLS Verified" : "TLS Disabled"}
                    </Badge>
                    {prov.mfa_challenge_enabled && (
                      <Badge variant="warning">RADIUS Challenge</Badge>
                    )}
                    {prov.failover_endpoint && <Badge variant="default">Failover DC</Badge>}
                  </div>
                </div>
              ))}
            </div>
          </DataState>
        </div>
      </div>
    </AirlockPanel>
  );
}

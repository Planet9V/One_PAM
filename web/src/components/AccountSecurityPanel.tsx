"use client";

import React, { useEffect, useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import QRCode from "qrcode";
import { CheckCircle2, Fingerprint, KeyRound, LockKeyhole, QrCode, Trash2 } from "lucide-react";
import { AirlockPanel } from "@/components/shared/AirlockPanel";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import {
  useChangeMyPasswordMutation,
  useDeletePasskeyMutation,
  useEnrollTotpMutation,
  usePasskeysQuery,
  useVerifyTotpMutation,
} from "@/hooks/useAirlockQueries";
import { issuePasskeyChallenge, registerPasskeyCredential } from "@/lib/api";

export function AccountSecurityPanel() {
  const { principal, refreshPrincipal } = useAuth();
  const activeUsername = principal?.username || "admin";

  const changePassword = useChangeMyPasswordMutation();
  const enrollTotp = useEnrollTotpMutation();
  const verifyTotp = useVerifyTotpMutation();
  const passkeysQuery = usePasskeysQuery(activeUsername, Boolean(activeUsername));
  const deletePasskey = useDeletePasskeyMutation(activeUsername);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwNotice, setPwNotice] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  const [totpCode, setTotpCode] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");

  const [deviceLabel, setDeviceLabel] = useState("Hardware / Platform Passkey");
  const [passkeyRegistering, setPasskeyRegistering] = useState(false);
  const [passkeyNotice, setPasskeyNotice] = useState<string | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  const enrollment = enrollTotp.data;
  const passkeys = passkeysQuery.data ?? [];

  useEffect(() => {
    if (!enrollment?.otpauth_uri) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(enrollment.otpauth_uri, { width: 164, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error("[onepam-web] Account QR render failed:", err));
  }, [enrollment?.otpauth_uri]);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwNotice(null);
    setPwError(null);
    if (!currentPassword || !newPassword) {
      setPwError("Current and new password are required.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New passwords do not match.");
      return;
    }
    try {
      await changePassword.mutateAsync({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwNotice("Password updated securely with Argon2id history enforcement.");
      await refreshPrincipal();
    } catch (err) {
      setPwError(err instanceof Error ? err.message : "Failed to update password.");
    }
  };

  const handleRegisterPasskey = async () => {
    setPasskeyNotice(null);
    setPasskeyError(null);
    setPasskeyRegistering(true);
    try {
      const challenge = await issuePasskeyChallenge(activeUsername);
      const attestation = await startRegistration({
        optionsJSON: {
          challenge: challenge.challenge_b64url,
          rp: { id: challenge.rp_id, name: challenge.rp_name },
          user: {
            id: btoa(activeUsername),
            name: activeUsername,
            displayName: activeUsername,
          },
          pubKeyCredParams: [{ alg: -7, type: "public-key" }],
          authenticatorSelection: { userVerification: "preferred" },
        },
      });
      await registerPasskeyCredential({
        username: activeUsername,
        credential_id: attestation.id,
        client_data_json_b64: attestation.response.clientDataJSON,
        public_key_pem: "webauthn-es256-registered",
        device_label: deviceLabel.trim() || "Hardware / Platform Passkey",
        cose_key_b64: attestation.response.publicKey ?? "",
      });
      await passkeysQuery.refetch();
      setPasskeyNotice(`Registered FIDO2 Passkey (${deviceLabel.trim() || "Passkey"}).`);
    } catch (err) {
      setPasskeyError(err instanceof Error ? err.message : "Passkey registration failed.");
    } finally {
      setPasskeyRegistering(false);
    }
  };

  const handleDeletePasskey = async (credId: string) => {
    setPasskeyNotice(null);
    setPasskeyError(null);
    try {
      await deletePasskey.mutateAsync(credId);
      setPasskeyNotice(`Removed Passkey ${credId.slice(0, 16)}...`);
    } catch (err) {
      setPasskeyError(err instanceof Error ? err.message : "Failed to remove Passkey.");
    }
  };

  return (
    <AirlockPanel
      icon={<KeyRound className="size-4 text-dutchOrange" />}
      title="My Account Security (Password, 6-Digit TOTP & FIDO2 Passkeys)"
      description="Manage your own Argon2id password, RFC 6238 mobile authenticator, and hardware/platform WebAuthn Passkeys."
      badges={
        <Badge variant="accent">
          {activeUsername} ({principal?.role || "Operator"})
        </Badge>
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <LockKeyhole className="size-4 text-dutchOrange" />
              Rotate My Password
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            {principal?.password_change_required && (
              <Alert variant="destructive">
                <AlertDescription>
                  This account still uses its default password. Set a new password now; the
                  default is published in the README.
                </AlertDescription>
              </Alert>
            )}
            <form onSubmit={handlePasswordChange} className="flex flex-col gap-3">
              <Field>
                <FieldLabel>Current Password</FieldLabel>
                <Input
                  id="account-current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>New Password</FieldLabel>
                <Input
                  id="account-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Confirm New Password</FieldLabel>
                <Input
                  id="account-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </Field>
              <div>
                <Button type="submit" size="sm" disabled={changePassword.isPending}>
                  Update Password
                </Button>
              </div>
            </form>
            {pwError && (
              <Alert variant="destructive">
                <AlertDescription>{pwError}</AlertDescription>
              </Alert>
            )}
            {pwNotice && (
              <Alert variant="info">
                <AlertDescription>{pwNotice}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <QrCode className="size-4 text-dutchOrange" />
              6-Digit Phone Authenticator (RFC 6238 TOTP)
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted">Account: {activeUsername}</span>
              <Button
                type="button"
                size="sm"
                disabled={enrollTotp.isPending}
                onClick={() => enrollTotp.mutate(activeUsername)}
              >
                Generate / Re-Enroll TOTP QR
              </Button>
            </div>
            {enrollTotp.error && (
              <Alert variant="destructive">
                <AlertDescription>
                  {enrollTotp.error instanceof Error
                    ? enrollTotp.error.message
                    : "Failed to enroll TOTP"}
                </AlertDescription>
              </Alert>
            )}
            {enrollment && (
              <div className="flex flex-col gap-3 rounded-md border border-hairline bg-subtle p-3">
                <div className="flex flex-wrap items-center gap-3">
                  {qrDataUrl && (
                    <div className="overflow-hidden rounded border border-hairline bg-white p-1">
                      <img src={qrDataUrl} alt="Account TOTP QR" width={140} height={140} />
                    </div>
                  )}
                  <div className="flex flex-1 flex-col gap-1 text-xs">
                    <span className="font-mono text-[11px] text-muted">
                      secret={enrollment.secret_masked}
                    </span>
                    <span className="text-[11px] text-secondary">
                      Recovery codes: {enrollment.recovery_codes.join(", ")}
                    </span>
                  </div>
                </div>
              </div>
            )}
            <div className="flex flex-col gap-3">
              <span className="text-[11px] text-muted">
                Scanned the QR in the setup wizard or above? Enter a code from the app to turn it
                on.
              </span>
                <div className="flex items-center gap-2">
                  <Input
                    value={totpCode}
                    maxLength={6}
                    placeholder="6-digit code..."
                    onChange={(e) => setTotpCode(e.target.value)}
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={verifyTotp.isPending || totpCode.trim().length !== 6}
                    onClick={() =>
                      verifyTotp.mutate({ username: activeUsername, code: totpCode.trim() })
                    }
                  >
                    Activate TOTP
                  </Button>
                </div>
                {verifyTotp.data?.verified && (
                  <Alert variant="info">
                    <AlertDescription className="flex items-center gap-1.5">
                      <CheckCircle2 className="size-3.5 text-success" />
                      6-Digit Phone Authenticator verified for {verifyTotp.data.username}.
                    </AlertDescription>
                  </Alert>
                )}
                {verifyTotp.error && (
                  <Alert variant="destructive">
                    <AlertDescription>
                      {verifyTotp.error instanceof Error
                        ? verifyTotp.error.message
                        : "Invalid TOTP code"}
                    </AlertDescription>
                  </Alert>
                )}
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Fingerprint className="size-4 text-dutchOrange" />
              FIDO2 / WebAuthn Passkeys ({passkeys.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="gap-4">
            <div className="flex flex-wrap items-end gap-2">
              <Field className="flex-1">
                <FieldLabel>Device Label</FieldLabel>
                <Input
                  value={deviceLabel}
                  onChange={(e) => setDeviceLabel(e.target.value)}
                  placeholder="YubiKey 5C NFC / Touch ID"
                />
              </Field>
              <Button
                type="button"
                size="sm"
                disabled={passkeyRegistering}
                onClick={() => void handleRegisterPasskey()}
              >
                Register Browser Passkey
              </Button>
            </div>

            {passkeyError && (
              <Alert variant="destructive">
                <AlertDescription>{passkeyError}</AlertDescription>
              </Alert>
            )}
            {passkeyNotice && (
              <Alert variant="info">
                <AlertDescription>{passkeyNotice}</AlertDescription>
              </Alert>
            )}

            <DataState
              isLoading={passkeysQuery.isLoading}
              error={passkeysQuery.error}
              isEmpty={passkeys.length === 0}
              emptyLabel="No FIDO2 Passkeys registered for this account."
              onRetry={() => passkeysQuery.refetch()}
            >
              <div className="grid gap-2 md:grid-cols-2">
                {passkeys.map((pk) => (
                  <div
                    key={pk.id}
                    className="flex items-center justify-between gap-2 rounded border border-hairline bg-subtle p-3 text-xs"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="font-semibold text-primary">{pk.device_label}</span>
                      <span className="truncate font-mono text-[10px] text-muted">
                        cred={pk.credential_id} · sign_count={pk.sign_count}
                      </span>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={deletePasskey.isPending}
                      onClick={() => void handleDeletePasskey(pk.credential_id)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            </DataState>
          </CardContent>
        </Card>
      </div>
    </AirlockPanel>
  );
}

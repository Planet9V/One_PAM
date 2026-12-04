"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { CheckCircle2, Lock, ShieldCheck, Wrench } from "lucide-react";
import { DataState } from "@/components/shared/DataState";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  useInitializeSetupMutation,
  useSectorPacksQuery,
  useSetupStatusQuery,
} from "@/hooks/useAirlockQueries";

const FALLBACK_PACKS = [
  { id: "default_ci", name: "Default Critical Infrastructure" },
  { id: "electric_coop", name: "Electric Cooperative (NERC CIP)" },
  { id: "critical_manufacturing", name: "Critical Manufacturing (IEC 62443)" },
  { id: "water_utility", name: "Water & Wastewater Utility (AWIA)" },
];

export function SetupWizardPage() {
  const statusQuery = useSetupStatusQuery();
  const packsQuery = useSectorPacksQuery();
  const initMutation = useInitializeSetupMutation();

  const [bootstrapToken, setBootstrapToken] = useState("");
  const [adminUsername, setAdminUsername] = useState("");
  const [setNewPassword, setSetNewPassword] = useState(true);
  const [adminPassword, setAdminPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("Eigenia Critical Infrastructure");
  const [publicUrl, setPublicUrl] = useState("https://airlock.local");
  const [sectorPack, setSectorPack] = useState("default_ci");
  const [enrollTotp, setEnrollTotp] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const statusData = statusQuery.data;
  const packOptions = packsQuery.data?.packs?.length
    ? packsQuery.data.packs.map((p) => ({ id: p.id, name: p.name }))
    : FALLBACK_PACKS;

  const totpOut = initMutation.data?.totp_enrollment ?? initMutation.data?.totp ?? null;
  const defaultAdminUsername = statusData?.bootstrap_admin_username || "admin";

  useEffect(() => {
    if (!totpOut?.otpauth_uri) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(totpOut.otpauth_uri, { width: 164, margin: 1 })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error("[onepam-web] Setup QR render failed:", err));
  }, [totpOut?.otpauth_uri]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!bootstrapToken.trim()) {
      setFormError("Bootstrap token (X-Airlock-Bootstrap-Token) is required.");
      return;
    }
    if (setNewPassword) {
      if (adminPassword.length < 12) {
        setFormError("Administrator password must be at least 12 characters.");
        return;
      }
      if (adminPassword !== confirmPassword) {
        setFormError("Passwords do not match.");
        return;
      }
    }
    if (!organizationName.trim() || !publicUrl.trim()) {
      setFormError("Organization name and public URL are required.");
      return;
    }

    try {
      await initMutation.mutateAsync({
        bootstrapToken: bootstrapToken.trim(),
        payload: {
          admin_username: adminUsername.trim() || defaultAdminUsername,
          ...(setNewPassword ? { admin_password: adminPassword } : {}),
          organization_name: organizationName.trim(),
          public_url: publicUrl.trim(),
          sector_pack: sectorPack,
          enroll_totp: enrollTotp,
        },
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Initialization failed.");
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-primary">
      <header className="border-b border-hairline bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-md bg-action text-white">
              <Lock className="size-4" />
            </div>
            <div className="flex flex-col">
              <span className="text-base font-semibold tracking-tight">Eigenia Airlock</span>
              <span className="text-xs text-muted">First-Boot Sovereign Control-Plane Setup</span>
            </div>
          </div>
          <Button asChild type="button" variant="outline" size="sm">
            <Link href="/login">Go to Sign In</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-8">
        <DataState
          isLoading={statusQuery.isLoading}
          error={statusQuery.error}
          onRetry={() => statusQuery.refetch()}
        >
          {statusData && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Wrench className="size-4 text-dutchOrange" />
                    Infrastructure Readiness Checks
                  </CardTitle>
                  <Badge variant={statusData.setup_complete ? "success" : "warning"}>
                    {statusData.setup_complete ? "Setup Complete" : "Awaiting Initialization"}
                  </Badge>
                </div>
                <CardDescription>
                  Seeded local accounts: {statusData.seeded_users}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-2 sm:grid-cols-5">
                  {Object.entries(statusData.checks).map(([service, healthy]) => (
                    <div
                      key={service}
                      className="flex items-center justify-between rounded border border-hairline bg-subtle px-3 py-2 text-xs"
                    >
                      <span className="font-mono uppercase">{service}</span>
                      <Badge variant={healthy ? "success" : "default"}>
                        {healthy ? "ready" : "offline"}
                      </Badge>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {initMutation.data?.setup_complete ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle2 className="size-5 text-success" />
                  Airlock Control Plane Initialized
                </CardTitle>
                <CardDescription>
                  Organization, SystemAdmin password, and initial Sector Pack are persisted in PostgreSQL 18.
                </CardDescription>
              </CardHeader>
              <CardContent className="gap-4">
                {totpOut && (
                  <div className="flex flex-wrap items-center gap-4 rounded-md border border-hairline bg-subtle p-4 text-xs">
                    {qrDataUrl && (
                      <div className="overflow-hidden rounded border border-hairline bg-white p-1.5">
                        <img
                          src={qrDataUrl}
                          alt="Initial SystemAdmin TOTP QR"
                          width={164}
                          height={164}
                        />
                      </div>
                    )}
                    <div className="flex flex-col gap-1">
                      <span className="font-semibold text-primary">
                        Scan SystemAdmin 6-Digit Phone Authenticator QR
                      </span>
                      <span className="text-secondary">
                        Sign in, open My Account and enter a 6-digit code from the app to turn
                        it on. Until then, sign-in asks for the password only.
                      </span>
                      <span className="font-mono text-muted">
                        secret={totpOut.secret_masked}
                      </span>
                      <span className="font-mono text-secondary">
                        Recovery codes: {totpOut.recovery_codes.join(", ")}
                      </span>
                    </div>
                  </div>
                )}
                <div className="flex gap-2">
                  <Button asChild type="button">
                    <Link href="/login">Proceed to Sign In</Link>
                  </Button>
                  <Button asChild type="button" variant="outline">
                    <Link href="/">Open Control Plane</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : statusData?.setup_complete ? (
            <Alert variant="info">
              <AlertTitle className="flex items-center gap-1.5">
                <ShieldCheck className="size-4" />
                Control Plane Already Initialized
              </AlertTitle>
              <AlertDescription className="flex flex-col gap-3 pt-1">
                <span>
                  This Airlock instance is already initialized and protected. Use Admin Settings to
                  update runtime parameters.
                </span>
                <div className="flex gap-2">
                  <Button asChild type="button" size="sm">
                    <Link href="/">Return to Dashboard</Link>
                  </Button>
                  <Button asChild type="button" size="sm" variant="outline">
                    <Link href="/admin/settings">Admin Settings</Link>
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Initialize Single-Tenant Airlock</CardTitle>
                <CardDescription>
                  Supply the deployment bootstrap token (AIRLOCK_BOOTSTRAP_TOKEN) to finish the first
                  run: confirm the SystemAdmin account, set its password, and choose your sector
                  pack. The account &quot;{defaultAdminUsername}&quot; already exists from the
                  install settings (AIRLOCK_BOOTSTRAP_ADMIN_*) and signs in with that password until
                  you change it here or in My Account.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
                  <Field className="md:col-span-2">
                    <FieldLabel>Bootstrap Token (AIRLOCK_BOOTSTRAP_TOKEN)</FieldLabel>
                    <Input
                      id="setup-bootstrap-token"
                      type="password"
                      placeholder="Enter bootstrap token..."
                      value={bootstrapToken}
                      onChange={(e) => setBootstrapToken(e.target.value)}
                    />
                  </Field>

                  <Field>
                    <FieldLabel>SystemAdmin Username</FieldLabel>
                    <Input
                      id="setup-admin-username"
                      placeholder={defaultAdminUsername}
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                    />
                  </Field>
                  <Field className="flex justify-end">
                    <FieldLabel>SystemAdmin Password</FieldLabel>
                    <Button
                      type="button"
                      variant={setNewPassword ? "default" : "outline"}
                      onClick={() => setSetNewPassword((prev) => !prev)}
                    >
                      {setNewPassword ? "Set a New Password Now" : "Keep the Current Password"}
                    </Button>
                  </Field>

                  {setNewPassword && (
                    <>
                      <Field>
                        <FieldLabel>New SystemAdmin Password</FieldLabel>
                        <Input
                          id="setup-admin-password"
                          type="password"
                          placeholder="Minimum 12 characters"
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                        />
                      </Field>
                      <Field>
                        <FieldLabel>Confirm SystemAdmin Password</FieldLabel>
                        <Input
                          id="setup-admin-password-confirm"
                          type="password"
                          placeholder="Re-enter password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                        />
                      </Field>
                    </>
                  )}

                  <Field>
                    <FieldLabel>Organization Name</FieldLabel>
                    <Input
                      value={organizationName}
                      onChange={(e) => setOrganizationName(e.target.value)}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Public Control-Plane URL</FieldLabel>
                    <Input value={publicUrl} onChange={(e) => setPublicUrl(e.target.value)} />
                  </Field>

                  <Field>
                    <FieldLabel>Initial Sector Pack</FieldLabel>
                    <Select value={sectorPack} onValueChange={setSectorPack}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {packOptions.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field className="flex justify-end">
                    <FieldLabel>Initial MFA Enrollment</FieldLabel>
                    <Button
                      type="button"
                      variant={enrollTotp ? "default" : "outline"}
                      onClick={() => setEnrollTotp((prev) => !prev)}
                    >
                      {enrollTotp ? "Generate 6-Digit TOTP QR" : "Skip TOTP QR Now"}
                    </Button>
                  </Field>

                  {formError && (
                    <div className="md:col-span-2">
                      <Alert variant="destructive">
                        <AlertDescription>{formError}</AlertDescription>
                      </Alert>
                    </div>
                  )}

                  <div className="md:col-span-2">
                    <Button type="submit" disabled={initMutation.isPending}>
                      Initialize Control Plane
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}
        </DataState>
      </main>
    </div>
  );
}

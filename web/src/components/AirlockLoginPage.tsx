"use client";

import React, { useState } from "react";
import {
  Activity,
  Cpu,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  Terminal,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { useMetaQuery } from "@/hooks/useAirlockQueries";
import { authenticateWithBrowserPasskey } from "@/lib/passkey";
import { LOCALE_LABELS, SupportedLocale } from "@/locales/translations";

const LOCALES: SupportedLocale[] = ["en", "nl", "de", "fr", "it", "es"];

export function AirlockLoginPage({ onAuthenticated }: { onAuthenticated?: () => void }) {
  const { locale, setLocale, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { signIn, refreshPrincipal, mfaStepUpRequired } = useAuth();
  const metaQuery = useMetaQuery();
  const meta = metaQuery.data ?? null;

  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePasskeySignIn = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await authenticateWithBrowserPasskey(username.trim() || "admin");
      await refreshPrincipal();
      onAuthenticated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Passkey authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await signIn(username.trim(), password, totpCode.trim() || undefined);
      if (!res.mfa_required) {
        onAuthenticated?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-primary">
      <header className="border-b border-hairline bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-md bg-action text-white">
              <Lock className="size-4" />
            </div>
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <span className="text-base font-semibold tracking-tight">{t("brand")}</span>
                <Badge variant="accent">{t("singleTenantBadge")}</Badge>
                {meta && <Badge variant="default">v{meta.version}</Badge>}
              </div>
              <p className="text-xs text-muted">{t("subtitle")}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-md border border-hairline bg-subtle p-0.5">
              {LOCALES.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLocale(code)}
                  className={`rounded px-2 py-1 text-xs font-medium transition-colors ${
                    locale === code
                      ? "bg-action text-white"
                      : "text-secondary hover:text-primary"
                  }`}
                >
                  {LOCALE_LABELS[code]}
                </button>
              ))}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={toggleTheme}>
              {theme === "dark" ? (
                <Sun className="size-3.5" data-icon="inline-start" />
              ) : (
                <Moon className="size-3.5" data-icon="inline-start" />
              )}
              {theme === "dark" ? t("themeLight") : t("themeDark")}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-10">
        <div className="grid w-full gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-6">
            <CardContent className="flex flex-col gap-5 p-6">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-5 text-dutchOrange" />
                  <h1 className="text-xl font-semibold tracking-tight">{t("authModalTitle")}</h1>
                </div>
                <p className="text-xs text-muted">{t("authModalDesc")}</p>
              </div>

              {mfaStepUpRequired && (
                <Alert>
                  <KeyRound className="size-4" />
                  <AlertDescription>
                    6-digit TOTP step-up is enabled for <strong>{username}</strong>. Enter your
                    authenticator code below.
                  </AlertDescription>
                </Alert>
              )}

              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="login-page-user">{t("authUsername")}</FieldLabel>
                    <Input
                      id="login-page-user"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      required
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="login-page-pass">{t("authPassword")}</FieldLabel>
                    <Input
                      id="login-page-pass"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      required
                    />
                  </Field>

                  <Field>
                    <div className="flex items-center justify-between">
                      <FieldLabel htmlFor="login-page-totp">{t("authTotp")}</FieldLabel>
                      <Badge variant="default">{t("authTotpOptional")}</Badge>
                    </div>
                    <Input
                      id="login-page-totp"
                      inputMode="numeric"
                      maxLength={12}
                      placeholder="123456"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      autoComplete="one-time-code"
                    />
                  </Field>
                </FieldGroup>

                <Button type="submit" disabled={submitting} className="w-full">
                  <KeyRound className="size-4" data-icon="inline-start" />
                  {submitting
                    ? t("authVerifying")
                    : mfaStepUpRequired
                      ? t("authVerifyMfa")
                      : t("signIn")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  className="w-full"
                  onClick={() => void handlePasskeySignIn()}
                >
                  <ShieldCheck className="size-4" data-icon="inline-start" />
                  FIDO2 Passkey / WebAuthn
                </Button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4 text-[11px] text-muted">
                <span>Argon2id + RFC 6238 TOTP + FIDO2</span>
                <span>OIDC PKCE · SAML 2.0 · LDAP · RADIUS</span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-dutchOrange/30 bg-surface lg:col-span-6">
            <CardContent className="flex h-full flex-col justify-between gap-6 p-6">
              <div className="flex flex-col gap-3">
                <Badge variant="accent" className="w-fit">
                  Planet9V · Eigenia Airlock Zero-Standing-Privilege PAM
                </Badge>
                <h2 className="text-lg font-semibold tracking-tight text-primary">
                  Local Sovereign Control Plane for Critical Infrastructure
                </h2>
                <p className="text-xs leading-relaxed text-secondary">
                  Every SSH, Kubernetes, PostgreSQL, and OT-SCADA operator session passes through
                  single-use atomic tokens, envelope AES-256-GCM / OpenBao secrets, NetworkX
                  choke-point governance, and Active 3-Tier AI Session Sentinel interception.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Activity className="size-3.5 text-dutchOrange" />
                    3-Tier Active Sentinel
                  </div>
                  <p className="text-[11px] text-muted">
                    De-obfuscated Tier-1A rules + Tier-2 quarantined Qwen3 sequence guard.
                  </p>
                </div>

                <div className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Terminal className="size-3.5 text-dutchOrange" />
                    4 Single-Use Modes
                  </div>
                  <p className="text-[11px] text-muted">
                    Atomic 1-use tokens, Break-Glass auto-rotate, SSH CA certs, vendor links.
                  </p>
                </div>

                <div className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Cpu className="size-3.5 text-dutchOrange" />
                    Qwen3 + PG18 Hybrid Search
                  </div>
                  <p className="text-[11px] text-muted">
                    SQL CTE Reciprocal Rank Fusion over session transcripts & MITRE tags.
                  </p>
                </div>

                <div className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <ShieldCheck className="size-3.5 text-dutchOrange" />
                    Immutable Compliance
                  </div>
                  <p className="text-[11px] text-muted">
                    SHA-256 hash-chained audit ledger with NIS2 / ISO27001 / SOC2 exports.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}

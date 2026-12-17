"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronDown,
  Globe,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { EigeniaCard } from "@/components/airlock/EigeniaCard";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { useMetaQuery, useSetupStatusQuery } from "@/hooks/useAirlockQueries";
import { authenticateWithBrowserPasskey } from "@/lib/passkey";
import { LOCALE_LABELS, SupportedLocale } from "@/locales/translations";

const LOCALES: SupportedLocale[] = ["en", "nl", "de", "fr", "it", "es"];

const DEMO_PERSONAS = [
  { id: "admin", pass: "AirlockAdmin!2026", label: "System Admin · Full Multi-Sector Demo", cta: "Enter Operations Monitor" },
  { id: "elena", pass: "OTLead!2026", label: "Elena · Facility Manager (Approver)", cta: "Enter as Elena · Facility Manager" },
  { id: "marcus", pass: "OTLead!2026", label: "Marcus · Controls Engineer", cta: "Enter as Marcus · Controls" },
  { id: "dana", pass: "OTLead!2026", label: "Dana · Ticket Desk / Dispatch", cta: "Enter as Dana · Dispatch" },
  { id: "claire", pass: "OTLead!2026", label: "Claire · General Manager", cta: "Enter as Claire · GM" },
  { id: "casey", pass: "OTLead!2026", label: "Casey · Compliance Auditor", cta: "Enter as Casey · Auditor" },
] as const;

type AuthMode = "local" | "oidc" | "saml" | "ldap" | "radius" | "cas";

export function AirlockLoginPage({ onAuthenticated }: { onAuthenticated?: () => void }) {
  const { locale, setLocale, t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { signIn, refreshPrincipal, mfaStepUpRequired } = useAuth();
  const metaQuery = useMetaQuery();
  const meta = metaQuery.data ?? null;
  const setupStatusQuery = useSetupStatusQuery();
  const setupPending = setupStatusQuery.data?.setup_complete === false && !meta?.demo_sandbox;

  const [authMode, setAuthMode] = useState<AuthMode>("local");
  const [ssoOpen, setSsoOpen] = useState(false);
  const [showManualLogin, setShowManualLogin] = useState(false);
  const [selectedDemoId, setSelectedDemoId] = useState<string>("elena");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ssoNotice, setSsoNotice] = useState<string | null>(null);

  // Enterprise IdP states
  const [ssoProviderId, setSsoProviderId] = useState("idp-corp-ldap");
  const [ssoUsername, setSsoUsername] = useState("");
  const [ssoPassword, setSsoPassword] = useState("");
  const [radiusChallengeState, setRadiusChallengeState] = useState("");
  const [radiusChallengeMsg, setRadiusChallengeMsg] = useState("");
  const [samlResponse, setSamlResponse] = useState("");
  const [casTicket, setCasTicket] = useState("");
  const [oidcCode, setOidcCode] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const ticket = params.get("ticket");
    if (code) {
      const verifier = window.sessionStorage.getItem("airlock_oidc_verifier") || "";
      const providerId =
        window.sessionStorage.getItem("airlock_oidc_provider") || "idp-entra-oidc";
      if (verifier) {
        setAuthMode("oidc");
        setSubmitting(true);
        void fetch("/api/backend/api/v1/auth/oidc/callback", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            provider_id: providerId,
            code,
            code_verifier: verifier,
            state: state || undefined,
          }),
        })
          .then(async (res) => {
            if (!res.ok) {
              const body = await res.json().catch(() => ({}));
              throw new Error(String(body.detail || `OIDC callback HTTP ${res.status}`));
            }
            window.sessionStorage.removeItem("airlock_oidc_verifier");
            window.sessionStorage.removeItem("airlock_oidc_provider");
            await refreshPrincipal();
            onAuthenticated?.();
          })
          .catch((err) => {
            setError(err instanceof Error ? err.message : "OIDC callback failed");
          })
          .finally(() => setSubmitting(false));
      } else {
        setAuthMode("oidc");
        setOidcCode(code);
      }
    } else if (ticket) {
      setAuthMode("cas");
      setSsoProviderId("idp-legacy-cas");
      setCasTicket(ticket);
    }
  }, [onAuthenticated, refreshPrincipal]);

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
        if (res.password_change_required) {
          // Default password still in use: send the user to the password form first.
          window.location.assign("/account?change-password=1");
          return;
        }
        onAuthenticated?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = (next: AuthMode) => {
    setAuthMode(next);
    if (next !== "local") setSsoOpen(true);
    setError(null);
    setSsoNotice(null);
    setRadiusChallengeState("");
    setRadiusChallengeMsg("");
    if (next === "oidc") setSsoProviderId("idp-entra-oidc");
    if (next === "saml") setSsoProviderId("idp-eu-saml");
    if (next === "ldap") setSsoProviderId("idp-corp-ldap");
    if (next === "radius") setSsoProviderId("idp-ot-radius");
    if (next === "cas") setSsoProviderId("idp-legacy-cas");
  };

  const handleOidcPkceStart = async () => {
    setSubmitting(true);
    setError(null);
    setSsoNotice(null);
    try {
      const res = await fetch(
        `/api/backend/api/v1/auth/oidc/pkce?provider_id=${encodeURIComponent(ssoProviderId.trim() || "idp-entra-oidc")}`,
        { method: "POST", credentials: "include" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(String(data.detail || `OIDC PKCE HTTP ${res.status}`));
      window.sessionStorage.setItem("airlock_oidc_verifier", String(data.code_verifier || ""));
      window.sessionStorage.setItem(
        "airlock_oidc_provider",
        ssoProviderId.trim() || "idp-entra-oidc"
      );
      window.location.assign(String(data.authorize_url));
    } catch (err) {
      setError(err instanceof Error ? err.message : "OIDC PKCE start failed");
      setSubmitting(false);
    }
  };

  const handleOidcCodeExchange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const verifier = window.sessionStorage.getItem("airlock_oidc_verifier") || "";
      if (!verifier) throw new Error("Missing PKCE code_verifier in session; initiate PKCE redirect first.");
      const res = await fetch("/api/backend/api/v1/auth/oidc/callback", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider_id: ssoProviderId.trim() || "idp-entra-oidc",
          code: oidcCode.trim(),
          code_verifier: verifier,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(String(data.detail || `OIDC callback HTTP ${res.status}`));
      await refreshPrincipal();
      onAuthenticated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "OIDC exchange failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSamlLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/backend/api/v1/auth/saml/acs", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider_id: ssoProviderId.trim() || "idp-eu-saml",
          saml_response: samlResponse.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(String(data.detail || `SAML ACS HTTP ${res.status}`));
      await refreshPrincipal();
      onAuthenticated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "SAML verification failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLdapLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/backend/api/v1/auth/ldap/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider_id: ssoProviderId.trim() || "idp-corp-ldap",
          username: ssoUsername.trim(),
          password: ssoPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(String(data.detail || `LDAP bind HTTP ${res.status}`));
      await refreshPrincipal();
      onAuthenticated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "LDAP bind failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRadiusLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/backend/api/v1/auth/radius/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider_id: ssoProviderId.trim() || "idp-ot-radius",
          username: ssoUsername.trim(),
          password: ssoPassword,
          challenge_state: radiusChallengeState,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(String(data.detail || `RADIUS HTTP ${res.status}`));
      if (data.status === "challenge") {
        setRadiusChallengeState(String(data.challenge_state || ""));
        setRadiusChallengeMsg(String(data.reply_message || "Enter RADIUS MFA challenge response:"));
        setSsoPassword("");
        return;
      }
      await refreshPrincipal();
      onAuthenticated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "RADIUS login failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCasLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/backend/api/v1/auth/cas/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider_id: ssoProviderId.trim() || "idp-legacy-cas",
          ticket: casTicket.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(String(data.detail || `CAS HTTP ${res.status}`));
      await refreshPrincipal();
      onAuthenticated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "CAS validation failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoQuickSignIn = async (demoUser: string, demoPass: string) => {
    setAuthMode("local");
    setUsername(demoUser);
    setPassword(demoPass);
    setSubmitting(true);
    setError(null);
    try {
      const res = await signIn(demoUser, demoPass);
      if (!res.mfa_required) {
        await refreshPrincipal();
        onAuthenticated?.();
      }
    } catch (err) {
      if (demoUser === "admin") {
        setShowManualLogin(true);
        setPassword("");
        setError(
          "This instance uses a custom System Admin password — enter your admin password below."
        );
      } else {
        setError(err instanceof Error ? err.message : "Demo sandbox sign-in failed");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const selectedDemo =
    DEMO_PERSONAS.find((p) => p.id === selectedDemoId) ?? DEMO_PERSONAS[0];
  const isDemoThreshold = Boolean(meta?.demo_sandbox) && authMode === "local" && !showManualLogin;

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-canvas text-primary">
      <div className="al-ambient-vignette fixed inset-0 pointer-events-none" aria-hidden="true" />
      <div className="al-cinema-grain fixed inset-0 pointer-events-none" aria-hidden="true" />
      {/* Clean Minimal Top Bar */}
      <header className="relative z-10 w-full border-b border-hairline bg-surface/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-dutchOrange text-white shadow-sm">
              <Lock className="size-4" />
            </div>
            <span className="font-sans text-sm font-semibold tracking-tight text-primary">
              {t("brand")}
            </span>
            <span className="hidden text-xs text-muted sm:inline">
              · OT Access &amp; Vendor Operations
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/solutions"
              className="hidden cursor-pointer px-2.5 py-1 text-xs text-muted transition-colors hover:text-primary sm:inline"
            >
              About
            </Link>

            <Select value={locale} onValueChange={(v) => setLocale(v as SupportedLocale)}>
              <SelectTrigger
                aria-label="Language"
                className="h-8 w-[88px] rounded-full border-hairline bg-subtle text-xs"
              >
                <Globe className="mr-1 size-3.5 text-muted" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LOCALES.map((code) => (
                  <SelectItem key={code} value={code}>
                    {LOCALE_LABELS[code]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="size-8 cursor-pointer rounded-full p-0 text-muted hover:text-primary"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? t("themeLight") : t("themeDark")}
            >
              {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            </Button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-6 pb-16 pt-4">
        <div className="w-full max-w-[420px] space-y-7">
          {/* Clean Operational Sign-In Header */}
          <div className="space-y-2 text-center">
            <h1 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
              Managed On-Demand OT Access
            </h1>
            <p className="text-sm text-secondary">
              Ticket-matched vendor windows, live supervision, and tamper-evident audit proof.
            </p>
          </div>

          <EigeniaCard
            variant="elevated"
            hoverEffect={false}
            innerClassName="space-y-5 p-6 sm:p-7"
          >
            {setupPending && (
              <Alert variant="info" className="relative z-10">
                <AlertDescription>
                  First-run setup is incomplete.{" "}
                  <a href="/setup" className="font-semibold underline">
                    Open setup wizard
                  </a>
                </AlertDescription>
              </Alert>
            )}

            {mfaStepUpRequired && authMode === "local" && (
              <Alert className="relative z-10">
                <KeyRound className="size-4" />
                <AlertDescription>
                  6-digit TOTP step-up required for <strong>{username}</strong>. Enter your
                  authenticator code below.
                </AlertDescription>
              </Alert>
            )}

            {ssoNotice && (
              <Alert variant="info" className="relative z-10">
                <AlertDescription>{ssoNotice}</AlertDescription>
              </Alert>
            )}

            {error && (
              <Alert variant="destructive" className="relative z-10">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {isDemoThreshold && (
              <div className="relative z-10 space-y-5">
                <div className="space-y-2.5">
                  <Button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleDemoQuickSignIn(selectedDemo.id, selectedDemo.pass)}
                    className="h-12 w-full cursor-pointer rounded-full bg-dutchOrange text-[14px] font-medium text-white shadow-[0_10px_30px_-8px_rgba(200,75,32,0.65)] transition-all duration-300 ease-spring hover:bg-dutchOrange-600"
                  >
                    {submitting ? "Opening Operations Monitor..." : selectedDemo.cta}
                    <ArrowRight className="ml-2 size-4" />
                  </Button>
                  <p className="text-center font-mono text-[11px] text-muted">
                    {selectedDemo.label} · Live interactive sandbox
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 border-t border-hairline/70 pt-4">
                  <Select value={selectedDemoId} onValueChange={setSelectedDemoId}>
                    <SelectTrigger
                      aria-label="Choose role"
                      className="h-8 w-auto min-w-[160px] cursor-pointer rounded-full border-hairline bg-subtle px-3 text-xs text-secondary hover:text-primary"
                    >
                      <SelectValue placeholder="Switch role" />
                    </SelectTrigger>
                    <SelectContent>
                      {DEMO_PERSONAS.map((persona) => (
                        <SelectItem key={persona.id} value={persona.id}>
                          {persona.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <button
                    type="button"
                    onClick={() => {
                      setShowManualLogin(true);
                      setError(null);
                    }}
                    className="cursor-pointer text-xs text-secondary transition-colors hover:text-primary"
                  >
                    Passkey or Password
                  </button>
                </div>
              </div>
            )}

            {authMode === "local" && !isDemoThreshold && (
              <form onSubmit={handleSubmit} className="relative z-10 flex flex-col gap-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  className="h-11 w-full cursor-pointer rounded-full border-hairline bg-subtle font-medium text-primary hover:border-dutchOrange/60"
                  onClick={() => void handlePasskeySignIn()}
                >
                  <ShieldCheck className="size-4 text-dutchOrange" data-icon="inline-start" />
                  Sign in with Passkey
                </Button>

                <div className="flex items-center gap-3 text-[11px] text-muted">
                  <span className="h-px flex-1 bg-hairline/70" />
                  <span>or credentials</span>
                  <span className="h-px flex-1 bg-hairline/70" />
                </div>

                <FieldGroup>
                  <Field>
                    <FieldLabel htmlFor="login-page-user">{t("authUsername")}</FieldLabel>
                    <Input
                      id="login-page-user"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="elena"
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

                  {mfaStepUpRequired && (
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
                  )}
                </FieldGroup>

                <Button
                  type="submit"
                  disabled={submitting}
                  className="h-11 w-full cursor-pointer rounded-full bg-dutchOrange font-medium text-white hover:bg-dutchOrange-600"
                >
                  <KeyRound className="size-4" data-icon="inline-start" />
                  {submitting
                    ? t("authVerifying")
                    : mfaStepUpRequired
                      ? t("authVerifyMfa")
                      : t("signIn")}
                </Button>

                {meta?.demo_sandbox && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowManualLogin(false);
                      setError(null);
                    }}
                    className="cursor-pointer text-center text-xs text-muted transition-colors hover:text-primary"
                  >
                    ← Back to Demo Personas
                  </button>
                )}
              </form>
            )}

            {authMode === "oidc" && (
              <form onSubmit={handleOidcCodeExchange} className="relative z-10 flex flex-col gap-3">
                <Field>
                  <FieldLabel>OIDC Provider ID</FieldLabel>
                  <Input
                    value={ssoProviderId}
                    onChange={(e) => setSsoProviderId(e.target.value)}
                    placeholder="idp-entra-oidc"
                  />
                </Field>
                <Button
                  type="button"
                  disabled={submitting}
                  className="rounded-full"
                  onClick={() => void handleOidcPkceStart()}
                >
                  <Globe className="size-4" data-icon="inline-start" />
                  Continue via OIDC Single Sign-On
                </Button>
                <Field>
                  <FieldLabel>Authorization Code (Optional Manual Exchange)</FieldLabel>
                  <Input
                    value={oidcCode}
                    onChange={(e) => setOidcCode(e.target.value)}
                    placeholder="Paste code if completing manually..."
                  />
                </Field>
                {oidcCode.trim() && (
                  <Button type="submit" variant="outline" disabled={submitting}>
                    Complete OIDC Exchange
                  </Button>
                )}
              </form>
            )}

            {authMode === "saml" && (
              <form onSubmit={handleSamlLogin} className="relative z-10 flex flex-col gap-3">
                <Field>
                  <FieldLabel>SAML 2.0 Provider ID</FieldLabel>
                  <Input
                    value={ssoProviderId}
                    onChange={(e) => setSsoProviderId(e.target.value)}
                    placeholder="idp-eu-saml"
                  />
                </Field>
                <Field>
                  <FieldLabel>Signed SAMLResponse (Base64 / XML)</FieldLabel>
                  <Textarea
                    rows={3}
                    value={samlResponse}
                    onChange={(e) => setSamlResponse(e.target.value)}
                    placeholder="Paste Base64 SAMLResponse..."
                    required
                  />
                </Field>
                <div className="flex items-center justify-between gap-2">
                  <a
                    href="/api/backend/api/v1/auth/saml/metadata"
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-link underline"
                  >
                    View SP Metadata XML
                  </a>
                  <Button type="submit" disabled={submitting || !samlResponse.trim()}>
                    Verify SAML Assertion
                  </Button>
                </div>
              </form>
            )}

            {authMode === "ldap" && (
              <form onSubmit={handleLdapLogin} className="relative z-10 flex flex-col gap-3">
                <Field>
                  <FieldLabel>LDAPS / Active Directory Provider ID</FieldLabel>
                  <Input
                    value={ssoProviderId}
                    onChange={(e) => setSsoProviderId(e.target.value)}
                    placeholder="idp-corp-ldap"
                  />
                </Field>
                <Field>
                  <FieldLabel>Directory Username</FieldLabel>
                  <Input
                    value={ssoUsername}
                    onChange={(e) => setSsoUsername(e.target.value)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel>Directory Password</FieldLabel>
                  <Input
                    type="password"
                    value={ssoPassword}
                    onChange={(e) => setSsoPassword(e.target.value)}
                    required
                  />
                </Field>
                <Button type="submit" disabled={submitting}>
                  Bind &amp; Sign In via LDAPS
                </Button>
              </form>
            )}

            {authMode === "radius" && (
              <form onSubmit={handleRadiusLogin} className="relative z-10 flex flex-col gap-3">
                <Field>
                  <FieldLabel>RADIUS Provider ID</FieldLabel>
                  <Input
                    value={ssoProviderId}
                    onChange={(e) => setSsoProviderId(e.target.value)}
                    placeholder="idp-ot-radius"
                  />
                </Field>
                {radiusChallengeMsg && (
                  <Alert variant="info">
                    <AlertDescription>{radiusChallengeMsg}</AlertDescription>
                  </Alert>
                )}
                <Field>
                  <FieldLabel>RADIUS Username</FieldLabel>
                  <Input
                    value={ssoUsername}
                    onChange={(e) => setSsoUsername(e.target.value)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel>
                    {radiusChallengeState ? "Challenge Response / OTP" : "RADIUS Password"}
                  </FieldLabel>
                  <Input
                    type="password"
                    value={ssoPassword}
                    onChange={(e) => setSsoPassword(e.target.value)}
                    required
                  />
                </Field>
                <Button type="submit" disabled={submitting}>
                  {radiusChallengeState ? "Submit RADIUS Challenge" : "Authenticate via RADIUS"}
                </Button>
              </form>
            )}

            {authMode === "cas" && (
              <form onSubmit={handleCasLogin} className="relative z-10 flex flex-col gap-3">
                <Field>
                  <FieldLabel>CAS Provider ID</FieldLabel>
                  <Input
                    value={ssoProviderId}
                    onChange={(e) => setSsoProviderId(e.target.value)}
                    placeholder="idp-legacy-cas"
                  />
                </Field>
                <Field>
                  <FieldLabel>CAS Service Ticket</FieldLabel>
                  <Input
                    value={casTicket}
                    onChange={(e) => setCasTicket(e.target.value)}
                    placeholder="ST-..."
                    required
                  />
                </Field>
                <Button type="submit" disabled={submitting || !casTicket.trim()}>
                  Validate CAS Ticket
                </Button>
              </form>
            )}

            {/* Single quiet Enterprise SSO disclosure */}
            <div className="relative z-10 border-t border-hairline pt-4">
              <div className="flex items-center justify-between gap-2">
                {authMode !== "local" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSsoOpen(false);
                      switchMode("local");
                    }}
                    className="cursor-pointer text-xs font-medium text-secondary hover:text-primary"
                  >
                    ← Back
                  </button>
                ) : (
                  <span className="text-[11px] text-muted">Enterprise IdP</span>
                )}

                <button
                  type="button"
                  aria-expanded={ssoOpen}
                  onClick={() => {
                    setSsoOpen((prev) => {
                      const next = !prev;
                      if (!next) switchMode("local");
                      return next;
                    });
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-secondary transition-colors hover:text-dutchOrange"
                >
                  <span>Continue with Enterprise SSO</span>
                  <ChevronDown
                    className={`size-3.5 transition-transform duration-200 ${ssoOpen ? "rotate-180" : ""
                      }`}
                  />
                </button>
              </div>

              {ssoOpen && (
                <div className="tr-in mt-3 flex flex-wrap gap-1.5 rounded-xl border border-hairline/70 bg-subtle p-2">
                  {(
                    [
                      ["oidc", "OIDC SSO"],
                      ["saml", "SAML 2.0"],
                      ["ldap", "Active Directory"],
                      ["radius", "RADIUS"],
                      ["cas", "CAS"],
                    ] as Array<[AuthMode, string]>
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => switchMode(mode)}
                      className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${authMode === mode
                        ? "bg-dutchOrange text-white"
                        : "bg-canvas text-secondary hover:text-primary"
                        }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </EigeniaCard>

          <p className="text-center font-mono text-[11px] text-muted/80">
            Zero standing access · Hardware MFA · Every session sealed
          </p>
        </div>
      </main>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Cpu,
  Globe,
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
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import { useMetaQuery, useSetupStatusQuery } from "@/hooks/useAirlockQueries";
import { authenticateWithBrowserPasskey } from "@/lib/passkey";
import { LOCALE_LABELS, SupportedLocale } from "@/locales/translations";

const LOCALES: SupportedLocale[] = ["en", "nl", "de", "fr", "it", "es"];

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
      setError(err instanceof Error ? err.message : "Demo sandbox sign-in failed");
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
            <Button asChild variant="outline" size="sm">
              <Link href="/solutions">Business Sites &amp; Decks</Link>
            </Button>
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

              <div className="flex items-center justify-between gap-2">
                {authMode !== "local" || ssoOpen ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-auto px-0 text-xs text-muted hover:text-primary cursor-pointer"
                    onClick={() => {
                      setSsoOpen(false);
                      switchMode("local");
                    }}
                  >
                    &larr; Back to Account &amp; Passkey
                  </Button>
                ) : (
                  <span className="text-[11px] font-medium text-muted">
                    Username, password, or hardware passkey
                  </span>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-auto px-0 text-xs text-dutchOrange hover:text-dutchOrange/80 cursor-pointer"
                  onClick={() => {
                    setSsoOpen((prev) => {
                      const next = !prev;
                      if (!next) switchMode("local");
                      return next;
                    });
                  }}
                >
                  {ssoOpen ? "Hide Enterprise SSO" : "Enterprise SSO & Directory"}
                </Button>
              </div>

              {ssoOpen && (
                <div className="flex flex-wrap gap-1.5 rounded-md border border-hairline bg-subtle p-2">
                  {(
                    [
                      ["oidc", "Single Sign-On (OIDC)"],
                      ["saml", "SAML 2.0"],
                      ["ldap", "Active Directory / LDAP"],
                      ["radius", "RADIUS"],
                      ["cas", "CAS"],
                    ] as Array<[AuthMode, string]>
                  ).map(([mode, label]) => (
                    <Button
                      key={mode}
                      type="button"
                      size="sm"
                      variant={authMode === mode ? "default" : "outline"}
                      className="cursor-pointer"
                      onClick={() => switchMode(mode)}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              )}

              {setupPending && (
                <Alert variant="info">
                  <AlertDescription>
                    This install has not finished first-run setup.{" "}
                    <a href="/setup" className="font-semibold underline">
                      Open the setup wizard
                    </a>{" "}
                    with the bootstrap token, or sign in with the default administrator account
                    from the README.
                  </AlertDescription>
                </Alert>
              )}

              {meta?.demo_sandbox && (
                <Alert variant="info">
                  <AlertDescription className="flex flex-col gap-2">
                    <span className="font-semibold text-primary">
                      Interactive Demo Sandbox — 1-Click Role Sign-In
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ["elena", "OTLead!2026", "Elena · Facility Manager"],
                          ["marcus", "OTLead!2026", "Marcus · Controls Engineer"],
                          ["dana", "OTLead!2026", "Dana · Ticket Dispatcher"],
                          ["sam", "OTLead!2026", "Sam · Tech Support"],
                          ["claire", "OTLead!2026", "Claire · General Manager"],
                          ["casey", "OTLead!2026", "Casey · Auditor"],
                          ["admin", "AirlockAdmin!2026", "Admin · IT Security"],
                        ] as const
                      ).map(([u, p, label]) => (
                        <Button
                          key={u}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={submitting}
                          onClick={() => void handleDemoQuickSignIn(u, p)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  </AlertDescription>
                </Alert>
              )}

              {mfaStepUpRequired && authMode === "local" && (
                <Alert>
                  <KeyRound className="size-4" />
                  <AlertDescription>
                    6-digit TOTP step-up is enabled for <strong>{username}</strong>. Enter your
                    authenticator code below.
                  </AlertDescription>
                </Alert>
              )}

              {ssoNotice && (
                <Alert variant="info">
                  <AlertDescription>{ssoNotice}</AlertDescription>
                </Alert>
              )}

              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              {authMode === "local" && (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="login-page-user">{t("authUsername")}</FieldLabel>
                      <Input
                        id="login-page-user"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="admin"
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
              )}

              {authMode === "oidc" && (
                <form onSubmit={handleOidcCodeExchange} className="flex flex-col gap-3">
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
                    onClick={() => void handleOidcPkceStart()}
                  >
                    <Globe className="size-4" data-icon="inline-start" />
                    Redirect with OIDC S256 PKCE
                  </Button>
                  <Field>
                    <FieldLabel>Authorization Code (Optional Callback Exchange)</FieldLabel>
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
                <form onSubmit={handleSamlLogin} className="flex flex-col gap-3">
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
                <form onSubmit={handleLdapLogin} className="flex flex-col gap-3">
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
                <form onSubmit={handleRadiusLogin} className="flex flex-col gap-3">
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
                <form onSubmit={handleCasLogin} className="flex flex-col gap-3">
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

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-4 text-[11px] text-muted">
                <span>MFA Authenticator &amp; Hardware Passkeys Supported</span>
                <span>Enterprise SSO Ready</span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-dutchOrange/30 bg-surface lg:col-span-6">
            <CardContent className="flex h-full flex-col justify-between gap-6 p-6">
              <div className="flex flex-col gap-3">
                <Badge variant="accent" className="w-fit">
                  Eigenia Airlock · Zero-Standing-Privilege Access
                </Badge>
                <h2 className="text-lg font-semibold tracking-tight text-primary">
                  Safe, Ticketed Access for Critical Infrastructure
                </h2>
                <p className="text-xs leading-relaxed text-secondary">
                  Controls engineers connect to substations, HMIs, PLCs, and servers through a
                  single recorded airlock — without handling shared passwords or exposing field
                  devices directly.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Terminal className="size-3.5 text-dutchOrange" />
                    Zero Standing Passwords
                  </div>
                  <p className="text-[11px] text-muted">
                    One-time access passes, automatic rotation on exit, and monitored vendor links.
                  </p>
                </div>

                <div className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <ShieldCheck className="size-3.5 text-dutchOrange" />
                    4-Eyes Approvals &amp; Tickets
                  </div>
                  <p className="text-[11px] text-muted">
                    Require work-order tickets and peer sign-off before high-risk OT work begins.
                  </p>
                </div>

                <div className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Activity className="size-3.5 text-dutchOrange" />
                    Real-Time OT Safety Guard
                  </div>
                  <p className="text-[11px] text-muted">
                    Detects unsafe write commands and pauses sessions smoothly before harm occurs.
                  </p>
                </div>

                <div className="flex flex-col gap-1 rounded-md border border-hairline bg-subtle p-3">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <Cpu className="size-3.5 text-dutchOrange" />
                    Audit-Ready Session Replay
                  </div>
                  <p className="text-[11px] text-muted">
                    Search full session recordings and export verified NERC CIP, NIS2 &amp; SOC 2 proof.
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

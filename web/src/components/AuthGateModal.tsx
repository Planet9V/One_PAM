"use client";

import React, { useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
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
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";

export function AuthGateModal() {
  const { loginModalOpen, closeLoginModal, signIn, mfaStepUpRequired } = useAuth();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await signIn(username.trim(), password, totpCode.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={loginModalOpen} onOpenChange={(open) => !open && closeLoginModal()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-accent" />
            <DialogTitle>Eigenia Airlock Operator Sign-In</DialogTitle>
          </div>
          <DialogDescription>
            Authenticate with local Argon2id credentials and your 6-digit phone TOTP when MFA is enrolled.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {mfaStepUpRequired && (
            <Alert>
              <KeyRound className="size-4" />
              <AlertDescription>
                6-digit TOTP step-up is enabled for <strong>{username}</strong>. Enter the current authenticator code below.
              </AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="airlock-auth-user">Operator Username</FieldLabel>
              <Input
                id="airlock-auth-user"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                required
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="airlock-auth-pass">Password</FieldLabel>
              <Input
                id="airlock-auth-pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </Field>

            <Field>
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="airlock-auth-totp">6-Digit Authenticator Code</FieldLabel>
                <Badge variant="default">Optional unless MFA enrolled</Badge>
              </div>
              <Input
                id="airlock-auth-totp"
                inputMode="numeric"
                maxLength={12}
                placeholder="123456"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                autoComplete="one-time-code"
              />
            </Field>
          </FieldGroup>

          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={closeLoginModal}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              <KeyRound className="size-4" data-icon="inline-start" />
              {submitting ? "Verifying..." : mfaStepUpRequired ? "Verify 6-Digit MFA" : "Sign In"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

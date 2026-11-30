"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { LoginResponse } from "@/lib/api";

export async function authenticateWithBrowserPasskey(username: string): Promise<LoginResponse> {
  const chalRes = await fetch("/api/backend/api/v1/auth/passkey/login/challenge", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username }),
  });
  if (!chalRes.ok) {
    throw new Error(`HTTP ${chalRes.status} requesting Passkey challenge`);
  }
  const challengeData = (await chalRes.json()) as {
    challenge_b64url: string;
    rp_id: string;
    rp_name: string;
    username: string;
  };

  const assertion = await startAuthentication({
    optionsJSON: {
      challenge: challengeData.challenge_b64url,
      rpId: challengeData.rp_id,
      userVerification: "preferred",
    },
  });

  const verifyRes = await fetch("/api/backend/api/v1/auth/passkey/login/verify", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username,
      credential_id: assertion.id,
      client_data_json_b64: assertion.response.clientDataJSON,
      authenticator_data_b64: assertion.response.authenticatorData,
      signature_b64: assertion.response.signature,
    }),
  });
  if (!verifyRes.ok) {
    throw new Error(`HTTP ${verifyRes.status} verifying FIDO2 assertion`);
  }
  return (await verifyRes.json()) as LoginResponse;
}

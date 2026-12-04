import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildAirlockWsUrl,
  changeMyPassword,
  createAsset,
  createAssetNode,
  createUser,
  createVaultAccount,
  deleteAsset,
  deleteAssetNode,
  deleteCaCert,
  deletePasskey,
  deletePolicyAcl,
  deleteUser,
  deleteVaultAccount,
  downloadAuditExportUrl,
  emergencyStopSession,
  fetchActiveSessions,
  fetchAdminDiagnostics,
  fetchAdminSettings,
  fetchAssetConnectProfile,
  fetchAuditEvents,
  fetchCaCerts,
  fetchStorageFiles,
  fetchUsers,
  initializeSetup,
  listGuestShares,
  listPasskeys,
  pauseSessionExit,
  resetUserMfa,
  revokeGuestShare,
  rotateSshCa,
  rotateSshHostKey,
  rotateVaultAccount,
  setupStatus,
  storageFileDownloadUrl,
  unlockSessionGuard,
  updateAdminSettings,
  updateAsset,
  updateAssetNode,
  updateUser,
  updateVaultAccount,
  uploadCaCert,
  upsertClipboardAcl,
} from "@/lib/api";

function mockOkJson(payload: unknown = { ok: true }) {
  const fn = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => payload,
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("Airlock v2.2.0 Admin & Operator API Contracts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete process.env.NEXT_PUBLIC_API_WS_URL;
  });

  it("builds WebSocket URLs honoring NEXT_PUBLIC_API_WS_URL, HTTPS/8443, and local dev HTTP", () => {
    process.env.NEXT_PUBLIC_API_WS_URL = "wss://gw.eigenia.internal/";
    expect(buildAirlockWsUrl("/ws/terminal/s1")).toBe("wss://gw.eigenia.internal/ws/terminal/s1");

    delete process.env.NEXT_PUBLIC_API_WS_URL;
    vi.stubGlobal("window", {
      location: { protocol: "https:", host: "airlock.example", hostname: "airlock.example", port: "443" },
    });
    expect(buildAirlockWsUrl("ws/rdp/s2")).toBe("wss://airlock.example/ws/rdp/s2");

    vi.stubGlobal("window", {
      location: { protocol: "http:", host: "localhost:8443", hostname: "localhost", port: "8443" },
    });
    expect(buildAirlockWsUrl("/ws/serial/s3")).toBe("wss://localhost:8443/ws/serial/s3");

    vi.stubGlobal("window", {
      location: { protocol: "http:", host: "127.0.0.1:4600", hostname: "127.0.0.1", port: "4600" },
    });
    expect(buildAirlockWsUrl("/ws/terminal/s4")).toBe("ws://127.0.0.1:8600/ws/terminal/s4");

    vi.stubGlobal("window", {
      location: { protocol: "http:", host: "127.0.0.1:4610", hostname: "127.0.0.1", port: "4610" },
    });
    expect(buildAirlockWsUrl("/ws/terminal/s5")).toBe("ws://127.0.0.1:8610/ws/terminal/s5");
  });

  it("sends max_bytes (not max_chars) in upsertClipboardAcl", async () => {
    const mockFetch = mockOkJson({ id: "clip-1", max_bytes: 8192 });
    await upsertClipboardAcl({
      id: "clip-1",
      name: "OT Paste Cap",
      zone: "ot-scada",
      allow_copy: true,
      allow_paste: false,
      max_bytes: 8192,
      enabled: true,
    });

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/backend/api/v1/policies/clipboard-acls");
    expect(init.method).toBe("POST");
    const parsed = JSON.parse(init.body as string);
    expect(parsed.max_bytes).toBe(8192);
    expect(parsed.max_chars).toBeUndefined();
  });

  it("calls setup status and initialize endpoints with X-Airlock-Bootstrap-Token", async () => {
    const mockFetch = mockOkJson({ setup_complete: true });
    await setupStatus();
    await initializeSetup(
      {
        admin_password: "SuperStrongPassword!2026",
        organization_name: "Eigenia Grid",
        public_url: "https://airlock.grid",
        sector_pack: "electric_coop",
        enroll_totp: true,
      },
      "boot-token-123"
    );

    expect(mockFetch.mock.calls[0][0]).toBe("/api/backend/api/v1/setup/status");
    expect(mockFetch.mock.calls[1][0]).toBe("/api/backend/api/v1/setup/initialize");
    expect(mockFetch.mock.calls[1][1].headers["X-Airlock-Bootstrap-Token"]).toBe("boot-token-123");
  });

  it("sends a headless setup initialize without admin_password", async () => {
    const mockFetch = mockOkJson({ setup_complete: true, admin_username: "admin" });
    await initializeSetup(
      {
        admin_username: "admin",
        organization_name: "Eigenia Grid",
        public_url: "https://airlock.grid",
      },
      "boot-token-123"
    );
    const body = JSON.parse(mockFetch.mock.calls[0][1].body as string);
    expect(body.admin_username).toBe("admin");
    expect("admin_password" in body).toBe(false);
  });

  it("calls admin settings, CA certs, diagnostics, and SSH rotation endpoints", async () => {
    const mockFetch = mockOkJson({});
    await fetchAdminSettings();
    await updateAdminSettings({ siem_syslog_format: "ocsf" });
    await fetchCaCerts();
    await uploadCaCert({ name: "Root CA", pem_bundle: "-----BEGIN CERTIFICATE-----" });
    await deleteCaCert("ca-1");
    await fetchAdminDiagnostics();
    await rotateSshHostKey();
    await rotateSshCa();

    expect(mockFetch.mock.calls.map((c) => [c[0], c[1]?.method ?? "GET"])).toEqual([
      ["/api/backend/api/v1/admin/settings", "GET"],
      ["/api/backend/api/v1/admin/settings", "PUT"],
      ["/api/backend/api/v1/admin/ca-certs", "GET"],
      ["/api/backend/api/v1/admin/ca-certs", "POST"],
      ["/api/backend/api/v1/admin/ca-certs/ca-1", "DELETE"],
      ["/api/backend/api/v1/admin/diagnostics", "GET"],
      ["/api/backend/api/v1/admin/ssh-host-keys/rotate", "POST"],
      ["/api/backend/api/v1/admin/ssh-ca/rotate", "POST"],
    ]);
  });

  it("calls user lifecycle, MFA reset, self password change, and passkey CRUD endpoints", async () => {
    const mockFetch = mockOkJson([]);
    await fetchUsers();
    await createUser({
      username: "op1",
      display_name: "Operator One",
      password: "StrongPassword!2026",
      role: "Operator",
      zones: ["ot-scada"],
    });
    await updateUser("op1", { role: "Approver", display_name: "Approver One" });
    await resetUserMfa("op1");
    await changeMyPassword({ current_password: "OldPassword!1", new_password: "NewPassword!2" });
    await listPasskeys("op1");
    await deletePasskey("cred/1");
    await deleteUser("op1");

    expect(mockFetch.mock.calls.map((c) => [c[0], c[1]?.method ?? "GET"])).toEqual([
      ["/api/backend/api/v1/auth/users", "GET"],
      ["/api/backend/api/v1/auth/users", "POST"],
      ["/api/backend/api/v1/auth/users/op1", "PATCH"],
      ["/api/backend/api/v1/auth/users/op1/reset-mfa", "POST"],
      ["/api/backend/api/v1/auth/users/me/password", "POST"],
      ["/api/backend/api/v1/auth/passkey/op1", "GET"],
      ["/api/backend/api/v1/auth/passkeys/cred%2F1", "DELETE"],
      ["/api/backend/api/v1/auth/users/op1", "DELETE"],
    ]);
  });

  it("calls asset node, asset v2.1 OT fields, connect-profile, and vault CRUD endpoints", async () => {
    const mockFetch = mockOkJson({});
    await createAssetNode({ id: "node-1", name: "Plant", path: "eigenia.plant", zone: "ot-scada" });
    await updateAssetNode("node-1", { name: "Plant Updated" });
    await deleteAssetNode("node-1");
    await createAsset({
      id: "ast:rtac",
      node_id: "node-1",
      name: "RTAC",
      address: "10.0.0.5:22",
      zone: "ot-scada",
      gateway: "native-ssh-gateway",
      protocols: ["ssh", "serial"],
      platform: "Linux",
      criticality: 95,
      read_only: true,
      http_url: "https://hmi.local",
      serial_host: "lab-serial-relay",
      serial_port: 2217,
      historian_engine: "postgres",
      historian_dsn_ref: "env:HIST_DSN",
      ssh_host_key_fingerprint: "SHA256:abc",
      rotation_protocol: "linux_ssh",
      rotation_meta: { port: 22 },
    });
    await updateAsset("ast:rtac", { criticality: 99 });
    await fetchAssetConnectProfile("ast:rtac");
    await deleteAsset("ast:rtac");
    await createVaultAccount({ asset_id: "ast:rtac", username: "maint", secret: "Secret!2026" });
    await updateVaultAccount("acc-1", { auto_rotate_after_use: true });
    await rotateVaultAccount("acc-1");
    await deleteVaultAccount("acc-1");

    expect(mockFetch.mock.calls.map((c) => [c[0], c[1]?.method ?? "GET"])).toEqual([
      ["/api/backend/api/v1/assets/nodes", "POST"],
      ["/api/backend/api/v1/assets/nodes/node-1", "PATCH"],
      ["/api/backend/api/v1/assets/nodes/node-1", "DELETE"],
      ["/api/backend/api/v1/assets", "POST"],
      ["/api/backend/api/v1/assets/ast%3Artac", "PATCH"],
      ["/api/backend/api/v1/assets/ast%3Artac/connect-profile", "GET"],
      ["/api/backend/api/v1/assets/ast%3Artac", "DELETE"],
      ["/api/backend/api/v1/vault/accounts", "POST"],
      ["/api/backend/api/v1/vault/accounts/acc-1", "PATCH"],
      ["/api/backend/api/v1/vault/accounts/acc-1/rotate", "POST"],
      ["/api/backend/api/v1/vault/accounts/acc-1", "DELETE"],
    ]);
  });

  it("calls policy delete, live session guard actions, audits, storage, and guest shares", async () => {
    const mockFetch = mockOkJson([]);
    await deletePolicyAcl("clipboard-acls", "clip-1");
    await fetchActiveSessions();
    await pauseSessionExit("sess:1", 90);
    await unlockSessionGuard("sess:1");
    await emergencyStopSession("sess:1", { confirm_ot_kill: true, reason: "Operator aborted" });
    await fetchAuditEvents();
    await fetchStorageFiles();
    await listGuestShares();
    await revokeGuestShare("share-1");

    expect(mockFetch.mock.calls.map((c) => [c[0], c[1]?.method ?? "GET"])).toEqual([
      ["/api/backend/api/v1/policies/clipboard-acls/clip-1", "DELETE"],
      ["/api/backend/api/v1/sessions/active", "GET"],
      ["/api/backend/api/v1/sessions/sess%3A1/pause-exit?extra_seconds=90", "POST"],
      ["/api/backend/api/v1/sessions/sess%3A1/unlock", "POST"],
      ["/api/backend/api/v1/sessions/sess%3A1/emergency-stop", "POST"],
      ["/api/backend/api/v1/audits/events", "GET"],
      ["/api/backend/api/v1/storage/files", "GET"],
      ["/api/backend/api/v1/single-use/shares", "GET"],
      ["/api/backend/api/v1/single-use/shares/share-1", "DELETE"],
    ]);

    expect(downloadAuditExportUrl("NERC_CIP", "json")).toBe(
      "/api/backend/api/v1/audits/export?framework=NERC_CIP&format=json"
    );
    expect(storageFileDownloadUrl("recordings/ssh sess 1.cast")).toBe(
      "/api/backend/api/v1/storage/files/recordings/ssh%20sess%201.cast/download"
    );
  });
});

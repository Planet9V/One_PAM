import { expect, test } from "@playwright/test";

test.describe("Eigenia Airlock v2.2.0 E2E", () => {
  test("navigates left-rail multi-page App Router routes cleanly without runtime errors", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
      if (res.url().endsWith("/favicon.ico") && res.status() >= 400) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto("/");
    await expect(page.getByText("Eigenia Airlock", { exact: true }).first()).toBeVisible();

    const navLabels = [
      "Access Graph & Workflows",
      "Onboarding Kanban",
      "Workspace & 1-Use",
      "Identity & 6-Digit TOTP",
      "Visual Workflows & JIT",
      "6 Policy ACL Engines",
      "Sessions & Qwen3",
      "Sentinel, MCP & Compliance",
      "Command Overview",
    ];
    for (const label of navLabels) {
      await page.getByRole("link", { name: label }).first().click();
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test("switches cleanly across all 6 European locales", async ({ page }) => {
    await page.goto("/");

    const expectations: Array<[string, string]> = [
      ["NL", "Overzicht"],
      ["DE", "Befehlsübersicht"],
      ["FR", "Vue d'Ensemble"],
      ["IT", "Panoramica"],
      ["ES", "Resumen"],
      ["EN", "Command Overview"],
    ];

    for (const [buttonLabel, expectedNav] of expectations) {
      await page.getByRole("button", { name: buttonLabel, exact: true }).click();
      await expect(page.getByRole("link", { name: expectedNav }).first()).toBeVisible();
    }
  });

  test("renders onboarding kanban and creates a CommandFilterACL rule on /policies", async ({
    page,
    request,
  }) => {
    await page.goto("/onboarding");
    await expect(page.getByText("Client Onboarding Kanban & Architecture Lines")).toBeVisible();

    const res = await request.get("/api/backend/api/v1/blueprint/export");
    expect(res.ok()).toBeTruthy();
    const bundle = await res.json();
    expect(bundle.organization).toBe("Eigenia Critical Infrastructure");
    expect(bundle.board.columns.length).toBe(5);

    await page.goto("/policies");
    await expect(page.getByText("6 ACL Engines Active")).toBeVisible();
    await page.getByPlaceholder("Rule Name (e.g. Block Reboot)").fill("Block Shutdown E2E");
    await page.getByPlaceholder(/Regex/i).fill("shutdown");
    await page.getByRole("button", { name: "Add Command ACL" }).click();
    await expect(page.getByText("Block Shutdown E2E")).toBeVisible();
  });

  test("launches live terminal with Copilot drawer and triggers Sentinel AUTO_KILL", async ({
    page,
  }) => {
    await page.goto("/workspace");
    await page.getByRole("button", { name: "Launch Live Terminal" }).first().click();

    await expect(page.getByText("open", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Copilot", exact: true }).click();
    await page
      .getByPlaceholder("Ask about locks, PLC health, or TOTP sync...")
      .fill("postgresql locks");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(page.getByText(/PostgreSQL/i).first()).toBeVisible();

    await page.getByRole("button", { name: "whoami", exact: true }).click();
    await expect(page.getByText("OBSERVE", { exact: true })).toHaveCount(0);

    const input = page.getByPlaceholder("Send command to Active Sentinel WS terminal...");
    await input.fill("rm -rf /");
    await page.getByRole("button", { name: "Run", exact: true }).click();

    await expect(page.getByText("AUTO_KILL", { exact: true })).toBeVisible();
    await expect(page.getByText("terminated", { exact: true })).toBeVisible();
  });

  test("completes local sign-in via /login and sign-out", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("link", { name: "Sign In" }).click();
    await page.waitForURL("**/login");
    await page.locator("#login-page-pass").fill("AirlockAdmin!2026");
    await page.getByRole("button", { name: "Sign In" }).click();

    // The default password is still in use, so sign-in lands on the password form first.
    await page.waitForURL("**/account?change-password=1");
    await expect(page.getByText("This account still uses its default password.")).toBeVisible();
    await expect(page.getByRole("link", { name: "admin (SystemAdmin)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign Out" })).toBeVisible();

    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page.getByRole("link", { name: "Sign In" })).toBeVisible();
  });

  test("renders dedicated full-page Eigenia login screen at /login", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("Eigenia Airlock Operator Sign-In")).toBeVisible();
    await expect(
      page.getByText("Local Sovereign Control Plane for Critical Infrastructure")
    ).toBeVisible();
    await page.locator("#login-page-pass").fill("AirlockAdmin!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("link", { name: "admin (SystemAdmin)" })).toBeVisible();
  });

  test("navigates v2.2.0 admin, approvals, audits, and account pages cleanly", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto("/login");
    await page.locator("#login-page-pass").fill("AirlockAdmin!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("link", { name: "admin (SystemAdmin)" })).toBeVisible();

    const routeChecks: Array<[string, string]> = [
      ["/admin/assets", "Asset Inventory & ltree Hierarchy Administration"],
      ["/admin/settings", "Control-Plane Settings, TLS Trust Store & Diagnostics"],
      ["/approvals", "4-Eyes Approvals & Live OT Session Guard Console"],
      ["/audits", "Audit Chain Explorer, Compliance Exports & Encrypted Artifacts"],
      ["/account", "My Account Security (Password, 6-Digit TOTP & FIDO2 Passkeys)"],
    ];

    for (const [route, expectedHeading] of routeChecks) {
      await page.goto(route);
      await expect(page.getByText(expectedHeading)).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});

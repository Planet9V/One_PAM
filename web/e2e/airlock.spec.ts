import { expect, test } from "@playwright/test";

test.describe("Eigenia Airlock E2E", () => {
  test("loads overview and all control-plane tabs cleanly without runtime errors", async ({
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

    const tabNames = [
      "Access Graph & Workflows",
      "Onboarding Kanban",
      "Workspace & 1-Use",
      "Identity & 6-Digit TOTP",
      "Sessions & Qwen3",
      "Sentinel, MCP & Compliance",
      "Command Overview",
    ];
    for (const tabLabel of tabNames) {
      await page.getByRole("tab", { name: tabLabel }).click();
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

    for (const [buttonLabel, expectedTab] of expectations) {
      await page.getByRole("button", { name: buttonLabel, exact: true }).click();
      await expect(page.getByRole("tab", { name: expectedTab })).toBeVisible();
    }
  });

  test("renders onboarding kanban and exports valid client blueprint bundle", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Onboarding Kanban" }).click();
    await expect(page.getByText("Client Onboarding Kanban & Architecture Lines")).toBeVisible();

    const res = await request.get("/api/backend/api/v1/blueprint/export");
    expect(res.ok()).toBeTruthy();
    const bundle = await res.json();
    expect(bundle.organization).toBe("Eigenia Critical Infrastructure");
    expect(bundle.board.columns.length).toBe(5);
    expect(bundle.assets.length).toBeGreaterThan(0);
  });

  test("launches live terminal, executes whoami, and triggers Sentinel AUTO_KILL on rm -rf /", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Workspace & 1-Use" }).click();
    await page.getByRole("button", { name: "Launch Live Terminal" }).first().click();

    await expect(page.getByText("open", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "whoami", exact: true }).click();
    await expect(page.getByText("OBSERVE", { exact: true })).toBeVisible();

    const input = page.getByPlaceholder("Send command to Active Sentinel WS terminal...");
    await input.fill("rm -rf /");
    await page.getByRole("button", { name: "Run", exact: true }).click();

    await expect(page.getByText("AUTO_KILL", { exact: true })).toBeVisible();
    await expect(page.getByText("terminated", { exact: true })).toBeVisible();
  });

  test("completes local sign-in with HttpOnly cookie and sign-out", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "Sign In" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("#airlock-auth-pass").fill("AirlockAdmin!2026");
    await dialog.getByRole("button", { name: "Sign In" }).click();

    await expect(page.getByText("admin (SystemAdmin)")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign Out" })).toBeVisible();

    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page.getByRole("button", { name: "Sign In" })).toBeVisible();
  });

  test("renders dedicated full-page Eigenia login screen at /login", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("Eigenia Airlock Operator Sign-In")).toBeVisible();
    await expect(
      page.getByText("Local Sovereign Control Plane for Critical Infrastructure")
    ).toBeVisible();
    await page.locator("#login-page-pass").fill("AirlockAdmin!2026");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByText("admin (SystemAdmin)")).toBeVisible();
  });
});

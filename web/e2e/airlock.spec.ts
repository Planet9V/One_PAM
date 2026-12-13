import { expect, test } from "@playwright/test";

test.describe("Eigenia Airlock v2.6.1 E2E", () => {
  test("navigates 5-room and admin App Router routes cleanly without runtime errors", async ({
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
      "Machines",
      "Approvals & Orders",
      "Rules & Safety",
      "Evidence & People",
      "Settings",
      "Account & MFA",
      "Home",
    ];
    for (const label of navLabels) {
      await page.getByRole("link", { name: label, exact: true }).first().click();
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test("switches cleanly across all 6 European locales", async ({ page }) => {
    await page.goto("/");

    const expectations: Array<[string, string]> = [
      ["NL", "Start"],
      ["DE", "Start"],
      ["FR", "Accueil"],
      ["IT", "Home"],
      ["ES", "Inicio"],
      ["EN", "Home"],
    ];

    const langTrigger = page.getByRole("combobox", { name: "Language" });
    for (const [localeLabel, expectedHomeLabel] of expectations) {
      await langTrigger.click();
      await page.getByRole("option", { name: localeLabel, exact: true }).click();
      await expect(
        page.getByRole("link", { name: expectedHomeLabel, exact: true }).first()
      ).toBeVisible();
    }
  });

  test("renders rollout checklist and creates a Command Safety rule on /policies", async ({
    page,
    request,
  }) => {
    await page.goto("/onboarding");
    await expect(page.getByText("Rollout Checklist & Architecture")).toBeVisible();

    const res = await request.get("/api/backend/api/v1/blueprint/export");
    expect(res.ok()).toBeTruthy();
    const bundle = await res.json();
    expect(bundle.organization).toBe("Eigenia Critical Infrastructure");
    expect(bundle.board.columns.length).toBe(5);

    await page.goto("/policies");
    await expect(page.getByText("Access Rules").first()).toBeVisible();
    await page.getByPlaceholder("Rule Name (e.g. Block Reboot)").fill("Block Shutdown E2E");
    await page.getByPlaceholder(/Command Pattern/i).fill("shutdown");
    await page.getByRole("button", { name: "Save Guardrail" }).click();
    await expect(page.getByText("Block Shutdown E2E")).toBeVisible();
  });

  test("launches live terminal with Airlock Assistant drawer and triggers Sentinel AUTO_KILL", async ({
    page,
  }) => {
    await page.goto("/workspace");

    const openTermBtn = page.getByRole("button", { name: "Open Terminal", exact: true });
    if (await openTermBtn.isVisible()) {
      await openTermBtn.click();
    } else {
      await page.getByRole("button", { name: /^Connect to / }).first().click();
    }

    await expect(page.getByText("open", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Ask AI", exact: true }).click();
    await page
      .getByPlaceholder("Ask about approvals, PLC telemetry, or sign-in...")
      .fill("postgresql locks");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(page.getByText(/PostgreSQL/i).first()).toBeVisible();

    await page.getByRole("button", { name: "whoami", exact: true }).click();
    await expect(page.getByText("OBSERVE", { exact: true })).toHaveCount(0);

    const input = page.getByPlaceholder("Run a command inside the monitored terminal...");
    await input.fill("rm -rf /");
    await page.getByRole("button", { name: "Run", exact: true }).click();

    await expect(page.getByText("AUTO_KILL", { exact: true })).toBeVisible();
    await expect(page.getByText("terminated", { exact: true })).toBeVisible();
  });

  test("completes local sign-in via Obsidian /login door and sign-out", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("SOVEREIGN ACCESS GATEWAY")).toBeVisible();
    const heading = page.getByRole("heading", { name: "Airlock: one door to your facility." });
    await expect(heading).toBeVisible();
    const fontStyle = await heading.evaluate((el) => getComputedStyle(el).fontStyle);
    expect(fontStyle).toBe("normal");

    await page.locator("#login-page-user").fill("admin");
    await page.locator("#login-page-pass").fill("AirlockAdmin!2026");
    await page.getByRole("button", { name: "Sign In", exact: true }).click();

    // The default password is still in use, so sign-in lands on the password form first.
    await page.waitForURL("**/account?change-password=1");
    await expect(page.getByText("This account still uses its default password.")).toBeVisible();
    await expect(page.getByRole("link", { name: "admin", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign Out", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await expect(page.getByRole("link", { name: "Sign In", exact: true })).toBeVisible();
  });

  test("navigates admin, approvals, evidence binder, and account pages cleanly", async ({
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
    await page.locator("#login-page-user").fill("admin");
    await page.locator("#login-page-pass").fill("AirlockAdmin!2026");
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page.getByRole("link", { name: "admin", exact: true })).toBeVisible();

    const routeChecks: Array<[string, string]> = [
      ["/admin/assets", "Asset Inventory & ltree Hierarchy Administration"],
      ["/admin/settings", "Settings, Trusted Certificates & System Health"],
      ["/approvals", "Approvals & Live Sessions"],
      ["/audits", "Evidence Binder"],
      ["/account", "My Account Security (Password, 6-Digit TOTP & FIDO2 Passkeys)"],
    ];

    for (const [route, expectedHeading] of routeChecks) {
      await page.goto(route);
      await expect(page.getByText(expectedHeading).first()).toBeVisible();
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});

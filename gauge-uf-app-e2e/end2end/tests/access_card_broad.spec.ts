import { test, expect, seedAuth, waitForHydrated } from "./fixtures";
import type { Page } from "@playwright/test";

// uf-product's Access card on the seeded Chronon job, served by Gauge. Each seed takes
// Everyone and Anyone signed in off the job and sets the switches the test asks for.

async function openCard(page: Page) {
  await page.goto("/e2e/access-card", { waitUntil: "domcontentloaded" });
  await waitForHydrated(page);
  await expect(page.getByTestId("access-card-rows")).toBeVisible({ timeout: 60_000 });
}

async function pickEveryone(page: Page) {
  await page.getByTestId("access-card-add").click();
  const fields = page.getByTestId("add-access-fields");
  await expect(fields).toBeVisible({ timeout: 15_000 });
  const input = fields.getByTestId("principal-picker").getByRole("combobox");
  await input.click();
  await input.fill("every");
  await page.getByRole("option", { name: /Everyone/ }).first().click();
  await expect(fields.getByTestId("principal-picker-pick")).toHaveAttribute("data-key", "broad:everyone");
}

test.describe("e2e.card.broad", () => {
  test("e2e.card.broad.everyone_locked_view_then_public", async ({ page }) => {
    await seedAuth(page, "admin", false, { broadAccess: ["everyone"] });
    await openCard(page);
    await pickEveryone(page);
    await expect(page.getByTestId("add-access-role-locked")).toBeVisible();
    await expect(page.getByTestId("add-access-role-help")).toContainText("only view");
    await page.getByTestId("add-access-save").click();
    await expect(page.getByTestId("broad-confirm")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("add-access-save").click();
    const row = page.locator('[data-testid="access-row"][data-key="broad:everyone"]');
    await expect(row).toBeVisible({ timeout: 60_000 });
    await expect(row.getByTestId("broad-marker")).toHaveText("Public");
    await expect(row.getByTestId("access-row-role")).toHaveText("Can view");
    await expect(page.getByTestId("access-card-broad-footnote")).toBeVisible();
  });

  test("e2e.card.broad.cancel_confirmation_makes_no_grant", async ({ page }) => {
    await seedAuth(page, "admin", false, { broadAccess: ["everyone"] });
    await openCard(page);
    await pickEveryone(page);
    await page.getByTestId("add-access-save").click();
    await expect(page.getByTestId("broad-confirm")).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("add-access-cancel").click();
    await expect(page.getByTestId("broad-confirm")).toHaveCount(0);
    await expect(page.getByTestId("add-access-role-locked")).toBeVisible();
    await page.getByTestId("add-access-cancel").click();
    await expect(page.locator('[data-testid="access-row"][data-key="broad:everyone"]')).toHaveCount(0);
  });

  test("e2e.card.broad.off_host_offers_nothing", async ({ page }) => {
    await seedAuth(page, "admin");
    await openCard(page);
    await page.getByTestId("access-card-add").click();
    const input = page.getByTestId("add-access-fields").getByTestId("principal-picker").getByRole("combobox");
    await input.click();
    await input.fill("every");
    await expect(page.getByRole("option", { name: /Everyone/ })).toHaveCount(0);
  });
});

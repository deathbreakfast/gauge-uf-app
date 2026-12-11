import { test, expect, seedAuth, waitForHydrated, pickerRow, searchPicker, clickRow } from "./fixtures";
import type { Page } from "@playwright/test";

// The host seeds a Chronon job, billing-rollup, whose bundle `admin` owns. Each seed takes
// Everyone and Anyone signed in off its permissions and sets the switches the test asks for.
const BOTH = ["everyone", "anyone_signed_in"] as const;
const PICKER = "gauge-give-access-picker";

async function openPermission(page: Page, id: string) {
  await page.goto(`/permission/permissions/${encodeURIComponent(id)}`, {
    waitUntil: "domcontentloaded",
  });
  await waitForHydrated(page);
  await expect(page.locator("#gauge-perm-give").getByRole("button", { name: "Give access" })).toBeVisible({
    timeout: 60_000,
  });
}

async function openGive(page: Page) {
  await page.locator("#gauge-perm-give").getByRole("button", { name: "Give access" }).click();
  await expect(page.getByTestId("gauge-give-access")).toBeVisible({ timeout: 15_000 });
}

/** Mark the page header; a remount drops the mark. */
async function markPage(page: Page) {
  await page.locator("#gauge-perm-detail-header").evaluate((el) => el.setAttribute("data-e2e-mark", "1"));
}

async function expectNoRemount(page: Page) {
  await expect(page.locator("#gauge-perm-detail-header")).toHaveAttribute("data-e2e-mark", "1");
}

async function pickBroad(page: Page, query: string, name: string) {
  const list = await searchPicker(page, PICKER, query);
  const row = pickerRow(list, name, true).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await clickRow(row);
}

test.describe("e2e.broad", () => {
  test("e2e.broad.off_host_offers_nothing", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin");
    await openPermission(page, fixtures.job_view_permission_id);
    await openGive(page);
    const list = await searchPicker(page, PICKER, "every");
    await expect(list.getByText("Broad access", { exact: true })).toHaveCount(0);
    await expect(pickerRow(list, "Everyone", true)).toHaveCount(0);
    await expect(page.getByTestId("gauge-broad-banner")).toHaveCount(0);
  });

  test("e2e.broad.edit_permission_dims_both", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin", false, { broadAccess: [...BOTH] });
    await openPermission(page, fixtures.job_edit_permission_id);
    await openGive(page);
    await expect(page.getByTestId("gauge-broad-reason")).toContainText(
      "Only View can go to Everyone and Anyone signed in.",
    );
    const list = await searchPicker(page, PICKER, "anyone");
    await expect(pickerRow(list, "Everyone", true).first()).toHaveAttribute("data-disabled", "true", {
      timeout: 30_000,
    });
    await expect(pickerRow(list, "Anyone signed in", true).first()).toHaveAttribute("data-disabled", "true");
  });

  test("e2e.broad.everyone_cancel_makes_no_grant", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin", false, { broadAccess: [...BOTH] });
    await openPermission(page, fixtures.job_view_permission_id);
    await openGive(page);
    await pickBroad(page, "every", "Everyone");
    await expect(page.getByTestId("gauge-broad-chosen")).toContainText("Only View.");
    await page.getByTestId("gauge-give-access-submit").click();
    const confirm = page.getByTestId("gauge-broad-confirm");
    await expect(confirm).toContainText("Anyone, including people who aren't signed in, will be able to see");
    await expect(confirm).toContainText("Next, confirm with your authenticator code.");
    await page.getByTestId("gauge-give-access-cancel").click();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByTestId("gauge-broad-chosen")).toBeVisible();
    await page.getByTestId("gauge-give-access-cancel").click();
    await expect(page.getByTestId("gauge-broad-banner")).toHaveCount(0);
  });

  test("e2e.broad.everyone_grant_then_make_private", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin", false, { broadAccess: [...BOTH] });
    await openPermission(page, fixtures.job_view_permission_id);
    await markPage(page);
    await openGive(page);
    await pickBroad(page, "every", "Everyone");
    await page.getByTestId("gauge-give-access-submit").click();
    await expect(page.getByTestId("gauge-give-access-submit")).toHaveText(/^Make .+ public$/);
    await page.getByTestId("gauge-give-access-submit").click();
    await expect(page.getByTestId("gauge-permission-notice")).toContainText("Give Everyone", {
      timeout: 60_000,
    });
    await expect(page.getByTestId("gauge-broad-banner")).toContainText("Everyone is on this permission's allow list");
    await expect(
      page.locator("#gauge-perm-detail-header").getByTestId("gauge-broad-marker"),
    ).toHaveText("Public");
    await expectNoRemount(page);

    await page.locator("#gauge-perm-tabs").getByRole("tab", { name: /Allow list/ }).click();
    const row = page.locator('[data-testid="gauge-perm-allow-row"][data-audience="everyone"]');
    await expect(row).toBeVisible({ timeout: 30_000 });
    await row.getByRole("button", { name: "Actions for Everyone" }).click();
    await page.getByRole("menuitem", { name: "Make private" }).click();
    await expect(page.getByTestId("gauge-broad-remove")).toContainText("People who aren't signed in lose access");
    await page.getByTestId("gauge-broad-remove-confirm").click();
    await expect(page.getByTestId("gauge-permission-notice")).toContainText("is private again", {
      timeout: 60_000,
    });
    await expect(page.getByTestId("gauge-broad-banner")).toHaveCount(0);
  });

  test("e2e.broad.signed_in_grant_shows_info", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin", false, { broadAccess: [...BOTH] });
    await openPermission(page, fixtures.job_view_permission_id);
    await openGive(page);
    await pickBroad(page, "signed", "Anyone signed in");
    await page.getByTestId("gauge-give-access-submit").click();
    await expect(page.getByTestId("gauge-broad-confirm")).toHaveAttribute("data-audience", "anyone_signed_in");
    await expect(page.getByTestId("gauge-give-access-submit")).toHaveText("Share with everyone signed in");
    await page.getByTestId("gauge-give-access-submit").click();
    await expect(page.getByTestId("gauge-broad-banner")).toContainText("Anyone signed in is on this permission's allow list", {
      timeout: 60_000,
    });
    await expect(
      page.locator("#gauge-perm-detail-header").getByTestId("gauge-broad-marker"),
    ).toHaveText("Signed in");
  });

  test("e2e.broad.activity_filter", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin", false, { broadAccess: ["everyone"] });
    await openPermission(page, fixtures.job_view_permission_id);
    await openGive(page);
    await pickBroad(page, "every", "Everyone");
    await page.getByTestId("gauge-give-access-submit").click();
    await page.getByTestId("gauge-give-access-submit").click();
    await expect(page.getByTestId("gauge-broad-banner")).toBeVisible({ timeout: 60_000 });
    await page.goto("/permission/activity?kind=broad", { waitUntil: "domcontentloaded" });
    await waitForHydrated(page);
    await expect(page.getByText(/Gave Everyone .+: people who aren't signed in can see it too/).first()).toBeVisible({
      timeout: 60_000,
    });
  });
});

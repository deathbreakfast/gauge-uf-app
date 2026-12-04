import {
  test,
  expect,
  seedAuth,
  waitForHydrated,
  ADMIN_AGENT_NAME,
  LOOKS,
  PEOPLE,
  clickRow,
  expectNoA11yViolations,
  pickPrincipal,
  pickerInput,
  pickerRow,
  searchPicker,
  stepUpDialog,
  totpCode,
  useLook,
} from "./fixtures";
import type { Page } from "@playwright/test";

const ALLOW_PICKER = "gauge-give-access-picker";

/** Seeded after 60 filler groups, so it sits past any first page of groups (see e2e_valence.rs). */
const NEWEST_PICKER_GROUP = "Yarrow Night Watch";

async function openPermission(page: Page, id: string) {
  await page.goto(`/permission/permissions/${encodeURIComponent(id)}`, {
    waitUntil: "domcontentloaded",
  });
  await waitForHydrated(page);
}

async function openTab(page: Page, name: RegExp) {
  await page.locator("#gauge-perm-tabs").getByRole("tab", { name }).click();
}

/** Add `who` to the allow list through Add to allow list (a recent code is on file). */
async function addToAllowList(page: Page, query: string, name: string) {
  await openTab(page, /Allow list/);
  const list = page.getByTestId("gauge-perm-allow");
  if ((await list.getByText(name).count()) > 0) return;
  await page.locator("#gauge-perm-allow-add").getByRole("button").click();
  const dialog = page.getByTestId("gauge-give-access");
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await pickPrincipal(page, "gauge-give-access-picker", query, name);
  await page.getByTestId("gauge-give-access-submit").click();
  await expect(page.getByTestId("gauge-permission-notice")).toBeVisible({ timeout: 60_000 });
  await openTab(page, /Allow list/);
  await expect(list.getByText(name).first()).toBeVisible({ timeout: 60_000 });
}

test.describe("e2e.perm.detail", () => {
  test("e2e.perm.detail.load_happy", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin");
    await openPermission(page, fixtures.release_permission_id);
    await expect(page.getByRole("heading", { name: "Approve releases" })).toBeVisible({
      timeout: 60_000,
    });
    // The description renders as Markdown, and the key shows as code.
    await expect(page.getByTestId("gauge-perm-description").locator("strong")).toHaveText("before");
    await expect(page.locator("#gauge-perm-detail-header").getByText("ApproveRelease", { exact: true })).toBeVisible();
    await expect(page.getByTestId("gauge-perm-facts").getByText("Owners of Approve releases")).toBeVisible();
    await expect(page.locator("#gauge-perm-give").getByRole("button", { name: "Give access" })).toBeVisible();
    // Created shows as an Orbital date, not raw RFC 3339 text.
    const created = page.getByTestId("gauge-perm-created");
    await expect(created.getByText("Created", { exact: true })).toBeVisible();
    await expect(created.locator("time[datetime]")).toBeVisible();
  });

  test("e2e.perm.detail.who_has_access_nested_path", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin");
    await openPermission(page, fixtures.release_permission_id);
    const who = page.getByTestId("gauge-perm-who");
    await expect(who.getByText(PEOPLE.kenji).first()).toBeVisible({ timeout: 60_000 });
    await expect(who.getByText("Through Release Captains › On-call SRE").first()).toBeVisible();
    await expect(who.getByText(PEOPLE.requestor).first()).toBeVisible();
  });

  test("e2e.perm.detail.give_access_suggests_group", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin");
    await openPermission(page, fixtures.release_permission_id);
    await page.locator("#gauge-perm-give").getByRole("button", { name: "Give access" }).click();
    const dialog = page.getByTestId("gauge-give-access");
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await pickPrincipal(page, "gauge-give-access-picker", "Otto", PEOPLE.outsider);
    const suggest = page.getByTestId("gauge-give-access-suggest");
    await expect(suggest.getByText("Release Captains already has this permission")).toBeVisible({
      timeout: 30_000,
    });
    await expect(dialog.getByText("Add Otto to Release Captains (suggested)")).toBeVisible();
    await expect(dialog.getByText("Put Otto on the allow list")).toBeVisible();
    await expect(page.getByTestId("gauge-give-access-submit")).toHaveText("Add to Release Captains");
    await page.getByRole("button", { name: "Cancel" }).last().click();
  });

  test("e2e.perm.detail.grant_and_remove_user", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin");
    await openPermission(page, fixtures.permission_id);
    await addToAllowList(page, "Rae", PEOPLE.requestor);
    const list = page.getByTestId("gauge-perm-allow");
    await expect(list.getByText("Removing one takes away only what comes from this list.", { exact: false })).toBeVisible();
    await list.getByRole("button", { name: new RegExp(`^Actions for ${PEOPLE.requestor}`) }).click();
    await page.getByRole("menuitem", { name: "Remove", exact: true }).click();
    const confirm = page.getByTestId("gauge-remove-confirm");
    await expect(confirm.getByTestId("gauge-remove-loses")).toContainText("Rae loses", { timeout: 30_000 });
    await expect(confirm.getByTestId("gauge-remove-loses")).toContainText("CanDeploy");
    await expect(confirm.getByTestId("gauge-remove-keeps")).toContainText("Rae keeps");
    await page.getByTestId("gauge-remove-confirm-button").click();
    await expect(page.getByTestId("gauge-permission-notice")).toContainText("is off the allow list", {
      timeout: 60_000,
    });
  });

  test("e2e.perm.detail.non_admin_sees_owner_line", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "outsider");
    await openPermission(page, fixtures.permission_id);
    await expect(page.getByTestId("gauge-perm-why-not").getByText("You don't have this permission")).toBeVisible({
      timeout: 60_000,
    });
    await expect(page.getByTestId("gauge-perm-owner-line")).toContainText(
      "Only the owners of this permission and Gauge admins can see who holds it.",
    );
    await expect(page.locator("#gauge-perm-request-access").getByRole("button", { name: "Request access" })).toBeVisible();
    await expect(page.locator("#gauge-perm-tabs")).toHaveCount(0);
    await expect(page.locator("#gauge-perm-give").getByRole("button")).toHaveCount(0);
  });

  test("e2e.perm.detail.request_empty_reason", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "outsider");
    await openPermission(page, fixtures.permission_id);
    const requestBtn = page.locator("#gauge-perm-request-access").getByRole("button");
    await expect(requestBtn).toBeVisible({ timeout: 60_000 });
    await requestBtn.click();
    const dialog = page.getByRole("dialog");
    // Runs before request_submit_happy: once outsider has asked, the dialog says so instead.
    await expect(dialog.getByTestId("gauge-request-facts")).toBeVisible({ timeout: 30_000 });
    await dialog.getByRole("button", { name: "Send request", exact: true }).click();
    await expect(dialog.getByText(/Say why you need it/i)).toBeVisible({ timeout: 30_000 });
  });

  test("e2e.perm.detail.request_submit_happy", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "outsider");
    await openPermission(page, fixtures.permission_id);
    const requestBtn = page.locator("#gauge-perm-request-access").getByRole("button");
    await expect(requestBtn).toBeVisible({ timeout: 60_000 });
    await requestBtn.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 15_000 });
    await dialog.locator("textarea").fill(`outsider needs access ${Date.now()}`);
    await dialog.getByRole("button", { name: "Send request", exact: true }).click();
    await expect(dialog.getByTestId("gauge-request-sent")).toBeVisible({ timeout: 60_000 });
    await expect(dialog.getByText(/^Request sent to /)).toBeVisible();
    await dialog.getByRole("button", { name: "Done", exact: true }).click();
    await expect(dialog).toHaveCount(0, { timeout: 60_000 });
  });

  test("e2e.perm.detail.not_found", async ({ page }) => {
    await seedAuth(page, "admin");
    await openPermission(page, "does-not-exist-xyz");
    const missing = page.getByTestId("gauge-permission-not-found");
    await expect(missing.getByText("No permission with that link")).toBeVisible({ timeout: 60_000 });
    await missing.getByRole("button", { name: "Back to Permissions" }).click();
    await expect(page).toHaveURL(/\/permission\/permissions$/);
  });

  test("e2e.perm.detail.delete_needs_key", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin");
    await openPermission(page, fixtures.release_permission_id);
    await page.locator("#gauge-perm-more").getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByTestId("gauge-perm-delete-confirm");
    await expect(confirm.getByText(/lose Approve releases, including everyone in Release Captains\./)).toBeVisible({
      timeout: 30_000,
    });
    await expect(confirm.getByText(/Code that checks ApproveRelease will refuse everyone except Super User/)).toBeVisible();
    const del = page.locator("#gauge-perm-delete").getByRole("button");
    await expect(del).toBeDisabled();
    await confirm.locator("input").fill("ApproveReleas");
    await expect(del).toBeDisabled();
    await confirm.locator("input").fill("ApproveRelease");
    await expect(del).toBeEnabled();
    await page.getByRole("button", { name: "Cancel" }).last().click();
  });

  test("e2e.perm.detail.activity_names_people", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin");
    await openPermission(page, fixtures.release_permission_id);
    await openTab(page, /Activity/);
    const activity = page.getByTestId("gauge-record-activity");
    await expect(activity.getByText(/Gave the group Release Captains Approve releases/).first()).toBeVisible({
      timeout: 60_000,
    });
    await expect(activity.getByText(PEOPLE.admin, { exact: false }).first()).toBeVisible();
    // Times go through Orbital Timestamp, never raw RFC 3339 text.
    await expect(activity.locator("time[datetime]").first()).toBeVisible();
    await expect(activity.getByText(/\d{4}-\d{2}-\d{2}T\d{2}:/)).toHaveCount(0);
  });

  test("e2e.perm.detail.wrong_code_sentence", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin", false, { stepUpWindow: "none" });
    await openPermission(page, fixtures.release_permission_id);
    await page.locator("#gauge-perm-give").getByRole("button", { name: "Give access" }).click();
    await pickPrincipal(page, "gauge-give-access-picker", "Otto", PEOPLE.outsider);
    await page.getByTestId("gauge-give-access-submit").click();
    const dialog = stepUpDialog(page);
    await expect(dialog.getByTestId("step-up-description")).toContainText(
      "Type the code from your authenticator app to confirm: Add Otto Outsider to Release Captains.",
      { timeout: 60_000 },
    );
    const wrong = totpCode() === "000000" ? "111111" : "000000";
    await dialog.getByTestId("step-up-totp").locator("input").fill(wrong);
    await dialog.getByTestId("step-up-submit").getByRole("button").click();
    await expect(dialog.getByTestId("step-up-error")).toContainText("That code didn't work.", {
      timeout: 30_000,
    });
    await expect(dialog.getByTestId("step-up-error")).toContainText("Codes change every 30 seconds");
    await expect(dialog.getByTestId("step-up-error")).not.toContainText("STEP_UP");
    await dialog.getByTestId("step-up-cancel").getByRole("button").click();
  });
});

/** Create a permission in Ops and land on its page. */
async function createPermission(page: Page, name: string) {
  await page.goto("/permission/create-permission", { waitUntil: "domcontentloaded" });
  await waitForHydrated(page);
  await page.locator("#gauge-create-perm-name input").fill(name);
  await page.getByLabel(/Description/i).fill("allow list picker e2e");
  await page.locator("select").first().selectOption({ label: "Ops" });
  await page.locator("#gauge-create-perm-submit").getByRole("button").click();
  await expect(page).toHaveURL(/\/permission\/permissions\/[^/]+$/, { timeout: 60_000 });
  await waitForHydrated(page);
}

/** Open the Allow list tab and its Add to allow list dialog. */
async function openAllowDialog(page: Page) {
  await openTab(page, /Allow list/);
  await page.locator("#gauge-perm-allow-add").getByRole("button").click();
  await expect(pickerInput(page, ALLOW_PICKER)).toBeVisible({ timeout: 60_000 });
}

test.describe("e2e.perm.note", () => {
  test("e2e.perm.note.person_dialog_note_in_activity", async ({ page }) => {
    test.setTimeout(150_000);
    await seedAuth(page, "admin");
    // No hyphens: the from-a-person search matches the permission's key.
    const name = `APNote${Date.now()}`;
    await createPermission(page, name);
    const permissionUrl = page.url();

    await page.goto("/permission/people/outsider", { waitUntil: "domcontentloaded" });
    await waitForHydrated(page);
    await page.locator("#gauge-person-give").getByRole("button", { name: "Give access" }).click();
    const dialog = page.getByTestId("gauge-give-person-access");
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    // No note field until a permission is chosen.
    await expect(page.getByTestId("gauge-give-person-note")).toHaveCount(0);
    await dialog.getByPlaceholder("Search groups and permissions by name").fill(name);
    await dialog.getByText(new RegExp(`^${name} \\(permission\\)`)).click();
    const note = page.getByTestId("gauge-give-person-note");
    await expect(note.getByText("Note for the activity log")).toBeVisible({ timeout: 30_000 });
    const why = `covering the release rota ${Date.now()}`;
    await note.locator("textarea").fill(why);
    await page.getByTestId("gauge-give-person-submit").click();
    await expect(page.getByTestId("gauge-person-notice")).toContainText(`${name} done.`, {
      timeout: 60_000,
    });

    await page.goto(permissionUrl, { waitUntil: "domcontentloaded" });
    await waitForHydrated(page);
    await openTab(page, /Activity/);
    await expect(page.getByTestId("gauge-record-activity-note").getByText(why)).toBeVisible({
      timeout: 60_000,
    });
  });

  test("e2e.perm.note.too_long_sad", async ({ page }) => {
    const { fixtures } = await seedAuth(page, "admin");
    await page.goto("/permission/people/outsider", { waitUntil: "domcontentloaded" });
    await waitForHydrated(page);
    await page.locator("#gauge-person-give").getByRole("button", { name: "Give access" }).click();
    const dialog = page.getByTestId("gauge-give-person-access");
    await dialog.getByPlaceholder("Search groups and permissions by name").fill(fixtures.permission_name);
    await dialog.getByText(new RegExp(`^${fixtures.permission_name} \\(permission\\)`)).click();
    const note = page.getByTestId("gauge-give-person-note");
    await note.locator("textarea").fill("x".repeat(2001));
    await expect(note.getByText("Keep the note to 2000 characters or fewer.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("gauge-give-person-submit")).toBeDisabled();
  });
});

for (const look of LOOKS) {
  test.describe(`e2e.perm.allow_picker [${look}]`, () => {
    test.beforeEach(async ({ page }) => {
      test.setTimeout(150_000);
      await seedAuth(page, "admin");
      await useLook(page, look);
    });

    test(`e2e.perm.allow_picker.finds_group_past_first_page [${look}]`, async ({ page }) => {
      await createPermission(page, `AP-Group-${look}-${Date.now()}`);
      await openAllowDialog(page);
      // Part of the name, any case: the picker asks Gauge as you type.
      const list = await searchPicker(page, ALLOW_PICKER, "night wat");
      const row = pickerRow(list, NEWEST_PICKER_GROUP, true).first();
      await expect(row).toBeVisible({ timeout: 30_000 });
      await expectNoA11yViolations(page, `allow list group search (${look})`);
      await clickRow(row);
      await page.getByTestId("gauge-give-access-submit").click();
      await expect(page.getByTestId("gauge-permission-notice")).toBeVisible({ timeout: 60_000 });
      await openTab(page, /Allow list/);
      await expect(
        page.getByTestId("gauge-perm-allow").getByText(NEWEST_PICKER_GROUP, { exact: true }),
      ).toBeVisible({ timeout: 60_000 });
    });

    test(`e2e.perm.allow_picker.adds_service_user_by_handle [${look}]`, async ({ page }) => {
      const { fixtures } = await seedAuth(page, "admin");
      const handle = fixtures.foreign_service_user_handle;
      await createPermission(page, `AP-SU-${look}-${Date.now()}`);
      await openAllowDialog(page);
      // The picker matches the handle as typed; a leading "@" finds nothing yet (lepton-app's
      // service user search doesn't drop it).
      const list = await searchPicker(page, ALLOW_PICKER, handle);
      const row = list
        .locator('[data-testid="person-picker-row"][data-kind="service_user"]')
        .filter({ hasText: ADMIN_AGENT_NAME })
        .first();
      await expect(row).toBeVisible({ timeout: 30_000 });
      await expectNoA11yViolations(page, `allow list service user search (${look})`);
      await clickRow(row);
      // Add to allow list puts a service user straight on the list; no group needed.
      await expect(page.getByText("Service users get permissions by joining a group", { exact: false })).toHaveCount(0);
      await page.getByTestId("gauge-give-access-submit").click();
      await expect(page.getByTestId("gauge-permission-notice")).toBeVisible({ timeout: 60_000 });
      await openTab(page, /Allow list/);
      const allow = page.getByTestId("gauge-perm-allow");
      await expect(allow.getByText(handle, { exact: false }).first()).toBeVisible({ timeout: 60_000 });

      // And off again from its row menu.
      await allow.getByRole("button", { name: new RegExp(`^Actions for .*${handle}`) }).first().click();
      await page.getByRole("menuitem", { name: "Remove", exact: true }).click();
      await page.getByTestId("gauge-remove-confirm-button").click();
      await expect(page.getByTestId("gauge-permission-notice")).toContainText("is off the allow list", {
        timeout: 60_000,
      });
      await expect(allow.getByText(handle, { exact: false })).toHaveCount(0, { timeout: 60_000 });
    });
  });
}

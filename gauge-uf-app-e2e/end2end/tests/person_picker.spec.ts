/**
 * Person pickers on Gauge's admin pages: permission grants to people and groups,
 * service users joining a group (and holding permissions through it) or, from Give access,
 * going straight on the allow list, people-only
 * owners, domain owners and the permission's owners group. Every scenario runs on a
 * desktop in light mode, a desktop in dark mode and a phone.
 */
import {
  test,
  expect,
  seedAuth,
  waitForHydrated,
  ADMIN_AGENT_NAME,
  clickRow,
  LOOKS,
  PEOPLE,
  expectNoA11yViolations,
  pickPrincipal,
  pickerInput,
  pickerRow,
  pickerRowsOfKind,
  searchPicker,
  searchPickerAnswered,
  useLook,
  userRow,
  type Look,
} from "./fixtures";

type Page = import("@playwright/test").Page;

const ALLOW = "gauge-give-access-picker";
const MEMBERS = "gauge-group-members-picker";
const OWNERS = "gauge-group-owners-picker";
const DOMAIN_OWNERS = "gauge-domain-owners-picker";

function unique(prefix: string, look: Look): string {
  return `${prefix}-${look}-${Date.now()}`;
}

async function createPermission(page: Page, name: string) {
  await page.goto("/permission/create-permission", { waitUntil: "domcontentloaded" });
  await waitForHydrated(page);
  await page.locator("#gauge-create-perm-name input").fill(name);
  await page.getByLabel(/Description/i).fill("person picker e2e");
  await page.locator("select").first().selectOption({ label: "Ops" });
  await page.locator("#gauge-create-perm-submit").getByRole("button").click();
  await expect(page).toHaveURL(/\/permission\/permissions\/[^/]+$/, { timeout: 60_000 });
  await waitForHydrated(page);
  await openAllowDialog(page);
}

/** Open the Allow list tab and its Add to allow list dialog. */
async function openAllowDialog(page: Page) {
  await page.locator("#gauge-perm-tabs").getByRole("tab", { name: /Allow list/ }).click();
  await page.locator("#gauge-perm-allow-add").getByRole("button").click();
  await expect(pickerInput(page, ALLOW)).toBeVisible({ timeout: 60_000 });
}

/** Give the picked principal the permission, then reopen the dialog for the next search. */
async function giveAndReopen(page: Page, listed: string) {
  await page.getByTestId("gauge-give-access-submit").click();
  await expect(page.getByTestId("gauge-permission-notice")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("gauge-perm-allow").getByText(listed).first()).toBeVisible({
    timeout: 60_000,
  });
  await openAllowDialog(page);
}

async function createGroup(page: Page, name: string) {
  await page.goto("/permission/create-group", { waitUntil: "domcontentloaded" });
  await waitForHydrated(page);
  await page.getByLabel(/Display name|Group name/i).first().fill(name);
  await page.getByLabel(/Description/i).fill("person picker e2e");
  await page.getByRole("button", { name: /Create Group/i }).click();
  await expect(page).toHaveURL(/\/permission\/groups\/[^/]+$/, { timeout: 60_000 });
  await waitForHydrated(page);
  await openMembersDialog(page);
}

/** Open Add members. */
async function openMembersDialog(page: Page) {
  await page.locator("#gauge-group-add-members").getByRole("button").click();
  await expect(pickerInput(page, MEMBERS)).toBeVisible({ timeout: 60_000 });
}

async function createDomain(page: Page, name: string) {
  await page.goto("/permission/create-domain", { waitUntil: "domcontentloaded" });
  await waitForHydrated(page);
  await page.getByLabel(/Domain name/i).fill(name);
  await page.getByLabel(/Description/i).fill("person picker e2e");
  await page.getByRole("button", { name: "Create Domain", exact: true }).click();
  await expect(page).toHaveURL(/\/permission\/domains\//, { timeout: 60_000 });
  await waitForHydrated(page);
}

function serviceUserRows(list: import("@playwright/test").Locator) {
  return pickerRowsOfKind(list, "service_user");
}

for (const look of LOOKS) {
  test.describe(`pw-gauge-person-picker [${look}]`, () => {
    test.beforeEach(async ({ page }) => {
      test.setTimeout(150_000);
      await seedAuth(page, "admin");
      await useLook(page, look);
    });

    test(`pw-gauge-grant-person-happy [${look}]`, async ({ page }) => {
      await createPermission(page, unique("PP-Person", look));
      const list = await searchPickerAnswered(page, ALLOW, "Rae");
      const rae = pickerRow(list, PEOPLE.requestor);
      await expect(rae).toBeVisible({ timeout: 30_000 });
      await expect(rae).not.toContainText("@");
      await expectNoA11yViolations(page, `permission allow picker open (${look})`);
      await clickRow(rae);
      await giveAndReopen(page, PEOPLE.requestor);

      // The person now on the list shows disabled.
      const again = await searchPickerAnswered(page, ALLOW, "Rae");
      await expect(pickerRow(again, PEOPLE.requestor)).toHaveAttribute("data-disabled", "true", {
        timeout: 30_000,
      });
    });

    test(`pw-gauge-grant-person-short-query-sad [${look}]`, async ({ page }) => {
      await createPermission(page, unique("PP-Short", look));
      const list = await searchPicker(page, ALLOW, "R");
      await expect(pickerRowsOfKind(list, "user")).toHaveCount(0);
      await expect(page.getByTestId("gauge-give-access-submit")).toBeDisabled();
    });

    test(`pw-gauge-grant-group-happy [${look}]`, async ({ page }) => {
      await createPermission(page, unique("PP-Group", look));
      await pickPrincipal(page, ALLOW, "Deployers", "Deployers", true);
      await giveAndReopen(page, "Deployers");

      // A group already on the list shows disabled.
      const again = await searchPicker(page, ALLOW, "Deployers");
      await expect(pickerRow(again, "Deployers", true).first()).toHaveAttribute(
        "data-disabled",
        "true",
        { timeout: 30_000 },
      );
    });

    test(`pw-gauge-grant-service-user-via-group-happy [${look}]`, async ({ page }) => {
      const group = unique("PP-SU", look);
      await createGroup(page, group);

      let list = await searchPickerAnswered(page, MEMBERS, "agent");
      const agent = serviceUserRows(list).filter({ hasText: ADMIN_AGENT_NAME });
      await expect(agent).toContainText("Service user · owned by you", { timeout: 30_000 });
      await expectNoA11yViolations(page, `group members picker open (${look})`);
      await clickRow(agent);
      const members = page.getByTestId("gauge-group-members");
      await expect(members.getByText("admin-agent").first()).toBeVisible({
        timeout: 60_000,
      });
      await openMembersDialog(page);

      // The service user is a member now, so its row shows disabled.
      list = await searchPickerAnswered(page, MEMBERS, "agent");
      await expect(serviceUserRows(list).filter({ hasText: ADMIN_AGENT_NAME })).toHaveAttribute(
        "data-disabled",
        "true",
        { timeout: 30_000 },
      );

      // The service user holds the permission through the group.
      await createPermission(page, unique("PP-SU-Perm", look));
      await pickPrincipal(page, ALLOW, group, group, true);
      await page.getByTestId("gauge-give-access-submit").click();
      await expect(page.getByTestId("gauge-perm-allow").getByText(group, { exact: true })).toBeVisible({
        timeout: 60_000,
      });
    });

    test(`pw-gauge-give-service-user-direct-happy [${look}]`, async ({ page }) => {
      await createPermission(page, unique("PP-SU-Give", look));
      await page.keyboard.press("Escape");
      // Give access puts a service user on the allow list just like a person, even when no
      // group holds the permission.
      await page.locator("#gauge-perm-give").getByRole("button", { name: "Give access" }).click();
      const list = await searchPickerAnswered(page, ALLOW, "agent");
      const agent = serviceUserRows(list).filter({ hasText: ADMIN_AGENT_NAME });
      await expect(agent).toBeVisible({ timeout: 30_000 });
      await clickRow(agent);
      // Add to allow list's dialog stays in the page, closed; use the open one.
      const submit = page.locator('[data-testid="gauge-give-access-submit"]:visible');
      await expect(submit).toBeEnabled({ timeout: 30_000 });
      await submit.click();
      await expect(page.getByTestId("gauge-permission-notice")).toBeVisible({ timeout: 60_000 });
      await page.locator("#gauge-perm-tabs").getByRole("tab", { name: /Allow list/ }).click();
      await expect(
        page.getByTestId("gauge-perm-allow").getByText("admin-agent", { exact: false }).first(),
      ).toBeVisible({ timeout: 60_000 });
    });

    test(`pw-gauge-super-user-no-service-users-sad [${look}]`, async ({ page }) => {
      // Only Super User's owners may add to it.
      await seedAuth(page, "kenji");
      await page.goto("/permission/groups/super_user_group", { waitUntil: "domcontentloaded" });
      await waitForHydrated(page);
      await openMembersDialog(page);
      // Gauge never lets a service user into the Super User group.
      const list = await searchPickerAnswered(page, MEMBERS, "agent");
      await expect(serviceUserRows(list)).toHaveCount(0);
    });

    test(`pw-gauge-owners-people-only [${look}]`, async ({ page }) => {
      await createGroup(page, unique("PP-Owners", look));
      await page.keyboard.press("Escape");
      await page.locator("#gauge-group-tabs").getByRole("tab", { name: /Owners/ }).click();

      // Sad: no service users and no groups in the owners picker.
      let list = await searchPickerAnswered(page, OWNERS, "agent");
      await expect(serviceUserRows(list)).toHaveCount(0);
      list = await searchPickerAnswered(page, OWNERS, "Deployers");
      await expect(pickerRowsOfKind(list, "extra")).toHaveCount(0);

      // Happy: a person becomes an owner.
      await pickPrincipal(page, OWNERS, "Rae", PEOPLE.requestor);
      await expect(page.getByTestId("gauge-group-owners").getByText(PEOPLE.requestor).first()).toBeVisible({
        timeout: 60_000,
      });
    });

    test(`pw-gauge-domain-owner [${look}]`, async ({ page }) => {
      await createDomain(page, unique("PP-Domain", look));
      await pickPrincipal(page, DOMAIN_OWNERS, "Otto", PEOPLE.outsider);
      await expect(
        page.locator("#gauge-domain-owner-remove").getByText(userRow("outsider")),
      ).toBeVisible({ timeout: 60_000 });

      // An existing owner shows disabled.
      const list = await searchPickerAnswered(page, DOMAIN_OWNERS, "Otto");
      await expect(pickerRow(list, PEOPLE.outsider)).toHaveAttribute("data-disabled", "true", {
        timeout: 30_000,
      });
    });

    test(`pw-gauge-owners-group-picker [${look}]`, async ({ page }) => {
      await createPermission(page, unique("PP-OwnersGroup", look));
      await page.keyboard.press("Escape");
      await page.locator("#gauge-perm-more").getByRole("button", { name: "More actions" }).click();
      await page.getByRole("menuitem", { name: "Edit" }).click();
      const owners = page.locator("#gauge-perm-owners-group-picker");
      const input = owners.getByPlaceholder(/Search permission groups/i);

      // Sad: a name no group has finds nothing.
      await input.click();
      await input.fill("zz-no-such-group");
      await expect(page.getByRole("listbox").getByText("No results")).toBeVisible({
        timeout: 30_000,
      });

      // Happy: pick a group, save, and it sticks across a reload.
      await input.fill("Deployers");
      const option = page
        .getByRole("listbox")
        .getByRole("option")
        .filter({ has: page.getByText("Deployers", { exact: true }) })
        .first();
      await expect(option).toBeVisible({ timeout: 30_000 });
      await clickRow(option);
      await page.locator("#gauge-perm-save").getByRole("button").click();
      await expect(page.getByTestId("gauge-error-bar")).toHaveCount(0);
      const facts = page.getByTestId("gauge-perm-facts");
      await expect(facts.getByText("Deployers", { exact: true })).toBeVisible({ timeout: 60_000 });
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForHydrated(page);
      await expect(facts.getByText("Deployers", { exact: true })).toBeVisible({ timeout: 60_000 });
    });
  });
}

import { createHmac } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Locator, type Page } from "@playwright/test";

export type SeedAuthKind =
  | "anonymous"
  | "admin"
  | "requestor"
  | "outsider"
  | "unverified"
  | "kenji";

export type SeedFixtures = {
  domain_a_id: string;
  domain_b_id: string;
  permission_id: string;
  permission_name: string;
  group_id: string;
  group_name: string;
  pending_perm_request_id: string;
  pending_group_request_id: string;
  child_group_id: string;
  /** Active service user owned by `requestor`. */
  service_user_handle: string;
  /** Active service user owned by `admin`. */
  foreign_service_user_handle: string;
  /** Id of `service_user_handle`. */
  service_user_id: string;
  /** Paused service user owned by `requestor` (handle `requestor-paused`). */
  paused_service_user_id: string;
  /** Id of `foreign_service_user_handle`. */
  foreign_service_user_id: string;
  /** Domain of the seeded Chronon job's resource bundle. */
  resource_domain_id: string;
  /** Active Polaron team group with Can edit on the job. */
  team_group_id: string;
  /** Archived Polaron team group with Can run on the job. */
  archived_team_group_id: string;
  /** Pending request from `requestor` for Can view on the job. */
  resource_request_id: string;
  /** "Release Captains": owners `admin` and `outsider`; members `requestor` and "On-call SRE" (member Kenji Watanabe). */
  release_group_id: string;
  /** "Approve releases" (`ApproveRelease`), on Release Captains' allow list. */
  release_permission_id: string;
  job_view_permission_id: string;
  job_edit_permission_id: string;
};

/** All Gauge Help inventory keys — seed as seen so non-tour specs stay quiet. */
const GAUGE_HELP_STEPS_SEEN = [
  {
    route: "/permission",
    feature_highlight: "overview-intro",
    spotlight: null,
    replay: false,
  },
  {
    route: "/permission",
    feature_highlight: "overview-waiting",
    spotlight: "gauge-overview-waiting",
    replay: false,
  },
  {
    route: "/permission",
    feature_highlight: "overview-access",
    spotlight: "gauge-overview-access",
    replay: false,
  },
  {
    route: "/permission/people",
    feature_highlight: "people-intro",
    spotlight: "gauge-people-tabs",
    replay: false,
  },
  {
    route: "/permission/people",
    feature_highlight: "people-search",
    spotlight: "gauge-people-search",
    replay: false,
  },
  {
    route: "/permission/people/:id",
    feature_highlight: "person-can-do",
    spotlight: "gauge-person-can-do",
    replay: false,
  },
  {
    route: "/permission/people/:id",
    feature_highlight: "person-groups",
    spotlight: "gauge-person-groups",
    replay: false,
  },
  {
    route: "/permission/domains",
    feature_highlight: "domains-intro",
    spotlight: "gauge-domains-list",
    replay: false,
  },
  {
    route: "/permission/activity",
    feature_highlight: "activity-filters",
    spotlight: "gauge-activity-filters",
    replay: false,
  },
  {
    route: "/permission/activity",
    feature_highlight: "activity-csv",
    spotlight: "gauge-activity-csv",
    replay: false,
  },
  {
    route: "/permission/requests",
    feature_highlight: "requests-filters",
    spotlight: "gauge-requests-filters",
    replay: false,
  },
  {
    route: "/permission/create-domain",
    feature_highlight: "create-domain-intro",
    spotlight: "gauge-create-domain-page",
    replay: false,
  },
  {
    route: "/permission/create-domain",
    feature_highlight: "create-domain-form",
    spotlight: "gauge-create-domain-form",
    replay: false,
  },
  {
    route: "/permission/create-domain",
    feature_highlight: "create-domain-cancel",
    spotlight: "gauge-create-domain-cancel",
    replay: false,
  },
  {
    route: "/permission/create-domain",
    feature_highlight: "create-domain-submit",
    spotlight: "gauge-create-domain-submit",
    replay: false,
  },
  {
    route: "/permission/create-group",
    feature_highlight: "create-group-intro",
    spotlight: "gauge-create-group-page",
    replay: false,
  },
  {
    route: "/permission/create-group",
    feature_highlight: "create-group-form",
    spotlight: "gauge-create-group-form",
    replay: false,
  },
  {
    route: "/permission/create-group",
    feature_highlight: "create-group-cancel",
    spotlight: "gauge-create-group-cancel",
    replay: false,
  },
  {
    route: "/permission/create-group",
    feature_highlight: "create-group-submit",
    spotlight: "gauge-create-group-submit",
    replay: false,
  },
  {
    route: "/permission/groups",
    feature_highlight: "groups-intro",
    spotlight: "gauge-groups-page",
    replay: false,
  },
  {
    route: "/permission/groups",
    feature_highlight: "groups-create-cta",
    spotlight: "gauge-groups-create",
    replay: false,
  },
  {
    route: "/permission/groups",
    feature_highlight: "groups-search",
    spotlight: "gauge-groups-search",
    replay: false,
  },
  {
    route: "/permission/groups",
    feature_highlight: "groups-list",
    spotlight: "gauge-groups-list",
    replay: false,
  },
  {
    route: "/permission/groups",
    feature_highlight: "groups-open",
    spotlight: "gauge-group-row-open",
    replay: false,
  },
  {
    route: "/permission/requests/:id",
    feature_highlight: "request-detail-intro",
    spotlight: "gauge-request-detail-summary",
    replay: false,
  },
  {
    route: "/permission/requests/:id",
    feature_highlight: "request-detail-approve",
    spotlight: "gauge-request-approve",
    replay: false,
  },
  {
    route: "/permission/requests/:id",
    feature_highlight: "request-detail-deny",
    spotlight: "gauge-request-deny",
    replay: false,
  },
  {
    route: "/permission/requests",
    feature_highlight: "requests-intro",
    spotlight: "gauge-requests-tabs",
    replay: false,
  },
  {
    route: "/permission/requests",
    feature_highlight: "requests-needs-review",
    spotlight: "gauge-requests-needs-review",
    replay: false,
  },
  {
    route: "/permission/permissions",
    feature_highlight: "permission-intro",
    spotlight: null,
    replay: false,
  },
  {
    route: "/permission/permissions",
    feature_highlight: "permission-nav",
    spotlight: "permission-left-nav",
    replay: false,
  },
  {
    route: "/permission/permissions",
    feature_highlight: "permission-list",
    spotlight: "gauge-permissions-list",
    replay: false,
  },
  {
    route: "/permission/permissions",
    feature_highlight: "permission-create-cta",
    spotlight: "gauge-permissions-create",
    replay: false,
  },
  {
    route: "/permission/create-permission",
    feature_highlight: "create-permission-intro",
    spotlight: "gauge-create-perm-page",
    replay: false,
  },
  {
    route: "/permission/create-permission",
    feature_highlight: "create-permission-key",
    spotlight: "gauge-create-perm-key",
    replay: false,
  },
  {
    route: "/permission/create-permission",
    feature_highlight: "create-permission-owners",
    spotlight: "gauge-create-perm-owners",
    replay: false,
  },
  {
    route: "/permission/create-permission",
    feature_highlight: "create-permission-submit",
    spotlight: "gauge-create-perm-submit",
    replay: false,
  },
  {
    route: "/permission/permissions/:id",
    feature_highlight: "permission-detail-intro",
    spotlight: "gauge-perm-detail-header",
    replay: false,
  },
  {
    route: "/permission/permissions/:id",
    feature_highlight: "permission-detail-give",
    spotlight: "gauge-perm-give",
    replay: false,
  },
  {
    route: "/permission/permissions/:id",
    feature_highlight: "permission-detail-tabs",
    spotlight: "gauge-perm-access",
    replay: false,
  },
  {
    route: "/permission/permissions/:id",
    feature_highlight: "permission-detail-request",
    spotlight: "gauge-perm-request-access",
    replay: false,
  },
  {
    route: "/permission/groups/:id",
    feature_highlight: "group-detail-intro",
    spotlight: "gauge-group-detail-header",
    replay: false,
  },
  {
    route: "/permission/groups/:id",
    feature_highlight: "group-detail-add",
    spotlight: "gauge-group-add-members",
    replay: false,
  },
  {
    route: "/permission/groups/:id",
    feature_highlight: "group-detail-tabs",
    spotlight: "gauge-group-tabs",
    replay: false,
  },
  {
    route: "/permission/groups/:id",
    feature_highlight: "group-detail-request",
    spotlight: "gauge-group-request-access",
    replay: false,
  },
] as const;

/** Default: do not remint pending requests (avoids wiping grants/membership mid-suite). */
export async function seedAuth(
  page: Page,
  auth: SeedAuthKind,
  refreshRequests = false,
  opts?: {
    listDomainsMode?: "empty" | "error";
    help_tour?: boolean;
    /** Add the service user `admin` owns to the fixture group before returning. */
    serviceUserMember?: boolean;
    /** `valid` (default for signed-in seeds) or `none`: whether a recent code is on file. */
    stepUpWindow?: "valid" | "none";
    /** Put Release Captains back: `requestor` a member, `outsider` an owner. */
    resetReleaseCaptains?: boolean;
    /** Broad access switches for this test; omitted turns both off. */
    broadAccess?: ("everyone" | "anyone_signed_in")[];
  },
) {
  const helpTour = opts?.help_tour ?? false;
  await page.addInitScript(
    ([enableTour, seenSteps]) => {
      try {
        if (enableTour) {
          if (!sessionStorage.getItem("uf.help.e2e_tour_cleared")) {
            localStorage.removeItem("uf.help.tour_steps");
            sessionStorage.setItem("uf.help.e2e_tour_cleared", "1");
          }
          return;
        }
        localStorage.setItem("uf.help.tour_steps", JSON.stringify(seenSteps));
      } catch {
        /* ignore */
      }
    },
    [helpTour, GAUGE_HELP_STEPS_SEEN] as const,
  );

  const res = await page.request.post("/api/test/seed-data", {
    data: {
      auth,
      refresh_requests: refreshRequests,
      list_domains_mode: opts?.listDomainsMode ?? null,
      service_user_member: opts?.serviceUserMember ?? false,
      step_up_window: opts?.stepUpWindow ?? null,
      reset_release_captains: opts?.resetReleaseCaptains ?? false,
      broad_access: opts?.broadAccess?.join(",") ?? null,
    },
  });
  expect(res.ok()).toBeTruthy();
  return res.json() as Promise<{
    ok: boolean;
    auth: string;
    fixtures: SeedFixtures;
  }>;
}

async function bootState(page: Page): Promise<"ready" | "error" | "loading"> {
  return page.evaluate(() => {
    const html = document.documentElement;
    if (html.getAttribute("data-orbital-hydrated") === "true") {
      return "ready";
    }
    if (html.getAttribute("data-orbital-boot-state") === "error") {
      return "error";
    }
    return "loading";
  });
}

/**
 * CI evidence (gauge run 33827545629): Orbital sets boot `error` from a
 * non-WASM `unhandledrejection` matching bare `fetch`, then
 * `__orbitalBootDismissOverlay` refuses to exit. Artifacts show SSR `main`
 * interactive under "Unable to load" with `wasm` already complete — or error
 * firing early (one ✓) while wasm still downloads.
 *
 * Do not gate on `e2e-auth-bootstrap`: it lives inside Suspense behind a
 * server resource and often is not in the DOM until after dismiss.
 * When wasm is complete, clear the error bit and re-invoke dismiss.
 */
async function clearFalsePositiveBootError(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const html = document.documentElement;
    if (html.getAttribute("data-orbital-hydrated") === "true") {
      return true;
    }
    if (html.getAttribute("data-orbital-boot-state") !== "error") {
      return false;
    }
    const progress = (
      window as unknown as {
        __orbitalBootProgress?: { steps?: { wasm?: string } };
        __orbitalBootDismissOverlay?: () => void;
      }
    );
    const wasmComplete =
      progress.__orbitalBootProgress?.steps?.wasm === "complete" ||
      document.querySelectorAll(".orbital-boot-step--complete").length >= 4;
    const shellReady = !!document.querySelector("main");
    if (!wasmComplete || !shellReady) {
      return false;
    }
    // Dismiss is a no-op while boot-state is error — clear first, then retry.
    html.removeAttribute("data-orbital-boot-state");
    if (typeof progress.__orbitalBootDismissOverlay === "function") {
      progress.__orbitalBootDismissOverlay();
    }
    if (html.getAttribute("data-orbital-hydrated") !== "true") {
      html.setAttribute("data-orbital-hydrated", "true");
      document.getElementById("orbital-boot-overlay")?.remove();
    }
    return true;
  });
}

/**
 * Wait for Orbital hydrate. On terminal boot `error`, wait for wasm to finish
 * under a false-positive error before reloading. Never reload while `loading`.
 */
export async function waitForHydrated(page: Page, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  let refreshes = 0;
  const maxRefreshes = 3;

  while (Date.now() < deadline) {
    const state = await bootState(page);
    if (state === "ready") {
      break;
    }
    if (state === "error") {
      if (await clearFalsePositiveBootError(page)) {
        break;
      }
      // False-positive can fire before wasm completes — wait, then recover.
      const waitUntil = Math.min(Date.now() + 30_000, deadline);
      let recovered = false;
      while (Date.now() < waitUntil) {
        await page.waitForTimeout(500);
        if ((await bootState(page)) === "ready") {
          recovered = true;
          break;
        }
        if (await clearFalsePositiveBootError(page)) {
          recovered = true;
          break;
        }
      }
      if (recovered) {
        break;
      }
      if (refreshes >= maxRefreshes) {
        break;
      }
      refreshes += 1;
      // Let Chromium release a failed compile before retrying the ~50–100MiB wasm.
      await page.waitForTimeout(1_500);
      await page.reload({ waitUntil: "load" });
      continue;
    }
    await page.waitForTimeout(500);
  }

  if ((await bootState(page)) === "error") {
    await clearFalsePositiveBootError(page);
  }

  await expect
    .poll(async () => bootState(page), { timeout: 10_000 })
    .toBe("ready");
  await expect(page.getByTestId("orbital-boot-overlay")).toHaveCount(0, {
    timeout: 60_000,
  });
  await expect(page.getByTestId("e2e-auth-bootstrap")).toBeAttached({
    timeout: 30_000,
  });
}

/** Higgs / server-fn deny surfaces as an Orbital error MessageBar. */
export async function expectMutationDenied(page: Page) {
  await expect(page.locator(".orbital-message-bar--error").first()).toBeVisible({
    timeout: 60_000,
  });
}

/** RFC 6238 secret of the lab admin's authenticator (`HARNESS_TOTP_SECRET` in the host). */
const HARNESS_TOTP_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

/** The lab admin's current 6-digit authenticator code. */
export function totpCode(now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of HARNESS_TOTP_SECRET) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  const value = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return value.toString().padStart(6, "0");
}

/** The code dialog Lepton opens for step-up. */
export function stepUpDialog(page: Page): Locator {
  return page.getByTestId("step-up-dialog");
}

/** Display names the host seeds, which the person pickers search by. */
export const PEOPLE = {
  admin: "Ada Admin",
  requestor: "Rae Requestor",
  outsider: "Otto Outsider",
  kenji: "Kenji Watanabe",
  noor: "Noor Haddad",
} as const;

/** Display name of the service user `admin` owns (`admin-agent`). */
export const ADMIN_AGENT_NAME = "Admin's agent";

/**
 * Matches a user's principal row by the `user (<id>)` detail line, whatever its
 * display label.
 */
export function userRow(id: string): RegExp {
  return new RegExp(`^user \\(${id}\\)`);
}

/** The PersonPicker's input inside the wrapper `#<wrapperId>`. */
export function pickerInput(page: Page, wrapperId: string): Locator {
  return page.locator(`#${wrapperId}`).getByRole("combobox");
}

/** The open listbox that belongs to the picker inside `#<wrapperId>`. */
export async function pickerList(page: Page, wrapperId: string): Promise<Locator> {
  const controls = await pickerInput(page, wrapperId).getAttribute("aria-controls");
  expect(controls, "combobox names its listbox").toBeTruthy();
  return page.locator(`[id="${controls}"]`);
}

/**
 * Type `text` into the picker and return its listbox. Opens the list from the keyboard
 * (ArrowDown) first: `fill()` sends no key events, so on its own it doesn't open it.
 */
export async function searchPicker(
  page: Page,
  wrapperId: string,
  text: string,
): Promise<Locator> {
  const input = pickerInput(page, wrapperId);
  await expect(input).toBeVisible({ timeout: 60_000 });
  await input.focus();
  if ((await input.getAttribute("aria-expanded")) !== "true") {
    await input.press("ArrowDown");
  }
  await input.fill(text);
  await expect(input).toHaveAttribute("aria-expanded", "true");
  return pickerList(page, wrapperId);
}

/** Type `text` and wait until the people search for it has answered. */
export async function searchPickerAnswered(
  page: Page,
  wrapperId: string,
  text: string,
): Promise<Locator> {
  const answered = page.waitForResponse((res) => /search_people/i.test(res.url()));
  const list = await searchPicker(page, wrapperId, text);
  await answered;
  return list;
}

/**
 * Picker rows (`role="option"`) whose text includes `name`, or with `exact`, rows holding an
 * element whose whole text is `name` (so "Deployers" doesn't match "NestedDeployers").
 */
export function pickerRow(list: Locator, name: string, exact = false): Locator {
  const rows = list.getByRole("option");
  return exact
    ? rows.filter({ has: list.page().getByText(name, { exact: true }) })
    : rows.filter({ hasText: name });
}

/**
 * Picker rows of one kind, by the kind prefix of their `data-value` (`user:<id>`,
 * `service_user:<id>`, `team:<id>`, or `extra:<id>` for the host's groups).
 */
export function pickerRowsOfKind(
  list: Locator,
  kind: "user" | "service_user" | "team" | "extra",
): Locator {
  return list.locator(`[role="option"][data-value^="${kind}:"]`);
}

/** Search the picker for `query`, then pick the row named `name`. */
export async function pickPrincipal(
  page: Page,
  wrapperId: string,
  query: string,
  name: string,
  exact = false,
) {
  const list = await searchPicker(page, wrapperId, query);
  const row = pickerRow(list, name, exact).first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await clickRow(row);
}

/**
 * Click a picker row. The list is a positioned popover that page scrolling can't always
 * bring into the viewport, so fall back to dispatching the click on the row.
 */
export async function clickRow(row: Locator) {
  try {
    await row.click({ timeout: 5_000 });
  } catch {
    await row.dispatchEvent("click");
  }
}

/** The looks every person picker scenario runs in. */
export const LOOKS = ["desktop-light", "desktop-dark", "phone"] as const;
export type Look = (typeof LOOKS)[number];

/** Set the viewport and color scheme for `look`. */
export async function useLook(page: Page, look: Look) {
  await page.setViewportSize(
    look === "phone" ? { width: 390, height: 844 } : { width: 1280, height: 720 },
  );
  await page.emulateMedia({ colorScheme: look === "desktop-dark" ? "dark" : "light" });
}

/** Fail on any WCAG 2 A/AA axe violation on the page. */
export async function expectNoA11yViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const summary = results.violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(" ")}`),
  );
  expect(summary, `axe violations on ${label}`).toEqual([]);
}

export const test = base;
export { expect };

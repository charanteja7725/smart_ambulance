import { test, expect } from "@playwright/test";
async function login(page, role) {
  await page.goto("/");
  await page.locator(`[data-demo="${role}"]`).click();
  await expect(page.locator("#app-screen")).toBeVisible();
  await expect(page.locator("#request-rows tr").first()).toBeVisible();
}
test("admin sees real fleet and can create a hospital", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, "admin");
  await page.locator('[data-page="hospitals"]').click();
  await page.locator('[data-action="add-hospitals"]').click();
  await page
    .getByLabel("Hospital name", { exact: true })
    .fill("UI Test Hospital");
  await page
    .getByLabel("Address", { exact: true })
    .fill("Fictional UI test address");
  await page.getByLabel("Latitude", { exact: true }).fill("14.92");
  await page.getByLabel("Longitude", { exact: true }).fill("79.99");
  await page.getByLabel("Unreserved beds", { exact: true }).fill("3");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator("#modal")).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "UI Test Hospital", exact: true }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
test("driver can inspect assignment and publish consented device GPS", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 14.914, longitude: 79.992 });
  await login(page, "driver");
  await page
    .getByRole("button", { name: "Start GPS sharing", exact: true })
    .click();
  await expect(page.locator(".gps-status")).toContainText("Sharing GPS");
  await page.locator("#request-rows [data-open]").first().click();
  await expect(page.locator("#modal")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Accept assignment →", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Accept assignment →", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Start response →", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page
    .getByRole("button", { name: "Stop GPS sharing", exact: true })
    .click();
  await expect(page.locator(".gps-status")).toHaveText(
    "Location sharing is off.",
  );
});
test("hospital acknowledges incoming patient", async ({ page }) => {
  await login(page, "hospital");
  await page.locator("#request-rows [data-open]").first().click();
  await page
    .getByRole("button", { name: "Mark hospital ready", exact: true })
    .click();
  await expect(page.locator("#modal-body")).toContainText("Team ready");
});
test("new user registers and submits a real API request on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Create user account", exact: true })
    .click();
  await page.getByLabel("Full name", { exact: true }).fill("Mobile Test User");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(`mobile-${Date.now()}@test.local`);
  await page.getByLabel("Password", { exact: true }).fill("MobileTest123!");
  await page
    .getByRole("button", { name: "Create account →", exact: true })
    .click();
  await expect(page.locator("#app-screen")).toBeVisible();
  await page
    .getByRole("button", { name: "+ New request", exact: true })
    .click();
  await page
    .getByLabel("Patient name", { exact: true })
    .fill("Mobile Test Patient");
  await page.getByLabel("Contact number", { exact: true }).fill("9999999999");
  await page
    .getByLabel("Pickup address / landmark", { exact: true })
    .fill("Fictional mobile test pickup");
  await page
    .getByRole("button", { name: "Submit project request →", exact: true })
    .click();
  await expect(page.locator("#modal")).not.toBeVisible();
  await expect(page.locator("#request-rows")).toContainText(
    "Mobile Test Patient",
  );
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  await expect(page.locator('[data-page="users"]')).toHaveCount(0);
});

test("account guide and signup explain access and support keyboard use", async ({page}) => {
  await page.goto("/");
  await page.setViewportSize({width: 320, height: 760});
  await expect(page.locator("#auth-title")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const guide = page.getByRole("button", {name: "Account guide"});
  await guide.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", {name: "Account guide"});
  await expect(dialog).toContainText("vehicle assignment");
  await expect(dialog).toContainText("linked to your hospital");
  await page.keyboard.press("Escape");
  await expect(guide).toBeFocused();
  await page.getByRole("button", {name: "Create user account", exact: true}).click();
  await expect(page.getByLabel("Full name")).toBeVisible();
  await expect(page.locator("#password-hint")).toBeVisible();
  const password = page.getByLabel("Password", {exact: true});
  await password.fill("example-only");
  await page.getByRole("button", {name: "Show password"}).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", {name: "Hide password"}).click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(password).toHaveValue("example-only");
});

test("mobile requests, labelled menu and browser history remain usable", async ({page}) => {
  await page.setViewportSize({width: 360, height: 800});
  await login(page, "driver");
  await expect(page.getByRole("button", {name: "Open trip"})).toBeInViewport();
  const menu = page.getByRole("button", {name: "Open menu"});
  await menu.click();
  const drawer = page.getByRole("dialog", {name: "Workspace menu"});
  await expect(drawer.getByRole("link", {name: "My assignments"})).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await drawer.getByRole("link", {name: "My assignments"}).click();
  await expect(page).toHaveURL(/#\/requests$/);
  await expect(drawer).not.toBeVisible();
  await expect(page.locator("#page-title")).toBeFocused();
  const row = page.locator("#request-rows tr").first();
  await expect(row.locator('[data-label="Hospital"]')).toBeVisible();
  await row.getByRole("button", {name: /Open request/}).click();
  await expect(page.locator(".trip-progress [aria-current=step]")).toBeVisible();
  await expect(page.getByRole("group", {name: "Trip actions"})).toBeVisible();
  await page.getByRole("button", {name: "Close dialog"}).click();
  const search = page.getByRole("searchbox", {name: "Search requests"});
  await search.fill("no matching patient or reference");
  await expect(page.getByRole("heading", {name: "No matching requests"})).toBeVisible();
  await page.getByRole("button", {name: "Clear filters"}).click();
  await expect(row).toBeVisible();
  await page.reload();
  await expect(page.locator("#page-title")).toHaveText("My assignments");
  await page.goBack();
  await expect(page.locator("#page-title")).toHaveText("My ambulance assignments");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("staff access form shows the correct setup for each role", async ({page}) => {
  await login(page, "admin");
  await page.getByRole("link", {name: "People & access"}).click();
  await page.getByRole("button", {name: "+ Add person"}).click();
  const role = page.getByLabel("Account role");
  const hospital = page.getByLabel("Assigned hospital");
  await role.selectOption("HOSPITAL");
  await expect(hospital).toBeVisible();
  await expect(hospital).toHaveAttribute("required", "");
  await role.selectOption("DRIVER");
  await expect(hospital).not.toBeVisible();
  await expect(hospital).toBeDisabled();
  await expect(page.locator("#role-help")).toContainText("assign the driver to a vehicle");
});

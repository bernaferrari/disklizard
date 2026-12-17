import { expect, test } from "@playwright/test"
import { openFixtureScan } from "./disk-journey"

test("review and confirmation precede exact-path Trash intent", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await openFixtureScan(page)
  await expect(page.getByText("44 items", { exact: true })).toBeVisible()
  const archive = page.getByRole("button", {
    name: "Select Archive.zip for review",
    exact: true,
  })
  await archive.click()
  await expect(
    page.getByRole("button", { name: "Review selected", exact: true })
  ).toBeEnabled()
  expect(await page.evaluate(() => window.diskLizardFixture.deleted)).toEqual(
    []
  )
  await page
    .getByRole("button", { name: "Review selected", exact: true })
    .click()
  const review = page.getByRole("dialog", {
    name: "Move 1 item to Trash?",
    exact: true,
  })
  await expect(review).toBeVisible()
  await expect(
    review.getByRole("button", { name: "Cancel", exact: true })
  ).toBeFocused()
  await expect(review.getByText("Archive.zip", { exact: true })).toBeVisible()
  expect(
    await page.evaluate(() => window.diskLizardFixture.authorizationRequests)
  ).toEqual([])
  await review.getByRole("button", { name: "Cancel", exact: true }).click()
  await expect(review).toBeHidden()
  expect(await page.evaluate(() => window.diskLizardFixture.deleted)).toEqual(
    []
  )
  await page
    .getByRole("button", { name: "Review selected", exact: true })
    .click()
  await review
    .getByRole("button", { name: "Move to Trash", exact: true })
    .click()
  await expect(review).toBeHidden()
  await expect(archive).toBeHidden()
  const state = await page.evaluate(() => ({
    authorized: window.diskLizardFixture.authorizationRequests,
    deleted: window.diskLizardFixture.deleted,
  }))
  expect(state.authorized).toEqual([["/Users/alex/Downloads/Archive.zip"]])
  expect(state.deleted).toEqual([
    {
      path: "/Users/alex/Downloads/Archive.zip",
      options: {
        authorization: "fixture-authorization-0",
        historyMetadata: { estimatedBytes: 280 * 1024 * 1024, kind: "file" },
      },
    },
  ])
  await expect(
    page.getByRole("status").filter({ hasText: "No items selected for review" })
  ).toBeVisible()
  expect(errors).toEqual([])
})

test("keyboard expands a collapsed folder and restores browse history", async ({
  page,
}) => {
  await openFixtureScan(page)
  const workspace = page.getByRole("button", { name: /^Nested workspace\s+16/ })
  await workspace.focus()
  await workspace.press("ArrowRight")
  const payload = page.getByRole("button", { name: /^Payload\s+16/ })
  await expect(payload).toBeEnabled()
  await payload.press("ArrowRight")
  await expect(
    page.getByRole("button", { name: /^deep-artifact\.bin\s+16/ })
  ).toBeVisible()
  await expect(
    page.getByRole("navigation", { name: "Current location", exact: true })
  ).toContainText("Payload")
  const previous = page.getByRole("button", {
    name: "Previous location",
    exact: true,
  })
  await expect(previous).toBeEnabled()
  await previous.click()
  await expect(payload).toBeEnabled()
  const next = page.getByRole("button", { name: "Next location", exact: true })
  await expect(next).toBeEnabled()
  await next.click()
  await expect(
    page.getByRole("button", { name: /^deep-artifact\.bin\s+16/ })
  ).toBeVisible()
})

test("switching workspaces during a map transition restores usable tiles", async ({
  page,
}) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await openFixtureScan(page)
  const tiles = page.getByRole("button", { name: "Tiles", exact: true })
  const map = page.getByRole("button", { name: "Map", exact: true })
  await tiles.click()
  await map.click()
  await expect(map).toHaveAttribute("aria-pressed", "true")
  await tiles.click()
  await page.getByRole("button", { name: "Clean up", exact: true }).click()
  await page.getByRole("button", { name: "Explore", exact: true }).click()
  const archiveTile = page
    .getByRole("group", {
      name: "Tile view of this folder. Small items remain available in the list.",
      exact: true,
    })
    .getByRole("button", { name: /^Archive\.zip ·/ })
  await expect(archiveTile).toBeEnabled()
  await archiveTile.click()
  await expect(archiveTile).toHaveAttribute("aria-pressed", "true")
  await expect(tiles).toHaveAttribute("aria-pressed", "true")
  expect(errors).toEqual([])
})

test("clearing and dismissing scan search keep keyboard focus in context", async ({
  page,
}) => {
  await openFixtureScan(page)
  const trigger = page.getByRole("button", {
    name: "Search this scan",
    exact: true,
  })
  await trigger.press("Enter")
  const search = page.getByRole("searchbox", {
    name: "Search this scan",
    exact: true,
  })
  await expect(search).toBeFocused()
  await search.fill("Archive.zip")
  const actions = page.getByRole("button", {
    name: "More actions for Archive.zip",
  })
  await page
    .locator("[data-disk-index]")
    .filter({ hasText: "Archive.zip" })
    .first()
    .click()
  await expect(actions).toBeVisible()
  await search.fill("nowhere-in-this-scan")
  await expect(actions).toBeHidden()
  await expect(
    page.getByRole("heading", { name: /No results for/ })
  ).toBeVisible()
  await page
    .getByRole("button", { name: "Clear search", exact: true })
    .last()
    .click()
  await expect(search).toBeFocused()
  await expect(search).toHaveValue("")
  await search.fill("Archive.zip")
  await page
    .getByRole("button", { name: "Clear search", exact: true })
    .press("Enter")
  await expect(search).toHaveValue("")
  await expect(search).toBeFocused()
  await search.press("Escape")
  await expect(search).toBeHidden()
  await expect(trigger).toBeFocused()
})

test("cleanup distinguishes folder scope, filtered results and the full review at minimum size", async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 640 })
  await page.goto("/?fixture=demo")
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  await button("Scan Macintosh HD, 1.08 TB left").click()
  await button("System 50.5 GB").click()
  await expect(
    page.getByRole("heading", { name: "System", exact: true })
  ).toBeVisible()
  await button("Clean up").click()
  const trail = page.getByRole("navigation", { name: "Current location" })
  await expect(trail).toHaveText("Macintosh HD")
  await button("Scope Entire scan").click()
  await page.getByRole("menuitemradio", { name: "Folder · System" }).click()
  await expect(page.getByText("No cleanup items in this folder")).toBeVisible()
  await button("Show entire scan").click()
  await button("Select all").click()
  const search = page.getByRole("searchbox", { name: "Search cleanup items" })
  const bounds = await search.boundingBox()
  await search.fill("web")
  await expect(
    page.getByText("10 selected items outside these results")
  ).toBeVisible()
  await expect(page.getByText("55.2 GB selected · 12 items")).toBeVisible()
  await search.fill("nothing-matches")
  await expect(
    page.getByText("12 selected items outside these results")
  ).toBeVisible()
  await expect.poll(() => search.boundingBox()).toEqual(bounds)
  await button("Review selected").click()
  const review = page.getByRole("dialog", { name: "Move 12 items to Trash?" })
  await expect(review).toBeVisible()
  await expect(
    review.getByText("DiskLizard hasn’t checked access to some items yet.")
  ).toHaveCount(1)
  await review.getByRole("button", { name: "Cancel" }).click()
  await button("Explore").click()
  await expect(
    page.getByRole("heading", { name: "System", exact: true })
  ).toBeVisible()
  expect(await page.evaluate(() => window.diskLizardFixture.deleted)).toEqual(
    []
  )
})

test("results distinguish same-named folders after a partial cleanup", async ({
  page,
}) => {
  await page.goto("/?fixture=cleanup&theme=light")
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  await button("Scan Test volume, 738 MB left").click()
  await button("Clean up").click()
  await button("Select all").click()
  await button("Review selected").click()
  await page
    .getByRole("dialog", { name: "Move 3 items to Trash?" })
    .getByRole("button", { name: "Move to Trash", exact: true })
    .click()
  const results = page.getByRole("dialog", { name: "Cleanup results" })
  await expect(
    results.getByRole("button", {
      name: "…/Projects/web/node_modules Moved to Trash",
    })
  ).toBeVisible()
  await expect(
    results.getByRole("button", {
      name: "…/Archive/web/node_modules Access denied. Review this location’s permissions.",
    })
  ).toBeVisible()
})

test("narrow trails keep the current folder visible and earlier folders keyboard accessible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 600 })
  await page.goto("/?fixture=demo&theme=light")
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  await button("Scan Macintosh HD, 1.08 TB left").click()
  await button("Search this scan").click()
  await page.getByRole("searchbox").fill("xcode")
  await button("Xcode ~/Library/Developer 73.2 GB").click()
  const trail = page.getByRole("navigation", { name: "Current location" })
  await expect(trail.getByRole("button", { name: "Xcode" })).toBeVisible()
  await button("Parent folders").press("Enter")
  await page
    .getByRole("menuitem", { name: "Library", exact: true })
    .press("Enter")
  await expect(trail.locator('[aria-current="page"]')).toHaveText("Library")
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(button("Parent folders")).toBeHidden()
  await expect(
    trail.getByRole("button", { name: "Macintosh HD" })
  ).toBeVisible()
})

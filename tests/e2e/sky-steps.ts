import type { Locator, Page } from "@playwright/test";
import { expect } from "./harness";

/** The address pattern of a Sky reached through a Star. */
export const SKY_ADDRESS = /\/sky\/[^/]+$/;

/** The address pattern of the Root sky. */
export const ROOT_ADDRESS = /\/$/;

const STAR_PATH = "/api/stars/";
const STAR_ROUTES = `**${STAR_PATH}**`;
const GRID_STEP = 16;
const SEARCH_MILLISECONDS = 45_000;
const RENDER_MILLISECONDS = 5_000;

/** The Sky canvas, found by its place on the page. */
export const skyCanvas = (page: Page): Locator => page.locator("canvas").first();

/** The page title. */
export const title = (page: Page): Locator =>
  page.getByRole("heading", { name: "DYING SKIES" });

/** The three-part Readout under the title. */
export const readout = (page: Page): Locator =>
  page.getByRole("banner").getByRole("paragraph");

/** The footer that holds the Counter. */
export const footer = (page: Page): Locator => page.getByRole("contentinfo");

/** A control found by its exact label. */
export const button = (page: Page, name: string): Locator =>
  page.getByRole("button", { name, exact: true });

const COUNTER_WAIT = { timeout: 30_000, intervals: [1_000] };

const counterNumber = async (page: Page, word: string): Promise<number> => {
  const text = await footer(page).innerText();
  const found = new RegExp(`${word} (\\d+) skies`).exec(text);
  if (found === null) {
    throw new Error(`No Counter number in: ${text}`);
  }
  return Number(found[1]);
};

/** Note a Counter number; the returned step waits for a rise. */
export const counterRise = async (page: Page, word: string): Promise<() => Promise<void>> => {
  const before = await counterNumber(page, word);
  return () => expect.poll(() => counterNumber(page, word), COUNTER_WAIT).toBeGreaterThan(before);
};

/** Click where the pointer rests. */
export const clickHere = async (page: Page): Promise<void> => {
  await page.mouse.down();
  await page.mouse.up();
};

/** Stop the API from issuing Stars, so only static art shows. */
export const blockStars = async (page: Page): Promise<void> => {
  await page.route(STAR_ROUTES, (route) => route.abort());
};

/** True for the address of a request that issues Stars. */
export const isStarRequest = (address: string): boolean => address.includes(STAR_PATH);

/** Let the API issue Stars again. */
export const allowStars = async (page: Page): Promise<void> => {
  await page.unroute(STAR_ROUTES);
};

/** Screenshot the Sky as it is now, hiding the changing footer. */
export const livePicture = (page: Page): Promise<Buffer> =>
  page.screenshot({ mask: [footer(page)], animations: "disabled" });

/** Screenshot the static Sky once it holds still. */
export const skyPicture = async (page: Page): Promise<Buffer> => {
  await page.mouse.move(0, 0);
  await expect(skyCanvas(page)).toBeVisible();
  let picture = await livePicture(page);
  await expect
    .poll(async () => {
      const earlier = picture;
      picture = await livePicture(page);
      return picture.equals(earlier);
    })
    .toBe(true);
  return picture;
};

/** True when the pointer shows a hand over the canvas. */
export const pointerIsHand = async (canvas: Locator): Promise<boolean> =>
  (await canvas.evaluate((element) => getComputedStyle(element).cursor)) === "pointer";

const sweepRow = async (page: Page, height: number, width: number): Promise<boolean> => {
  const canvas = skyCanvas(page);
  for (let across = GRID_STEP; across < width - GRID_STEP; across += GRID_STEP) {
    await page.mouse.move(across, height);
    if (await pointerIsHand(canvas)) {
      return true;
    }
  }
  return false;
};

/** Sweep the pointer over the Sky until it rests on a Star. */
export const hoverStar = async (page: Page): Promise<void> => {
  const box = await skyCanvas(page).boundingBox();
  if (box === null) {
    throw new Error("The Sky canvas is not visible");
  }
  const rows = [0.35, 0.5, 0.65].map((share) => box.y + box.height * share);
  const deadline = Date.now() + SEARCH_MILLISECONDS;
  while (Date.now() < deadline) {
    for (const height of rows) {
      if (await sweepRow(page, height, box.x + box.width)) {
        return;
      }
    }
  }
  throw new Error("No Star came under the pointer");
};

// Wait for the new Sky's Readout; one in 420 repeats the last.
const readoutRendered = async (page: Page, earlier: string): Promise<void> => {
  const deadline = Date.now() + RENDER_MILLISECONDS;
  let shown = earlier;
  while (shown === earlier && Date.now() < deadline) {
    shown = await readout(page).innerText();
  }
};

/** Hover a falling Star and click it; returns once at /sky/<token>. */
export const fallIntoStar = async (page: Page): Promise<string> => {
  const before = page.url();
  const beforeReadout = await readout(page).innerText();
  await hoverStar(page);
  await clickHere(page);
  await expect(page).not.toHaveURL(before);
  await expect(page).toHaveURL(SKY_ADDRESS);
  await readoutRendered(page, beforeReadout);
  return page.url();
};

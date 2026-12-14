export const TEST_DEVICE = process.env.TEST_DEVICE || "desktop";
export const DEVICE_PROFILES = {
  desktop: { viewport: { width: 1440, height: 1000, deviceScaleFactor: 1 } },
  android: {
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36",
    viewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  },
  iphone: {
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
    viewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  },
};

export async function configureTestDevice(page, name = TEST_DEVICE) {
  const profile = DEVICE_PROFILES[name];
  if (!profile) throw new Error(`Unknown TEST_DEVICE: ${name}`);
  if (profile.userAgent) await page.setUserAgent(profile.userAgent);
  await page.setViewport(profile.viewport);
}

/** Puppeteer reloads the page when isMobile/hasTouch change; keep both stable. */
export async function setTestViewport(page, viewport) {
  await page.setViewport({ ...DEVICE_PROFILES[TEST_DEVICE].viewport, ...viewport });
}

export function deviceOutput(...parts) {
  return [".hallmark/test-results", ...(TEST_DEVICE === "desktop" ? [] : [TEST_DEVICE]), ...parts];
}

export async function waitForCompletedStrip(page) {
  await page.waitForFunction(() => {
    if (document.querySelector(".camera-stage")?.dataset.phase !== "complete") return true;
    const image = document.querySelector('[data-testid="strip-composite-preview"]');
    // Desktop intentionally retains its original SVG preview.
    return (!image || (image.complete && image.naturalWidth > 0))
      && !document.querySelector(".button-primary")?.disabled;
  }, { timeout: 45000 });
}

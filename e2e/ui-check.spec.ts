import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import type { Browser, Request } from "@playwright/test";

const THEME_STORAGE_KEY = "auto-blog-theme";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const SCREENSHOT_ROOT = path.resolve("e2e", "screenshots");

const VIEWPORTS = {
  mobile: { width: 375, height: 812 },
  desktop: { width: 1280, height: 800 },
} as const;

const THEMES = ["light", "dark"] as const;
type Theme = (typeof THEMES)[number];

const readSpec = (): string => {
  const spec = process.env.SPEC?.trim() ?? "";
  if (!/^[\w.-]+$/.test(spec)) {
    throw new Error("SPEC env is required and may only contain letters, digits, '.', '_' or '-' (e.g. SPEC=001)");
  }
  return spec;
};

const readRoutes = (): string[] => {
  const routes = (process.env.ROUTES ?? "")
    .split(",")
    .map((route) => route.trim())
    .filter((route) => route.length > 0);
  if (routes.length === 0) {
    throw new Error("ROUTES env is required, e.g. ROUTES=root,design,topics (no leading slash; 'root' is /)");
  }
  return routes;
};

const SPEC = readSpec();
const ROUTES = readRoutes();

const toUrlPath = (route: string): string => (route === "root" ? "/" : `/${route}`);

const toFileSlug = (route: string): string => (route === "root" ? "root" : route.replace(/\//g, "__"));

const isExternalRequest = (request: Request): boolean => {
  const url = new URL(request.url());
  if (url.protocol !== "http:" && url.protocol !== "https:" && url.protocol !== "ws:" && url.protocol !== "wss:") {
    return false;
  }
  return !LOCAL_HOSTS.has(url.hostname);
};

const runUiCheck = async (
  browser: Browser,
  route: string,
  viewportName: keyof typeof VIEWPORTS,
  theme: Theme,
): Promise<void> => {
  const viewport = VIEWPORTS[viewportName];
  const context = await browser.newContext({
    viewport,
    colorScheme: theme,
  });

  try {
    await context.addInitScript(
      ({ key, value }) => {
        try {
          window.localStorage.setItem(key, value);
        } catch {
          // Storage blocked: the theme falls back to the system preference.
        }
      },
      { key: THEME_STORAGE_KEY, value: theme },
    );

    const page = await context.newPage();
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const externalRequests: string[] = [];

    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });
    page.on("pageerror", (error) => {
      pageErrors.push(error.message);
    });
    page.on("request", (request) => {
      if (isExternalRequest(request)) {
        externalRequests.push(request.url());
      }
    });

    await page.goto(toUrlPath(route), { waitUntil: "networkidle" });

    const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const innerWidth = await page.evaluate(() => window.innerWidth);
    const hasDarkClass = await page.evaluate(() => document.documentElement.classList.contains("dark"));

    const screenshotDir = path.join(SCREENSHOT_ROOT, SPEC);
    await mkdir(screenshotDir, { recursive: true });
    const screenshotPath = path.join(screenshotDir, `${toFileSlug(route)}-${viewportName}-${theme}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });

    expect(consoleErrors, "console errors").toEqual([]);
    expect(pageErrors, "uncaught page errors").toEqual([]);
    expect(externalRequests, "requests to non-local hosts").toEqual([]);
    expect(scrollWidth, "horizontal overflow (scrollWidth vs innerWidth)").toBeLessThanOrEqual(innerWidth);
    expect(hasDarkClass, `html.dark for theme "${theme}"`).toBe(theme === "dark");
  } finally {
    await context.close();
  }
};

for (const route of ROUTES) {
  for (const viewportName of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
    for (const theme of THEMES) {
      test(`${toUrlPath(route)} ${viewportName} ${theme}`, async ({ browser }) => {
        test.setTimeout(120_000);
        await runUiCheck(browser, route, viewportName, theme);
      });
    }
  }
}

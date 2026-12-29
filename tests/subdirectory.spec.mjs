// Runs only on the site in a subdirectory (example.com/blog/). Every link the
// theme renders and every request it makes must stay inside the subdirectory;
// anything else leaves the site and usually ends in a 404.
//
// Ghost saves menu links without the subdirectory. Its url helper adds it back,
// but only for items passed through the navigation helper, so a theme that
// loops over @site.navigation and prints the saved value loses it.

import { test, expect } from './fixtures.mjs';
import { runtime, noteIgnored } from './lib/runtime.mjs';
import { GHOST_CARD, GHOST_ROOTS, isHtml } from './lib/ghost.mjs';

const { origin } = new URL(runtime.manifest.url);
const root = `${runtime.manifest.subdirectory}/`;

/** @param {string} url absolute URL */
function leavesSubdirectory(url) {
  if (!URL.canParse(url)) return false;
  const parsed = new URL(url);
  return parsed.origin === origin && !`${parsed.pathname}/`.startsWith(root);
}

/** Portal and search open from any link with their hash; Portal rewrites its href. */
const opensGhostApp = (url) => /^#\/(portal|search|share)\b/.test(new URL(url).hash);

/** Every element that links somewhere, with its text and resolved URL. */
function collectLinks(ghostOwned) {
  return [...document.querySelectorAll('a[href], area[href], form[action], [src]')]
    .filter((el) => !el.closest(ghostOwned))
    .map((el) => {
      const attribute = ['href', 'action', 'src'].find((name) => el.hasAttribute(name));
      const value = el.getAttribute(attribute);
      const label = (el.textContent.trim() || el.getAttribute('aria-label') || '')
        .replace(/\s+/g, ' ')
        .slice(0, 40);
      return {
        url: URL.canParse(value, document.baseURI) ? new URL(value, document.baseURI).href : '',
        text: `<${el.localName} ${attribute}="${value}">${label ? ` "${label}"` : ''}`,
      };
    });
}

for (const entry of runtime.manifest.pages) {
  test(`subdirectory: links and requests stay inside on ${entry.id} ${entry.path}`, async ({
    page,
  }, testInfo) => {
    const requests = new Set();
    page.on('request', (request) => {
      if (leavesSubdirectory(request.url())) requests.add(request.url());
    });

    const response = await page.goto(entry.path);
    test.skip(!isHtml(response), 'not an HTML page');
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});

    const links = await page.evaluate(collectLinks, [...GHOST_ROOTS, GHOST_CARD].join(', '));
    const problems = new Set();
    for (const { url, text } of links) {
      if (!leavesSubdirectory(url)) continue;
      if (opensGhostApp(url)) noteIgnored(testInfo, `subdirectory: ${text} (opens a Ghost app)`);
      else problems.add(`Link: ${text}`);
    }
    for (const url of requests) problems.add(`Request: ${url}`);

    expect(
      [...problems],
      `${problems.size} link(s) or request(s) on ${entry.path} leave the subdirectory ${root}`,
    ).toEqual([]);
  });
}

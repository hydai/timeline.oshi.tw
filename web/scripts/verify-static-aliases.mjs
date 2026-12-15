import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { hasPrerenderedHomeLink } from "./lib/static-shell.mjs";

// Static export can finish successfully while an alias contains a prerendered 404.
// Check the actual HTML that social crawlers and a cold browser request will receive.
// A real page has the link to the home page in its header, which lib/static-shell.mjs reads: the wordmark on the home page, the way back on a VTuber's.
const profiles = JSON.parse(await readFile(new URL("../data/channel-aliases.json", import.meta.url), "utf8"));
const assertShell = (html, route, page) => {
  // The home page is checked for its wordmark's link to it, and the page of a VTuber, which has no wordmark, for its way back to the home page.
  const missing = page === "home" ? "home link" : "way back to the home page";
  assert(hasPrerenderedHomeLink(html, page), `${route}: missing prerendered ${missing}`);
};
assertShell(await readFile(new URL("../out/index.html", import.meta.url), "utf8"), "/", "home");
let count = 0;
for (const profile of Object.values(profiles)) {
  const canonical = `https://timeline.oshi.tw/v/${encodeURIComponent(profile.slug)}`;
  for (const slug of [profile.slug, ...profile.aliases]) {
    const file = new URL(`../out/v/${encodeURIComponent(slug)}.html`, import.meta.url);
    const html = await readFile(file, "utf8");
    assertShell(html, `/v/${slug}`, "vtuber");
    assert(!/<meta name="robots" content="[^"]*noindex/.test(html), `${slug}: exported a not-found page`);
    assert(html.includes(`<link rel="canonical" href="${canonical}"`), `${slug}: incorrect canonical URL`);
    assert(html.includes(`<meta property="og:url" content="${canonical}"`), `${slug}: missing personal Open Graph metadata`);
    assert(/<meta property="og:image" content="https:\/\//.test(html), `${slug}: missing preview image`);
    count += 1;
  }
}
console.log(`Verified static HTML and preview metadata for ${count} aliases.`);

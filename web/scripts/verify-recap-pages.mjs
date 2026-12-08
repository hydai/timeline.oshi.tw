import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Runs after `next build` (see the build script in package.json), like verify-static-aliases.mjs, and reads the exported site the way a
// crawler does: a recap page that went out without its link preview would only be noticed when somebody pasted it somewhere. Every year
// directory of out/recap/ must hold a page for every alias of every channel, and every page must name the image the build drew for it.
// `node scripts/verify-recap-pages.mjs [out directory]`: the directory defaults to web/out.
const SITE = "https://timeline.oshi.tw";
const outDir = process.argv[2] ?? fileURLToPath(new URL("../out", import.meta.url));
const profiles = JSON.parse(await readFile(new URL("../data/channel-aliases.json", import.meta.url), "utf8"));

/** The content of a file, or null when there is no such file: anything else that goes wrong is thrown. */
async function readOptional(path, encoding) {
  try {
    return await readFile(path, encoding);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

/** The content of the first `<meta>` tag with this attribute, as Next writes it: `<meta property="og:image" content="..."/>`. */
const metaContent = (html, attribute, name) => new RegExp(`<meta ${attribute}="${name}" content="([^"]*)"`).exec(html)?.[1] ?? null;

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const sizes = new Map();

/**
 * The width and height a PNG says it has, read from its IHDR chunk, which follows the 8-byte signature. `undefined` when there is no such
 * file, null when it is not a PNG. Many pages name the same image, so each file is read once.
 */
async function pngSize(path) {
  if (!sizes.has(path)) {
    const bytes = await readOptional(path);
    const isPng = bytes !== null && bytes.length >= 24 && bytes.subarray(0, 8).equals(PNG_SIGNATURE) && bytes.toString("ascii", 12, 16) === "IHDR";
    sizes.set(path, bytes === null ? undefined : isPng ? { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) } : null);
  }
  return sizes.get(path);
}

/**
 * Checks what a page's head says about its preview: the large-image card, and an og:image that is `/recap/og/<year>/<file>.png` on this site,
 * whose file was exported and is 1200 × 630. `year` is the one the image must be of, or null for any year. `onlyGeneric` is for the pages that
 * must carry nobody's numbers.
 */
async function checkPreview(route, html, { year = null, onlyGeneric = false }) {
  const image = metaContent(html, "property", "og:image");
  assert(image !== null, `${route}: no og:image`);
  const match = new RegExp(`^${SITE.replaceAll(".", "\\.")}/recap/og/(${year ?? "\\d{4}"})/([^/]+\\.png)$`).exec(image);
  assert(match, `${route}: og:image is ${image}, expected ${SITE}/recap/og/${year ?? "<year>"}/<file>.png`);
  const [, imageYear, file] = match;
  assert(!onlyGeneric || file === "generic.png", `${route}: og:image is ${image}, which is not the generic image: this page carries nobody's numbers`);
  const name = `recap/og/${imageYear}/${file}`;
  const size = await pngSize(join(outDir, "recap", "og", imageYear, file));
  assert(size !== undefined, `${route}: preview image ${name} was not exported`);
  assert(size !== null, `${route}: preview image ${name} is not a PNG`);
  assert(size.width === 1200 && size.height === 630, `${route}: preview image ${name} is ${size.width} × ${size.height}, expected 1200 × 630`);
  const card = metaContent(html, "name", "twitter:card");
  assert(card === "summary_large_image", `${route}: twitter:card is ${card}, expected summary_large_image`);
}

const entries = await readdir(join(outDir, "recap"), { withFileTypes: true }).catch((error) => {
  if (error.code === "ENOENT") return [];
  throw error;
});
const years = entries.filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name)).map((entry) => entry.name).sort();
assert(years.length > 0, "no recap year pages were exported (out/recap/<year>/)");

let count = 0;

for (const year of years) {
  for (const profile of Object.values(profiles)) {
    const canonical = `${SITE}/recap/${year}/${encodeURIComponent(profile.slug)}`;
    for (const slug of [profile.slug, ...profile.aliases]) {
      const route = `/recap/${year}/${slug}`;
      // Next names the file with the slug's own letters (実hitomi.html); it is the canonical URL that spells them percent-encoded.
      const html = await readOptional(join(outDir, "recap", year, `${slug}.html`), "utf8");
      assert(html !== null, `${route}: page was not exported`);
      const actual = /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1] ?? "missing";
      assert(html.includes(`<link rel="canonical" href="${canonical}"`), `${route}: canonical URL is ${actual}, expected ${canonical}`);
      await checkPreview(route, html, { year });
      count += 1;
    }
  }
}

// The hub and the about page, once they exist (tasks 17 and 18): they show the generic image of a year, never a channel's.
for (const [route, file] of [["/recap", "recap.html"], ["/recap/about", join("recap", "about.html")]]) {
  const html = await readOptional(join(outDir, file), "utf8");
  if (html === null) continue;
  await checkPreview(route, html, { onlyGeneric: true });
  count += 1;
}

// Cloudflare Pages serves the nearest 404.html up the tree for an address that has no page: /recap/2026/nobody gets this one (plan decision 20).
assert((await readOptional(join(outDir, "recap", "404.html"))) !== null, "out/recap/404.html was not exported");

console.log(`Verified ${count} recap pages and their preview images.`);

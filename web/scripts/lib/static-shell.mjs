// What scripts/verify-static-aliases.mjs looks for in the HTML of an exported page, to know that the page is a real one: a static export can finish while an
// alias holds a prerendered 404, so the check reads the HTML that a crawler and a cold browser request get, and not the page that the browser makes of it.
//
// The mark of a real page is a link to the home page in its `<header>` (app/components/Header.tsx). On the home page that is the wordmark, which names the
// site, and on the page of a VTuber it is the way back to all of them, which is there in the wordmark's place. A not-found page has neither, nor a header.

/** What a screen reader says for the wordmark, which is the label of its link. */
const HOME_LABEL = "timeline.oshi.tw 首頁";
/** The wordmark's own words, as the text of the link reads once the tags are out of it: the dot of the address is in a tag of its own. */
const SITE_NAME = "timeline.oshi.tw";
/** The words of the way back that a VTuber's page has. */
const WAY_BACK = "所有 VTuber";

/** What each kind of page calls its link to the home page, from the link's label and the words that it holds. */
const NAMES = {
  home: ({ label, text }) => label === HOME_LABEL || text === SITE_NAME,
  vtuber: ({ text }) => text === WAY_BACK,
};

/** The value of each attribute of a start tag that is written `name="value"`, by name. They may come in any order, and nothing here depends on it: Next's `Link` writes `href` after the other attributes, where the component's props have it first. */
const attributesOf = (startTag) => new Map(Array.from(startTag.matchAll(/([^\s"'<>/=]+)\s*=\s*"([^"]*)"/g), ([, name, value]) => [name, value]));

/** The words in a piece of markup: its tags and comments taken out, and its runs of white space made one space. */
const textOf = (markup) => markup.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/**
 * Whether the HTML of a page holds, in a `<header>`, a link to "/" that names the home page the way that this kind of page does: the label or the words of the
 * wordmark on the home page, the words of the way back on the page of a VTuber.
 * @param {string} html the page, as the export wrote it
 * @param {"home" | "vtuber"} page which kind of page it is
 * @returns {boolean}
 */
export function hasPrerenderedHomeLink(html, page) {
  if (!Object.hasOwn(NAMES, page)) throw new RangeError(`unknown kind of page: ${page}`);
  const isHomeLink = NAMES[page];
  // Strip scripts so an RSC payload mentioning the header cannot satisfy this check.
  const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
  for (const [, header] of markup.matchAll(/<header\b[^>]*>([\s\S]*?)<\/header>/g)) {
    for (const [, startTag, inner] of header.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) {
      const attributes = attributesOf(startTag);
      if (attributes.get("href") === "/" && isHomeLink({ label: attributes.get("aria-label"), text: textOf(inner) })) return true;
    }
  }
  return false;
}

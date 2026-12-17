// The timeline's own font: Huninn cut down to the characters of the site's own words and of the names of the VTubers, which
// scripts/timeline-font.mjs makes at build time and writes under public/fonts/. It is no module that the bundler knows, as the fonts of next/font
// are, so the page declares it itself: this is its face, and TimelinePage puts it in a hoisted <style> and preloads the file.

/** The family of the subset, which `.tl-type` in globals.css names first. */
export const TIMELINE_FONT_FAMILY = "Timeline Huninn";

/**
 * The @font-face of the subset in `file`, a path under /fonts/ that the build data has checked (`timelineFont` in lib/recap/build-data.ts). It is
 * `font-display: fallback`: the text shows at once in the fonts of the system, takes the subset if it arrives within the first moments, and stays
 * as it is if it comes later, so that the words do not change under the reader's eyes.
 */
export function timelineFontFace(file: string): string {
  return `@font-face{font-family:"${TIMELINE_FONT_FAMILY}";src:url("${file}") format("woff2");font-weight:400;font-style:normal;font-display:fallback}`;
}

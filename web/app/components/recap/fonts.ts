import { Huninn } from "next/font/google";
import { nunito } from "../nunito";

// The two fonts of the recap (spec §12). The page takes them from here, self-hosted at build time; a share image takes the same two families
// from Google Fonts, cut down to the characters of one frame (`loadShareFonts`). The timeline sets its numbers in the same Nunito, from the same
// loader (../nunito, which the layout imports too), and its words in a Huninn subset of its own that the build cuts (scripts/timeline-font.mjs):
// it does not use the slices of Huninn that are loaded here.
//
// Huninn has the one weight, 400. Google's stylesheet for it names only its Latin, Latin-extended, Cyrillic and Vietnamese slices; the
// Chinese and kana are in many more that carry no subset name, so `subsets` can only point at the Latin one. Every slice is
// self-hosted, and a slice is fetched when a character in its unicode-range is on the page. None is preloaded. Nunito is preloaded in
// its Latin subset, 800 for the label of a small number and 900 for a big one.
//
// next/font has no override values for Huninn, so it can make no fallback face for it, and a build warned of that, "Failed to find font
// override values". `adjustFontFallback: false` did not stop it in Next 16.3.8 (Turbopack), and `fallback: []` does: the fonts after
// Huninn are the page's own, in `.recap-type` (globals.css), and `--font-huninn` is the same "Huninn" as it was.
const huninn = Huninn({
  weight: "400",
  subsets: ["latin"],
  preload: false,
  display: "swap",
  variable: "--font-huninn",
  fallback: [],
});

/** The class names that define `--font-huninn` and `--font-nunito`, for an element above whatever is set in `.recap-type`. */
export const RECAP_FONT_VARIABLES = `${huninn.variable} ${nunito.variable}`;

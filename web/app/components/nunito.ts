import { Nunito } from "next/font/google";

// Nunito, the font of the numbers: the recap sets its big numbers and the labels of its small ones in it, and the timeline its times, counts and
// days. The loader is here, and not in either of them, so that the layout and the recap import the same one: the site then has one set of Nunito
// files, and the layout puts the variable on <html>, where the timeline and the recap both read it. Preloaded in its Latin subset, 800 for the
// label of a small number and 900 for a big one.
export const nunito = Nunito({ weight: ["800", "900"], subsets: ["latin"], display: "swap", variable: "--font-nunito" });

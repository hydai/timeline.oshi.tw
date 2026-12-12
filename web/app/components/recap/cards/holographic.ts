/**
 * The holographic frame of a photo card, from the palette's roles and the sticker yellow, 140 degrees from corner to corner: the cover's photo
 * card has it, and so does the collector's card, which is the cover's again. A gradient and no shadow: WebKit draws a whole image at low
 * resolution when anything in it has a box-shadow.
 *
 * It is the whole class, written out, because Tailwind reads the classes of the source as they are spelled and builds none from a template.
 */
export const HOLOGRAPHIC_FRAME =
  "bg-[linear-gradient(140deg,var(--recap-line)_0%,var(--recap-accent)_28%,var(--recap-light)_52%,#FDE68A_74%,var(--recap-line)_100%)]";

// The classes that more than one component of the timeline writes alike: a note of the page, the quiet line that is its words, and the pill button. Tailwind reads the classes of a project as text,
// where they stand in the source, and runs no code, so each recipe is whole classes, and what a template puts beside one is set off from it by a space: `${NOTE} p-6`. test/class-templates.test.ts holds the
// templates of a JSX `className` to that, and it reads no other: the template of NOTE below is held to it by whoever reads this file.

/** The page's quiet line: a short sentence in the quiet colour, which is legible on the card in every look, with its lines balanced. It is what a section says when it has nothing to list, 「現在沒有人在播」 and 「還沒有排定的直播」, and it is the words of a note. */
export const QUIET_LINE = "text-[14px] text-balance text-[var(--tl-muted)]";

/**
 * A note of the page (site redesign §7.9): a message in a panel with the block of a card behind it, in the quiet colour, which is legible on the card in every look. The panel's
 * rules are in no layer, so what is put beside these classes is room and layout, and its words are the ones that the old boxes had.
 */
export const NOTE = `tl-panel tl-block text-center ${QUIET_LINE}`;

/** A button in a note, under history or after a section, and the retry of the archive navigator: the page's pill, with the room that its words need. */
export const PILL = "tl-pill-button px-5";

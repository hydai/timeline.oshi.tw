import { expect } from "vitest";

// The feedback of a share link, the confirmation and the field that shows the link where the clipboard would not take it, is drawn in the recap's night, and the recap stays as it
// was when the timeline was redrawn (site redesign §17: every page of the recap, as it is). These are the classes that it was drawn with before that, written out by hand, one
// string for each of the four parts. They are what a test expects and not what the recap's code reads, so that a change of the recap's feedback, whoever makes it, shows up here.

export const NIGHT_FEEDBACK = {
  /** The confirmation, and the plea to copy by hand: a pill in the status region. */
  message: "max-w-full rounded-pill border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-center text-sm text-text-primary shadow-lg",
  /** The panel that holds the field and the button. */
  panel: "pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2 shadow-lg",
  /** The field that shows the link. */
  field: "min-w-0 flex-1 rounded-xl bg-[var(--bg-surface-muted)] px-3 py-2 text-sm text-text-primary",
  /** The button that closes the panel, with the ring of its own that the night's rules take off by its attribute. */
  dismiss:
    "grid h-9 w-9 flex-none place-items-center rounded-xl text-text-secondary hover:bg-[var(--bg-popover-hover)] hover:text-text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-pink",
} as const;

/** Holds `element` to the classes of `part`, all of them and no others: the order that they are written in is not what is compared. */
export function expectNightFeedback(part: keyof typeof NIGHT_FEEDBACK, element: Element) {
  expect([...element.classList].sort(), part).toEqual(NIGHT_FEEDBACK[part].split(" ").sort());
}

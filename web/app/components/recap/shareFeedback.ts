import type { ShareFeedbackClasses } from "@/app/components/useShareLink";

/**
 * The feedback of a share link in the recap's night: the confirmation, and the field that shows the link where the clipboard would not take it. The recap stays as it was when the
 * timeline was redrawn, so its two callers (the deck, for the summary's 「複製連結」, and the share panel) pass these to the hook, which draws the timeline's look unless it is told
 * otherwise. The classes read the tokens of the night, which the recap's page and the scope round its panels have (globals.css).
 *
 * The dismiss button has a ring of its own (`ring-2`), and the night puts its own outline on every control in it. The rules in globals.css find the button by its attribute
 * (`data-share-dismiss`) and take the ring off, so that the night's outline is the one ring, as on the other controls of the recap.
 */
export const NIGHT_SHARE_FEEDBACK: ShareFeedbackClasses = {
  message:
    "max-w-full rounded-pill border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-center text-sm text-text-primary shadow-lg",
  panel:
    "pointer-events-auto flex w-full max-w-md items-center gap-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2 shadow-lg",
  field: "min-w-0 flex-1 rounded-xl bg-[var(--bg-surface-muted)] px-3 py-2 text-sm text-text-primary",
  dismiss:
    "grid h-9 w-9 flex-none place-items-center rounded-xl text-text-secondary hover:bg-[var(--bg-popover-hover)] hover:text-text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-accent-pink",
};

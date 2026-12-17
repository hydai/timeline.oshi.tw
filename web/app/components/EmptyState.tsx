import type { ReactNode } from "react";

/**
 * Nothing matched. `actions` are the ways out: each one loosens a filter that is on. It is a note of the page (site redesign §7.9): a panel with the block of a card behind it,
 * in the quiet colour, which is legible on the card in every look.
 */
export default function EmptyState({ actions }: { actions?: ReactNode }) {
  return (
    <div role="status" className="tl-panel tl-block p-8 text-center text-[var(--tl-muted)]">
      <div className="text-3xl" aria-hidden>🌙</div>
      <p className="mt-2 text-[14px] text-balance">目前沒有符合的直播動態</p>
      {actions && <div className="mt-4 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

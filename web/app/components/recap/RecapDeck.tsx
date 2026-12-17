"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { ChevronDown, Share2, X } from "lucide-react";
import { useShareLink } from "@/app/components/useShareLink";
import { periodWords, recapPath, type DeckCardId, type RecapContext } from "@/lib/recap/views/context";
import type { CardView } from "@/lib/recap/views/labels";
import { CardBody } from "./cards/CardBody";
import { PaletteAvatar } from "./cards/PaletteAvatar";
import CardContent, { canScroll } from "./CardContent";
import { Paper } from "./Paper";
import SharePanel from "./SharePanel";
import { NIGHT_SHARE_FEEDBACK } from "./shareFeedback";
import { surfaceOf } from "./surfaces";

/** Keys typed into these are theirs, and so are the keys of a dialog (the share panel) that opens over the deck. */
const OWN_KEYS = "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='dialog']";

/** Space presses what holds the focus when it is one of these. */
const PRESSABLE = "button, a[href], summary, [role='button']";

/**
 * The cards that an address from before the redesign names, with the card that stands where each was. The records card was shared as
 * `#records`, and the redesign made it two (the longest stream and the late night): the link opens on the longest stream, the card that
 * the old one began with, and the address becomes that card's own. A Map, so that an address like `#constructor` is not a key of it.
 */
const LEGACY_HASHES: ReadonlyMap<string, DeckCardId> = new Map<string, DeckCardId>([["records", "longest"]]);

const clamp = (value: number, last: number) => Math.min(Math.max(value, 0), last);

/** The card the scroller is at: every card is as tall as the scroller, and the one nearest its top is the one in view. */
function cardIn(scroller: HTMLElement, last: number): number {
  const height = scroller.clientHeight;
  return height > 0 ? clamp(Math.round(scroller.scrollTop / height), last) : 0;
}

/** Scrolls to a card, smoothly unless the reader asked for less motion. The setting is read now, not once at the start, because it can change while the page is open. */
function scrollToCard(scroller: HTMLElement, card: number, last: number) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches === true;
  scroller.scrollTo({ top: clamp(card, last) * scroller.clientHeight, behavior: reduced ? "auto" : "smooth" });
}

/** What a key does to the deck (UI §5.3): where it goes from the card in view, and which way the key points. */
function keyMove(event: KeyboardEvent, last: number): { to: (from: number) => number; down: boolean } | null {
  switch (event.key) {
    case "ArrowDown":
    case "PageDown":
      return { to: (from) => from + 1, down: true };
    case "ArrowUp":
    case "PageUp":
      return { to: (from) => from - 1, down: false };
    case " ":
      return event.shiftKey ? { to: (from) => from - 1, down: false } : { to: (from) => from + 1, down: true };
    case "End":
      return { to: () => last, down: true };
    case "Home":
      return { to: () => 0, down: false };
    default:
      return null;
  }
}

/**
 * 「關閉回顧」: back to where the reader came from if that was this site and the tab has a page to go back to, else to the list of
 * recaps (UI §5.2 has the first condition alone). A recap opened in a new tab, with a middle click on a link of
 * this site, has this site as its referrer and a history of one page, where going back would do nothing.
 */
function closeRecap() {
  let fromThisSite = false;
  try {
    fromThisSite = new URL(document.referrer).origin === window.location.origin;
  } catch {
    // An empty referrer, or one that is not an address, is not this site.
  }
  if (fromThisSite && window.history.length > 1) window.history.back();
  else window.location.assign("/recap");
}

/**
 * The buttons of the bottom bar (spec §6), in the colours of the surface that the card in view lies on, which the column takes as
 * tokens (`recap-tokens-<surface>`, globals.css). The share button fills what is left of the bar and is the one that is filled in. The
 * next button, and 「複製連結」 on the summary, are outlined: round for an arrow, as wide as its words for a word.
 */
const SHARE_BUTTON =
  "pointer-events-auto flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-surface-share-bg px-4 text-[15px] whitespace-nowrap text-surface-share-fg";
const OUTLINED_BUTTON = "pointer-events-auto flex-none rounded-full border-[1.5px] border-surface-next-border bg-surface-next-bg text-surface-next-fg";
const NEXT_BUTTON = `${OUTLINED_BUTTON} grid h-12 w-12 place-items-center`;
const COPY_BUTTON = `${OUTLINED_BUTTON} h-12 px-[18px] text-[15px] whitespace-nowrap`;

/**
 * The cards of a recap, one screen tall each and snapped into place (UI §5.2 to §5.4), lying on the VTuber's light with a dot every
 * 18 px, each on the surface of its own, with a bar of progress and the VTuber's name over them and the buttons for sharing and for the
 * next card under them (spec §6). The bars take their colours from the card in view. The scroll position is the one thing that says
 * which card is in view: the bar of progress, the counter and the address all follow it, and every way of moving, the keys and the
 * button too, only scrolls.
 */
export default function RecapDeck({ ctx, views }: { ctx: RecapContext; views: CardView[] }) {
  const { doc } = ctx;
  const name = doc.channel.displayName;
  const words = periodWords(doc.period);
  const last = views.length - 1;
  const scrollerRef = useRef<HTMLDivElement>(null);
  // The card the latest read of the scroll found, which the address was written for.
  const shown = useRef(0);
  // Whether a read is waiting for its frame. A flag, not the frame's id, so a frame that comes at once cannot leave it set.
  const waiting = useRef(false);
  const frame = useRef(0);
  const [current, setCurrent] = useState(0);
  // The card whose share panel is open, and the button that opened it, which the focus goes back to.
  const [sharing, setSharing] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const link = useShareLink(views[current]?.id ?? "", NIGHT_SHARE_FEEDBACK);

  // Opens on the card the address names, and on the cover when it names none of this recap's cards. The address names the card
  // already, so there is nothing to write, unless it is one from before the redesign (LEGACY_HASHES): that opens on the card that stands
  // where its card was, if this recap has it, and the address is rewritten to the card's own. Only the first screen is the address's:
  // after that the scroll is.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const named = window.location.hash.slice(1);
    const renamed = LEGACY_HASHES.get(named);
    const start = views.findIndex((view) => view.id === (renamed ?? named));
    if (!scroller || start <= 0) return;
    scroller.scrollTop = start * scroller.clientHeight;
    shown.current = start;
    setCurrent(start);
    if (renamed) window.history.replaceState(null, "", recapPath(ctx.slug, doc.period.id, renamed));
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const scroller = scrollerRef.current;
      if (!scroller || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      const move = keyMove(event, last);
      if (!move) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(OWN_KEYS)) return;
      if (event.key === " " && target?.closest(PRESSABLE)) return;
      // A content area with the focus scrolls first, while it can scroll that way. Only at its end does the key move the deck.
      const area = target?.closest<HTMLElement>("[data-overflow]");
      const card = scroller.children[cardIn(scroller, last)];
      if (area && card?.contains(area) && canScroll(area, move.down ? 1 : -1)) return;
      event.preventDefault();
      scrollToCard(scroller, move.to(cardIn(scroller, last)), last);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [last]);

  useEffect(
    () => () => {
      if (waiting.current) cancelAnimationFrame(frame.current);
      waiting.current = false;
    },
    [],
  );

  // A scroll event comes for every few pixels, so the position is read once a frame.
  function onScroll() {
    if (waiting.current) return;
    waiting.current = true;
    frame.current = requestAnimationFrame(() => {
      waiting.current = false;
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const card = cardIn(scroller, last);
      if (card === shown.current) return;
      shown.current = card;
      setCurrent(card);
      // replaceState, so Back leaves the recap instead of stepping back through its cards. The address is the main slug's, and
      // keeps `?month=`, whichever address the page was reached by.
      const id = views[card]?.id;
      if (id) window.history.replaceState(null, "", recapPath(ctx.slug, doc.period.id, id));
    });
  }

  function goToNext() {
    const scroller = scrollerRef.current;
    if (scroller) scrollToCard(scroller, cardIn(scroller, last) + 1, last);
  }

  // The button that was pressed is the one the focus returns to. It is read from the event, not from the focus: Safari does not focus
  // a button that is tapped.
  function openShare(event: MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget;
    setSharing(current);
  }

  const closeShare = useCallback(() => {
    setSharing(null);
    opener.current?.focus();
  }, []);

  const sharingView = sharing === null ? undefined : views[sharing];
  const inView = views[current];
  const onSummary = inView?.id === "summary";
  // What the bars are drawn in: the surface of the card in view, and the light that the page behind the cards is before any card is.
  const surface = inView ? surfaceOf(inView) : "light";

  return (
    <Paper surface="light" className="fixed inset-0 flex items-center justify-center" testId="recap-deck">
      <main
        data-surface={surface}
        className={`recap-tokens-${surface} relative h-dvh w-full max-w-[440px] md:h-[min(100dvh,900px)]`}
      >
        <h1 className="sr-only">{`${name}的 ${words.title}`}</h1>

        {/* The bars sit over the cards and let the swipes through, so a card can be swiped from anywhere on it. The top ones come
            first in the page, so that the way out is the first thing a keyboard reaches. The progress bar is 10 px from the top and 14 px
            from the sides, and the row of who it is, 44 px tall to hold the close button, from 18 px under it. */}
        <div data-testid="recap-progress" aria-hidden="true" className="pointer-events-none absolute inset-x-3.5 top-2.5 z-10 flex gap-[3px]">
          {views.map((view, index) => (
            <span
              key={view.id}
              data-lit={index <= current}
              className={`h-[3px] flex-1 rounded-full ${index <= current ? "bg-surface-progress-on" : "bg-surface-progress-off"}`}
            />
          ))}
        </div>

        <div className="pointer-events-none absolute inset-x-0 top-[18px] z-10 flex h-11 items-center gap-2 pr-1 pl-3.5">
          <PaletteAvatar src={doc.channel.avatar} name={name} lazy className="h-[26px] w-[26px] flex-none rounded-full" initialSize="text-[11px]" />
          <p className="flex min-w-0 flex-1 items-baseline gap-1.5 text-[13px] text-surface-fg">
            <span title={name} className="truncate">{name}</span>
            <span className="flex-none whitespace-nowrap">{`· ${words.tag}`}</span>
          </p>
          <span aria-live="polite" className="sr-only">{`${current + 1} / ${views.length}`}</span>
          <button
            type="button"
            aria-label="關閉回顧"
            onClick={closeRecap}
            className="pointer-events-auto grid h-11 w-11 flex-none place-items-center rounded-full text-surface-fg"
          >
            <X size={20} strokeWidth={2.2} aria-hidden />
          </button>
        </div>

        <div
          ref={scrollerRef}
          data-testid="recap-scroller"
          onScroll={onScroll}
          className="scrollbar-none h-full snap-y snap-mandatory overflow-y-auto overscroll-y-contain"
        >
          {views.map((view) => (
            <section
              key={view.id}
              aria-label={view.label}
              className="relative h-dvh snap-start snap-always md:h-[min(100dvh,900px)]"
            >
              <Paper surface={surfaceOf(view)} className="absolute inset-0">
                {/* A card on the sky stands on the city that the sky paints at its bottom, so it has the whole area (CardContent). */}
                <CardContent fill={surfaceOf(view) === "sky"}>
                  <CardBody view={view} mode="page" ctx={ctx} />
                </CardContent>
              </Paper>
            </section>
          ))}
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex h-12 items-center gap-2.5 px-4">
          <button type="button" onClick={openShare} className={SHARE_BUTTON}>
            <Share2 size={18} strokeWidth={2} aria-hidden />
            {onSummary ? "分享收藏卡" : "分享這張"}
          </button>
          {onSummary && (
            <button type="button" onClick={() => void link.copy(recapPath(ctx.slug, doc.period.id, "summary"))} className={COPY_BUTTON}>
              複製連結
            </button>
          )}
          {current < last && (
            <button type="button" aria-label="下一張" onClick={goToNext} className={NEXT_BUTTON}>
              <ChevronDown size={20} strokeWidth={2.2} aria-hidden />
            </button>
          )}
        </div>
      </main>

      {/* The share panel and the confirmation of 「複製連結」, which only the summary has, stay dark on the VTuber's light page: they are the
          site's own, and the scope gives them the night's tokens, type and ring without painting anything. The live region of the
          confirmation is on the page from the moment that card is in view, before anything is said in it, which is when a screen reader
          takes it up. */}
      <div className="recap-night-scope">
        {onSummary && link.feedback}

        {sharingView && sharing !== null && (
          <SharePanel ctx={ctx} view={sharingView} position={sharing + 1} total={views.length} onClose={closeShare} />
        )}
      </div>
    </Paper>
  );
}

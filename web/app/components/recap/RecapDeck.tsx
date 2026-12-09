"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { ArrowDown, Share2, X } from "lucide-react";
import ChannelAvatar from "@/app/components/ChannelAvatar";
import { useShareLink } from "@/app/components/useShareLink";
import { periodWords, recapPath, type RecapContext } from "@/lib/recap/views/context";
import type { CardView } from "@/lib/recap/views/labels";
import { CardBody } from "./cards/CardBody";
import CardContent, { canScroll } from "./CardContent";
import NightBackground from "./NightBackground";
import SharePanel from "./SharePanel";

/** Keys typed into these are theirs, and so are the keys of a dialog (the share panel) that opens over the deck. */
const OWN_KEYS = "input, textarea, select, [contenteditable=''], [contenteditable='true'], [role='dialog']";

/** Space presses what holds the focus when it is one of these. */
const PRESSABLE = "button, a[href], summary, [role='button']";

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
 * recaps (UI §5.2, with the second condition added by ruling R12). A recap opened in a new tab, with a middle click on a link of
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

const ROUND_BUTTON =
  "pointer-events-auto grid flex-none place-items-center rounded-full border border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.10)] text-[#F8FAFC]";

/** The buttons of the bottom bar that share the width of it (UI §5.2, §11.1): the main one pink, and the other the night's own. */
const CAPSULE = "pointer-events-auto flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-[28px] px-4 text-[15px] font-semibold whitespace-nowrap";
const PRIMARY = `${CAPSULE} bg-[#DB2777] text-white shadow-[0_10px_30px_rgba(219,39,119,0.45)]`;
const SECONDARY = `${CAPSULE} border border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.10)] text-[#F8FAFC]`;

/**
 * The cards of a recap, one screen tall each and snapped into place (UI §5.2 to §5.4), with the top bar, the dots and the
 * button for the next card over them. The scroll position is the one thing that says which card is in view: the counter, the
 * dots and the address all follow it, and every way of moving, the keys and the button too, only scrolls.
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
  const link = useShareLink(views[current]?.id ?? "");

  // Opens on the card the address names, and on the cover when it names none of this recap's cards. The address names the card
  // already, so there is nothing to write. Only the first screen is the address's: after that the scroll is.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const start = views.findIndex((view) => view.id === window.location.hash.slice(1));
    if (!scroller || start <= 0) return;
    scroller.scrollTop = start * scroller.clientHeight;
    shown.current = start;
    setCurrent(start);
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
  const onSummary = views[current]?.id === "summary";

  return (
    <NightBackground className="fixed inset-0 flex items-center justify-center">
      <main className="relative h-dvh w-full max-w-[440px] md:h-[min(100dvh,900px)]">
        <h1 className="sr-only">{`${name}的 ${words.title}`}</h1>

        {/* The bars sit over the cards and let the swipes through, so a card can be swiped from anywhere on it. The top one comes
            first in the page, so that the way out is the first thing a keyboard reaches. */}
        <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex h-11 items-center gap-2 pr-2 pl-5">
          <ChannelAvatar src={doc.channel.avatar} name={name} size={28} />
          <p className="flex min-w-0 flex-1 items-baseline gap-1.5 text-[14px]">
            <span title={name} className="truncate font-bold text-[#F8FAFC]">{name}</span>
            <span className="flex-none whitespace-nowrap text-[#CBD5E1]">{`· ${words.tag}`}</span>
          </p>
          <span aria-live="polite" className="flex-none text-[13px] font-semibold text-[#E2E8F0] tabular-nums">
            {`${current + 1} / ${views.length}`}
          </span>
          <button type="button" aria-label="關閉回顧" onClick={closeRecap} className={`${ROUND_BUTTON} h-11 w-11`}>
            <X size={20} strokeWidth={2.4} aria-hidden />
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
              <CardContent>
                <CardBody view={view} mode="page" ctx={ctx} />
              </CardContent>
            </section>
          ))}
        </div>

        <div
          data-testid="recap-dots"
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-[7px] flex -translate-y-1/2 flex-col items-center gap-1.5 md:right-auto md:left-[calc(100%+16px)]"
        >
          {views.map((view, index) => (
            <span
              key={view.id}
              data-current={index === current}
              className={`rounded-full ${index === current ? "h-[18px] w-[5px] bg-[#F472B6]" : "h-[5px] w-[5px] bg-[rgba(255,255,255,0.30)]"}`}
            />
          ))}
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex h-12 items-center gap-3 px-5">
          <button type="button" onClick={openShare} className={PRIMARY}>
            <Share2 size={18} strokeWidth={2.4} aria-hidden />
            {onSummary ? "分享圖片" : "分享這張"}
          </button>
          {onSummary && (
            <button type="button" onClick={() => void link.copy(recapPath(ctx.slug, doc.period.id, "summary"))} className={SECONDARY}>
              複製連結
            </button>
          )}
          {current < last && (
            <button type="button" aria-label="下一張" onClick={goToNext} className={`${ROUND_BUTTON} h-12 w-12`}>
              <ArrowDown size={22} strokeWidth={2.4} aria-hidden />
            </button>
          )}
        </div>
      </main>

      {/* The confirmation of 「複製連結」, which only the summary has. Its live region is on the page from the moment that card is in view,
          before anything is said in it, which is when a screen reader takes it up. */}
      {onSummary && link.feedback}

      {sharingView && sharing !== null && (
        <SharePanel ctx={ctx} view={sharingView} position={sharing + 1} total={views.length} onClose={closeShare} />
      )}
    </NightBackground>
  );
}

"use client";

import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** Scroll positions can be fractions on a zoomed page, so a pixel of difference is not a difference. */
const SLACK = 1;

/** Whether an area can still scroll that way: 1 is down, -1 is up. The deck asks it of the area that holds the focus before it takes a key. */
export function canScroll(area: HTMLElement, direction: 1 | -1): boolean {
  return direction === 1 ? area.scrollHeight - area.clientHeight - area.scrollTop > SLACK : area.scrollTop > SLACK;
}

/** The last 24 px of the area fade out, which says that there is more below. A mask, so the card's paper shows through whatever is behind it. */
const FADE = "linear-gradient(to top, transparent 0, #000 24px)";
const FADE_STYLE: CSSProperties = { maskImage: FADE, WebkitMaskImage: FADE };

/**
 * A card's content area (UI §5.2, with the top of spec §6): the content sits 66 px under the top, below the progress bar (10 px from the
 * top) and the identity row (from 18 to 62 px), 76 px above the bottom bar and 20 px in from each side, centered. A card whose content
 * is taller than that, on an iPhone SE for one, scrolls inside the area, and `data-overflow`
 * says that there is more below until the area has been scrolled to its end. The deck leaves the keys to an area that can still
 * scroll that way, and a swipe at its end goes on to the next card. It never scrolls sideways (`overflow-x-hidden`): a card's decoration
 * that reaches past its side, a star or the plate of the collector's card at 320 px, is cut at its edge, as whatever reaches past it is.
 *
 * The area is 4 px bigger than the content on every side, and the wrapper 4 px smaller to make up for it. A focus ring is 2 px
 * wide and 2 px off the link or button it is on, and `overflow` clips whatever goes past the area's padding box, so those 4 px are
 * what a control at the edge of the content needs to keep its whole ring. The scroll padding is the same 4 px: a control that the
 * keyboard brings into view is otherwise scrolled flush to the edge of the area, and the clip takes its ring on that side. At the
 * bottom it is 32 px, the fade and the ring with 4 px to spare, so that such a control is left above the fade and not dimmed by it.
 * (Scroll padding only decides where the browser leaves a control it scrolls: the size of the area and where it ends do not move.)
 * The area's own ring is drawn inside its edge instead (globals.css): the fade is a mask, and a mask clips an outline outside the box.
 *
 * A card is in the middle of the area. A card that stands on something at the bottom of its paper, the late night on the city of the sky
 * (R26), is given the whole area with `fill` instead, and puts its parts at the top and the bottom of it itself; the area scrolls for it
 * as for any other when it is taller than that.
 */
export default function CardContent({ children, fill = false }: { children: ReactNode; fill?: boolean }) {
  const areaRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ scrollable: false, more: false });

  const measure = useCallback(() => {
    const area = areaRef.current;
    if (!area) return;
    const next = { scrollable: area.scrollHeight - area.clientHeight > SLACK, more: canScroll(area, 1) };
    setScroll((previous) => (previous.scrollable === next.scrollable && previous.more === next.more ? previous : next));
  }, []);

  // The content changes size when its pictures load and when the window changes, neither of which is a scroll.
  useLayoutEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    const area = areaRef.current;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    if (observer && area) {
      observer.observe(area);
      if (area.firstElementChild) observer.observe(area.firstElementChild);
    }
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [measure]);

  return (
    <div className="absolute inset-0 px-4 pt-[62px] pb-[72px]">
      <div
        ref={areaRef}
        data-overflow={scroll.more}
        // A keyboard reader can only scroll an area that it can focus, and only a scrolling one is worth a stop.
        tabIndex={scroll.scrollable ? 0 : undefined}
        onScroll={measure}
        style={scroll.more ? FADE_STYLE : undefined}
        className="flex h-full flex-col overflow-x-hidden overflow-y-auto p-1 scroll-p-1 scroll-pb-8"
      >
        <div className={fill ? "flex flex-1 flex-col" : "my-auto"}>{children}</div>
      </div>
    </div>
  );
}

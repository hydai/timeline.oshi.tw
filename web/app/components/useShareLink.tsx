"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * The classes that draw the feedback of a share link, one string for each of the four parts of it. A page chooses the look of the feedback by the set that it passes to the
 * hook: the timeline's page passes none and has the house look's, and the recap, which draws the same feedback in its own night, passes the set of its own (recap/shareFeedback.ts).
 */
export interface ShareFeedbackClasses {
  /** The confirmation, and the plea to copy by hand: a pill in the status region. */
  message: string;
  /** The panel that holds the field and the button of the manual fallback. */
  panel: string;
  /** The field that shows the link. */
  field: string;
  /** The button that closes the panel. */
  dismiss: string;
}

/**
 * The house look's: panels of the timeline's page, drawn from the tokens that its root has. The field and the button are 44 px high. The button draws no ring: the ring of a
 * focused control is the page's. Its text and its fill move under a pointer that hovers, and nothing else: `transition-colors` would fade the ring's colour in as well.
 */
const HOUSE_FEEDBACK: ShareFeedbackClasses = {
  message: "tl-panel tl-pop max-w-full px-4 py-2 text-center text-[14px] text-[var(--tl-fg)]",
  panel: "tl-panel tl-pop pointer-events-auto flex w-full max-w-md items-center gap-2 p-2",
  field: "h-11 min-w-0 flex-1 rounded-xl bg-[var(--tl-well)] px-3 text-[14px] text-[var(--tl-fg)]",
  dismiss:
    "grid h-11 w-11 flex-none place-items-center rounded-xl text-[var(--tl-muted)] transition-[color,background-color] hover:bg-[color-mix(in_srgb,var(--tl-fg)_8%,transparent)] hover:text-[var(--tl-fg)]",
};

/**
 * Copying a share link, wherever its button lives. The confirmation and the manual
 * fallback float at the bottom of the screen, so they read the same for every button;
 * a new `resetKey` (the links changed) clears both. They are drawn with `classes`, the
 * house look's unless the caller passes the set of another look.
 */
export function useShareLink(resetKey: string, classes: ShareFeedbackClasses = HOUSE_FEEDBACK) {
  const [message, setMessage] = useState("");
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const messageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A clipboard write can stay pending (a permission prompt, a slow browser). Only the
  // newest request, made for the links still on screen, may report its outcome.
  const latestRequest = useRef(0);
  const manualInput = useRef<HTMLInputElement>(null);
  // Where focus was when the link was asked for. The fallback may take focus only from
  // there: by the time a late failure lands, the reader may be in the VTuber picker, and
  // pulling focus out of that modal would strand it behind the backdrop.
  const askedFrom = useRef<Element | null>(null);

  useEffect(() => {
    if (manualUrl && document.activeElement === askedFrom.current) manualInput.current?.focus();
  }, [manualUrl]);

  useEffect(() => {
    latestRequest.current += 1;
    setMessage("");
    setManualUrl(null);
    return () => {
      if (messageTimer.current !== null) clearTimeout(messageTimer.current);
    };
  }, [resetKey]);

  const copy = async (path: string) => {
    const request = ++latestRequest.current;
    askedFrom.current = document.activeElement;
    const url = new URL(path, window.location.origin).href;
    if (messageTimer.current !== null) clearTimeout(messageTimer.current);
    setMessage("");
    setManualUrl(null);
    try {
      await navigator.clipboard.writeText(url);
      if (request !== latestRequest.current) return;
      setMessage("已複製分享連結");
      messageTimer.current = setTimeout(() => setMessage(""), 3000);
    } catch {
      if (request !== latestRequest.current) return;
      setMessage("請手動複製分享連結");
      setManualUrl(url);
    }
  };

  const dismiss = () => {
    setMessage("");
    setManualUrl(null);
  };

  // Above the rail but below the command bar (z-30), so the VTuber picker's sheet and its
  // backdrop cover a lingering link card instead of leaving it on top of the modal.
  const feedback: ReactNode = (
    <div className="pointer-events-none fixed inset-x-4 bottom-6 z-20 flex flex-col items-center gap-2">
      <div role="status" aria-atomic="true" className="flex max-w-full justify-center">
        {message && <span className={classes.message}>{message}</span>}
      </div>
      {manualUrl && (
        <div className={classes.panel}>
          <input
            ref={manualInput}
            aria-label="分享連結"
            readOnly
            value={manualUrl}
            onFocus={(event) => event.target.select()}
            className={classes.field}
          />
          {/* The attribute is for the recap's night, which puts its own focus outline on everything in it: where the set of the recap gives the button a ring of its own, the
              night's rules find the button by the attribute and take that ring off (globals.css). Nothing on the timeline's page reads it. */}
          <button type="button" aria-label="關閉分享連結" data-share-dismiss onClick={dismiss} className={classes.dismiss}>
            <X size={16} strokeWidth={2.4} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );

  return { copy, feedback };
}

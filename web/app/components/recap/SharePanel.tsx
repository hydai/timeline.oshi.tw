"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Share2, X } from "lucide-react";
import { useShareLink } from "@/app/components/useShareLink";
import { SHARE_SIZES, type ShareSize } from "@/lib/recap/config";
import { cardUrl, intentUrls, shareFileName } from "@/lib/recap/share";
import { inlinePicture, loadShareFonts, renderToPng, warmShareEngine } from "@/lib/recap/share-image";
import { recapPath, type RecapContext } from "@/lib/recap/views/context";
import { shareText, type CardView } from "@/lib/recap/views/labels";
import { CardBody } from "./cards/CardBody";
import { ShareFrame } from "./ShareFrame";
import { NIGHT_SHARE_FEEDBACK } from "./shareFeedback";

/** What each size is called on its button, and what the line under the buttons says about it (UI §7.1). */
const SIZE_NAME: Record<ShareSize, string> = { story: "限時動態", post: "貼文", landscape: "橫式" };
const SIZE_CAPTION: Record<ShareSize, string> = {
  story: "1080 × 1920 · 限時動態",
  post: "1080 × 1350 · IG、Threads、X 的貼文",
  landscape: "1200 × 630 · 橫式",
};

/** Every card is shared as a story or a post; the summary, which is the collector's card, has the landscape image as well. */
const CARD_SIZES: readonly ShareSize[] = ["story", "post"];
const SUMMARY_SIZES: readonly ShareSize[] = ["story", "post", "landscape"];

/**
 * How long the panel waits for the pictures of a card, the avatar and the thumbnails, before it draws what it has. A picture that
 * never comes would otherwise leave 「分享圖片」 disabled for good, the way a font request that stalls would.
 */
const PICTURE_WAIT_MS = 8000;

const SECONDARY = "border border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.10)] text-[#F8FAFC]";
const ACTION = `inline-flex min-h-11 flex-1 items-center justify-center rounded-[22px] px-3 text-[14px] font-semibold whitespace-nowrap ${SECONDARY}`;

/** What is known of a size once the panel has tried it. A size that is not here is still being drawn, or waits its turn. */
type Drawn = { status: "ready"; blob: Blob; url: string } | { status: "failed" };

/** Waits until each picture in `node` is decoded, and no longer than PICTURE_WAIT_MS. A picture that fails to load is drawn as the empty box it is. */
async function picturesReady(node: HTMLElement): Promise<void> {
  const decoded = [...node.querySelectorAll("img")].map((image) => (typeof image.decode === "function" ? image.decode().catch(() => {}) : undefined));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PICTURE_WAIT_MS);
  });
  try {
    await Promise.race([Promise.all(decoded), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Saves a picture the browser cannot share, by pressing a link to it that nobody sees. */
function download(url: string, name: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  // A link that is not in the document is not pressed by every browser.
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

/**
 * The share panel of one card (UI §7.1, §7.2): a sheet on a phone and a dialog 420 px wide from 768 px. It draws the card as a
 * story or a post, and the summary as a landscape image too, in a stage off the screen, shows the image it drew, and shares it,
 * saves it, or links to the card.
 *
 * The images are drawn one at a time, each size once while the panel is open: the fonts of one image are installed into the page
 * (loadShareFonts replaces the last subset), so a second image drawn at the same time would change the first one's fonts as it is
 * captured. The size that was chosen first is drawn first, and a size the reader asks for while another is being drawn waits.
 *
 * The avatar is fetched once as the panel opens (inlinePicture), and the images wait for it: the stage draws the data that came, which
 * snapdom draws as it is, or the channel's initial when YouTube would not give the picture. Left to snapdom, the avatar was fetched
 * again for each image, and an answer of 429 from yt3.ggpht.com drew a grey circle with 「img」 in it (the release check, Task 20).
 */
export default function SharePanel({ ctx, view, position, total, onClose }: {
  ctx: RecapContext;
  view: CardView;
  position: number;
  total: number;
  onClose: () => void;
}) {
  const titleId = useId();
  const captionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const radios = useRef(new Map<ShareSize, HTMLButtonElement>());
  const sizes = view.id === "summary" ? SUMMARY_SIZES : CARD_SIZES;

  const [chosen, setChosen] = useState<ShareSize>("story");
  // The sizes asked for so far, which have a frame on the stage; each is drawn once.
  const [wanted, setWanted] = useState<ShareSize[]>(["story"]);
  const [drawn, setDrawn] = useState<Partial<Record<ShareSize, Drawn>>>({});
  // The avatar of the images: undefined until it has been fetched, then its data, or null for the channel's initial.
  const [avatar, setAvatar] = useState<string | null | undefined>(undefined);

  const alive = useRef(true);
  const pumping = useRef(false);
  const started = useRef(new Set<ShareSize>());
  const wantedNow = useRef(wanted);
  const urls = useRef<string[]>([]);

  const { doc, slug } = ctx;
  // What the stage draws: the card with the avatar that was fetched in place of the address of YouTube's.
  const stageCtx = useMemo(
    () => (avatar === undefined ? ctx : { ...ctx, doc: { ...ctx.doc, channel: { ...ctx.doc.channel, avatar } } }),
    [ctx, avatar],
  );
  const stageView = useMemo(() => (avatar !== undefined && "avatar" in view ? { ...view, avatar } : view), [view, avatar]);
  const cardPath = recapPath(slug, doc.period.id, view.id);
  const share = useShareLink(cardPath, NIGHT_SHARE_FEEDBACK);
  const text = shareText(ctx, view, cardUrl(slug, doc.period.id, view.id));
  const intents = intentUrls(text);
  const outlets = [
    { name: "發到 X", href: intents.x },
    { name: "Threads", href: intents.threads },
    { name: "LINE", href: intents.line },
  ];

  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  // The drawing engine is a chunk of its own, and is fetched now, in the time that the fonts of the first image take.
  useEffect(() => {
    void warmShareEngine();
  }, []);

  // The avatar is fetched once, as the panel opens; an answer that comes after the panel has closed is dropped.
  const avatarSource = doc.channel.avatar;
  useEffect(() => {
    let current = true;
    void inlinePicture(avatarSource).then((data) => {
      if (current) setAvatar(data);
    });
    return () => {
      current = false;
    };
  }, [avatarSource]);

  // The panel is the one thing open: Escape closes it, wherever the focus has got to. Escape during an IME composition cancels the
  // composition, and Safari reports the key that ends one as keyCode 229 rather than isComposing.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing && event.keyCode !== 229) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Whatever was drawn is let go of when the panel closes, and an image that finishes after that is dropped.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current = [];
    };
  }, []);

  // Draws the sizes that were asked for and have not been tried, in the order they were asked for, one at a time.
  useEffect(() => {
    // The list the loop looks at, which is the latest one by the time it looks.
    wantedNow.current = wanted;
    // Nothing is drawn before the avatar has come: the stage has no frame until then.
    if (avatar === undefined || pumping.current) return;
    pumping.current = true;

    async function draw(size: ShareSize) {
      try {
        const node = stageRef.current?.querySelector(`[data-share-size="${size}"]`)?.firstElementChild;
        if (!(node instanceof HTMLElement)) throw new Error(`The ${size} frame is not on the stage`);
        // The fonts first: a face that is still loading would be drawn as its fallback. Whether they came or not, the image is drawn.
        await loadShareFonts(node.textContent ?? "").catch(() => false);
        if (!alive.current) return;
        await picturesReady(node);
        if (!alive.current) return;
        const blob = await renderToPng(node, SHARE_SIZES[size]);
        if (!alive.current) return;
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        setDrawn((previous) => ({ ...previous, [size]: { status: "ready", blob, url } }));
      } catch {
        if (alive.current) setDrawn((previous) => ({ ...previous, [size]: { status: "failed" } }));
      }
    }

    void (async () => {
      try {
        // Looked up again after each image: the reader may have asked for another size while this one was being drawn.
        const nextSize = () => wantedNow.current.find((size) => !started.current.has(size));
        for (let size = nextSize(); size; size = nextSize()) {
          started.current.add(size);
          await draw(size);
          if (!alive.current) return;
        }
      } finally {
        pumping.current = false;
      }
    })();
  }, [wanted, avatar]);

  function choose(size: ShareSize) {
    setChosen(size);
    setWanted((previous) => (previous.includes(size) ? previous : [...previous, size]));
  }

  function retry() {
    started.current.delete(chosen);
    setDrawn((previous) => {
      const next = { ...previous };
      delete next[chosen];
      return next;
    });
    // A new list wakes the loop up.
    setWanted((previous) => [...previous]);
  }

  // The size radios are one stop in the Tab order, and the arrow keys move the choice, as a radio group does.
  function onRadioKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = sizes[(sizes.indexOf(chosen) + step + sizes.length) % sizes.length]!;
    choose(next);
    radios.current.get(next)?.focus();
  }

  // The sheet covers the page, so Tab cycles inside it rather than into what it hides.
  function onPanelKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const panel = panelRef.current;
    if (event.key !== "Tab" || !panel) return;
    const tabbable = [...panel.querySelectorAll<HTMLElement>("button, a[href], input")].filter(
      (element) => !element.hasAttribute("disabled") && element.tabIndex >= 0,
    );
    const first = tabbable[0];
    const last = tabbable.at(-1);
    if (!first || !last) return;
    const current = document.activeElement;
    if (event.shiftKey && (current === first || current === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  const image = drawn[chosen];
  const ready = image?.status === "ready" ? image : null;
  const fileName = shareFileName(slug, doc.period.id, view.id, chosen);

  // Nothing is awaited before navigator.share: iOS lets a share happen only in the turn of the press that asked for it.
  function onShare() {
    if (!ready) return;
    const data = { files: [new File([ready.blob], fileName, { type: "image/png" })], text };
    if (navigator.canShare?.(data)) {
      navigator.share(data).catch((error: unknown) => {
        // The reader closing the share sheet is not a failure.
        if ((error as { name?: string } | null)?.name !== "AbortError") download(ready.url, fileName);
      });
    } else {
      download(ready.url, fileName);
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center md:items-center">
      <div data-testid="share-backdrop" aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-black/60" />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={onPanelKeyDown}
        className="share-sheet relative max-h-dvh w-full overflow-y-auto overscroll-contain rounded-t-[24px] bg-[#1B1838] px-5 pt-4 pb-[max(24px,env(safe-area-inset-bottom))] text-[#F8FAFC] shadow-[0_-8px_32px_rgba(0,0,0,0.45)] md:max-h-[calc(100dvh-48px)] md:w-[420px] md:rounded-[24px] md:pb-5"
      >
        <div className="mx-auto flex w-full max-w-[420px] flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 pt-1">
              <h2 id={titleId} className="text-[18px] leading-[1.3] font-black">分享這張卡</h2>
              <p className="mt-0.5 text-[13px] leading-[1.4] whitespace-nowrap text-[#CBD5E1]">{`${view.label} · 第 ${position} 張，共 ${total} 張`}</p>
            </div>
            <button
              type="button"
              aria-label="關閉"
              onClick={onClose}
              className={`grid h-11 w-11 flex-none place-items-center rounded-full ${SECONDARY}`}
            >
              <X size={20} strokeWidth={2.4} aria-hidden />
            </button>
          </div>

          <div role="radiogroup" aria-label="圖片尺寸" aria-describedby={captionId} onKeyDown={onRadioKeyDown} className="flex gap-2">
            {sizes.map((size) => (
              <button
                key={size}
                ref={(element) => {
                  if (element) radios.current.set(size, element);
                  else radios.current.delete(size);
                }}
                type="button"
                role="radio"
                aria-checked={size === chosen}
                tabIndex={size === chosen ? 0 : -1}
                onClick={() => choose(size)}
                className={`min-h-11 flex-1 rounded-[22px] border px-3 text-[14px] font-semibold whitespace-nowrap ${
                  size === chosen
                    ? "border-[#F9A8D4] bg-[rgba(244,114,182,0.15)] text-[#F8FAFC]"
                    : "border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.06)] text-[#CBD5E1]"
                }`}
              >
                {SIZE_NAME[size]}
              </button>
            ))}
          </div>

          <div className="flex h-[200px] items-center justify-center">
            {ready ? (
              <img src={ready.url} alt={`${view.label}的分享圖`} className="h-full max-w-full rounded-xl object-contain" />
            ) : image?.status === "failed" ? (
              <div className="flex flex-col items-center gap-3">
                <p role="alert" className="text-[14px] text-[#E2E8F0]">圖片沒有產生出來</p>
                <button type="button" onClick={retry} className={`min-h-11 rounded-[22px] px-5 text-[14px] font-semibold ${SECONDARY}`}>
                  再試一次
                </button>
              </div>
            ) : (
              <div
                data-testid="share-skeleton"
                style={{ aspectRatio: `${SHARE_SIZES[chosen].width} / ${SHARE_SIZES[chosen].height}` }}
                className="h-full max-w-full rounded-xl bg-[rgba(255,255,255,0.08)]"
              />
            )}
          </div>

          <p id={captionId} className="text-center text-[13px] leading-[1.4] text-balance text-[#CBD5E1]">{SIZE_CAPTION[chosen]}</p>

          <button
            type="button"
            disabled={!ready}
            onClick={onShare}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[28px] bg-[#DB2777] px-6 text-[15px] font-semibold whitespace-nowrap text-white shadow-[0_10px_30px_rgba(219,39,119,0.45)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            <Share2 size={18} strokeWidth={2.4} aria-hidden />
            分享圖片
          </button>

          <div className="flex gap-2">
            {ready ? (
              <a href={ready.url} download={fileName} className={ACTION}>下載圖片</a>
            ) : (
              <a role="link" aria-disabled="true" className={`${ACTION} opacity-50`}>下載圖片</a>
            )}
            <button type="button" onClick={() => void share.copy(cardPath)} className={ACTION}>複製連結</button>
          </div>

          <div className="flex gap-2">
            {outlets.map(({ name, href }) => (
              <a key={name} href={href} target="_blank" rel="noopener noreferrer" className={ACTION}>{name}</a>
            ))}
          </div>
        </div>

        {share.feedback}
      </div>

      <div data-testid="share-stage" aria-hidden="true" ref={stageRef} className="pointer-events-none fixed top-0 left-[-10000px]">
        {avatar !== undefined && wanted.map((size) => (
          <div key={size} data-share-size={size}>
            <ShareFrame ctx={stageCtx} size={size} view={stageView}>
              {size === "landscape" ? null : <CardBody view={stageView} mode={size} ctx={stageCtx} />}
            </ShareFrame>
          </div>
        ))}
      </div>
    </div>
  );
}

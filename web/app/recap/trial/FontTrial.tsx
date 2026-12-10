"use client";

import { useEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import { SHARE_SIZES } from "@/lib/recap/config";
import { loadShareFonts, renderToPng, SHARE_NUMBER_FONT, SHARE_TEXT_FONT } from "@/lib/recap/share-image";

// The font pilot of the recap redesign (plan Task 1, spec §12): one sample drawn twice, (a) the way a page of the recap is set, in the
// families that next/font hosts, and (b) the way a share frame is set, in the subsets that `loadShareFonts` installs, and the PNG that
// (b) comes out as. It is looked at in iPhone Safari and in desktop Chrome before any card is drawn. Task 14 deletes it.

const BACKGROUND = "#FFEDF3";
const INK = "#51072F";
const BAND = "#D33086";

/** A frame at the size of a story frame, which is laid out at a third of its image. */
const FRAME: CSSProperties = {
  boxSizing: "border-box",
  width: 360,
  height: 640,
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
  background: BACKGROUND,
  color: INK,
};

/** What a share frame sets on itself (ShareFrame's CONTENT_STYLE): the two fonts that `.recap-type` reads, as the share image names them. */
const SHARE_FONTS = { "--recap-text-font": SHARE_TEXT_FONT, "--recap-number-font": SHARE_NUMBER_FONT } as CSSProperties;

const BUTTON =
  "min-h-11 rounded-pill border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-5 py-2 text-sm font-semibold text-text-primary disabled:opacity-50";

/** The sample: Chinese, kana and Latin letters in the text font, with the big number and the label of a small one in the number font. */
function Sample({ ref, style }: { ref?: Ref<HTMLDivElement>; style?: CSSProperties }) {
  return (
    <div ref={ref} className="recap-type" style={{ ...FRAME, ...style }}>
      <div style={{ padding: "24px 20px 0" }}>
        <h1 style={{ margin: 0, fontSize: 14 }}>汐月ミナ · 2026 年 11 月直播回顧</h1>
        <h2 style={{ margin: "20px 0 0", fontSize: 18, lineHeight: 1.4 }}>11 月，汐月ミナ一共播了</h2>
        <p style={{ margin: "4px 0 0", display: "flex", alignItems: "baseline", gap: 8 }}>
          <span className="recap-num" style={{ fontSize: 120, lineHeight: 1 }}>60</span>
          <span style={{ fontSize: 24 }}>小時</span>
        </p>
        <p style={{ margin: "20px 0 0", fontSize: 14 }}>
          <strong>YouTube 和 Twitch</strong> 全月 · ミナの深夜ラジオ
        </p>
        <h3 style={{ margin: "12px 0 0", fontSize: 30, lineHeight: 1.25 }}>汐月ミナ / Shiozuki Mina 2nd Season Official</h3>
      </div>
      <div style={{ marginTop: "auto", padding: "12px 20px", background: BAND, color: "#FFFFFF" }}>
        <span className="recap-num-label" style={{ fontSize: 14 }}>No.2026-11 · 11/30</span>
      </div>
    </div>
  );
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function FontTrial() {
  const shareFrame = useRef<HTMLDivElement>(null);
  const [fonts, setFonts] = useState<boolean>();
  const [drawing, setDrawing] = useState(false);
  const [png, setPng] = useState<{ file: File; url: string }>();
  const [message, setMessage] = useState("");

  // The address of a picture is let go of when the next one replaces it, and when the page goes.
  useEffect(() => {
    const url = png?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [png]);

  async function draw() {
    const node = shareFrame.current;
    if (!node) return;
    setDrawing(true);
    setMessage("");
    try {
      setFonts(await loadShareFonts(node.textContent ?? ""));
      const blob = await renderToPng(node, SHARE_SIZES.story);
      setPng({ file: new File([blob], "recap-font-trial.png", { type: "image/png" }), url: URL.createObjectURL(blob) });
    } catch (error) {
      setMessage(`出圖失敗：${errorText(error)}`);
    } finally {
      setDrawing(false);
    }
  }

  async function share() {
    if (!png) return;
    setMessage("");
    try {
      await navigator.share({ files: [png.file] });
    } catch (error) {
      // Closing the sheet is not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError")) setMessage(`分享失敗：${errorText(error)}`);
    }
  }

  const canShare = png !== undefined && typeof navigator.canShare === "function" && navigator.canShare({ files: [png.file] });

  return (
    <main className="mx-auto max-w-[420px] px-[15px] py-6 text-text-primary">
      <h1 className="text-xl font-bold">字型試驗</h1>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-text-secondary">
        <li>中文、假名和英文是粉圓，筆畫圓圓的</li>
        <li>數字是 Nunito，60 又粗又圓</li>
        <li>沒有方框缺字，也沒有假粗體</li>
        <li>按「出圖」後，圖和 (b) 一樣</li>
      </ul>

      <section aria-labelledby="font-trial-a" className="mt-6">
        <h2 id="font-trial-a" className="mb-2 text-sm font-bold">(a) 頁面</h2>
        <Sample />
      </section>

      <section aria-labelledby="font-trial-b" className="mt-6">
        <h2 id="font-trial-b" className="mb-2 text-sm font-bold">(b) 分享圖</h2>
        <Sample ref={shareFrame} style={SHARE_FONTS} />
      </section>

      <div className="mt-6 flex items-center gap-3">
        <button type="button" disabled={drawing} onClick={draw} className={BUTTON}>出圖</button>
        <p role="status" className="text-sm font-semibold">
          {drawing ? "出圖中…" : fonts === undefined ? "" : fonts ? "字型已載入" : "字型沒載入"}
        </p>
      </div>
      {message && <p role="alert" className="mt-3 text-sm text-[var(--text-accent-pink)]">{message}</p>}

      {png && (
        <section aria-labelledby="font-trial-png" className="mt-6 space-y-3">
          <h2 id="font-trial-png" className="text-sm font-bold">出的圖</h2>
          <img src={png.url} alt="分享圖的樣子" style={{ display: "block", width: 360, height: "auto", border: "1px solid var(--border-default)" }} />
          <div className="flex items-center gap-3">
            {canShare ? (
              <button type="button" onClick={share} className={BUTTON}>分享</button>
            ) : (
              <p className="text-sm text-text-secondary">這裡不能分享檔案（要 HTTPS 和支援的瀏覽器）。</p>
            )}
            <a
              href={png.url}
              download="recap-font-trial.png"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--text-accent-blue)] underline"
            >
              下載
            </a>
          </div>
        </section>
      )}
    </main>
  );
}

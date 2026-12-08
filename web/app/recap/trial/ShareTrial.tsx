"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { domToBlob } from "modern-screenshot";
import { snapdom } from "@zumer/snapdom";
import { loadShareFonts, renderToPng, SHARE_FONT_STACK, type PixelSize, type ShareEngine } from "@/lib/recap/share-image";

// The first profile in data/channel-aliases.json.
const AVATAR = "https://yt3.ggpht.com/eliPbYNsaF-msdif5klvF8XXT63uD1TiZO1gOtSbG_0himBaB55zRRsQA_6gaDbEuP-OKIwfikk=s800-c-k-c0x00ffffff-no-rj";
// The first i.ytimg.com thumbnail in public/streams-sample.json is .../pLhaZ3ttyAc/hqdefault_live.jpg.
// i.ytimg.com serves the "_live" files to youtube.com only (no Access-Control-Allow-Origin for
// any other site), so either engine would draw it blank. The same video's hqdefault.jpg is the
// same picture and is readable from anywhere.
const THUMBNAIL = "https://i.ytimg.com/vi/pLhaZ3ttyAc/hqdefault.jpg";

const OUTPUT: PixelSize = { width: 1080, height: 1920 };
const ENGINES: ShareEngine[] = ["modern-screenshot", "snapdom"];

const NIGHT_BACKGROUND =
  "radial-gradient(circle at 85% 0%, rgba(236,72,153,0.30), transparent 50%), radial-gradient(circle at 0% 100%, rgba(59,130,246,0.32), transparent 55%), linear-gradient(170deg, #0B0818 0%, #151233 55%, #1E1B4B 100%)";
const GRADIENT_TEXT = "linear-gradient(135deg, #F9A8D4, #93C5FD)";
const PANEL: CSSProperties = { background: "rgba(255,255,255,0.06)" };
// 9 fixed dots in 360x640 coordinates; they never move and never twinkle.
const STARS = [
  { x: 36, y: 74, size: 1.5, opacity: 0.9 },
  { x: 312, y: 52, size: 1, opacity: 0.7 },
  { x: 176, y: 118, size: 1, opacity: 0.5 },
  { x: 334, y: 204, size: 1.5, opacity: 0.8 },
  { x: 22, y: 262, size: 1, opacity: 0.6 },
  { x: 300, y: 470, size: 1, opacity: 0.5 },
  { x: 246, y: 548, size: 1.5, opacity: 0.7 },
  { x: 340, y: 520, size: 1, opacity: 0.9 },
  { x: 204, y: 612, size: 1, opacity: 0.6 },
];
// Minutes streamed in each hour of the day, 0:00 to 23:00. The peak is 22:00, 102 hours.
const HOUR_MINUTES = [
  2400, 600, 300, 120, 60, 60, 120, 180, 240, 300, 300, 420,
  900, 1200, 1800, 1800, 1200, 900, 600, 1800, 3000, 5400, 6120, 4800,
];
const PEAK_MINUTES = Math.max(...HOUR_MINUTES);
const AXIS = ["0:00", "6:00", "12:00", "18:00", "24:00"];

/** A 360x640 share frame at `u` times its size: every length below is multiplied by `u`. */
function Frame({ u, ref, children }: { u: number; ref?: Ref<HTMLDivElement>; children: ReactNode }) {
  return (
    <div
      ref={ref}
      style={{
        position: "relative",
        boxSizing: "border-box",
        width: 360 * u,
        height: 640 * u,
        overflow: "hidden",
        background: NIGHT_BACKGROUND,
        color: "#F8FAFC",
        fontFamily: SHARE_FONT_STACK,
        lineHeight: 1.4,
      }}
    >
      {STARS.map((star) => (
        <span
          key={`${star.x}-${star.y}`}
          style={{ position: "absolute", left: star.x * u, top: star.y * u, width: star.size * u, height: star.size * u, borderRadius: "50%", background: "#FFFFFF", opacity: star.opacity }}
        />
      ))}
      <div style={{ position: "relative", boxSizing: "border-box", display: "flex", flexDirection: "column", height: "100%", padding: `${24 * u}px ${20 * u}px` }}>
        {children}
      </div>
    </div>
  );
}

function TopBar({ u }: { u: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <span
        style={{
          display: "inline-block",
          fontSize: 15 * u,
          fontWeight: 700,
          backgroundImage: GRADIENT_TEXT,
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          WebkitTextFillColor: "transparent",
        }}
      >
        timeline.oshi.tw
      </span>
      <span style={{ fontSize: 12 * u, color: "#CBD5E1" }}>2026 直播回顧</span>
    </div>
  );
}

function Footer({ u }: { u: number }) {
  return (
    <div style={{ marginTop: "auto", fontSize: 12 * u, lineHeight: 1.5, color: "#A5B4CB" }}>
      <div>timeline.oshi.tw/recap/2026/mina</div>
      <div>非官方統計 · 算到 2026/12/31</div>
    </div>
  );
}

/** Sample (a): a 作息-like card. At u = 3 it is sample (c), laid out at 1080x1920. */
function RhythmSample({ u, ref }: { u: number; ref?: Ref<HTMLDivElement> }) {
  const chart = 140 * u;
  return (
    <Frame u={u} ref={ref}>
      <TopBar u={u} />
      <div style={{ marginTop: 28 * u, fontSize: 13 * u, fontWeight: 700, color: "#F9A8D4" }}>作息</div>
      <div style={{ marginTop: 6 * u, fontSize: 36 * u, fontWeight: 900, lineHeight: 1.25 }}>最常在晚上 9 點開台</div>
      <div style={{ marginTop: 10 * u, fontSize: 15 * u, lineHeight: 1.5, color: "#E2E8F0" }}>週四開得最勤，這一年開了 33 場。</div>
      <div style={{ ...PANEL, marginTop: 20 * u, padding: 16 * u, borderRadius: 20 * u, border: `${u}px solid rgba(255,255,255,0.12)` }}>
        <div style={{ fontSize: 13 * u, fontWeight: 700, color: "#F8FAFC" }}>晚上 10 點播最多</div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 2 * u, height: chart, marginTop: 10 * u }}>
          {HOUR_MINUTES.map((minutes, hour) => (
            <div
              key={hour}
              style={{ flex: "1 1 0", minWidth: 0, height: Math.max(6 * u, (minutes / PEAK_MINUTES) * chart), background: "#F472B6", borderRadius: `${4 * u}px ${4 * u}px 0 0` }}
            />
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8 * u, fontSize: 11 * u, fontWeight: 500, color: "#CBD5E1", fontVariantNumeric: "tabular-nums" }}>
          {AXIS.map((label) => <span key={label}>{label}</span>)}
        </div>
        <div style={{ marginTop: 8 * u, fontSize: 12 * u, color: "#CBD5E1" }}>每個小時播了多久（台北時間）</div>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 * u, marginTop: 18 * u }}>
        <span style={{ fontSize: 72 * u, fontWeight: 900, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>102</span>
        <span style={{ fontSize: 20 * u, fontWeight: 700 }}>小時</span>
      </div>
      <Footer u={u} />
    </Frame>
  );
}

const CLAMP_TWO_LINES: CSSProperties = { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" };

function Stream({ date, title, duration }: { date: string; title: string; duration: string }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
      <div style={{ position: "relative", flex: "none", width: 150, aspectRatio: "16 / 9", borderRadius: 12, overflow: "hidden", background: "#1E1B4B" }}>
        <img src={THUMBNAIL} alt="" width={150} height={84} style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
        <span
          style={{ position: "absolute", right: 6, bottom: 6, padding: "1px 6px", borderRadius: 6, background: "rgba(0,0,0,0.72)", fontSize: 11, fontWeight: 700, color: "#FFFFFF", fontVariantNumeric: "tabular-nums" }}
        >
          {duration}
        </span>
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: 12, color: "#CBD5E1", fontVariantNumeric: "tabular-nums" }}>{date}</div>
        <div style={{ ...CLAMP_TWO_LINES, marginTop: 4, fontSize: 14, fontWeight: 700, lineHeight: 1.4, color: "#F8FAFC" }}>{title}</div>
      </div>
    </div>
  );
}

/** Sample (b): a 頭尾-like card, with an avatar, two thumbnails and a dashed connector. */
function BookendsSample({ ref }: { ref?: Ref<HTMLDivElement> }) {
  return (
    <Frame u={1} ref={ref}>
      <TopBar u={1} />
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 20 }}>
        <img src={AVATAR} alt="" width={48} height={48} style={{ display: "block", width: 48, height: 48, borderRadius: "50%", objectFit: "cover", border: "2px solid rgba(255,255,255,0.12)" }} />
        <div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>汐月ミナ</div>
          <div style={{ fontSize: 12, color: "#A5B4CB" }}>YouTube 全年 · Twitch 10/1 起</div>
        </div>
      </div>
      <div style={{ marginTop: 24, fontSize: 13, fontWeight: 700, color: "#F9A8D4" }}>第一場和最後一場</div>
      <div style={{ marginTop: 6, fontSize: 32, fontWeight: 900, lineHeight: 1.25 }}>從 1/1 一路播到 12/31</div>
      <div style={{ marginTop: 22 }}>
        <Stream date="1/1（四）20:58" title="【新年】2026 第一場直播！新年新氣象，一起慢慢聊聊這一年想做的事" duration="2:12:00" />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "6px 0 6px 74px" }}>
        <div style={{ height: 44, borderLeft: "2px dashed rgba(255,255,255,0.35)" }} />
        <span style={{ fontSize: 12, color: "#CBD5E1", fontVariantNumeric: "tabular-nums" }}>中間還有 180 場</span>
      </div>
      <Stream date="12/31（四）21:00" title="【跨年倒數】謝謝你這一年的陪伴，最後一場直播我們一起數到新的一年" duration="4:30:00" />
      <Footer u={1} />
    </Frame>
  );
}

type Run =
  | { status: "running" }
  | { status: "error"; message: string }
  | { status: "done"; blob: Blob; url: string; ms: number };

type SampleId = "a" | "b" | "c";

const SAMPLES: { id: SampleId; title: string; note: string }[] = [
  { id: "a", title: "(a) 作息卡", note: "排成 360×640，輸出 3 倍，是 1080×1920。" },
  { id: "b", title: "(b) 頭尾卡", note: "排成 360×640，輸出 3 倍，是 1080×1920。有頭像、兩張縮圖、虛線和兩行截斷的標題。" },
  { id: "c", title: "(c) 作息卡，直接排成 1080×1920", note: "和 (a) 一樣，但每個長度都乘以 3，輸出 1 倍，也是 1080×1920。畫面上看不到它，產生出來的圖拿去和 (a) 並排比。" },
];

const FONT_STATUS = {
  loading: "字型：載入中…",
  ready: "字型：Noto Sans TC 400/700/900 已載入",
  failed: "字型：載入失敗，中文會用系統字型",
} as const;

const BUTTON =
  "min-h-11 rounded-pill bg-[var(--bg-surface-muted)] px-5 py-2 text-sm font-semibold text-text-primary border border-[var(--border-default)] disabled:opacity-50";

// Sample (c) is laid out at the output size, so its engines run at scale 1: the same options
// as renderToPng, with the one difference the trial is about.
async function renderAtScaleOne(node: HTMLElement, engine: ShareEngine): Promise<Blob> {
  await document.fonts?.ready;
  if (engine === "snapdom") {
    const capture = await snapdom(node, { scale: 1, dpr: 1, invalidate: true });
    return capture.toBlob({ format: "png" });
  }
  return domToBlob(node, { scale: 1, width: OUTPUT.width, height: OUTPUT.height, type: "image/png" });
}

function DoneResult({ run, fileName }: { run: Extract<Run, { status: "done" }>; fileName: string }) {
  const [natural, setNatural] = useState<PixelSize | null>(null);
  const [shareError, setShareError] = useState("");
  const file = useMemo(() => new File([run.blob], fileName, { type: "image/png" }), [run.blob, fileName]);
  const canShare = typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
  const exact = natural?.width === OUTPUT.width && natural.height === OUTPUT.height;

  const share = async () => {
    setShareError("");
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      // Closing the sheet is not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError")) setShareError(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <div className="space-y-2 text-sm">
      <img
        src={run.url}
        alt={fileName}
        onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
        className="block h-auto w-full max-w-[360px] border border-[var(--border-default)]"
      />
      <p>
        自然尺寸 {natural ? `${natural.width} × ${natural.height}` : "…"}
        {natural && (exact ? "（符合 1080 × 1920）" : "（不是 1080 × 1920）")}
      </p>
      <p>耗時 {run.ms} ms</p>
      <p>
        <a href={run.url} download={fileName} className="inline-flex min-h-11 items-center font-semibold text-[var(--text-accent-blue)] underline">下載 PNG</a>
      </p>
      {canShare ? (
        <button type="button" onClick={share} className={BUTTON}>分享</button>
      ) : (
        <p className="text-text-secondary">這裡不能分享檔案（要 HTTPS 和支援的瀏覽器）。</p>
      )}
      {shareError && <p role="alert" className="text-[var(--text-accent-pink)]">分享失敗：{shareError}</p>}
    </div>
  );
}

function RunResult({ run, fileName }: { run: Run | undefined; fileName: string }) {
  if (!run) return null;
  if (run.status === "running") return <p className="text-sm text-text-secondary">產生中…</p>;
  if (run.status === "error") return <p role="alert" className="text-sm text-[var(--text-accent-pink)]">失敗：{run.message}</p>;
  return <DoneResult key={run.url} run={run} fileName={fileName} />;
}

export default function ShareTrial() {
  const frameA = useRef<HTMLDivElement>(null);
  const frameB = useRef<HTMLDivElement>(null);
  const frameC = useRef<HTMLDivElement>(null);
  const frames = { a: frameA, b: frameB, c: frameC };
  const urls = useRef(new Map<string, string>());
  const [fonts, setFonts] = useState<keyof typeof FONT_STATUS>("loading");
  const [runs, setRuns] = useState<Record<string, Run>>({});
  const busy = fonts === "loading" || Object.values(runs).some((run) => run.status === "running");

  // The frames are fixed, so their text is too: load its fonts once.
  useEffect(() => {
    let live = true;
    const text = [frameA, frameB, frameC].map((frame) => frame.current?.textContent ?? "").join("");
    void loadShareFonts(text).then((loaded) => {
      if (live) setFonts(loaded ? "ready" : "failed");
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const held = urls.current;
    return () => held.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const generate = async (sample: SampleId, engine: ShareEngine) => {
    const node = frames[sample].current;
    if (!node) return;
    const key = `${sample}:${engine}`;
    setRuns((all) => ({ ...all, [key]: { status: "running" } }));
    try {
      const started = performance.now();
      const blob = sample === "c" ? await renderAtScaleOne(node, engine) : await renderToPng(node, OUTPUT, engine);
      const ms = Math.round(performance.now() - started);
      const url = URL.createObjectURL(blob);
      const previous = urls.current.get(key);
      if (previous) URL.revokeObjectURL(previous);
      urls.current.set(key, url);
      setRuns((all) => ({ ...all, [key]: { status: "done", blob, url, ms } }));
    } catch (error) {
      setRuns((all) => ({ ...all, [key]: { status: "error", message: error instanceof Error ? error.message : String(error) } }));
    }
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 text-text-primary">
      <h1 className="text-xl font-bold">分享圖試驗</h1>
      <p className="mt-2 text-sm text-text-secondary">
        每個按鈕用一種引擎把卡片轉成 PNG。請在 iPhone Safari、Android Chrome 和桌機 Chrome 各試一次，第一次和第二次的耗時都記下來。
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-text-secondary">
        <li>數字是 DM Sans，中文沒有缺字，也沒有換成別的字型</li>
        <li>頭像和縮圖有出現</li>
        <li>字標的漸層和面板都有出現</li>
        <li>圓角清楚</li>
        <li>(b) 的標題截成兩行，結尾有 …</li>
        <li>每張在 1 秒內完成，自然尺寸是 1080 × 1920</li>
      </ul>
      <p role="status" className="mt-3 text-sm font-semibold">{FONT_STATUS[fonts]}</p>

      {SAMPLES.map((sample) => (
        <section key={sample.id} aria-labelledby={`trial-${sample.id}`} className="mt-10">
          <h2 id={`trial-${sample.id}`} className="text-lg font-bold">{sample.title}</h2>
          <p className="mt-1 text-sm text-text-secondary">{sample.note}</p>
          {sample.id === "a" && <div className="mt-4 overflow-x-auto"><RhythmSample u={1} ref={frames.a} /></div>}
          {sample.id === "b" && <div className="mt-4 overflow-x-auto"><BookendsSample ref={frames.b} /></div>}
          <div className="mt-4 flex flex-wrap gap-3">
            {ENGINES.map((engine) => (
              <button key={engine} type="button" disabled={busy} onClick={() => generate(sample.id, engine)} className={BUTTON}>
                用 {engine} 產生
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            {ENGINES.map((engine) => (
              <div key={engine}>
                <h3 className="mb-2 text-sm font-semibold">{engine}</h3>
                <RunResult run={runs[`${sample.id}:${engine}`]} fileName={`recap-trial-${sample.id}-${engine}.png`} />
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* Sample (c) is laid out at 1080x1920 off screen: the engines draw the node itself, not where it sits. */}
      <div aria-hidden style={{ position: "fixed", left: -10000, top: 0, pointerEvents: "none" }}>
        <RhythmSample u={3} ref={frames.c} />
      </div>
    </main>
  );
}

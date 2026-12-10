"use client";

import { Suspense, useEffect, useState, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { HttpStatusError } from "@/lib/data-cache";
import {
  fetchRecapDocument,
  fetchRecapIndex,
  findPeriod,
  listsChannel,
  parseMonthParam,
  periodIdOf,
  RECAP_BASE_URL,
  recapDocumentUrl,
  recapIndexUrl,
} from "@/lib/recap/data";
import type { Palette } from "@/lib/recap/palette";
import type { RecapDocument } from "@/lib/recap/types";
import { channelPeriods, periodWords, recapPath, type RecapContext } from "@/lib/recap/views/context";
import { cardViews, type CardView } from "@/lib/recap/views/labels";
import { PaletteAvatar } from "./cards/PaletteAvatar";
import { RECAP_FONT_VARIABLES } from "./fonts";
import NightBackground from "./NightBackground";
import { Paper } from "./Paper";
import RecapDeck from "./RecapDeck";
import RecapNotFound, { type OtherRecap } from "./RecapNotFound";
import { paletteVars } from "./surfaces";

export interface RecapViewerProps {
  channelId: string;
  /** The channel's main slug, whatever address the page was reached by: it is the one the page writes into the address and links to. */
  slug: string;
  year: number;
  name: string;
  avatar: string | null;
  /** The VTuber's colours, which the build computed from the avatar. They are on the page from its first draw, the skeleton's too. */
  palette: Palette;
}

/** What loading ended in. */
type Settled =
  | { kind: "ready"; ctx: RecapContext; views: CardView[] }
  | { kind: "notFound"; others: OtherRecap[] }
  | { kind: "error" };

interface Wanted {
  channelId: string;
  slug: string;
  year: number;
  month: ReturnType<typeof parseMonthParam>;
  /** A retry asks the data host about everything, whatever the browser kept and however fresh it is. */
  force: boolean;
}

/**
 * Reads the recap that the address asks for. The index goes first: it says whether this VTuber has a recap in this period at
 * all, and nothing the browser kept is shown before it has said so. That is what keeps a recap that was withdrawn since (a VTuber
 * who asked to be left out is no longer in the index) from showing out of the cache (Review Focus 4). A period the index does
 * not list, a month that is not one, and a document that is gone, which the index may still list, are all the same page:
 * 找不到這份回顧. Anything else that goes wrong rejects, and the page says that the recap cannot be read.
 */
async function load({ channelId, slug, year, month, force }: Wanted): Promise<Settled> {
  const options = force ? { force: true } : undefined;
  const index = await fetchRecapIndex(recapIndexUrl(RECAP_BASE_URL), options);
  const periodId = month === "invalid" ? null : periodIdOf(year, month);

  const notFound = (): Settled => ({
    kind: "notFound",
    others: channelPeriods(index, channelId)
      .filter((period) => period.id !== periodId)
      .map((period) => ({ label: periodWords(period).title, href: recapPath(slug, period.id) })),
  });

  const period = periodId === null ? null : findPeriod(index, periodId);
  if (!period || !listsChannel(period, channelId)) return notFound();

  let doc: RecapDocument;
  try {
    doc = await fetchRecapDocument(recapDocumentUrl(RECAP_BASE_URL, period.id, channelId), options);
  } catch (error) {
    if (error instanceof HttpStatusError && error.status === 404) return notFound();
    throw error;
  }
  const ctx: RecapContext = { doc, period, index, slug };
  // Throws for a card the document lists and has no data for. The Worker never writes such a document.
  const views = cardViews(ctx);
  if (views.length === 0) throw new Error("recap lists no card this page draws");
  return { kind: "ready", ctx, views };
}

/** What the tab says once the recap is known (UI §5.1). The same words as the static page's, which the browser cannot import: they are built from the build's files. */
const pageTitle = (doc: RecapDocument) => `${doc.channel.displayName}的 ${periodWords(doc.period).title}｜timeline.oshi.tw`;

/**
 * The page before the recap is there (UI §5.1, with the colours of spec §6): the VTuber's light with its dots, the avatar as a circle
 * (PaletteAvatar, whose initial, with no picture, is in the palette's colours, as the cards' is) and two bars where the lines of text will
 * be, in the VTuber's soft colour, and 「載入中」 for the readers who cannot see them. Nothing
 * spins or pulses, because the page has no motion of its own. The exported page has it in its HTML, with the palette already on the page,
 * so it is what is on the screen while the page's script loads.
 */
function Skeleton({ name, avatar }: { name: string; avatar: string | null }) {
  return (
    <Paper surface="light" className="fixed inset-0">
      <main className="relative mx-auto flex h-full w-full max-w-[440px] flex-col items-center justify-center gap-4 px-5">
        <PaletteAvatar src={avatar} name={name} lazy className="h-[112px] w-[112px] flex-none rounded-full" initialSize="text-[47px]" />
        <span aria-hidden="true" className="mt-2 block h-8 w-56 max-w-full rounded-full bg-recap-soft" />
        <span aria-hidden="true" className="block h-4 w-36 max-w-full rounded-full bg-recap-soft" />
        <p role="status" className="sr-only">載入中</p>
      </main>
    </Paper>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <NightBackground className="fixed inset-0 overflow-y-auto">
      <main className="relative mx-auto flex min-h-full w-full max-w-[440px] flex-col items-center justify-center gap-6 px-5 py-12 text-center">
        <p role="alert" className="text-[17px] leading-relaxed font-semibold text-[#F8FAFC]">回顧暫時讀不到，請稍後再試</p>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-12 rounded-[28px] bg-[#DB2777] px-8 text-[15px] font-semibold text-white shadow-[0_10px_30px_rgba(219,39,119,0.45)]"
        >
          重試
        </button>
      </main>
    </NightBackground>
  );
}

function RecapLoader({ channelId, slug, year, name, avatar }: Omit<RecapViewerProps, "palette">) {
  const month = parseMonthParam(useSearchParams().get("month"));
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; settled: Settled } | null>(null);
  // What was loaded is for the address it was loaded for: when the address changes under the page (a month link, Back), the
  // recap that was on the screen is not shown for the new one while that loads.
  const key = `${channelId}/${year}/${month}/${attempt}`;
  const settled = result?.key === key ? result.settled : null;

  useEffect(() => {
    let current = true;
    const settle = (next: Settled) => {
      if (current) setResult({ key, settled: next });
    };
    load({ channelId, slug, year, month, force: attempt > 0 }).then(settle, () => settle({ kind: "error" }));
    return () => {
      current = false;
    };
  }, [channelId, slug, year, month, attempt, key]);

  useEffect(() => {
    if (settled?.kind === "ready") document.title = pageTitle(settled.ctx.doc);
  }, [settled]);

  if (!settled) return <Skeleton name={name} avatar={avatar} />;
  if (settled.kind === "notFound") return <RecapNotFound others={settled.others} />;
  if (settled.kind === "error") return <LoadFailed onRetry={() => setAttempt((count) => count + 1)} />;
  return <RecapDeck ctx={settled.ctx} views={settled.views} />;
}

/**
 * The page of one VTuber's recap of a year, or of one month of it with `?month=` (UI §5.1). The exported page holds only the
 * skeleton: the recap is published after the build, so it is read in the browser from the data host. `useSearchParams` reads
 * the query in the browser too, so it sits inside a Suspense boundary, as a static export needs.
 *
 * Whatever the page shows, it is inside one element that has the recap's fonts and type and the VTuber's palette (spec §6, §12), so that
 * the skeleton, the deck, and the pages that say a recap is not there or could not be read all read the same page-wide variables. The
 * last two keep the night.
 */
export default function RecapViewer({ palette, ...recap }: RecapViewerProps) {
  return (
    <div className={`${RECAP_FONT_VARIABLES} recap-type`} style={paletteVars(palette) as CSSProperties}>
      <Suspense fallback={<Skeleton name={recap.name} avatar={recap.avatar} />}>
        <RecapLoader {...recap} />
      </Suspense>
    </div>
  );
}

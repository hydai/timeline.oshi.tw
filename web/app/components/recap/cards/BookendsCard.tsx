import { ExternalLink } from "lucide-react";
import type { BookendsView } from "@/lib/recap/views/basics";
import type { StreamItem } from "@/lib/recap/views/context";
import { glueUnits, NoBreakUnits } from "../NoBreakUnits";
import type { CardMode } from "./CardBody";
import { StreamThumb } from "./StreamThumb";

/** The first and the last stream are named by where they stand: a card of one stream names neither. */
const ROLES = ["第一場", "最後一場"] as const;

/**
 * The page's and the story's headline is 30 px and wraps in balance. A post's stays on one line, so it is the size the longest
 * one fits in 312 px: 「從 12/31 一路播到 12/31」, and 「這一年的第一場，也是最後一場」 when there is only one stream.
 */
const HEADLINE_SIZE = { page: "text-[30px]", story: "text-[28px]", post: "text-[24px] whitespace-nowrap" } satisfies Record<CardMode, string>;
const SINGLE_POST_HEADLINE_SIZE = "text-[20px] whitespace-nowrap";

/**
 * The title of a stream, which is clamped, so the whole of it is in the element's title. A post gives it one line, the rest two.
 * It is the VTuber's own words and not balanced (that would cut 「2026 第一場」 in two), but `text-pretty` keeps a browser that
 * knows it from leaving the last line a character or two, as 「播！」 was at 375 px. Being clamped, it holds nothing but text (Ruling
 * R39), with each number held to the character after it by glueUnits: a line left 「12」 at the end of one line and 「月」 at the start
 * of the next in the release check (Task 20).
 */
function Title({ item, mode }: { item: StreamItem; mode: CardMode }) {
  return (
    <p
      title={item.title}
      className={`${mode === "post" ? "line-clamp-1 text-[13px]" : "line-clamp-2 text-[15px]"} leading-[1.45] font-bold text-pretty text-[#F8FAFC]`}
    >
      {glueUnits(item.title)}
    </p>
  );
}

/**
 * The headline of two streams, which breaks only between its phrases: 「從 6/12」 and 「一路播到 12/8」, each whole and joined by a
 * space. NoBreakUnits held the date to the character after it (「6/12 一」), so at 320 px a line broke inside 「一路」 and the first
 * seemed to end on a dash, in 28 of the 170 recaps of the release check. A phrase is `white-space: pre` for the reason NoBreakUnits'
 * runs are: WebKit lays out a nowrap span as if it were narrower by the space inside it.
 */
function Phrases({ phrases }: { phrases: readonly string[] }) {
  return phrases.flatMap((phrase, index) => [index > 0 ? " " : null, <span key={index} className="whitespace-pre">{phrase}</span>]);
}

/** When a stream began, with the place it holds when there are two: 「第一場 · 1/1（四）20:58」. */
const whenOf = (item: StreamItem, role: string | null): string => (role === null ? item.when : `${role} · ${item.when}`);

/**
 * One stream on the page or in the story: when it began, its picture, its title and, on the page only, the link to it. The link has
 * 12 px of room to tap after its icon (`pr-3`), and is never wider than the column beside the picture (`max-w-full`): at 320 px that
 * column is 118 px, 「前往 Twitch 頻道」 and its icon take 117 of it, and the padding made the card scroll sideways by 7 px (Task 20).
 * Held to the column, the link would squeeze its icon to 2 px to make room for the padding, so the icon never shrinks (`shrink-0`) and
 * the words and icon run on into the padding instead.
 */
function StreamRow({ item, role, mode }: { item: StreamItem; role: string | null; mode: CardMode }) {
  const page = mode === "page";
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] font-bold whitespace-nowrap text-[#A5B4CB]">{whenOf(item, role)}</p>
      <div className="flex items-start gap-3">
        <StreamThumb item={item} lazy={page} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Title item={item} mode={mode} />
          {page && item.link && (
            <a
              href={item.link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="-my-3 inline-flex max-w-full items-center gap-[3px] self-start py-3 pr-3 text-[13px] font-bold whitespace-nowrap text-[#F9A8D4] hover:text-[#FBCFE8]"
            >
              {item.link.label}
              <ExternalLink size={13} strokeWidth={2.2} className="shrink-0" aria-hidden />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The first and the last stream (UI §6.6): the headline, the two streams with their picture, time, title and length, and a dashed
 * line between them that says how many streams there were in between. A Twitch stream has no page of its own, so the view
 * links it to the channel, or to nothing, and has no picture, so its picture is a box (StreamThumb).
 *
 * The page links each stream and opens it in a new tab. The story (UI §7.4) shows the same with the titles as plain text.
 * The post sets the two pictures side by side, with the title of each on one line under it.
 */
export function BookendsCard({ view, mode }: { view: BookendsView; mode: CardMode }) {
  const single = view.items.length === 1;
  const headlineSize = mode === "post" && single ? SINGLE_POST_HEADLINE_SIZE : HEADLINE_SIZE[mode];
  const roleOf = (index: number): string | null => (single ? null : (ROLES[index] ?? null));
  return (
    <div className="flex flex-col gap-3.5">
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${headlineSize} leading-[1.25] font-black text-balance text-[#F8FAFC]`}>
        {view.phrases ? <Phrases phrases={view.phrases} /> : <NoBreakUnits text={view.headline} />}
      </h2>
      {mode === "post" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            {view.items.map((item, index) => (
              <div key={`${item.when} ${item.title}`} className="flex min-w-0 flex-col gap-1.5">
                <StreamThumb item={item} />
                <p className="text-[11px] font-bold whitespace-nowrap text-[#A5B4CB]">{whenOf(item, roleOf(index))}</p>
                <Title item={item} mode={mode} />
              </div>
            ))}
          </div>
          {view.between !== null && <p className="text-[13px] font-bold text-balance text-[#CBD5E1]"><NoBreakUnits text={view.between} /></p>}
        </>
      ) : (
        <div className="flex flex-col gap-3.5">
          {view.items.map((item, index) => (
            <div key={`${item.when} ${item.title}`} className="flex flex-col gap-3.5">
              {index === 1 && view.between !== null && (
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="flex w-[150px] flex-none justify-center">
                    <span className="h-10 border-l-2 border-dashed border-[rgba(255,255,255,0.28)]" />
                  </span>
                  <p className="text-[14px] font-bold text-balance text-[#CBD5E1]"><NoBreakUnits text={view.between} /></p>
                </div>
              )}
              <StreamRow item={item} role={roleOf(index)} mode={mode} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

import {
  Cake, CalendarCheck, Clock, Flame, Hourglass, Mic, MonitorSmartphone, PartyPopper, Radio, Sparkles, Timer, type LucideIcon,
} from "lucide-react";
import type { BadgeId } from "@/lib/recap/types";
import type { BadgeItem, BadgesView } from "@/lib/recap/views/labels";
import { NoBreakUnits } from "../NoBreakUnits";
import { AboutLine } from "./AboutLine";
import type { CardMode } from "./CardBody";
import { HEADLINE } from "./headline";
import { PANEL } from "./panel";

/**
 * What marks each kind of badge (UI §6.13): lucide, and none that ranks. A trophy, a medal, a crown and an award are out, since a
 * badge says what the VTuber did, not where she stands. Each is named in a `data-icon` too, which is what a test can read.
 */
const ICONS = {
  hours: Clock, activeDays: CalendarCheck, streak: Flame, marathon: Hourglass, karaoke: Mic, dualPlatform: MonitorSmartphone,
  anniversary: Cake, newYear: PartyPopper, debut: Sparkles, lifetimeSessions: Radio, lifetimeHours: Timer,
} satisfies Record<BadgeId, LucideIcon>;

interface Sizes {
  gap: string;
  headline: string;
}

/**
 * The page is RecapBadges of the design (the headline 30 px). The story's is 32 px and the post's 24 px on one line, 「拿到 12 個成就」
 * being 200 px at that size.
 */
const SIZES: Record<CardMode, Sizes> = {
  page: { gap: "gap-3.5", headline: "text-[30px]" },
  story: { gap: "gap-3", headline: "text-[32px]" },
  post: { gap: "gap-2.5", headline: "text-[24px] whitespace-nowrap" },
};

/** The grid of two columns, or of three from seven badges on, which has less room between its cells. */
const GRIDS = { 2: "grid-cols-2 gap-2.5", 3: "grid-cols-3 gap-2" } as const;

/**
 * How one badge is laid out. In two columns the icon sits beside the name, as in the design. In three there is no room for that:
 * a cell is 88 px wide in the narrowest page, 320 px, so the icon goes above the name, and the description is a size smaller (UI
 * §6.13). That cell leaves 70 px inside its border and its 8 px sides, which the longest names need: 「12 小時耐久」 is 67 px at 13 px,
 * and 「5,000 小時」 of 「累計 5,000 小時」 is 68, so with the 10 px sides of the two columns (66 px inside) they broke (耐 | 久, and
 * 5, | 000). The post has only the names (UI §7.4), as plain chips, with no icon and no description.
 *
 * The story of three columns is the `icon` layout, the stack without its description. Eleven badges are four rows of cells of 103 to
 * 135 px with the description (two or three lines of 11 px), which is 590 px against the 506 px that the body of a story has, and
 * an image does not scroll. With the icon and the name alone the same eleven badges are 397 px, with the headline. The page, which
 * scrolls, keeps the descriptions, and so does the story of six badges or fewer, which are two to a row.
 */
type Layout = "beside" | "stack" | "icon" | "chip";

const layoutOf = (mode: CardMode, columns: BadgesView["columns"]): Layout => {
  if (mode === "post") return "chip";
  if (columns === 2) return "beside";
  return mode === "story" ? "icon" : "stack";
};

interface Look {
  cell: string;
  head: string;
  icon: string;
  iconSize: number;
  name: string;
  description: string;
}

const LOOKS: Record<Layout, Look> = {
  beside: {
    cell: "gap-2 rounded-[20px] px-3 py-3", head: "flex items-center gap-1.5", icon: "h-6 w-6", iconSize: 14,
    name: "text-[14px]", description: "text-[12.5px] leading-[1.45]",
  },
  stack: {
    cell: "gap-1.5 rounded-[16px] px-2 py-2.5", head: "flex flex-col items-start gap-1.5", icon: "h-6 w-6", iconSize: 14,
    name: "text-[13px]", description: "text-[11px] leading-[1.4]",
  },
  icon: {
    cell: "rounded-[16px] px-2 py-2.5", head: "flex flex-col items-start gap-1.5", icon: "h-6 w-6", iconSize: 14,
    name: "text-[13px]", description: "",
  },
  // 8 px sides, like the stack: a cell of three columns is 101 px wide in a frame, 79 inside its border and 10 px sides, and 「累計 1,000 場」
  // is 81 px in WebKit, which keeps the 「1,000 場」 of a glued pair whole. With 8 px sides it has 83.
  chip: { cell: "rounded-[16px] px-2 py-2", head: "", icon: "", iconSize: 0, name: "text-[13px]", description: "" },
};

function Badge({ item, layout }: { item: BadgeItem; layout: Layout }) {
  const look = LOOKS[layout];
  const Icon = ICONS[item.id];
  const name = (
    <p data-testid="badge-name" className={`${look.name} leading-[1.25] font-black ${HEADLINE} text-[#F8FAFC]`}>
      <NoBreakUnits text={item.name} />
    </p>
  );
  return (
    <li data-testid="badge" className={`flex flex-col ${PANEL} ${look.cell}`}>
      {layout === "chip" ? (
        name
      ) : (
        <>
          <div className={look.head}>
            <span aria-hidden="true" className={`grid flex-none place-items-center rounded-full bg-[rgba(244,114,182,0.16)] text-[#F9A8D4] ${look.icon}`}>
              <Icon size={look.iconSize} strokeWidth={2} aria-hidden data-icon={Icon.displayName} />
            </span>
            {name}
          </div>
          {look.description !== "" && (
            <p className={`${look.description} text-balance text-[#CBD5E1]`}>
              <NoBreakUnits text={item.description} />
            </p>
          )}
        </>
      )}
    </li>
  );
}

/**
 * The badges (UI §6.13): every badge the VTuber earned, each at its highest tier, as a cell with its icon, its name and the
 * sentence that says what it was for, in two columns, or three from seven on. The page ends with the line that links 統計方式. The
 * story (UI §7.4) is the headline and the cells, which from seven badges have no sentence, and the post is the headline and the names
 * alone.
 */
export function BadgesCard({ view, mode }: { view: BadgesView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const layout = layoutOf(mode, view.columns);
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <h2 className={`${sizes.headline} leading-[1.25] font-black ${HEADLINE} text-[#F8FAFC]`}>
        <NoBreakUnits text={view.headline} />
      </h2>
      <ul data-testid="badge-grid" data-columns={view.columns} className={`grid ${GRIDS[view.columns]}`}>
        {view.items.map((item) => (
          <Badge key={item.id} item={item} layout={layout} />
        ))}
      </ul>
      {mode === "page" && <AboutLine footer={view.footer} href={view.aboutHref} />}
    </div>
  );
}

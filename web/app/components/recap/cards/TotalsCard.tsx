import type { TotalsView } from "@/lib/recap/views/basics";
import { NoBreakUnits } from "../NoBreakUnits";
import type { CardMode } from "./CardBody";

interface Sizes {
  /** The space between the parts of the card. */
  gap: string;
  lead: string;
  /** The hours, and the hours when they have four digits or more, which are wider (「1,620」). */
  hours: string;
  hoursLong: string;
  unit: string;
  conversion: string;
  boxValue: string;
  boxLabel: string;
  /** The height of a cell of the grid, by how many rows of seven there are: up to 4, up to 6, and more. */
  cell: [number, number, number];
  /**
   * The rounding of a cell: the page's is the theme's named radius, which is in rem like the rest of its type, and a share image's is 6 px,
   * the same at the default text size and the same at any other (Ruling R44).
   */
  radius: string;
}

const SIZES: Record<CardMode, Sizes> = {
  page: {
    gap: "gap-3.5", lead: "text-[18px]", hours: "text-[96px]", hoursLong: "text-[76px]", unit: "text-[24px]", conversion: "text-[17px]",
    boxValue: "text-[30px]", boxLabel: "text-[13px]", cell: [22, 16, 12], radius: "rounded-md",
  },
  story: {
    gap: "gap-3", lead: "text-[15px]", hours: "text-[80px]", hoursLong: "text-[64px]", unit: "text-[20px]", conversion: "text-[15px]",
    boxValue: "text-[24px]", boxLabel: "text-[12px]", cell: [18, 14, 10], radius: "rounded-[6px]",
  },
  post: {
    gap: "gap-2.5", lead: "text-[14px]", hours: "text-[64px]", hoursLong: "text-[52px]", unit: "text-[18px]", conversion: "text-[14px]",
    boxValue: "text-[22px]", boxLabel: "text-[12px]", cell: [0, 0, 0], radius: "rounded-[6px]",
  },
};

const PANEL = "border border-[rgba(255,255,255,0.12)] bg-[rgba(255,255,255,0.06)]";
const FILLED = "bg-[#F472B6]";
const EMPTY = "bg-[rgba(255,255,255,0.10)]";

/**
 * The total hours (UI §6.2): the sentence that leads into the hours, the hours at 96 px, what they come to in days, a grid of
 * one cell a day, or a week past 56 days, with the last cell filled by the share of it the hours cover, and the sessions and
 * the days streamed in two boxes. Under a day the view has no conversion and no grid, and the card has neither.
 *
 * The story is the same card smaller. The post (UI §7.4) leaves the grid out. The grid is a picture of the number, not a chart
 * to read, so it is one `role="img"` with the view's sentence for a name, and its caption sits outside of it.
 */
export function TotalsCard({ view, mode }: { view: TotalsView; mode: CardMode }) {
  const sizes = SIZES[mode];
  const { grid } = view;
  const rows = grid ? Math.ceil(grid.cells / 7) : 0;
  const cellHeight = sizes.cell[rows <= 4 ? 0 : rows <= 6 ? 1 : 2];
  return (
    <div className={`flex flex-col ${sizes.gap}`}>
      <p className="text-[13px] font-bold tracking-[0.06em] text-balance text-[#A5B4CB]">{view.label}</p>
      <p className={`${sizes.lead} font-bold text-balance text-[#E2E8F0]`}><NoBreakUnits text={view.lead} /></p>
      <h2 className="flex items-baseline gap-2">
        <span className={`${view.hours.length > 3 ? sizes.hoursLong : sizes.hours} leading-none font-black tracking-[-0.04em] text-[#F8FAFC] tabular-nums`}>
          {view.hours}
        </span>{" "}
        <span className={`${sizes.unit} font-black whitespace-nowrap text-[#F9A8D4]`}>小時</span>
      </h2>
      {view.conversion !== null && (
        <p className={`${sizes.conversion} font-bold text-balance text-[#F8FAFC]`}><NoBreakUnits text={view.conversion} /></p>
      )}
      {grid && mode !== "post" && (
        <figure className={`m-0 flex flex-col gap-2 rounded-[24px] ${PANEL} p-3.5`}>
          <div role="img" aria-label={grid.ariaLabel} className="grid grid-cols-7 gap-1">
            {Array.from({ length: grid.cells }, (_, index) =>
              index === grid.cells - 1 && grid.lastFill < 1 ? (
                <span key={index} className={`relative block overflow-hidden ${sizes.radius} ${EMPTY}`} style={{ height: cellHeight }}>
                  <span className={`absolute inset-y-0 left-0 ${FILLED}`} style={{ width: `${Math.round(grid.lastFill * 1000) / 10}%` }} />
                </span>
              ) : (
                <span key={index} className={`block ${sizes.radius} ${FILLED}`} style={{ height: cellHeight }} />
              ),
            )}
          </div>
          <figcaption className="text-[12px] text-balance text-[#CBD5E1]">{grid.caption}</figcaption>
        </figure>
      )}
      <div className="grid grid-cols-2 gap-2.5">
        {view.boxes.map((box) => (
          <div key={box.label} className={`flex flex-col gap-1 rounded-[20px] ${PANEL} px-4 py-3.5`}>
            <span className={`${sizes.boxValue} leading-[1.1] font-black text-[#F8FAFC] tabular-nums`}>{box.value}</span>
            <span className={`${sizes.boxLabel} text-balance text-[#CBD5E1]`}>{box.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

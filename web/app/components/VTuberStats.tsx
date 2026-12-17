import type { CareerLength } from "@/lib/vtuber-stats";
import NumberText from "./NumberText";

/**
 * One of the three numbers of a VTuber's page: a panel with the number in Nunito 900 at 26 px in the strong colour (`--tl-muted`), its unit beside it at 13 px on the
 * same baseline, and a line of 12.5 px under it in the page's ink. A number that is still being counted is `null`: a block of the page's line as high as a number,
 * which a screen reader skips, and a word for it to say in its place, so that nothing says 0 before it knows, and nothing moves when the number comes. The unit
 * goes with the number, so it is not drawn without one, and a tile that has no number has none to give.
 */
function Tile({ value, unit = "", label }: { value: number | null; unit?: string; label: string }) {
  return (
    <div className="tl-panel min-w-0 px-3 py-[11px]">
      <div className="flex items-baseline gap-0.5 text-[var(--tl-muted)]">
        {value === null ? (
          <>
            <span aria-hidden="true" className="h-[26px] w-9 rounded-lg bg-[var(--tl-line)]" />
            <span className="sr-only">讀取中</span>
          </>
        ) : (
          <>
            <span className="tl-num-big text-[26px] leading-none">{value}</span>
            <span className="text-[13px]">{unit}</span>
          </>
        )}
      </div>
      <p className="mt-1 text-[12.5px] leading-tight text-[var(--tl-fg)]"><NumberText text={label} /></p>
    </div>
  );
}

/**
 * The three numbers under the name card (site redesign §9.2), side by side: the days of this month that the VTuber streamed on, the streams that they have to come,
 * and how long it is since their debut. A VTuber whose debut is not known has two, each of half the width. A number that is 0 is written 0. `activeDays` is `null`
 * while the days are being counted.
 *
 * The debut is read from the archive's index, which may come after the rest of the page, and until it has come it is not known whether there is one. `career` is then
 * "pending", and the third tile is there, in the place that a number being counted has, so that the row is not two tiles that become three. It is `null` once the
 * debut is known to be none.
 */
export default function VTuberStats({ month, activeDays, scheduled, career }: {
  /** This month, 1 to 12, as the first tile names it. */
  month: number;
  activeDays: number | null;
  scheduled: number;
  career: CareerLength | "pending" | null;
}) {
  return (
    <div className={`mt-1.5 grid gap-2 ${career === null ? "grid-cols-2" : "grid-cols-3"}`}>
      <Tile value={activeDays} unit="天" label={`${month} 月有開台`} />
      <Tile value={scheduled} unit="場" label="接下來" />
      {career === "pending" && <Tile value={null} label="出道到現在" />}
      {career !== null && career !== "pending" && <Tile value={career.value} unit={career.unit} label="出道到現在" />}
    </div>
  );
}

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NO_LOOKS, recapNameOf, recapNames, showNames, timelineLooks } from "@/lib/channel-looks";
import { readRecapBuildData, recapName } from "@/lib/recap/build-data";
import { DEFAULT_PALETTE } from "@/lib/recap/palette";
import type { RecapIndex } from "@/lib/recap/types";
import type { SnapshotChannel } from "@/lib/types";
import { MINA_ID, recapIndex } from "./fixtures/recap";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** What the build reads of a directory that holds `index` as the download step writes it. */
function buildDataOf(index: RecapIndex) {
  const dir = mkdtempSync(join(tmpdir(), "channel-looks-"));
  tempDirs.push(dir);
  writeFileSync(join(dir, "index.json"), JSON.stringify(index));
  return readRecapBuildData(dir);
}

/** A channel as the snapshot lists it: named by its id, with the handle @id, and nothing else filled in. */
const channel = (id: string, overrides: Partial<SnapshotChannel> = {}): SnapshotChannel => ({
  name: id, handle: `@${id}`, avatar: null, group: null, nationality: null, youtube_subs: null, twvtuber_id: null, ...overrides,
});

const list = (index: RecapIndex, periodId: string, id: string, displayName: string) => {
  index.periods.find((period) => period.id === periodId)!.channels.push({ id, displayName });
};

/**
 * The fixtures' index (2026, 2026-12, 2026-11 and 2026-10, each listing 汐月ミナ) with three channels more. c01 is named in the year, and
 * differently in November. c02 is listed with no name in the year and in December, and has one in November and another in October. c03 is
 * listed in two periods and never has a name.
 */
function namedIndex(): RecapIndex {
  const index = recapIndex();
  list(index, "2026", "c01", "測試用名字");
  list(index, "2026-11", "c01", "舊的名字");
  list(index, "2026", "c02", "");
  list(index, "2026-12", "c02", "");
  list(index, "2026-11", "c02", "十一月的名字");
  list(index, "2026-10", "c02", "十月的名字");
  list(index, "2026", "c03", "");
  list(index, "2026-10", "c03", "");
  return index;
}

describe("recapNames", () => {
  it("names each channel as the first period that lists it with a name does, as the recap pages do", () => {
    const index = namedIndex();
    const data = buildDataOf(index);
    const names = recapNames(index);
    expect(names[MINA_ID]).toBe("汐月ミナ");
    expect(names.c01).toBe("測試用名字");
    expect(names.c02).toBe("十一月的名字");
    for (const id of [MINA_ID, "c01", "c02"]) expect(names[id], id).toBe(recapName(data, id));
  });

  it("gives a plain object, which is all that a server page can send to a client component", () => {
    expect(Object.getPrototypeOf(recapNames(namedIndex()))).toBe(Object.prototype);
  });

  it("leaves out a channel whose recap gives it no name", () => {
    const names = recapNames(namedIndex());
    expect(Object.hasOwn(names, "c03")).toBe(false);
    expect(Object.keys(names).sort()).toEqual([MINA_ID, "c01", "c02"].sort());
    expect(recapNames({ ...recapIndex(), periods: [] })).toEqual({});
  });
});

describe("recapNameOf", () => {
  const names = { c01: "測試用名字" };

  it("gives the recap name the build lists, and nothing for a channel with none or a property that every object has", () => {
    expect(recapNameOf(names, "c01")).toBe("測試用名字");
    expect(recapNameOf({}, "c01")).toBeUndefined();
    for (const id of ["c02", "constructor", "toString", "hasOwnProperty", "__proto__"]) expect(recapNameOf(names, id), id).toBeUndefined();
  });
});

describe("showNames", () => {
  it("gives a channel its recap name, keeps its own as the title, and leaves the input alone", () => {
    const channels = { c01: channel("c01", { name: "Test Ch. c01" }), c02: channel("c02", { name: "Test Ch. c02" }) };
    const before = structuredClone(channels);

    const shown = showNames({ c01: channels.c01 }, { c01: "測試用名字" });
    expect(shown).toEqual({ c01: { ...channels.c01, name: "測試用名字", channelTitle: "Test Ch. c01" } });

    // A channel that is not in the names keeps its name, and says the same as its title.
    expect(showNames(channels, { c01: "測試用名字" })).toEqual({
      c01: { ...channels.c01, name: "測試用名字", channelTitle: "Test Ch. c01" },
      c02: { ...channels.c02, channelTitle: "Test Ch. c02" },
    });
    expect(showNames(channels, {}).c02).toEqual({ ...channels.c02, channelTitle: "Test Ch. c02" });

    // The channels it was given are not touched: a cached snapshot is shown again with every refresh.
    expect(channels).toEqual(before);
    expect(channels.c01).not.toHaveProperty("channelTitle");
    expect(shown.c01).not.toBe(channels.c01);
  });

  it("takes a name only from the names it is given, and not from what every object has", () => {
    const shown = showNames({ constructor: channel("constructor"), toString: channel("toString") }, {});
    expect(shown).toEqual({
      constructor: { ...channel("constructor"), channelTitle: "constructor" },
      toString: { ...channel("toString"), channelTitle: "toString" },
    });
  });
});

describe("timelineLooks", () => {
  it("hands a page the recap names and the listed palettes", () => {
    const looks = timelineLooks({
      index: recapIndex(),
      document: () => null,
      palette: () => DEFAULT_PALETTE,
      listedPalettes: () => ({ [MINA_ID]: DEFAULT_PALETTE }),
      timelineFont: () => null,
    });
    expect(looks.names[MINA_ID]).toBe("汐月ミナ");
    expect(looks.palettes).toEqual({ [MINA_ID]: DEFAULT_PALETTE });
  });

  it("hands a page the font the build made", () => {
    const FONT = "/fonts/timeline-huninn-0123456789.woff2";
    const data = { index: recapIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => FONT };
    expect(timelineLooks(data).font).toBe(FONT);
    // The build may have made none: the page then keeps the fonts of the system.
    expect(timelineLooks({ ...data, timelineFont: () => null }).font).toBeNull();
    // What the build reads of a directory is what the page is handed: the font of its manifest.
    const dir = mkdtempSync(join(tmpdir(), "channel-looks-"));
    tempDirs.push(dir);
    writeFileSync(join(dir, "timeline-font.json"), JSON.stringify({ version: 1, file: FONT, characters: 1, bytes: 1 }));
    expect(timelineLooks(readRecapBuildData(dir)).font).toBe(FONT);
  });

  it("has nothing to show for a page that is given no looks", () => {
    expect(NO_LOOKS).toEqual({ names: {}, palettes: {}, font: null });
  });
});

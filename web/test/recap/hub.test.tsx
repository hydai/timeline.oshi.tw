import { applyUrlsLikeNext } from "../next-navigation";
import { renderToString } from "react-dom/server";
import { useRouter } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RecapHub from "@/app/components/RecapHub";
import { NEUTRAL_PALETTE } from "@/app/components/look";
import { HOLOGRAPHIC_FRAME } from "@/app/components/recap/cards/holographic";
import RecapHubPage, { generateMetadata } from "@/app/recap/page";
import { channelProfiles } from "@/lib/channel-aliases";
import type { ChannelPalettes } from "@/lib/channel-looks";
import type { RecapBuildData } from "@/lib/recap/build-data";
import { findPeriod, RECAP_BASE_URL, recapIndexUrl } from "@/lib/recap/data";
import { DEFAULT_PALETTE, type Palette } from "@/lib/recap/palette";
import type { RecapIndex } from "@/lib/recap/types";
import { SNAPSHOT_URL } from "@/lib/snapshot";
import type { Snapshot, SnapshotChannel } from "@/lib/types";
import { MINA_ID, NAME_22, partialYearIndex, recapIndex } from "../fixtures/recap";
import { live, upcoming } from "../fixtures/timeline";
import { BANNED_WORDS } from "./copy-guard";
import { byWholeText } from "./text-queries";

// The /recap hub (UI §9.3): the page that finds a VTuber's recap by period. It reads the published index and the timeline's
// snapshot in the browser, so the exported page holds only its frame, the bare title and 「載入中…」. Fetch answers by URL, as
// test/recap/viewer.test.tsx does. The VTubers are channels of the site's registry, because the hub only lists one that has a slug
// there, under fictional names and handles. 汐月ミナ is in the index and not in the registry, so she is the one the hub has no page to link to.

// What the build read, which the page reads for its metadata and, as it renders, for the timeline's font. The real thing reads
// web/.recap-data, which is whatever the last build left there, so every test starts from the fixtures' build (beforeEach).
const build = vi.hoisted(() => ({ data: null as RecapBuildData | null }));
vi.mock("@/lib/recap/build-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/recap/build-data")>();
  return { ...actual, readRecapBuildData: () => build.data ?? actual.readRecapBuildData() };
});

// Every link into a recap is a plain <a> (plan decision 14): this stands in for the Link component, so that a test can see if one is used.
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: (props: Record<string, unknown>) => createElement("a", { "data-next-link": "", ...props }) };
});

const INDEX_URL = recapIndexUrl(RECAP_BASE_URL);
const NOT_READABLE = "回顧暫時讀不到，請稍後再試";
const NO_MATCH = "找不到符合的 VTuber";
const YEAR_DESCRIPTION = "找到你推，看看這一年播了幾個小時、最常幾點開台、最長連續開了幾天。";
const MONTH_DESCRIPTION = "找到你推，看看這個月播了幾個小時、最長連續開了幾天。";
const YEAR_PILL = "YouTube 全年 · Twitch 10/1 起";
const PARTIAL_YEAR_PILL = "算到 11/30 · YouTube 1/1 起 · Twitch 10/1 起";
const MONTH_PILL = "YouTube 和 Twitch 全月";

const taipei = (iso: string) => Date.parse(`${iso}+08:00`);

// These personas borrow the ids of registry channels, because the hub lists only a channel that the registry has a slug for: the slugs in
// the literals below are real, and every name, handle, group and number around them is made up.
const idOf = (slug: string): string => Object.entries(channelProfiles).find(([, profile]) => profile.slug === slug)![0];
const FOMIRA = idOf("hitomi");
const SEVARI = idOf("sakuromoonlit");
const PIA = idOf("rei");
const CERUNA = idOf("galaxy");
const ZELMARI = idOf("vaswawa");
const MERIN = idOf("otowaminach");
const HISORA = idOf("otodama_hibiku");
// A channel of the registry that the snapshot below does not list.
const NOVA = idOf("mslin00");

/** A palette that the build has for somebody, made up: the default pink's with a green base, so that a card in it is told from a card in the default. */
const MINT: Palette = { ...DEFAULT_PALETTE, base: "#2E8B6F" };

// How the recaps name them. The three of 辰光企劃 start with a Latin letter, so that they sort the same whatever the collation.
const WHO = {
  mina: { id: MINA_ID, displayName: "汐月ミナ" },
  fomira: { id: FOMIRA, displayName: "Fomira" },
  pia: { id: PIA, displayName: "Pia" },
  sevari: { id: SEVARI, displayName: "Sevari" },
  ceruna: { id: CERUNA, displayName: "鏡海 Ceruna" },
  zelmari: { id: ZELMARI, displayName: "桃里桃桃" },
  merin: { id: MERIN, displayName: "Merin" },
  hisora: { id: HISORA, displayName: NAME_22 },
};
type Who = keyof typeof WHO;

/** Who has a recap in each period: the year and December have a different company than November, and October only 汐月ミナ. */
const LISTS: Record<string, Who[]> = {
  "2026": ["mina", "fomira", "pia", "sevari", "ceruna", "zelmari", "merin", "hisora"],
  "2026-12": ["fomira", "pia", "merin"],
  "2026-11": ["mina", "fomira", "sevari", "ceruna"],
  "2026-10": ["mina"],
};
// The companies go by how many VTubers the snapshot has in them: 辰光企劃 has three, and 蒼穹工坊 and 麟閣 one each, which go by name (zh-TW). Those with no
// company come after them. A name is compared with localeCompare("zh-Hant"): one that starts with a Han character comes before one that starts with a letter.
const YEAR_GRID = ["Fomira", "Pia", "Sevari", "桃里桃桃", "鏡海 Ceruna", NAME_22, "Merin"];

/** The fixtures' index (or the one it is given) with the VTubers of `LISTS` in each of its periods. */
function hubIndex(index: RecapIndex = recapIndex()): RecapIndex {
  for (const period of index.periods) period.channels = (LISTS[period.id] ?? []).map((who) => ({ ...WHO[who] }));
  return index;
}

const channel = (name: string, group: string | null, handle: string | null, avatar: string | null): SnapshotChannel => ({
  name, handle, avatar, group, nationality: "TW", youtube_subs: null, twvtuber_id: null,
});

/** The timeline's snapshot, with the three groups listed in an order of their own that the hub does not read, and Sevari's avatar missing. */
function snapshot(): Snapshot {
  return {
    version: "1.0.0", generated_at: "2027-01-10T00:00:00Z", heavy_refreshed_at: "2027-01-10T00:00:00Z",
    channels: {
      [FOMIRA]: channel("碧Fomira Channel", "辰光企劃", "@fomira_vt", "https://yt3.ggpht.com/fomira-test=s800"),
      [PIA]: channel("翠Pia Channel", "辰光企劃", "@pia_official", "https://yt3.ggpht.com/pia-test=s800"),
      [SEVARI]: channel("紫Sevari Channel", "辰光企劃", "@sevarilumen", null),
      [CERUNA]: channel("鏡海 Ceruna", "麟閣", "@ceruna_vt", "https://yt3.ggpht.com/ceruna-test=s800"),
      [ZELMARI]: channel("桃里桃桃 Zelmari", "蒼穹工坊", "@zelmari", "https://yt3.ggpht.com/zelmari-test=s800"),
      [MERIN]: channel("霞島千景 / MerinKayo", null, null, "https://yt3.ggpht.com/merin-test=s800"),
      [HISORA]: channel("愛海ヒソラHisora Manaumi", null, null, null),
    },
    groups: ["辰光企劃", "麟閣", "蒼穹工坊"],
    live: [], upcoming: [], recent: [], milestones: [],
  };
}

type Answer = Response | Promise<Response>;
type Answers = Record<string, () => Answer>;

/** `fetch` answering by URL; whatever is not listed is a 404, as it is on the data host. */
function stubFetch(answers: Answers) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const answer = answers[String(input)];
    return answer ? answer() : new Response("not here", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const json = (body: unknown) => () => new Response(JSON.stringify(body));
const status = (code: number) => () => new Response("no", { status: code });
const requestsFor = (fetchMock: ReturnType<typeof stubFetch>, url: string) =>
  fetchMock.mock.calls.filter(([input]) => String(input) === url).length;

/** What the data host serves once the recaps and the timeline are there. */
const published = (overrides: Answers = {}): Answers => ({
  [INDEX_URL]: json(hubIndex()),
  [SNAPSHOT_URL]: json(snapshot()),
  ...overrides,
});

/** What the data host serves while Pia is on air and Sevari is announced for the afternoon, at the 12:00 of 1/10 that these tests set the clock at. */
function answersLive(): Answers {
  const onAir = snapshot();
  onAir.live = [live(PIA, "2027-01-10T11:00:00+08:00").stream];
  onAir.upcoming = [upcoming(SEVARI, "2027-01-10T16:30:00+08:00").stream];
  return published({ [SNAPSHOT_URL]: json(onAir) });
}

const openAt = (url: string) => window.history.replaceState(null, "", url);
const heading = () => screen.findByRole("heading", { level: 1 });
/** The names on the cards that an element holds, in order. */
const namesIn = (element: HTMLElement) => within(element).getAllByRole("link").map((link) => link.textContent);
/** The names on the cards of every list of the page, list after list. */
const gridNames = () => screen.getAllByRole("list").flatMap((list) => namesIn(list));
/** The card that is named so, wherever it is on the page. */
const gridLink = (name: string) => screen.getByRole("link", { name });
/** The headings of the shelves, which are the companies, in order. */
const shelves = () => screen.queryAllByRole("heading", { level: 2 }).map((title) => title.textContent);
/** The shelf that the heading of this name heads. */
const shelfOf = (name: string) => screen.getByRole("heading", { level: 2, name }).closest("section") as HTMLElement;
/** The classes of an element that have this in their name, such as its spans or its columns. */
const classesWith = (element: Element, part: string) => [...element.classList].filter((name) => name.includes(part));
const chip = (name: string, pressed?: boolean) => screen.getByRole("button", { name, pressed });

// The VTuber picker: the button that carries the choice in its name, the panel that it opens, and the field in it. The panel has a status of its own that counts what a search finds, so
// the page's is the one that is not in the dialog. The address is read as the parameters it holds, in the order they are written.
const trigger = () => screen.getByRole("button", { name: /^VTuber 篩選/ });
const dialog = () => screen.getByRole("dialog", { name: "選擇 VTuber 或團體" });
const searchBox = () => screen.getByRole("combobox", { name: "搜尋 VTuber" });
async function openPicker() {
  if (!screen.queryByRole("dialog", { name: "選擇 VTuber 或團體" })) await userEvent.click(trigger());
}
async function searchFor(text: string) {
  await openPicker();
  await userEvent.type(searchBox(), text);
}
const pageStatus = () => screen.getAllByRole("status").find((element) => !element.closest('[role="dialog"]'))!;
const params = () => [...new URLSearchParams(window.location.search)];
/** A company's chip in the panel's row 「所屬團體」, by its name: not a period's button, which has the same role. */
const companyChip = (name: string) => within(within(dialog()).getByRole("group", { name: "所屬團體" })).getByRole("button", { name });
/** The names of the options that an element holds, in order. */
const optionNames = (element: HTMLElement) => within(element).getAllByRole("option").map((option) => option.getAttribute("aria-label"));
/** The second line of a row, under the name: what the VTuber is doing, or how many there are. */
const lineOf = (row: HTMLElement) => row.querySelector<HTMLElement>("[class*='text-[12.5px]']")!;
/** What a ringed avatar of the picker says its ring is made in: the base of its VTuber, which the avatar's wrapper carries. */
const ringOf = (avatar: Element | null) => avatar!.parentElement!.style.getPropertyValue("--ring-line");
/** The group that an address names, as the page writes it. */
const groupParam = (name: string) => `group=${encodeURIComponent(name)}`;

/** The hub, once its recaps have loaded, with the palettes that the build has for the VTubers (none unless it is given some). */
async function openHub(answers: Answers = published(), palettes?: ChannelPalettes) {
  const fetchMock = stubFetch(answers);
  const view = render(<RecapHub palettes={palettes} />);
  await heading();
  return { ...view, fetchMock };
}

beforeEach(() => {
  localStorage.clear();
  build.data = { index: recapIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
  // The default period depends on the date (UI §9.3). It is 1/10, so the year's recap is the first thing the hub shows.
  vi.useFakeTimers({ toFake: ["Date"], now: taipei("2027-01-10T12:00:00") });
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy, its stubs or its clock to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  build.data = null;
  // No act() warning, no React error, no console noise from any of these tests.
  expect(errors).toEqual([]);
});

describe("the hub of a year", () => {
  it("opens on the year: its heading and description, its coverage, and the periods to pick from with the year picked", async () => {
    await openHub();
    expect(screen.getByRole("heading", { level: 1, name: "2026 直播回顧" })).toBeInTheDocument();
    expect(byWholeText(YEAR_DESCRIPTION)).toBeInTheDocument();
    expect(byWholeText(YEAR_PILL)).toBeInTheDocument();
    const chips = within(screen.getByRole("group", { name: "期間" })).getAllByRole("button");
    expect(chips.map((button) => button.textContent)).toEqual(["2026 年度", "12 月", "11 月", "10 月"]);
    expect(chips.map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
  });

  it("asks for the index and the snapshot, and for nothing else", async () => {
    const { fetchMock } = await openHub();
    expect(fetchMock.mock.calls.map(([input]) => String(input)).sort()).toEqual([INDEX_URL, SNAPSHOT_URL].sort());
  });

  it("is a page of the site in the house look, with the night behind it in dark", async () => {
    const { container } = await openHub();
    const root = container.firstElementChild as HTMLElement;
    expect(root).toHaveClass("tl-page", "tl-type");
    expect(root).toHaveAttribute("data-look", "house");
    // The roles of the page are the house's, so that what is painted in the base has a colour.
    expect(root.style.getPropertyValue("--recap-base")).toBe(NEUTRAL_PALETTE.base);
    // The picker and the periods do not stick to the top of the screen, so a card that a key brings into view is kept only 8 px clear of it.
    expect(root.style.getPropertyValue("--tl-bar-room")).toBe("8px");
    // The night stands fixed behind the page, and only the dark theme shows it.
    const night = root.querySelector(".recap-night")!;
    expect(night).toHaveClass("pointer-events-none", "fixed", "inset-0", "-z-10", "hidden", "dark:block");
    expect(night.querySelectorAll("[data-star]")).toHaveLength(9);
    // The page scrolls as a document does, and not inside the night.
    expect(container.querySelector(".overflow-y-auto")).toBeNull();
  });

  // The title is the page's heading, so the wordmark is a link and no more. Under 360 px the three would not fit one row as they are (HubBar has the measurements), so
  // there the wordmark, the pill's room and the gaps of the row are smaller. jsdom lays out nothing, so what is pinned is the classes.
  it("has the wordmark as a plain link home that is not the heading, 「統計方式」 as a pill, and the theme toggle", async () => {
    await openHub();
    const bar = screen.getByRole("banner");
    const wordmark = within(bar).getByRole("link", { name: "timeline.oshi.tw 首頁" });
    expect(wordmark).toHaveAttribute("href", "/");
    expect(wordmark.textContent).toBe("timeline.oshi.tw");
    expect(wordmark.closest("h1")).toBeNull();
    // 44 px high to tap, as every control of the bar is.
    expect(wordmark).toHaveClass("inline-flex", "h-11");
    expect(wordmark.parentElement).toHaveClass("text-[22px]", "max-[360px]:text-[20px]", "sm:text-[26px]");
    const about = within(bar).getByRole("link", { name: "統計方式" });
    expect(about).toHaveAttribute("href", "/recap/about");
    expect(about).toHaveClass("tl-pill-button", "px-4", "max-[360px]:px-3");
    expect(bar).toHaveClass("gap-2", "max-[360px]:gap-1.5");
    expect(within(bar).getByRole("button", { name: "切換深淺色模式" })).toBeInTheDocument();
  });

  it("preloads the timeline's font and declares it when the build gave it one", async () => {
    stubFetch(published());
    const FONT = "/fonts/timeline-huninn-0123456789.woff2";
    const fontPreloads = () => [...document.head.querySelectorAll('link[rel="preload"][as="font"]')];
    const faces = () => [...document.querySelectorAll("style")].filter((style) => style.textContent?.includes("Timeline Huninn"));

    // React keeps a preload link in the head after the render that made it, so the hub that has no font is the first, and no test before this one gives it one.
    const withoutFont = render(<RecapHub />);
    await heading();
    expect(fontPreloads()).toEqual([]);
    expect(faces()).toEqual([]);
    withoutFont.unmount();

    render(<RecapHub font={FONT} />);
    // Both are there before the recaps are: they are asked for outside what waits for the address, so the exported page has them.
    const [preload, ...others] = fontPreloads();
    expect(others).toEqual([]);
    expect(preload).toHaveAttribute("href", FONT);
    expect(preload).toHaveAttribute("type", "font/woff2");
    expect(preload).toHaveAttribute("crossorigin", "");
    const [face, ...otherFaces] = faces();
    expect(otherFaces).toEqual([]);
    expect(face!.textContent).toContain('font-family:"Timeline Huninn"');
    expect(face!.textContent).toContain(FONT);
    expect(face!.textContent).toContain("font-display:fallback");
    await heading();
  });

  // As the cover of a recap writes it: the period on a line of its own over 「直播回顧」, and the two lines one heading, named as one sentence.
  it("titles the page with the period over 「直播回顧」, named as one heading", async () => {
    await openHub();
    const title = screen.getByRole("heading", { level: 1, name: "2026 直播回顧" });
    expect(title).toHaveClass("text-balance");
    const [period, words] = [...title.children];
    expect(period).toHaveClass("h-[22px]", "whitespace-nowrap", "text-[var(--tl-pink)]");
    expect([...period!.querySelectorAll(".tl-num-big")].map((number) => number.textContent)).toEqual(["2026"]);
    expect(words!.textContent).toBe("直播回顧");
    expect(title.querySelector("[data-sparkle]")).not.toBeNull();
    // The title says 「直播回顧」, so no line over it says it again.
    expect(screen.queryByText("直播回顧", { selector: "p" })).toBeNull();
  });

  it("says what the period covers under the title", async () => {
    vi.setSystemTime(Date.parse("2026-12-14T04:00:00Z"));
    await openHub(published({ [INDEX_URL]: json(hubIndex(partialYearIndex())) }));
    expect(byWholeText(YEAR_DESCRIPTION)).toHaveClass("text-[15px]", "text-[var(--tl-muted)]", "text-balance", "break-keep");
    const pill = byWholeText(PARTIAL_YEAR_PILL).closest("p")!;
    expect(pill).toHaveClass("rounded-full", "border-[1.5px]", "bg-[var(--tl-card)]", "text-[13px]", "text-[var(--tl-muted)]");
    // Its numbers are Nunito's, as the timeline sets a number.
    expect([...pill.querySelectorAll(".tl-num")].map((number) => number.textContent)).toEqual(["11/30", "1/1", "10/1"]);
  });

  // The picker and the periods are one panel, as the home page's filter bar has its picker and its types in one (`.tl-panel.tl-bar`). It does not stick to the top of the screen as that
  // one does: the periods only grow in number, a new month every month, so a bar that stuck would grow taller down the screen and sit over the cards for good.
  it("puts the picker and the periods in one panel that does not stick", async () => {
    // A search is set, so that the picker has its clear button as well.
    openAt("/recap?q=sev");
    await openHub();
    const panel = trigger().closest(".tl-panel") as HTMLElement;
    expect(panel).toHaveClass("tl-bar", "mt-[22px]", "p-1.5");
    expect(panel).not.toHaveClass("sticky");
    const periods = within(panel).getByRole("group", { name: "期間" });
    // The page gives a focused control 8 px of room when a key scrolls it into view, and leaves out what is in a `.tl-bar`, since the home page's bar sticks and is always in view. This
    // panel does not stick, so the picker's button and its clear button have the room themselves, as each period does: without it Shift+Tab stopped with one of them 0.4 px from the top
    // of the screen (measured).
    const controls = [trigger(), screen.getByRole("button", { name: "清除 VTuber 與團體篩選" }), ...within(periods).getAllByRole("button")];
    expect(controls).toHaveLength(2 + 4);
    for (const control of controls) expect(control).toHaveClass("scroll-my-2");
  });

  // On a phone the picker has a row of its own and the periods share the row under it. From 768 px the picker takes what the periods leave, and the periods sit beside it while they fit. The
  // row has no `md:flex-nowrap`, which the home page's has: with the periods of 2027 there are too many to fit beside the picker, and they have to drop under it (the test of fifteen
  // periods, under 「choosing a period」). jsdom lays out nothing, so what is pinned is the classes.
  it("puts the picker beside the periods on a wide screen, and the periods under it when they do not fit", async () => {
    await openHub();
    const periods = screen.getByRole("group", { name: "期間" });
    const row = periods.parentElement as HTMLElement;
    expect(row).toHaveClass("flex", "flex-wrap", "items-center", "gap-1.5");
    expect(row).not.toHaveClass("md:flex-nowrap");
    // The panel's one child, with the picker first in the document, so that Tab goes from its button to the periods.
    expect(row.parentElement).toHaveClass("tl-panel");
    expect(row.parentElement!.children).toHaveLength(1);
    const root = row.children[0] as HTMLElement;
    expect(root).toContainElement(trigger());
    expect(root).toBe(trigger().closest(".relative"));
    // The room that the field had, in place of the home page's: the picker keeps its own `relative min-w-0` and is given these and no others.
    expect(root.className).toBe("relative min-w-0 w-full md:w-auto md:flex-[1_1_260px]");
    expect(row.children[1]).toBe(periods);
    expect(row.children).toHaveLength(2);
  });

  it("lists who has a recap of the year, company by company, the most VTubers first, then those with no company, and by name inside a company", async () => {
    await openHub();
    expect(gridNames()).toEqual(YEAR_GRID);
  });

  // Each company is a shelf of its own under its name, which is an `h2`, so that a screen reader can go from one company to the next by the headings.
  it("lists each company under its name, the most VTubers first, then 個人勢", async () => {
    await openHub();
    expect(shelves()).toEqual(["辰光企劃", "蒼穹工坊", "麟閣", "個人勢"]);
    expect(gridNames()).toEqual(YEAR_GRID);
    expect(namesIn(shelfOf("辰光企劃"))).toEqual(["Fomira", "Pia", "Sevari"]);
    expect(namesIn(shelfOf("個人勢"))).toEqual([NAME_22, "Merin"]);
  });

  // A shelf is as many of the page's columns wide as it has VTubers, up to a row: three on a phone, five from 640 px. The shelves go on the page's grid in their
  // order, and one that does not fit what is left of a row starts the next row, leaving the rest of it empty. No shelf is moved up to fill a gap, so the order that is
  // seen is the order that a key and a screen reader go through. Each shelf takes two rows of the page's grid, its heading's and its cards', as a subgrid, so that the
  // headings of a row sit on one line at its foot and the cards under them start on one line, however many lines a company's name takes. The page's rows are 14 px
  // apart, which is the room between a heading and its cards, and a heading has 16 px over it: 30 px between a row of cards and the next heading, and between the panel
  // and the first heading. jsdom lays out nothing, so what is pinned is the classes.
  it("packs a small company beside the next one where it fits", async () => {
    const { container } = await openHub();
    const sections = [...container.querySelectorAll("section")];
    expect(sections).toHaveLength(4);
    const page = sections[0]!.parentElement!;
    expect(page).toHaveClass("grid", "grid-cols-3", "gap-x-3.5", "gap-y-3.5", "pt-3.5", "pb-12", "sm:grid-cols-5");
    expect([...page.children]).toEqual(sections);
    for (const section of sections) expect(section).toHaveClass("row-span-2", "grid", "grid-rows-subgrid");
    expect(sections.map((section) => classesWith(section, "col-span"))).toEqual([["col-span-3"], ["col-span-1"], ["col-span-1"], ["col-span-2"]]);
    // The cards of a shelf are a grid of as many columns as the shelf spans, 14 px apart as the page's are, so that they stand on the page's columns.
    const lists = sections.map((section) => within(section).getByRole("list"));
    expect(lists.map((list) => classesWith(list, "grid-cols"))).toEqual([["grid-cols-3"], ["grid-cols-1"], ["grid-cols-1"], ["grid-cols-2"]]);
    for (const list of lists) expect(list).toHaveClass("row-start-2", "grid", "gap-x-3.5", "gap-y-5");
    for (const section of sections) expect(within(section).getByRole("heading", { level: 2 })).toHaveClass("self-end", "mt-4");
  });

  // A shelf of more VTubers than a phone's row of three takes the whole row there, and its cards wrap inside it. From 640 px a row is five, and a shelf of four or
  // more takes as many columns as it has VTubers, up to the five.
  it("takes up to a row of five from 640 px", async () => {
    /** The shelf of 辰光企劃 when the snapshot has these VTubers in it as well. */
    const shelfWith = async (...joining: string[]) => {
      const moved = snapshot();
      for (const id of joining) moved.channels[id]!.group = "辰光企劃";
      const view = await openHub(published({ [SNAPSHOT_URL]: json(moved) }));
      return { view, shelf: shelfOf("辰光企劃") };
    };

    const four = await shelfWith(MERIN);
    expect(namesIn(four.shelf)).toHaveLength(4);
    expect(classesWith(four.shelf, "col-span")).toEqual(["col-span-3", "sm:col-span-4"]);
    expect(classesWith(within(four.shelf).getByRole("list"), "grid-cols")).toEqual(["grid-cols-3", "sm:grid-cols-4"]);

    four.view.unmount();
    localStorage.clear();
    const six = await shelfWith(MERIN, HISORA, CERUNA);
    expect(namesIn(six.shelf)).toHaveLength(6);
    expect(classesWith(six.shelf, "col-span")).toEqual(["col-span-3", "sm:col-span-5"]);
    expect(classesWith(within(six.shelf).getByRole("list"), "grid-cols")).toEqual(["grid-cols-3", "sm:grid-cols-5"]);
  });

  // The company's name is the rail's sticker, which may take a second line here (`.tl-sticker-wrap`, in globals.css). On a shelf of one column a Chinese name breaks
  // between any two of its characters, so that it is balanced, a Latin one between its words, and a word that has no room even so breaks anywhere rather than run into
  // the next shelf. The sticker and a line after it are a row, and the line runs on to the end of the shelf. The line is decoration, and it gives all its room up to the
  // name when the name needs it: with 12 px of its own (`min-w-3`) it left the sticker 40.67 px for its words at 320 px, where a Latin name broke inside a word.
  it("draws the company as a sticker that may take two lines, and a rule to the end of its shelf", async () => {
    await openHub();
    const titles = screen.getAllByRole("heading", { level: 2 });
    expect(titles).toHaveLength(4);
    for (const title of titles) {
      expect(title).toHaveClass("flex", "items-center", "gap-2.5");
      const [sticker, rule, ...others] = [...title.children];
      expect(others).toEqual([]);
      expect(sticker).toHaveClass("tl-sticker", "tl-sticker-wrap", "min-w-0", "text-balance", "wrap-anywhere");
      expect(rule).toHaveAttribute("aria-hidden", "true");
      expect(rule).toHaveClass("h-[1.5px]", "min-w-0", "flex-1", "bg-[var(--tl-line)]");
      expect(rule).not.toHaveClass("min-w-3");
      expect(rule).toBeEmptyDOMElement();
    }
  });

  // Under 350 px a shelf of one VTuber is a single narrow column. The 10 px gap before the line stays when the line has shrunk to nothing, which left a name of two Latin words too
  // little room for its first, so that it broke inside the word. There the heading has no gap and no line, and the sticker has their room, so that the name wraps at its space. A
  // shelf of two or more keeps both. jsdom lays out nothing, so what is pinned is the classes.
  it("drops the gap and the line of the heading of a shelf of one VTuber under 350 px, and of no other shelf", async () => {
    await openHub();
    for (const name of ["蒼穹工坊", "麟閣"]) {
      expect(namesIn(shelfOf(name))).toHaveLength(1);
      const title = within(shelfOf(name)).getByRole("heading", { level: 2 });
      expect(title).toHaveClass("max-[350px]:gap-0");
      expect(title.lastElementChild).toHaveClass("max-[350px]:hidden");
    }
    for (const [name, count] of [["個人勢", 2], ["辰光企劃", 3]] as const) {
      expect(namesIn(shelfOf(name))).toHaveLength(count);
      const title = within(shelfOf(name)).getByRole("heading", { level: 2 });
      expect(title).not.toHaveClass("max-[350px]:gap-0");
      expect(title.lastElementChild).not.toHaveClass("max-[350px]:hidden");
    }
  });

  // A card is a recap's cover made small, in the VTuber's own colours: the frame of the cover's gradient round the picture and the name, and a plate of their base
  // behind it, 5 px to the right and down. The link's box takes the plate in, so that the page's ring round a focused card goes round all of it, and the link has the card's
  // corners: the ring is an outline, which follows the border radius, so it is round as the card is and not square. A cell of a shelf is a row of flex that the link fills, the
  // frame fills the link, and the name takes what the picture leaves of the frame, so the cards of a row are as tall as the tallest of them. The link is no wider than its cell
  // (`min-w-0`): a flex item is as wide as the widest run in it, and at 320 px the part of NAME_22 that is held to its 「 /」, 75.84 px, made a card 10 px wider than
  // its column, which took the room between two cards from 14 px down to 4.
  it("draws each one as a small cover card in their own colours", async () => {
    await openHub(published(), { [FOMIRA]: MINT });
    const card = gridLink("Fomira");
    expect(card.style.getPropertyValue("--recap-base")).toBe("#2E8B6F");
    expect(card).toHaveClass("group", "relative", "flex", "min-w-0", "flex-1", "flex-col", "rounded-[14px]", "pr-[5px]", "pb-[5px]");
    expect(card.parentElement).toHaveClass("flex");
    // The plate comes first, so that the frame is drawn over it.
    const [plate, frame, ...others] = [...card.children];
    expect(others).toEqual([]);
    expect(plate).toHaveAttribute("aria-hidden", "true");
    expect(plate).toHaveClass("absolute", "inset-[5px_0_0_5px]", "rounded-[14px]", "bg-recap-base");
    expect(frame).toHaveClass("flex", "flex-1", "flex-col", "rounded-[14px]", "p-[5px]", HOLOGRAPHIC_FRAME);
    expect(frame!.querySelector("[data-testid='palette-avatar']")).toHaveClass("aspect-[214/252]", "rounded-[9px]");
  });

  it("draws each one's picture, the snapshot's where it has one and the registry's where it has none", async () => {
    await openHub();
    const picture = (name: string) => gridLink(name).querySelector("img")!;
    expect(picture("Fomira")).toHaveAttribute("src", "https://yt3.ggpht.com/fomira-test=s800");
    expect(picture("Sevari")).toHaveAttribute("src", channelProfiles[SEVARI]!.avatar!);
    // The shelves run far down the page, so a picture is asked for when it comes near the screen.
    expect(picture("Fomira")).toHaveAttribute("loading", "lazy");
  });

  // YouTube's pictures fail often enough that a card needs something in the place of one: the initial of the name, in the VTuber's colours (PaletteAvatar).
  it("shows the initial when the picture does not load", async () => {
    await openHub();
    const avatar = gridLink("Fomira").querySelector("[data-testid='palette-avatar']")!;
    fireEvent.error(avatar.querySelector("img")!);
    expect(avatar.querySelector("img")).toBeNull();
    expect(avatar.textContent).toBe("F");
  });

  // A VTuber who is published after the build has no palette from it, and their card is in the recap's default pink, which is what their own recap shows them in
  // without one. It is not the site's grey, the timeline's colour for a VTuber who has none: a card in it would be the page's and not a recap's.
  it("gives a VTuber the build has no palette for the recap's default pink", async () => {
    await openHub(published(), { [FOMIRA]: MINT });
    expect(gridLink("Pia").style.getPropertyValue("--recap-base")).toBe(DEFAULT_PALETTE.base);
  });

  // A VTuber whom a snapshot that was read does not list, such as one who has left the timeline and whose recap stays, has no company that the hub can name, and is
  // not 個人勢 either, which would say that they have none. They are headed 「其他」, after everybody else. It names no company, so a search for it finds nobody.
  it("heads those the snapshot does not list 「其他」, last", async () => {
    const index = hubIndex();
    findPeriod(index, "2026")!.channels.push({ id: NOVA, displayName: "Nova" });
    await openHub(published({ [INDEX_URL]: json(index) }));
    expect(shelves()).toEqual(["辰光企劃", "蒼穹工坊", "麟閣", "個人勢", "其他"]);
    expect(namesIn(shelfOf("其他"))).toEqual(["Nova"]);
    await searchFor("其他");
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
  });

  it("does not list somebody who has a recap but no slug on this site, and has no link for her", async () => {
    await openHub();
    expect(screen.queryByText("汐月ミナ")).toBeNull();
    expect(gridNames()).toHaveLength(YEAR_GRID.length);
  });

  it("links each one to the page of the year, under the main slug", async () => {
    await openHub();
    expect(gridLink("Fomira")).toHaveAttribute("href", "/recap/2026/hitomi");
    expect(gridLink("Sevari")).toHaveAttribute("href", "/recap/2026/sakuromoonlit");
    expect(gridLink(NAME_22)).toHaveAttribute("href", "/recap/2026/otodama_hibiku");
  });

  it("has links that are plain anchors, so that each is a page load (plan decision 14)", async () => {
    const { container } = await openHub();
    expect(container.querySelectorAll("a[href]").length).toBeGreaterThan(YEAR_GRID.length);
    expect(container.querySelector("[data-next-link]")).toBeNull();
  });

  it("uses no word the cards may not, and addresses the reader only as 「你推」", async () => {
    const { container } = await openHub();
    const text = container.textContent ?? "";
    expect(text).toContain("你推");
    for (const word of BANNED_WORDS.filter((banned) => banned !== "你")) expect(text).not.toContain(word);
    expect(text.replaceAll("你推", "")).not.toContain("你");
  });
});

describe("choosing a period", () => {
  it("moves to a month: the address says so, the links lead to the month, and the heading and description are the month's", async () => {
    const user = userEvent.setup();
    await openHub();
    const replace = vi.spyOn(useRouter(), "replace");
    await user.click(chip("11 月"));
    expect(replace).toHaveBeenCalledTimes(1);
    // The address changes, and the page stays where the reader has scrolled it.
    expect(replace).toHaveBeenCalledWith("/recap?period=2026-11", { scroll: false });
    expect(window.location.search).toBe("?period=2026-11");
    expect(screen.getByRole("heading", { level: 1, name: "2026 年 11 月直播回顧" })).toBeInTheDocument();
    expect(byWholeText(MONTH_DESCRIPTION)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(YEAR_DESCRIPTION);
    expect(chip("11 月", true)).toBeInTheDocument();
    expect(chip("2026 年度", false)).toBeInTheDocument();
    expect(gridLink("Fomira")).toHaveAttribute("href", "/recap/2026/hitomi?month=11");
    expect(gridLink("鏡海 Ceruna")).toHaveAttribute("href", "/recap/2026/galaxy?month=11");
  });

  it("lists in a month only those who have a recap of it", async () => {
    const user = userEvent.setup();
    await openHub();
    await user.click(chip("11 月"));
    expect(gridNames()).toEqual(["Fomira", "Sevari", "鏡海 Ceruna"]);
    await user.click(chip("12 月"));
    expect(gridNames()).toEqual(["Fomira", "Pia", "Merin"]);
    expect(screen.getByRole("heading", { level: 1, name: "2026 年 12 月直播回顧" })).toBeInTheDocument();
  });

  it("states the coverage of a year in its own words, and of a month as the whole month on both platforms", async () => {
    const user = userEvent.setup();
    await openHub();
    expect(byWholeText(YEAR_PILL)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(MONTH_PILL);
    await user.click(chip("11 月"));
    expect(byWholeText(MONTH_PILL)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(YEAR_PILL);
    await user.click(chip("2026 年度"));
    expect(byWholeText(YEAR_PILL)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(MONTH_PILL);
  });

  // The 2026 year is published on 12/14, counted to 11/30. A year that is not whole has no 「全年」 to say, so its pill says where its numbers stop and
  // that YouTube is counted from 1/1. The month that ends on the same day, November, is a whole month and keeps its own pill.
  it("says where a partial year's numbers stop on its pill", async () => {
    const user = userEvent.setup();
    vi.setSystemTime(Date.parse("2026-12-14T04:00:00Z"));
    const early = await openHub(published({ [INDEX_URL]: json(hubIndex(partialYearIndex())) }));
    expect(screen.getByRole("heading", { level: 1, name: "2026 直播回顧" })).toBeInTheDocument();
    expect(byWholeText(PARTIAL_YEAR_PILL)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(YEAR_PILL);
    const chips = within(screen.getByRole("group", { name: "期間" })).getAllByRole("button");
    expect(chips.map((button) => button.textContent)).toEqual(["2026 年度", "11 月", "10 月"]);
    expect(chips.map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);

    await user.click(chip("11 月"));
    expect(byWholeText(MONTH_PILL)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("算到");
    await user.click(chip("2026 年度"));
    expect(byWholeText(PARTIAL_YEAR_PILL)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(MONTH_PILL);

    // A whole year is as it was: 「全年」, and nothing about where it stops.
    early.unmount();
    localStorage.clear();
    await openHub();
    expect(byWholeText(YEAR_PILL)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(PARTIAL_YEAR_PILL);
    expect(document.body.textContent).not.toContain("算到");
  });

  it("says only where a partial year's numbers stop when its wording for the platforms is not decided yet", async () => {
    const index = hubIndex(partialYearIndex());
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-05-31" });
    vi.setSystemTime(Date.parse("2027-06-10T04:00:00Z"));
    await openHub(published({ [INDEX_URL]: json(index) }));
    expect(screen.getByRole("heading", { level: 1, name: "2027 直播回顧" })).toBeInTheDocument();
    expect(byWholeText("算到 5/31")).toBeInTheDocument();
    expect(screen.queryByText(/YouTube/)).toBeNull();
  });

  it("says 「全月」, never 「全年」, for every month", async () => {
    const user = userEvent.setup();
    await openHub();
    for (const month of ["12 月", "11 月", "10 月"]) {
      await user.click(chip(month));
      expect(byWholeText(MONTH_PILL)).toBeInTheDocument();
      expect(screen.queryByText(/全年/)).toBeNull();
    }
  });

  it("goes back to the year", async () => {
    const user = userEvent.setup();
    await openHub();
    await user.click(chip("10 月"));
    await user.click(chip("2026 年度"));
    expect(window.location.search).toBe("?period=2026");
    expect(screen.getByRole("heading", { level: 1, name: "2026 直播回顧" })).toBeInTheDocument();
    expect(gridLink("Fomira")).toHaveAttribute("href", "/recap/2026/hitomi");
  });

  it("opens on the period the address names", async () => {
    openAt("/recap?period=2026-12");
    await openHub();
    expect(screen.getByRole("heading", { level: 1, name: "2026 年 12 月直播回顧" })).toBeInTheDocument();
    expect(chip("12 月", true)).toBeInTheDocument();
    expect(gridNames()).toEqual(["Fomira", "Pia", "Merin"]);
  });

  it.each(["2030-01", "2026-09", "2026-13", "nobody", ""])("opens on the default period when the address names one that is not published: %j", async (unknown) => {
    openAt(`/recap?period=${unknown}`);
    await openHub();
    expect(screen.getByRole("heading", { level: 1, name: "2026 直播回顧" })).toBeInTheDocument();
    expect(chip("2026 年度", true)).toBeInTheDocument();
  });

  it("opens on the latest month once February is over", async () => {
    vi.setSystemTime(taipei("2027-03-02T12:00:00"));
    await openHub();
    expect(screen.getByRole("heading", { level: 1, name: "2026 年 12 月直播回顧" })).toBeInTheDocument();
    expect(byWholeText(MONTH_DESCRIPTION)).toBeInTheDocument();
    expect(chip("12 月", true)).toBeInTheDocument();
  });

  it("names the year of the months once a month of the next year is published", async () => {
    const index = hubIndex();
    index.periods.unshift({ ...index.periods[1]!, id: "2027-01", from: "2027-01-01", to: "2027-01-31" });
    vi.setSystemTime(taipei("2027-03-02T12:00:00"));
    await openHub(published({ [INDEX_URL]: json(index) }));
    const chips = within(screen.getByRole("group", { name: "期間" })).getAllByRole("button").map((button) => button.textContent);
    expect(chips).toEqual(["2027 年 1 月", "2026 年度", "2026 年 12 月", "2026 年 11 月", "2026 年 10 月"]);
    expect(screen.getByRole("heading", { level: 1, name: "2027 年 1 月直播回顧" })).toBeInTheDocument();
  });

  it("opens on the latest month while there is no year's recap, with the coverage of a month", async () => {
    const index = hubIndex();
    index.periods = index.periods.filter((period) => period.kind === "month");
    await openHub(published({ [INDEX_URL]: json(index) }));
    expect(screen.getByRole("heading", { level: 1, name: "2026 年 12 月直播回顧" })).toBeInTheDocument();
    expect(byWholeText(MONTH_PILL)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(YEAR_PILL);
  });

  it("states no coverage for a year whose wording is not decided yet", async () => {
    const index = hubIndex();
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-12-31" });
    vi.setSystemTime(taipei("2028-01-10T12:00:00"));
    await openHub(published({ [INDEX_URL]: json(index) }));
    expect(screen.getByRole("heading", { level: 1, name: "2027 直播回顧" })).toBeInTheDocument();
    expect(byWholeText(YEAR_DESCRIPTION)).toBeInTheDocument();
    expect(screen.queryByText(/YouTube/)).toBeNull();
  });

  // The periods are the timeline's types in the house look: buttons in a well, each 38 px high and made 44 px to tap by its `::after`, which reaches 3 px above and below it, so that the 6 px
  // between two rows of a wrapping well is what the reach of the buttons leaves, and the two rows' 44 px touch and do not overlap. On a phone the buttons share their row and the well spans the
  // panel; from 768 px each button is as wide as its label, with 18 px on each side, and the well is as wide as its buttons.
  it("has the periods as buttons in a well, 44 px to tap, the picked one filled", async () => {
    await openHub();
    const group = screen.getByRole("group", { name: "期間" });
    expect(group).toHaveClass(
      "flex", "flex-wrap", "gap-x-0.5", "gap-y-1.5", "rounded-[16px]", "bg-[var(--tl-well)]", "p-[3px]", "w-full", "md:w-auto", "md:flex-[0_1_auto]",
    );
    const buttons = within(group).getAllByRole("button");
    for (const button of buttons) {
      expect(button).toHaveAttribute("type", "button");
      expect(button).toHaveClass(
        "relative", "h-[38px]", "flex-1", "px-1", "text-[14px]", "whitespace-nowrap",
        "after:absolute", "after:inset-x-0", "after:-inset-y-[3px]", "md:flex-none", "md:px-[18px]",
      );
      // A button has no minimum width. On a phone a row takes as many buttons as fit by their labels, which then share the row; a minimum width would stand in for the label's in
      // packing the rows, and with `min-w-11` a well of five buttons that wrapped put all five in one row, over each other (measured). The label of a period that names its year,
      // 「2026 年 12 月」, is 90.8 px wide, so three of them fit a row from 360 px and two or three at 320.
      expect(button.className).not.toMatch(/min-w-/);
    }
    // The picked one is filled with the page's solid colour, and the others are the page's text on the well.
    const [picked, ...others] = buttons;
    expect(picked).toHaveAttribute("aria-pressed", "true");
    expect(picked).toHaveClass("bg-[var(--tl-solid-bg)]", "text-[var(--tl-solid-fg)]");
    for (const other of others) {
      expect(other).toHaveAttribute("aria-pressed", "false");
      expect(other).toHaveClass("text-[var(--tl-fg)]");
      expect(other).not.toHaveClass("bg-[var(--tl-solid-bg)]");
    }
    // Their numbers are Nunito's, as the timeline sets a number.
    expect([...chip("2026 年度").querySelectorAll(".tl-num")].map((number) => number.textContent)).toEqual(["2026"]);
    expect([...chip("12 月").querySelectorAll(".tl-num")].map((number) => number.textContent)).toEqual(["12"]);
  });

  // From February 2027 the months name their year, and one more period comes every month: at the end of 2027 there are fifteen. The well lists them newest first and wraps them, and on a
  // wide screen they are too many to sit beside the search, so they go under it.
  it("lists every period, newest first, in a well that wraps", async () => {
    const index = hubIndex();
    // The index is latest first, so the months of 2027 are put in front of the year, from November back to January, as copies of a month of 2026.
    const december = index.periods[1]!;
    for (let month = 1; month <= 11; month += 1) {
      const id = `2027-${String(month).padStart(2, "0")}`;
      const last = new Date(Date.UTC(2027, month, 0)).toISOString().slice(0, 10);
      index.periods.unshift({ ...december, id, from: `${id}-01`, to: last });
    }
    vi.setSystemTime(taipei("2027-12-10T12:00:00"));
    await openHub(published({ [INDEX_URL]: json(index) }));
    const group = screen.getByRole("group", { name: "期間" });
    const buttons = within(group).getAllByRole("button");
    expect(buttons).toHaveLength(15);
    expect(buttons.map((button) => button.textContent)).toEqual([
      "2027 年 11 月", "2027 年 10 月", "2027 年 9 月", "2027 年 8 月", "2027 年 7 月", "2027 年 6 月", "2027 年 5 月", "2027 年 4 月", "2027 年 3 月", "2027 年 2 月", "2027 年 1 月",
      "2026 年度", "2026 年 12 月", "2026 年 11 月", "2026 年 10 月",
    ]);
    // The latest month is the one the hub is on, and it is the first.
    expect(buttons.map((button) => button.getAttribute("aria-pressed"))).toEqual(["true", ...Array<string>(14).fill("false")]);
    expect(screen.getByRole("heading", { level: 1, name: "2027 年 11 月直播回顧" })).toBeInTheDocument();
    // The well wraps, with 6 px between its rows, and the panel's row lets it drop under the picker.
    expect(group).toHaveClass("flex-wrap", "gap-y-1.5");
    expect(group.parentElement).toHaveClass("flex-wrap");
  });
});

// The hub finds a VTuber with the home page's picker, in the room of the field that it replaced: its button says what is picked, and its panel lists who has a recap of the period.
describe("the picker", () => {
  it("has the home page's button, with how many VTubers the period has", async () => {
    const user = userEvent.setup();
    await openHub();
    expect(trigger()).toHaveTextContent("所有 VTuber");
    const count = () => trigger().querySelector(".tl-num");
    expect(count()).toHaveTextContent(/^7位$/);
    // The number is of the period's VTubers, and not of the year's.
    await user.click(chip("12 月"));
    expect(count()).toHaveTextContent(/^3位$/);
    // Nothing is picked, so there is nothing to clear, and the panel is shut.
    expect(screen.queryByRole("button", { name: "清除 VTuber 與團體篩選" })).toBeNull();
    expect(trigger()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists in its panel who has a recap of the period, company by company, by their names in the recap", async () => {
    await openHub();
    await openPicker();
    // The row of chips, and then a section for each company, in the order of the shelves.
    const labels = within(dialog()).getAllByRole("group").map((group) => group.getAttribute("aria-label"));
    expect(labels).toEqual(["所屬團體", "辰光企劃", "蒼穹工坊", "麟閣", "個人勢"]);
    expect(labels.slice(1)).toEqual(shelves());
    const members = (company: string) => optionNames(within(dialog()).getByRole("group", { name: company }));
    expect(members("辰光企劃")).toEqual(["Fomira", "Pia", "Sevari"]);
    expect(members("蒼穹工坊")).toEqual(["桃里桃桃"]);
    expect(members("麟閣")).toEqual(["鏡海 Ceruna"]);
    expect(members("個人勢")).toEqual([NAME_22, "Merin"]);
    // 汐月ミナ has a recap and no page on this site, so she is on no shelf and in no list.
    expect(within(dialog()).queryByRole("option", { name: "汐月ミナ" })).toBeNull();
    // How many each company has in the period, and how many there are in all.
    const chips = within(within(dialog()).getByRole("group", { name: "所屬團體" })).getAllByRole("button");
    expect(chips.map((button) => [button.getAttribute("aria-label"), button.querySelector(".picker-chip-count")?.textContent])).toEqual([
      ["全部團體", "7位"], ["辰光企劃", "3位"], ["蒼穹工坊", "1位"], ["麟閣", "1位"], ["個人勢", "2位"],
    ]);
  });

  // The hub reads the snapshot that it already loads (`buildTimeline`, as the home page does) and tells who is on air and who is next by the same rules. The statuses are of the moment the page
  // was read, and the faces are the VTubers' ids as the snapshot gives them: the rows that are drawn live are the right ones only if a hub channel's id is the one that the snapshot's streams carry.
  it("draws who is live from the snapshot as it was read, on the button and in the panel", async () => {
    await openHub(answersLive());
    expect(trigger().querySelectorAll(".tl-face")).toHaveLength(1);
    expect(trigger().querySelector(".tl-face img")).toHaveAttribute("src", "https://yt3.ggpht.com/pia-test=s800");
    await openPicker();
    const pia = screen.getByRole("option", { name: "Pia" });
    expect(pia).toHaveClass("tl-card-live");
    expect(pia).toHaveAccessibleDescription("直播中");
    // Whoever is on air leads their company, and the rest keep their places.
    expect(optionNames(within(dialog()).getByRole("group", { name: "辰光企劃" }))).toEqual(["Pia", "Fomira", "Sevari"]);
    expect(screen.getByRole("option", { name: "Sevari" })).toHaveAccessibleDescription("今天 16:30 開台");
    expect(screen.getByRole("option", { name: "Sevari" })).not.toHaveClass("tl-card-live");
    expect(screen.getByRole("option", { name: "Fomira" })).not.toHaveClass("tl-card-live");
    const all = screen.getByRole("option", { name: "全部 VTuber" });
    expect(lineOf(all).textContent).toBe("7 位 · 1 位直播中");
    expect(all.querySelectorAll(".tl-face")).toHaveLength(1);
  });

  // The page keeps no clock (picker redesign §13, item 3): a stream that begins while it is open is not told of, and an hour that passes is not counted. What is drawn is of the moment it was read.
  it("tells who is live as of the moment the page was read, and keeps no clock of its own", async () => {
    const user = userEvent.setup();
    await openHub(answersLive());
    // Two hours on, Sevari's stream is under way, and what the hub says of her is what it said.
    vi.setSystemTime(taipei("2027-01-10T18:00:00"));
    await user.click(chip("2026 年度"));
    await openPicker();
    expect(screen.getByRole("option", { name: "Sevari" })).toHaveAccessibleDescription("今天 16:30 開台");
    expect(lineOf(screen.getByRole("option", { name: "全部 VTuber" })).textContent).toBe("7 位 · 1 位直播中");
  });

  // The faces are of those who are on air among the VTubers that the hub lists: a stream of a VTuber with no recap in the period is nobody's here, and neither is a company's that is not picked.
  it("draws the faces of those who are live among the VTubers that it lists, and no others", async () => {
    const user = userEvent.setup();
    await openHub(answersLive());
    // Pia has no recap of November.
    await user.click(chip("11 月"));
    expect(trigger().querySelector(".tl-face")).toBeNull();
    await openPicker();
    const all = screen.getByRole("option", { name: "全部 VTuber" });
    expect(all.querySelector(".tl-face")).toBeNull();
    expect(all.querySelector("svg.lucide-users")).not.toBeNull();
    expect(lineOf(all).textContent).toBe("3 位");
  });

  it("leaves a VTuber whom the company that is picked does not have out of its faces and its count", async () => {
    openAt(`/recap?${groupParam("麟閣")}`);
    await openHub(answersLive());
    await openPicker();
    // Pia is on air, and is of 辰光企劃: the first row of 麟閣 has no face of hers, and counts nobody on air.
    const all = screen.getByRole("option", { name: "麟閣 全部成員" });
    expect(all.querySelector(".tl-face")).toBeNull();
    expect(all.querySelector("svg.lucide-users")).not.toBeNull();
    expect(lineOf(all).textContent).toBe("1 位");
  });

  it("gives a face the name and the picture that the hub gives the VTuber", async () => {
    const onAir = snapshot();
    onAir.live = [live(SEVARI, "2027-01-10T11:00:00+08:00").stream];
    await openHub(published({ [SNAPSHOT_URL]: json(onAir) }));
    // The snapshot has no picture for Sevari, and the hub takes the registry's, as the card on the shelf does.
    const face = trigger().querySelector<HTMLElement>(".tl-face")!;
    expect(face.querySelector("img")).toHaveAttribute("src", channelProfiles[SEVARI]!.avatar!);
    // When it does not load, the initial is of the name that the recap gives, and not of the channel's own, which starts with 「紫」.
    fireEvent.error(face.querySelector("img")!);
    expect(face).toHaveTextContent(/^S$/);
  });

  // The panel is the home page's, and takes the colours of the build as the home page does (`LooksContext`): a VTuber that it has none for is in the house's neutral base, as on the home page.
  // The shelves are the recap's own, where the same VTuber has the recap's default pink (the test of the cards).
  it("rings a VTuber the build has no palette for in the house's neutral base, in the panel only", async () => {
    await openHub(published(), { [FOMIRA]: MINT });
    await openPicker();
    const ring = (name: string) => ringOf(screen.getByRole("option", { name }).querySelector(".tl-avatar-ring"));
    expect(ring("Fomira")).toBe(MINT.base);
    expect(ring("Pia")).toBe(NEUTRAL_PALETTE.base);
    expect(gridLink("Fomira").style.getPropertyValue("--recap-base")).toBe(MINT.base);
    expect(gridLink("Pia").style.getPropertyValue("--recap-base")).toBe(DEFAULT_PALETTE.base);
  });
});

// The company and the search that are picked are in the address (`group` and `q`, after `period`), so that a link, a reload and Back all return to the shelves as they were. A company and a clear are
// entries of the history, as on the home page, and what is typed replaces the entry that it is typed on.
describe("the company and the search in the address", () => {
  it("picks a company: the shelves keep it, the panel stays open, and the address takes it", async () => {
    await openHub();
    await openPicker();
    await userEvent.click(companyChip("辰光企劃"));
    expect(shelves()).toEqual(["辰光企劃"]);
    expect(companyChip("辰光企劃")).toHaveAttribute("aria-pressed", "true");
    expect(dialog()).toBeInTheDocument();
    expect(window.location.search).toBe(`?group=${encodeURIComponent("辰光企劃")}`);
    // A new entry of the history, which Back goes back from.
    expect(window.history.pushState).toHaveBeenCalledTimes(1);
    expect(window.history.replaceState).not.toHaveBeenCalled();
  });

  it("names 個人勢 and those the snapshot does not list in the address as the home page would", async () => {
    const index = hubIndex();
    findPeriod(index, "2026")!.channels.push({ id: NOVA, displayName: "Nova" });
    await openHub(published({ [INDEX_URL]: json(index) }));
    await openPicker();
    await userEvent.click(companyChip("個人勢"));
    expect(window.location.search).toBe("?group=ungrouped");
    expect(shelves()).toEqual(["個人勢"]);
    await userEvent.click(companyChip("其他"));
    expect(window.location.search).toBe(`?group=${encodeURIComponent("其他")}`);
    expect(shelves()).toEqual(["其他"]);
  });

  it("picks a company from the results: drops the search, then takes the company", async () => {
    await openHub();
    await searchFor("辰光");
    await userEvent.click(screen.getByRole("option", { name: "辰光企劃" }));
    // The company is written on the address as the search left it: with no search, which the page has not drawn yet and a stale read of it would write again.
    expect(params()).toEqual([["group", "辰光企劃"]]);
    expect(shelves()).toEqual(["辰光企劃"]);
    expect(searchBox()).toHaveValue("");
    // The search was dropped from the entry that it was on, so Back lands on the shelves before the company, and not on the search.
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(params()).toEqual([]);
    expect(shelves()).toEqual(["辰光企劃", "蒼穹工坊", "麟閣", "個人勢"]);
  });

  it("filters the shelves as the reader types, and replaces the search in the address", async () => {
    await openHub();
    await searchFor("sev");
    expect(gridNames()).toEqual(["Sevari"]);
    expect(window.location.search).toBe("?q=sev");
    // Each character takes the place of the one before it in the history.
    expect(window.history.replaceState).toHaveBeenCalledTimes(3);
    expect(window.history.replaceState).toHaveBeenLastCalledWith(null, "", "/recap?q=sev");
    expect(window.history.pushState).not.toHaveBeenCalled();
  });

  // Under Next's router the address that a page writes comes back to `useSearchParams` a moment after the keystroke, drawn in a render of its own with the field as it then is. The field has to
  // keep what was typed through that: a read of the address that came late must not put the field back to a search that it has left behind.
  it("keeps every character typed while the router brings the address a moment later", async () => {
    applyUrlsLikeNext();
    await openHub();
    await searchFor("sevari");
    expect(searchBox()).toHaveValue("sevari");
    expect(window.location.search).toBe("?q=sevari");
    await waitFor(() => expect(gridNames()).toEqual(["Sevari"]));
    expect(searchBox()).toHaveValue("sevari");
  });

  it("opens on the company and the search that the address names", async () => {
    openAt(`/recap?period=2026-11&${groupParam("辰光企劃")}&q=fom`);
    await openHub();
    expect(shelves()).toEqual(["辰光企劃"]);
    expect(gridNames()).toEqual(["Fomira"]);
    expect(trigger()).toHaveTextContent("「fom」");
    expect(trigger()).toHaveTextContent("辰光企劃");
    await openPicker();
    expect(searchBox()).toHaveValue("fom");
    expect(companyChip("辰光企劃")).toHaveAttribute("aria-pressed", "true");
  });

  // Another period keeps the company and the search, written on the address with the period as the page writes it. Picking a company is an entry of the history: Back goes to the shelves as they were.
  it("keeps the company and the search when another period is picked, and goes back to the shelves before a company", async () => {
    const user = userEvent.setup();
    openAt(`/recap?${groupParam("辰光企劃")}&q=sev`);
    await openHub();
    expect(gridNames()).toEqual(["Sevari"]);
    const replace = vi.spyOn(useRouter(), "replace");
    await user.click(chip("11 月"));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(`/recap?period=2026-11&group=${encodeURIComponent("辰光企劃")}&q=sev`, { scroll: false });
    expect(shelves()).toEqual(["辰光企劃"]);
    expect(gridNames()).toEqual(["Sevari"]);

    // A company that has nobody called Sevari: the shelves are empty, and Back brings them back.
    await openPicker();
    await user.click(companyChip("麟閣"));
    expect(shelves()).toEqual([]);
    await act(async () => {
      window.history.back();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(shelves()).toEqual(["辰光企劃"]);
    expect(gridNames()).toEqual(["Sevari"]);
    expect(params()).toEqual([["period", "2026-11"], ["group", "辰光企劃"], ["q", "sev"]]);
  });

  it("leaves the period out of the address until one is picked, and keeps it from then on", async () => {
    const user = userEvent.setup();
    openAt("/recap");
    await openHub();
    await openPicker();
    await user.click(companyChip("麟閣"));
    expect(params()).toEqual([["group", "麟閣"]]);
    // A press on a period is outside the picker, and shuts its panel.
    await user.click(chip("11 月"));
    expect(params()).toEqual([["period", "2026-11"], ["group", "麟閣"]]);
    await openPicker();
    await user.click(companyChip("全部團體"));
    await user.type(searchBox(), "se");
    expect(params()).toEqual([["period", "2026-11"], ["q", "se"]]);
  });

  it("opens a VTuber's recap of the period when one is picked", async () => {
    await openHub();
    const href = gridLink("Fomira").getAttribute("href");
    expect(href).toBe("/recap/2026/hitomi");
    const assign = vi.fn();
    vi.stubGlobal("location", { href: window.location.href, origin: window.location.origin, assign });
    await openPicker();
    await userEvent.click(screen.getByRole("option", { name: "Fomira" }));
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith(href);
  });

  it("opens the VTuber's recap of the month when a month is the period", async () => {
    openAt("/recap?period=2026-11");
    await openHub();
    const assign = vi.fn();
    vi.stubGlobal("location", { href: window.location.href, origin: window.location.origin, assign });
    await openPicker();
    await userEvent.click(screen.getByRole("option", { name: "鏡海 Ceruna" }));
    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith("/recap/2026/galaxy?month=11");
  });

  it("closes the panel on its first row and keeps the company", async () => {
    openAt(`/recap?${groupParam("辰光企劃")}`);
    await openHub();
    await openPicker();
    await userEvent.click(screen.getByRole("option", { name: "辰光企劃 全部成員" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.location.search).toBe(`?${groupParam("辰光企劃")}`);
    expect(shelves()).toEqual(["辰光企劃"]);
    // The address is what it was, so nothing is written: no entry of the history that Back would go through to the same shelves.
    expect(window.history.pushState).not.toHaveBeenCalled();
  });

  it("clears the company and the search at once", async () => {
    openAt(`/recap?${groupParam("辰光企劃")}&q=fom`);
    await openHub();
    expect(gridNames()).toEqual(["Fomira"]);
    await userEvent.click(screen.getByRole("button", { name: "清除 VTuber 與團體篩選" }));
    expect(params()).toEqual([]);
    expect(window.history.pushState).toHaveBeenCalledTimes(1);
    expect(window.history.pushState).toHaveBeenLastCalledWith(null, "", "/recap");
    expect(gridNames()).toEqual(YEAR_GRID);
    expect(trigger()).toHaveTextContent("所有 VTuber");
    expect(screen.queryByRole("button", { name: "清除 VTuber 與團體篩選" })).toBeNull();
  });

  // A search that has a space in it is `+` where the page writes it, and `%20` where somebody else did. The same search is not another address: a pick that leaves it as it is writes nothing, and
  // does not make an entry of the history that Back would seem to do nothing on.
  it("writes nothing when a pick leaves the address as it is, however the address spells it", async () => {
    const written = `?q=${encodeURIComponent("鏡海 Ceruna")}`;
    expect(written).toContain("%20");
    openAt(`/recap${written}`);
    await openHub();
    expect(gridNames()).toEqual(["鏡海 Ceruna"]);
    await openPicker();
    await userEvent.click(companyChip("全部團體"));
    expect(window.history.pushState).not.toHaveBeenCalled();
    expect(window.location.search).toBe(written);
  });
});

describe("when nobody is found", () => {
  it("says 「找不到符合的 VTuber」 and offers 「改看所有 VTuber」, which clears both", async () => {
    const user = userEvent.setup();
    openAt(`/recap?${groupParam("辰光企劃")}`);
    await openHub();
    await searchFor("zzz");
    // Typing keeps the company that the address holds and adds the search after it, as the home page's does: the company, and then the search, and nothing else.
    expect(params()).toEqual([["group", "辰光企劃"], ["q", "zzz"]]);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    // The page's status is in a note of its own with the button, so that the words of the button are not read as part of the status.
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
    const note = pageStatus().parentElement as HTMLElement;
    expect(note).toHaveClass("tl-panel", "tl-block");
    expect(pageStatus()).not.toHaveTextContent("改看所有 VTuber");
    const again = within(note).getByRole("button", { name: "改看所有 VTuber" });
    expect(again).toHaveClass("tl-pill-button");
    expect(again).toHaveAttribute("type", "button");

    await user.click(again);
    expect(params()).toEqual([]);
    expect(gridNames()).toEqual(YEAR_GRID);
    expect(pageStatus().parentElement).toHaveClass("sr-only");
    expect(screen.queryByRole("button", { name: "改看所有 VTuber" })).toBeNull();

    // A period that nobody is listed in, with nothing set, has nobody to look at under another filter: no button.
    await user.click(chip("10 月"));
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
    expect(screen.queryByRole("button", { name: "改看所有 VTuber" })).toBeNull();
  });

  // The address is not corrected for the reader: a company that the period does not have shows nobody, and the button still names it, with the clear button, so that it can be taken away.
  it("says that a company has nobody in a period that lacks it, and still names it on the button", async () => {
    const user = userEvent.setup();
    openAt(`/recap?${groupParam("蒼穹工坊")}`);
    await openHub();
    expect(shelves()).toEqual(["蒼穹工坊"]);
    await user.click(chip("12 月"));
    expect(shelves()).toEqual([]);
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
    expect(within(pageStatus().parentElement!).getByRole("button", { name: "改看所有 VTuber" })).toBeInTheDocument();
    expect(params()).toEqual([["period", "2026-12"], ["group", "蒼穹工坊"]]);
    expect(trigger()).toHaveTextContent("蒼穹工坊");
    expect(screen.getByRole("button", { name: "清除 VTuber 與團體篩選" })).toBeInTheDocument();
    // The panel offers the companies that the period has, and not this one.
    await openPicker();
    const chips = within(within(dialog()).getByRole("group", { name: "所屬團體" })).getAllByRole("button");
    expect(chips.map((button) => button.getAttribute("aria-label"))).toEqual(["全部團體", "辰光企劃", "個人勢"]);
  });
});

// A VTuber is found with the home page's picker, in its panel. What is typed there narrows the shelves behind it.
describe("searching", () => {
  it.each<[string, string, string[]]>([
    ["the name in the recap", "ceruna", ["鏡海 Ceruna"]],
    ["the name of the channel", "channel", ["Fomira", "Pia", "Sevari"]],
    ["the handle, without its @", "sevarilumen", ["Sevari"]],
    ["the handle, with its @", "@sevarilu", ["Sevari"]],
    ["the group", "麟閣", ["鏡海 Ceruna"]],
    ["part of the group's name", "辰光", ["Fomira", "Pia", "Sevari"]],
    ["個人勢, which is no group at all", "個人勢", [NAME_22, "Merin"]],
    ["any case, and spaces around it", "  FOMIRA ", ["Fomira"]],
  ])("finds a VTuber by %s", async (_what, query, names) => {
    await openHub();
    await searchFor(query);
    expect(gridNames()).toEqual(names);
  });

  it("says 「找不到符合的 VTuber」 for a search that finds nobody, and lists everybody again once it is cleared", async () => {
    const user = userEvent.setup();
    await openHub();
    expect(pageStatus()).toBeEmptyDOMElement();
    await searchFor("zzz");
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
    expect(screen.queryByRole("list")).toBeNull();
    await user.clear(searchBox());
    expect(pageStatus()).toBeEmptyDOMElement();
    expect(gridNames()).toEqual(YEAR_GRID);
  });

  // The search is kept in the address, so it is there when another period is picked: the periods are outside the panel, and a press on one closes it. The button says what is searched for.
  it("keeps the search when another period is picked, and says so when nobody of that period matches", async () => {
    const user = userEvent.setup();
    await openHub();
    await searchFor("sevari");
    await user.click(chip("11 月"));
    expect(gridNames()).toEqual(["Sevari"]);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger()).toHaveTextContent("「sevari」");
    await openPicker();
    expect(searchBox()).toHaveValue("sevari");
    await user.click(chip("12 月"));
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
  });

  it("says the same for a period that has nobody to list", async () => {
    const user = userEvent.setup();
    await openHub();
    await user.click(chip("10 月"));
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
    expect(screen.queryByRole("list")).toBeNull();
  });

  // A search keeps the companies in their order and leaves out each one that it finds nobody in, and the shelves that are left are packed from the start again.
  it("drops a company that a search leaves empty and keeps the others in their places", async () => {
    const user = userEvent.setup();
    await openHub();
    // The snapshot gives a handle, which starts with a @, to everybody of a company and to nobody of 個人勢.
    await searchFor("@");
    expect(shelves()).toEqual(["辰光企劃", "蒼穹工坊", "麟閣"]);
    await user.clear(searchBox());
    await user.type(searchBox(), "sevari");
    expect(shelves()).toEqual(["辰光企劃"]);
    expect(classesWith(shelfOf("辰光企劃"), "col-span")).toEqual(["col-span-1"]);
    await user.clear(searchBox());
    await user.type(searchBox(), "辰光");
    expect(shelves()).toEqual(["辰光企劃"]);
    expect(gridNames()).toEqual(["Fomira", "Pia", "Sevari"]);
  });

  // The panel is given the whole period's VTubers, and the search and the company narrow what it lists: the chips are the period's companies, each with how many of its VTubers the search finds, and
  // do not shrink to the companies that the shelves have left. A company that the search leaves nobody in keeps its chip, with none.
  it("keeps every company of the period on its chip while a search narrows the shelves, each with how many of its VTubers it finds", async () => {
    await openHub();
    await searchFor("sev");
    expect(shelves()).toEqual(["辰光企劃"]);
    const chips = within(within(dialog()).getByRole("group", { name: "所屬團體" })).getAllByRole("button");
    expect(chips.map((button) => [button.getAttribute("aria-label"), button.querySelector(".picker-chip-count")?.textContent])).toEqual([
      ["全部團體", "1位"], ["辰光企劃", "1位"], ["蒼穹工坊", "0位"], ["麟閣", "0位"], ["個人勢", "0位"],
    ]);
    // And a company that is picked leaves the others on their chips, to be picked instead.
    await userEvent.click(companyChip("麟閣"));
    expect(within(within(dialog()).getByRole("group", { name: "所屬團體" })).getAllByRole("button")).toHaveLength(5);
  });

  // A search that finds nobody says so in a note of the page, as the timeline's notes are. The note is in the page all along, empty and for a screen reader alone while there are cards, so
  // that a screen reader that is told of a change in its status hears the words when they come. The status is the page's own: the panel has one of its own, which counts what the search finds.
  it("says 「找不到符合的 VTuber」 in a note", async () => {
    const user = userEvent.setup();
    await openHub();
    const status = pageStatus();
    const note = status.parentElement as HTMLElement;
    expect(note).toHaveClass("sr-only");
    expect(note).not.toHaveClass("tl-panel");
    expect(status).toBeEmptyDOMElement();
    await searchFor("zzz");
    expect(pageStatus()).toBe(status);
    expect(status).toHaveTextContent(NO_MATCH);
    expect(note).toHaveClass("tl-panel", "tl-block");
    expect(note).not.toHaveClass("sr-only");
    expect(screen.queryByRole("list")).toBeNull();
    await user.clear(searchBox());
    expect(note).toHaveClass("sr-only");
    expect(status).toBeEmptyDOMElement();
  });
});

describe("when the snapshot cannot be read", () => {
  it.each<[string, Answers]>([
    ["answers with an error", { [SNAPSHOT_URL]: status(500) }],
    ["is not there", { [SNAPSHOT_URL]: status(404) }],
    ["is not the snapshot", { [SNAPSHOT_URL]: json(null) }],
  ])("lists everybody all the same when it %s: by name alone, with the registry's avatars and no groups", async (_why, answers) => {
    await openHub(published(answers));
    const names = gridNames();
    expect(names).toHaveLength(YEAR_GRID.length);
    // Fomira and Pia are of one group and Merin of none, and with no groups the names alone put Merin between them. The three names
    // that start with a Han character come first.
    expect(names.slice(-4)).toEqual(["Fomira", "Merin", "Pia", "Sevari"]);
    expect(gridLink("Fomira").querySelector("img")).toHaveAttribute("src", channelProfiles[FOMIRA]!.avatar!);
    expect(gridLink("Fomira")).toHaveAttribute("href", "/recap/2026/hitomi");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  // Without a snapshot nobody's company is known, so there are no shelves to head: the hub is one list, by name. The list takes the second row of the shelves' grid
  // all the same, under an empty first one, so that the 14 px between the rows keeps its cards off the filter panel, about as far as a first heading is kept.
  it("is one list with no heading when the snapshot cannot be read", async () => {
    await openHub(published({ [SNAPSHOT_URL]: status(500) }));
    expect(shelves()).toEqual([]);
    expect(screen.getAllByRole("list")).toHaveLength(1);
    expect(screen.getByRole("list")).toHaveClass("row-start-2");
    const names = gridNames() as string[];
    expect(names).toHaveLength(YEAR_GRID.length);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "zh-Hant")));
  });

  it("still finds a VTuber by the name of the channel in the registry", async () => {
    const user = userEvent.setup();
    await openHub(published({ [SNAPSHOT_URL]: status(500) }));
    await searchFor("channel");
    expect(gridNames()).toContain("Fomira");
    await user.clear(searchBox());
    await user.type(searchBox(), "麟閣");
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
  });

  // Without the snapshot nobody's company is known (picker redesign §6.9): the panel has no row of companies and one list that is not in groups, a search names no company under a result,
  // and a company that the address asks for finds nobody. The button and the first row have no faces, since nobody is known to be on air, and the first row keeps its person icon.
  it("has no chips, no companies and no faces without the snapshot, and finds nobody for a company in the address", async () => {
    const down = await openHub(published({ [SNAPSHOT_URL]: status(500) }));
    expect(trigger().querySelector(".tl-face")).toBeNull();
    await openPicker();
    expect(within(dialog()).queryByRole("group", { name: "所屬團體" })).toBeNull();
    expect(within(dialog()).queryAllByRole("group")).toEqual([]);
    const all = screen.getByRole("option", { name: "全部 VTuber" });
    expect(all.querySelector(".tl-face")).toBeNull();
    expect(all.querySelector("svg.lucide-users")).not.toBeNull();
    expect(lineOf(all).textContent).toBe(`${YEAR_GRID.length} 位`);
    // A search is where a result names its company, and here it has none to name: not even 「個人勢」, which would say of everybody that they have none.
    await userEvent.type(searchBox(), "channel");
    const options = within(dialog()).getAllByRole("option");
    expect(options.length).toBeGreaterThan(1);
    for (const option of options) expect(option).not.toHaveAccessibleDescription(/個人勢|辰光企劃|蒼穹工坊|麟閣|其他/);

    down.unmount();
    localStorage.clear();
    openAt(`/recap?${groupParam("辰光企劃")}`);
    await openHub(published({ [SNAPSHOT_URL]: status(500) }));
    expect(shelves()).toEqual([]);
    expect(screen.queryByRole("list")).toBeNull();
    expect(pageStatus()).toHaveTextContent(NO_MATCH);
    expect(within(pageStatus().parentElement!).getByRole("button", { name: "改看所有 VTuber" })).toHaveClass("tl-pill-button");
    // The button still names the company that was asked for, with the clear button.
    expect(trigger()).toHaveTextContent("辰光企劃");
    expect(screen.getByRole("button", { name: "清除 VTuber 與團體篩選" })).toBeInTheDocument();
  });

  it("waits for the snapshot before it lists anybody, so that the list does not change its order under the reader", async () => {
    let answer!: (response: Response) => void;
    stubFetch(published({ [SNAPSHOT_URL]: () => new Promise<Response>((resolve) => { answer = resolve; }) }));
    render(<RecapHub />);
    // The index is long answered by now: it is the snapshot that the page is waiting for.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("載入中");
    answer(new Response(JSON.stringify(snapshot())));
    await heading();
    expect(gridNames()).toEqual(YEAR_GRID);
  });
});

describe("when there is nothing to show", () => {
  /** The title of a hub that has no period to name: a heading of 「直播回顧」 alone, under the empty line of the period, which keeps its room so that the words do not move. */
  const expectBareTitle = () => {
    const title = screen.getByRole("heading", { level: 1, name: "直播回顧" });
    expect(title.firstElementChild).toHaveClass("h-[22px]");
    expect(title.firstElementChild).toBeEmptyDOMElement();
  };

  it.each<[string, Answers]>([
    ["nothing is published yet, which the data host says with a 404", { [INDEX_URL]: status(404) }],
    ["the index lists no period", { [INDEX_URL]: json({ ...recapIndex(), periods: [] }) }],
  ])("says 「還沒有公開的回顧。」 and leads back to the timeline when %s", async (_why, answers) => {
    await openHub(published(answers));
    expectBareTitle();
    expect(screen.getByText("還沒有公開的回顧。")).toBeInTheDocument();
    // A note of the page, as the timeline's are.
    expect(screen.getByText("還沒有公開的回顧。").closest(".tl-panel.tl-block")).not.toBeNull();
    expect(screen.getByRole("link", { name: "回到直播時間軸" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "回到直播時間軸" })).toHaveClass("tl-pill-button");
    expect(screen.getByRole("link", { name: "統計方式" })).toHaveAttribute("href", "/recap/about");
    expect(screen.queryByRole("group", { name: "期間" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^VTuber 篩選/ })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says that the recaps cannot be read when the index answers with an error, and asks again on 「重試」", async () => {
    const user = userEvent.setup();
    const failed = stubFetch(published({ [INDEX_URL]: status(500) }));
    render(<RecapHub />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(NOT_READABLE);
    // A note of the page, as the timeline's are.
    expect(alert.closest(".tl-panel.tl-block")).not.toBeNull();
    expectBareTitle();
    expect(screen.queryByRole("group", { name: "期間" })).toBeNull();
    expect(screen.queryByText("還沒有公開的回顧。")).toBeNull();
    expect(requestsFor(failed, INDEX_URL)).toBe(1);

    // The index and the snapshot are asked for again, whatever the browser kept and however fresh it is.
    const again = stubFetch(published());
    await user.click(screen.getByRole("button", { name: "重試" }));
    await heading();
    expect(screen.getByRole("heading", { level: 1, name: "2026 直播回顧" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(requestsFor(again, INDEX_URL)).toBe(1);
    expect(requestsFor(again, SNAPSHOT_URL)).toBe(1);
  });

  it("says it cannot be read when it fails again, and not that nothing is published", async () => {
    const user = userEvent.setup();
    stubFetch(published({ [INDEX_URL]: status(503) }));
    render(<RecapHub />);
    await user.click(await screen.findByRole("button", { name: "重試" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_READABLE);
  });

  it("says it cannot be read for an index that is not one, and when the data host cannot be reached", async () => {
    stubFetch(published({ [INDEX_URL]: json({ version: "2.0.0", periods: [] }) }));
    const first = render(<RecapHub />);
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_READABLE);
    first.unmount();
    localStorage.clear();
    stubFetch(published({ [INDEX_URL]: () => { throw new TypeError("Failed to fetch"); } }));
    render(<RecapHub />);
    expect(await screen.findByRole("alert")).toHaveTextContent(NOT_READABLE);
  });

  // The page's pill is 44 px high at least (`.tl-pill-button` in globals.css).
  it("has a retry button that is the page's pill, at least 44 px high", async () => {
    stubFetch(published({ [INDEX_URL]: status(500) }));
    render(<RecapHub />);
    expect(await screen.findByRole("button", { name: "重試" })).toHaveClass("tl-pill-button");
  });
});

// hydai, 2026-12-09: a lone character on the last line of a heading, a label or a short sentence is a defect. A heading and a name that
// wrap are balanced, and a number is held to its unit.
describe("where its lines break", () => {
  /** The pairs of a number and its unit that the text holds together: the spans that a line does not break in. */
  const held = (element: HTMLElement) => [...element.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent);

  // The period's line does not wrap at all (`whitespace-nowrap`), so a year's 「2026」 has nothing to be held to; a month's numbers are held to their units all the same.
  it("balances the heading, and holds the numbers of a month's to their units", async () => {
    const user = userEvent.setup();
    await openHub();
    const year = screen.getByRole("heading", { level: 1, name: "2026 直播回顧" });
    expect(year).toHaveClass("text-balance");
    expect(year.firstElementChild).toHaveClass("whitespace-nowrap");
    expect(held(year)).toEqual([]);
    await user.click(chip("11 月"));
    const month = screen.getByRole("heading", { level: 1, name: "2026 年 11 月直播回顧" });
    expect(month).toHaveClass("text-balance");
    expect(held(month)).toEqual(["2026 年", "11 月"]);
  });

  it.each<[string, Answers]>([
    ["nothing is published", { [INDEX_URL]: status(404) }],
    ["the recaps cannot be read", { [INDEX_URL]: status(500) }],
  ])("balances the bare heading of the hub when %s", async (_why, answers) => {
    stubFetch(published(answers));
    render(<RecapHub />);
    expect(await screen.findByRole("heading", { level: 1, name: "直播回顧" })).toHaveClass("text-balance");
  });

  it("balances the description of a year and of a month", async () => {
    const user = userEvent.setup();
    await openHub();
    expect(byWholeText(YEAR_DESCRIPTION)).toHaveClass("text-balance");
    await user.click(chip("11 月"));
    expect(byWholeText(MONTH_DESCRIPTION)).toHaveClass("text-balance");
  });

  // Spec §12: a description breaks between its phrases, after a 「，」 or a 「、」, and never inside one: at 320 to 390 px the month's broke inside
  // 「幾個小時」, as 「找到你推，看看這個月播了幾」 and 「個小時、最長連續開了幾天。」. Its element keeps a phrase's characters together (`break-keep`),
  // and a line still breaks after the marks, as CSS has it (keep-all holds letters, and not punctuation); NoBreakUnits holds the 「一年」 of the
  // year's. jsdom lays out no lines, so what is pinned is the classes.
  it("breaks the hub's descriptions only after 「，」 and 「、」", async () => {
    const user = userEvent.setup();
    await openHub();
    const year = byWholeText(YEAR_DESCRIPTION);
    expect(year).toHaveClass("text-balance", "break-keep");
    expect([...year.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["一年"]);
    expect(year.querySelectorAll("wbr")).toHaveLength(0);
    await user.click(chip("11 月"));
    const month = byWholeText(MONTH_DESCRIPTION);
    expect(month).toHaveClass("text-balance", "break-keep");
    expect(month.querySelectorAll("wbr")).toHaveLength(0);
  });

  // The pill is a note of facts joined by dots, held as the notes of the cover and of the share images are (NumberText `phrases`): each phrase is a span that
  // does not wrap, with its dot at the end of it, and a line breaks only at the plain space after a dot, never inside a phrase. Held by its dots alone, such a note
  // broke 「YouTube」 from its date. When the hub was the recap's night, in DM Sans at 13 px, the pill of a year counted to 11/30 was 250 px of text and the line of a
  // 320 px page, the pill's padding and border taken off, 246: a plain line left 「起」 alone, and held so it broke as 「算到 11/30 · YouTube 1/1 起 ·」 over
  // 「Twitch 10/1 起」 (measured in Chromium, WebKit and Firefox). The pill is now set in the timeline's type, with its numbers in Nunito, and where it breaks is
  // checked in a browser in the release check. The pill is inline-flex, which makes each child element a flex item and drops the spaces between them, so its text
  // is one flex item: the span that balances it. jsdom lays out no lines, so what is pinned is the markup.
  it.each<[whose: string, index: () => RecapIndex, month: string | null, pill: string, phrases: string[]]>([
    ["a partial year's", () => hubIndex(partialYearIndex()), null, PARTIAL_YEAR_PILL, ["算到 11/30 ·", "YouTube 1/1 起 ·", "Twitch 10/1 起"]],
    ["a whole year's", () => hubIndex(), null, YEAR_PILL, ["YouTube 全年 ·", "Twitch 10/1 起"]],
    ["a month's", () => hubIndex(), "11 月", MONTH_PILL, [MONTH_PILL]],
  ])("holds each phrase of %s pill whole and balances it, so that a line breaks only after a dot", async (_whose, index, month, pill, phrases) => {
    const user = userEvent.setup();
    await openHub(published({ [INDEX_URL]: json(index()) }));
    if (month) await user.click(chip(month));
    const element = byWholeText(pill).closest("p")!;
    // One flex item, and nothing beside it: the text, with its words as they were.
    expect(element.childNodes).toHaveLength(1);
    const text = element.firstElementChild as HTMLElement;
    expect(text).toHaveClass("text-balance");
    expect(text.textContent).toBe(pill);
    expect(held(text)).toEqual(phrases);
    // What the text is made of, in order: the phrases, and the plain spaces between them.
    expect([...text.childNodes].map((node) => node.textContent)).toEqual(phrases.flatMap((phrase, at) => (at === 0 ? [phrase] : [" ", phrase])));
  });

  // The name on a card is 13 px and takes up to three lines, which the longest name that is published takes on a phone: a longer one is cut there, and its title
  // has it whole. It is balanced, a word that has no room on its line breaks anywhere rather than run out of the card, and the 「 / 」 between its parts stays at the
  // end of a line (HeldName), so that no line starts with it. The part that is held to the mark does not break: on a phone under 351 px NAME_22's is wider than its
  // line, and the clamp cuts it at the name's edge, mark and all, while the card keeps to its column. A pointer over the card underlines the name. It is held by a
  // `whitespace-pre` span and no no-break space, so the link is still named by the name as it is written.
  it("writes a name in up to three lines, whole in its title, a separator kept at the end of its line", async () => {
    await openHub();
    const card = gridLink(NAME_22);
    const name = within(card).getByTitle(NAME_22);
    expect(name).toHaveClass(
      "line-clamp-3", "min-h-[34px]", "flex-1", "text-[13px]", "leading-[1.3]", "text-balance", "wrap-anywhere", "text-recap-ink", "group-hover:underline",
    );
    expect(name.textContent).toBe(NAME_22);
    expect(held(name)).toEqual(["愛海ヒソラ /"]);
  });

  // The page keeps the Chinese and the Japanese of its words whole (`keep-all`, on `.tl-type`), which sees no place to break inside a run that has no space. Such a name
  // was one run, which `overflow-wrap` broke wherever its line ran out, a letter or a character from its end. Where a name changes script with no space, from Han or kana
  // to Latin letters or back, a line may now break: a `<wbr>`, which adds no character, so that the link is still named by the name as it is written. A name that is one
  // run, with no space and no change of script, takes `word-break: normal`, under which its Chinese or its Japanese breaks between any two characters, so that
  // `text-balance` splits it evenly. A name with a space breaks at its spaces, as it did, and a part that HeldName holds to its mark has no place to break added in it,
  // though it may change script, since it does not break at all.
  it("lets a name break where it changes script with no space, and a name of one script between any two of its characters", async () => {
    const index = hubIndex();
    const year = findPeriod(index, "2026")!;
    const rename = (id: string, displayName: string) => { year.channels.find((listed) => listed.id === id)!.displayName = displayName; };
    rename(FOMIRA, "碧Fomira");
    rename(PIA, "翠Pia / Lune");
    await openHub(published({ [INDEX_URL]: json(index) }));
    /** The name on the card that is named so, which also finds the card by the name, whole. */
    const nameOn = (name: string) => within(gridLink(name)).getByTitle(name);
    /** What a name is made of, in order: its text, and a 「|」 for each place that a line may break at. */
    const pieces = (element: Element) => [...element.childNodes].map((node) => (node.nodeName === "WBR" ? "|" : node.textContent));

    const mixed = nameOn("碧Fomira");
    expect(pieces(mixed)).toEqual(["碧", "|", "Fomira"]);
    expect(mixed.textContent).toBe("碧Fomira");
    expect(mixed).not.toHaveClass("[word-break:normal]");

    const oneScript = nameOn("桃里桃桃");
    expect(oneScript).toHaveClass("[word-break:normal]");
    expect(oneScript.querySelector("wbr")).toBeNull();

    const spaced = nameOn("鏡海 Ceruna");
    expect(spaced).not.toHaveClass("[word-break:normal]");
    expect(spaced.querySelector("wbr")).toBeNull();

    for (const [name, part] of [[NAME_22, "愛海ヒソラ /"], ["翠Pia / Lune", "翠Pia /"]] as const) {
      const kept = nameOn(name).querySelector("span.whitespace-pre")!;
      expect(kept.textContent).toBe(part);
      expect(kept.querySelector("wbr")).toBeNull();
    }
  });
});

describe("while it loads, and in the exported page", () => {
  // The period is not known until the recaps come, so the page has no heading yet: the title is drawn for the eye alone, 「直播回顧」 under the empty line of
  // the period, which keeps its room so that the words do not move when the period comes. What is said is the note, which everybody can see.
  it("shows the title and 「載入中…」 while it loads: no heading yet, nothing that moves", async () => {
    let release!: (response: Response) => void;
    stubFetch(published({ [INDEX_URL]: () => new Promise<Response>((resolve) => { release = resolve; }) }));
    const { container } = render(<RecapHub />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("載入中…");
    expect(status).toHaveClass("tl-panel", "tl-block");
    expect(status).not.toHaveClass("sr-only");
    expect(screen.queryByRole("heading")).toBeNull();
    const title = screen.getByText("直播回顧").closest("[aria-hidden='true']")!;
    expect(title).not.toBeNull();
    expect(title.firstElementChild).toHaveClass("h-[22px]");
    expect(title.firstElementChild).toBeEmptyDOMElement();
    expect(container.querySelector("[class*='animate-']")).toBeNull();
    expect(screen.queryByRole("group", { name: "期間" })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /^VTuber 篩選/ })).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
    // The way out is there from the first paint.
    expect(screen.getByRole("link", { name: "timeline.oshi.tw 首頁" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "統計方式" })).toHaveAttribute("href", "/recap/about");
    release(new Response(JSON.stringify(hubIndex())));
    await heading();
    expect(screen.queryByText("載入中…")).toBeNull();
  });

  it("has that page in its own HTML, before any script runs", () => {
    for (const html of [renderToString(<RecapHub />), renderToString(<RecapHubPage />)]) {
      expect(html).toContain("載入中…");
      expect(html).toContain("tl-page");
      expect(html).toContain("recap-night");
      expect(html).toContain("統計方式");
      expect(html).toContain("直播回顧");
      expect(html).not.toContain("<h1");
      // The picker comes with the recaps, as the periods do: the exported page has neither it nor the field that it replaced.
      expect(html).not.toContain("VTuber 篩選");
      expect(html).not.toContain("找 VTuber");
    }
  });
});

describe("the page", () => {
  const nothingPublished = (): RecapBuildData => ({
    index: { ...recapIndex(), periods: [] }, document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null,
  });

  it("has the title and the generic link preview of the newest published year, for the page's address", () => {
    build.data = { index: recapIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    expect(generateMetadata()).toMatchObject({
      title: "直播回顧｜timeline.oshi.tw",
      alternates: { canonical: "https://timeline.oshi.tw/recap" },
      openGraph: {
        title: "直播回顧｜timeline.oshi.tw", url: "https://timeline.oshi.tw/recap",
        images: [{ url: "/recap/og/2026/generic.png", width: 1200, height: 630, alt: "2026 直播回顧" }],
      },
      twitter: { card: "summary_large_image" },
    });
  });

  it("has the generic preview of the year of the build while nothing is published", () => {
    build.data = nothingPublished();
    expect(generateMetadata().openGraph?.images).toEqual([expect.objectContaining({ url: "/recap/og/2027/generic.png" })]);
  });

  it("is the hub, with the font that the build cut for the timeline", async () => {
    // A file of its own: the head keeps the preload of the font that an earlier test gave the hub.
    const FONT = "/fonts/timeline-huninn-9876543210.woff2";
    build.data!.timelineFont = () => FONT;
    stubFetch(published());
    render(<RecapHubPage />);
    expect(await screen.findByRole("heading", { level: 1, name: "2026 直播回顧" })).toBeInTheDocument();
    expect(document.head.querySelector(`link[rel="preload"][as="font"][href="${FONT}"]`)).not.toBeNull();
  });

  it("is the hub in the colours the build has", async () => {
    build.data!.listedPalettes = () => ({ [FOMIRA]: MINT });
    stubFetch(published());
    render(<RecapHubPage />);
    await screen.findByRole("heading", { level: 1, name: "2026 直播回顧" });
    expect(gridLink("Fomira").style.getPropertyValue("--recap-base")).toBe("#2E8B6F");
  });
});

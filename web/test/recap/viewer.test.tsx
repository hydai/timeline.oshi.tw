import "../next-navigation";
import type { ComponentProps } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RecapNotFound from "@/app/components/recap/RecapNotFound";
import RecapViewer from "@/app/components/recap/RecapViewer";
import NotFoundPage, { metadata as notFoundMetadata } from "@/app/recap/404/page";
import RecapPage, { dynamicParams, generateMetadata, generateStaticParams } from "@/app/recap/[year]/[slug]/page";
import { channelAliases, channelProfiles } from "@/lib/channel-aliases";
import type { RecapBuildData } from "@/lib/recap/build-data";
import { RECAP_BASE_URL, recapDocumentUrl, recapIndexUrl } from "@/lib/recap/data";
import { DEFAULT_PALETTE, paletteOf, type Palette } from "@/lib/recap/palette";
import { recapMetadata } from "@/lib/recap/metadata";
import type { BadgeId, RecapDocument, RecapIndex } from "@/lib/recap/types";
import { MINA_ID, MINA_SLUG, monthDocument, recapIndex, yearDocument } from "../fixtures/recap";

// The page of a recap (UI §5.1): a static page per channel and year whose viewer loads the published recap in the browser,
// and shows it, or says it is not there, or says it could not be read. Fetch answers by URL, as test/page.test.tsx does.

// What the build read, for the tests of the page's metadata: the real thing reads web/.recap-data, which is whatever
// the last build left there.
const build = vi.hoisted(() => ({ data: null as RecapBuildData | null }));
vi.mock("@/lib/recap/build-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/recap/build-data")>();
  return { ...actual, readRecapBuildData: () => build.data ?? actual.readRecapBuildData() };
});

// The fonts of the page come from next/font, whose loaders only the build can run: here they are stand-ins that keep the class names, which
// the root of the viewer is expected to carry.
vi.mock("@/app/components/recap/fonts", () => ({ RECAP_FONT_VARIABLES: "huninn-variable nunito-variable" }));

/** A palette that is not the default, so that a test can tell the VTuber's own from the one a page falls back to: a bright yellow, on the bright route. */
const YELLOW: Palette = paletteOf({ L: 0.86, C: 0.16, h: 95 }, null);

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const INDEX_URL = recapIndexUrl(RECAP_BASE_URL);
const documentUrl = (periodId: string) => recapDocumentUrl(RECAP_BASE_URL, periodId, MINA_ID);

const YEAR_LABELS = [
  "封面", "猜猜看", "直播時數", "作息", "集點冊", "最長的一場", "深夜", "第一場和最後一場", "招牌節目", "YouTube 和 Twitch", "里程碑", "型態", "成就", "收藏卡",
];
const MONTH_LABELS = ["封面", "猜猜看", "直播時數", "集點卡", "最長的一場", "深夜", "第一場和最後一場", "紀念章", "收藏卡"];
const ALL_FOUR = ["2026 直播回顧", "2026 年 12 月直播回顧", "2026 年 11 月直播回顧", "2026 年 10 月直播回顧"];
const NOT_FOUND = "找不到這份回顧";
const UNREADABLE = "回顧暫時讀不到，請稍後再試";
const OTHER_CHANNEL = { id: "UCotherFictional000000000", displayName: "別人" };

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

/** What the data host serves once the year, and November, of 汐月ミナ are published. */
const published = (overrides: Answers = {}): Answers => ({
  [INDEX_URL]: json(recapIndex()),
  [documentUrl("2026")]: json(yearDocument()),
  [documentUrl("2026-11")]: json(monthDocument()),
  ...overrides,
});

/** The index with only these periods in it, still latest first. */
function indexOf(...periodIds: string[]): RecapIndex {
  const index = recapIndex();
  index.periods = index.periods.filter((period) => periodIds.includes(period.id));
  return index;
}

/** The index with somebody else in every period it lists, and 汐月ミナ in none. */
function indexWithoutMina(...periodIds: string[]): RecapIndex {
  const index = indexOf(...periodIds);
  for (const period of index.periods) period.channels = [OTHER_CHANNEL];
  return index;
}

function renderViewer(props: Partial<ComponentProps<typeof RecapViewer>> = {}) {
  return render(<RecapViewer channelId={MINA_ID} slug={MINA_SLUG} year={2026} name="汐月ミナ" avatar={null} palette={DEFAULT_PALETTE} {...props} />);
}

/** A visit that has seen the recap through, so that the index and the year's document are in the browser's cache. */
async function visit() {
  stubFetch(published());
  const view = renderViewer();
  await screen.findByRole("region", { name: "封面" });
  view.unmount();
}

/**
 * The answers of a published recap, with the index held back until `release` is called. A test that looks at the page while it loads releases
 * it when it is done, passed or failed: the data cache shares a request that is on its way, so one that never answered would leave every later
 * test in the file waiting for it.
 */
function holdIndex() {
  let release!: () => void;
  const held = new Promise<Response>((resolve) => { release = () => resolve(new Response(JSON.stringify(recapIndex()))); });
  return { answers: published({ [INDEX_URL]: () => held }), release };
}

const openAt = (url: string) => window.history.replaceState(null, "", url);
const labelsOf = () => screen.getAllByRole("region").map((section) => section.getAttribute("aria-label"));
const notFoundHeading = () => screen.findByRole("heading", { name: NOT_FOUND });
const listedRecaps = () => screen.getAllByRole("listitem").map((item) => item.textContent);

/** Sees every card that is put on the page, so that a test can say that none ever was, however briefly. */
function watchForCards() {
  let seen = false;
  const scan = (records: MutationRecord[]) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node instanceof Element && (node.matches("section[aria-label]") || node.querySelector("section[aria-label]"))) seen = true;
      }
    }
  };
  const observer = new MutationObserver(scan);
  observer.observe(document.body, { childList: true, subtree: true });
  return { seen() { scan(observer.takeRecords()); observer.disconnect(); return seen; } };
}

beforeEach(() => {
  localStorage.clear();
  document.title = "";
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before anything is restored, which takes the spy off `console.error`, and the check comes last: a test that
  // fails does not hand its fetch stub, its clock or its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  build.data = null;
  // No act() warning, no React error, no console noise from any of these tests.
  expect(errors).toEqual([]);
});

describe("the recap viewer", () => {
  it("shows the cards of the recap once it has loaded, counting only the cards it shows", async () => {
    stubFetch(published());
    renderViewer();
    await screen.findByRole("region", { name: "作息" });
    expect(labelsOf()).toEqual(YEAR_LABELS);
    expect(screen.getByText("1 / 14")).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe("汐月ミナ的 2026 直播回顧｜timeline.oshi.tw"));
  });

  it("asks for the index and then the channel's document of the period, and for nothing else", async () => {
    const fetchMock = stubFetch(published());
    renderViewer();
    await screen.findByRole("region", { name: "封面" });
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([INDEX_URL, documentUrl("2026")]);
  });

  it("shows a skeleton while it loads: the avatar's circle and two bars, no spinner and no card", async () => {
    const held = holdIndex();
    stubFetch(held.answers);
    const { container } = renderViewer();
    try {
      expect(screen.getByRole("status")).toHaveTextContent("載入中");
      expect(screen.getByText("載入中")).toHaveClass("sr-only");
      // A circle of 112 px in the palette (PaletteAvatar): without a picture, the initial is the palette's, and not the brand gradient's.
      const avatar = screen.getByTestId("palette-avatar");
      expect(avatar).toHaveClass("h-[112px]", "w-[112px]", "rounded-full", "bg-recap-soft");
      expect(avatar).toHaveTextContent("汐");
      expect(avatar.firstElementChild).toHaveClass("text-recap-strong");
      // The avatar's circle, and the two bars where the lines of text will be.
      expect(container.querySelectorAll("[aria-hidden='true'].rounded-full")).toHaveLength(3);
      expect(container.querySelector("[class*='animate-']")).toBeNull();
      // Spec §6: the skeleton is the light surface of the VTuber, with its dots, and no longer the night.
      expect(container.querySelector(".recap-surface-light")).not.toBeNull();
      expect(container.querySelector(".recap-night")).toBeNull();
      expect(screen.queryByRole("region")).toBeNull();
      expect(screen.queryByRole("heading")).toBeNull();
    } finally {
      held.release();
    }
    await screen.findByRole("region", { name: "封面" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("is that skeleton already in the page's own HTML, before any script runs, in the VTuber's colours", () => {
    const html = renderToString(
      <RecapViewer channelId={MINA_ID} slug={MINA_SLUG} year={2026} name="汐月ミナ" avatar="https://yt3.ggpht.com/mina-fictional=s800" palette={YELLOW} />,
    );
    expect(html).toContain("載入中");
    expect(html).toContain("recap-surface-light");
    expect(html).not.toContain("recap-night");
    expect(html).toContain("https://yt3.ggpht.com/mina-fictional=s800");
    expect(html).toContain(`--recap-light:${YELLOW.light}`);
    expect(html).toContain(`--recap-base:${YELLOW.base}`);
    expect(html).not.toContain("<section");
    expect(html).not.toContain(NOT_FOUND);
  });

  it("sets the palette on the page, so that the skeleton is already in the VTuber's colours", async () => {
    const held = holdIndex();
    stubFetch(held.answers);
    const { container } = renderViewer({ palette: YELLOW });
    try {
      const root = container.firstElementChild as HTMLElement;
      expect(root).toHaveClass("recap-type", "huninn-variable", "nunito-variable");
      expect(root).toContainElement(screen.getByRole("status"));
      expect(root.querySelector(".recap-surface-light")).not.toBeNull();
      const expected: [string, string][] = [
        ["--recap-base", YELLOW.base], ["--recap-on-base", YELLOW.onBase], ["--recap-light", YELLOW.light], ["--recap-soft", YELLOW.soft],
        ["--recap-line", YELLOW.line], ["--recap-strong", YELLOW.strong], ["--recap-ink", YELLOW.ink], ["--recap-deep", YELLOW.deep],
        ["--recap-accent", YELLOW.accent], ["--recap-bar", YELLOW.bar], ["--recap-sky", YELLOW.sky],
        // What the surfaces and the bars read, derived from the palette (spec §6).
        ["--recap-base-share-bg", YELLOW.ink], ["--recap-base-focus", YELLOW.ink],
      ];
      for (const [name, value] of expected) expect(root.style.getPropertyValue(name), name).toBe(value);
    } finally {
      held.release();
    }
    await screen.findByRole("region", { name: "封面" });
  });

  it("is in the palette of the VTuber, not the default one, from the skeleton to the deck", async () => {
    stubFetch(published());
    const { container } = renderViewer({ palette: YELLOW });
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue("--recap-light")).toBe(YELLOW.light);
    await screen.findByRole("region", { name: "封面" });
    // The same element, with the same colours, and the deck inside it.
    expect(container.firstElementChild).toBe(root);
    expect(root.style.getPropertyValue("--recap-light")).toBe(YELLOW.light);
    expect(root.style.getPropertyValue("--recap-light")).not.toBe(DEFAULT_PALETTE.light);
    expect(root).toContainElement(screen.getByRole("main"));
    expect(screen.getByRole("main").closest(".recap-surface-light")).not.toBeNull();
  });

  it("shows a month on ?month=, and says so in the page's title", async () => {
    openAt("/recap/2026/mina?month=11");
    const fetchMock = stubFetch(published());
    renderViewer();
    await screen.findByRole("region", { name: "集點卡" });
    expect(labelsOf()).toEqual(MONTH_LABELS);
    expect(screen.getByText("1 / 9")).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe("汐月ミナ的 2026 年 11 月直播回顧｜timeline.oshi.tw"));
    expect(requestsFor(fetchMock, documentUrl("2026-11"))).toBe(1);
    expect(requestsFor(fetchMock, documentUrl("2026"))).toBe(0);
  });

  it("reads a month with a leading zero, and writes it without one", async () => {
    openAt("/recap/2026/mina?month=09");
    const september: RecapDocument = {
      ...monthDocument(), period: { id: "2026-09", kind: "month", from: "2026-09-01", to: "2026-09-30", tz: "Asia/Taipei", state: "frozen" },
    };
    const index = recapIndex();
    index.periods.push({ ...index.periods[3]!, id: "2026-09", from: "2026-09-01", to: "2026-09-30" });
    stubFetch(published({ [INDEX_URL]: json(index), [documentUrl("2026-09")]: json(september) }));
    renderViewer();
    await screen.findByRole("region", { name: "集點卡" });
    await waitFor(() => expect(document.title).toBe("汐月ミナ的 2026 年 9 月直播回顧｜timeline.oshi.tw"));
  });

  it("moves to the month, and back to the year, when the address changes under it", async () => {
    stubFetch(published());
    renderViewer();
    await screen.findByText("1 / 14");
    act(() => openAt("/recap/2026/mina?month=11"));
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("載入中");
    await screen.findByText("1 / 9");
    expect(labelsOf()).toEqual(MONTH_LABELS);
    await waitFor(() => expect(document.title).toBe("汐月ミナ的 2026 年 11 月直播回顧｜timeline.oshi.tw"));
    act(() => openAt("/recap/2026/mina"));
    await screen.findByText("1 / 14");
    await waitFor(() => expect(document.title).toBe("汐月ミナ的 2026 直播回顧｜timeline.oshi.tw"));
  });

  it("files a card under the channel's main slug, whatever address the page was reached by", async () => {
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; });
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) {
      return this.getAttribute("data-testid") === "recap-scroller" ? 660 : 0;
    });
    openAt("/recap/2026/UCminaFictional000000000");
    stubFetch(published());
    renderViewer({ slug: "mina" });
    await screen.findByRole("region", { name: "封面" });
    const replace = vi.spyOn(window.history, "replaceState");
    const scroller = screen.getByTestId("recap-scroller");
    // The rhythm is the fourth card of the year's deck, after the cover, the tease and the totals.
    scroller.scrollTop = 3 * 660;
    fireEvent.scroll(scroller);
    expect(replace).toHaveBeenLastCalledWith(null, "", "/recap/2026/mina#rhythm");
  });

  it("reads a copy that is still fresh from the cache, without asking the data host again", async () => {
    await visit();
    const fetchMock = stubFetch(published());
    renderViewer();
    await screen.findByRole("region", { name: "封面" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// Spec §6 puts the VTuber's colours on the deck and its skeleton, and leaves the pages that say a recap is not there, or could not be
// read, as they are: the night, with its stars, which the root of the page now wraps as it wraps everything else.
describe("the night of the pages that have no deck", () => {
  it("is kept for a recap that is missing", async () => {
    stubFetch({});
    const { container } = renderViewer({ palette: YELLOW });
    await notFoundHeading();
    expect(container.querySelector(".recap-night")).not.toBeNull();
    expect(container.querySelectorAll("[data-star]")).toHaveLength(9);
    expect(container.querySelector("[class*='recap-surface-']")).toBeNull();
    expect(container.firstElementChild).toHaveClass("recap-type");
    expect(container.firstElementChild!.contains(container.querySelector(".recap-night"))).toBe(true);
  });

  it("is kept for a recap that failed to load", async () => {
    stubFetch({ [INDEX_URL]: status(500) });
    const { container } = renderViewer({ palette: YELLOW });
    await screen.findByText(UNREADABLE);
    expect(container.querySelector(".recap-night")).not.toBeNull();
    expect(container.querySelectorAll("[data-star]")).toHaveLength(9);
    expect(container.querySelector("[class*='recap-surface-']")).toBeNull();
    expect(container.firstElementChild!.contains(container.querySelector(".recap-night"))).toBe(true);
  });
});

describe("a recap that is not there", () => {
  const sameAnswer = `${NOT_FOUND}看所有直播回顧`;

  // UI §5.1: one answer for every cause, so that nobody can read from it why, and an opt-out is not given away.
  it.each<[string, string, Answers]>([
    ["nothing is published yet", "/recap/2026/mina", {}],
    ["nothing is published in that month", "/recap/2026/mina?month=11", { [INDEX_URL]: json({ ...recapIndex(), periods: [] }) }],
    ["the index lists nobody in the year", "/recap/2026/mina", { [INDEX_URL]: json(indexWithoutMina("2026", "2026-11")) }],
    ["the index lists somebody else's recap of the month", "/recap/2026/mina?month=11", { [INDEX_URL]: json(indexWithoutMina("2026-11")) }],
    ["the month is not a month", "/recap/2026/mina?month=13", { [INDEX_URL]: json(indexWithoutMina("2026")) }],
    ["the document of the year is gone though the index still lists it", "/recap/2026/mina",
      { [INDEX_URL]: json(indexOf("2026")), [documentUrl("2026")]: status(404) }],
    ["the document of the month is gone though the index still lists it", "/recap/2026/mina?month=11",
      { [INDEX_URL]: json(indexOf("2026-11")), [documentUrl("2026-11")]: status(404) }],
  ])("says only 找不到這份回顧 and offers the list of recaps when %s", async (_cause, url, answers) => {
    openAt(url);
    stubFetch(answers);
    renderViewer();
    await notFoundHeading();
    expect(screen.getByRole("main").textContent).toBe(sameAnswer);
    expect(screen.getByRole("link", { name: "看所有直播回顧" })).toHaveAttribute("href", "/recap");
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByText("也可以看看")).toBeNull();
    expect(document.title).toBe("");
  });

  it("lists the channel's other recaps under 也可以看看, the latest first, each a plain link to a page of its own", async () => {
    stubFetch({ [INDEX_URL]: json(indexOf("2026-12", "2026-11", "2026-10")) });
    renderViewer();
    await notFoundHeading();
    expect(screen.getByRole("heading", { name: "也可以看看" })).toBeInTheDocument();
    expect(listedRecaps()).toEqual(["2026 年 12 月直播回顧", "2026 年 11 月直播回顧", "2026 年 10 月直播回顧"]);
    expect(screen.getByRole("link", { name: "2026 年 11 月直播回顧" })).toHaveAttribute("href", "/recap/2026/mina?month=11");
    expect(screen.getByRole("link", { name: "2026 年 12 月直播回顧" })).toHaveAttribute("href", "/recap/2026/mina?month=12");
    expect(screen.getByRole("link", { name: "看所有直播回顧" })).toHaveAttribute("href", "/recap");
  });

  it("links to the channel's main slug, whatever address it was asked at", async () => {
    openAt("/recap/2026/UCminaFictional000000000");
    stubFetch({ [INDEX_URL]: json(indexOf("2026-11")) });
    renderViewer({ slug: "mina" });
    await notFoundHeading();
    expect(screen.getByRole("link", { name: "2026 年 11 月直播回顧" })).toHaveAttribute("href", "/recap/2026/mina?month=11");
  });

  it("leaves the period it was asked for out of that list when its document is gone", async () => {
    stubFetch({ [INDEX_URL]: json(indexOf("2026", "2026-11")), [documentUrl("2026")]: status(404) });
    renderViewer();
    await notFoundHeading();
    expect(listedRecaps()).toEqual(["2026 年 11 月直播回顧"]);
  });

  it("lists nobody else's recaps", async () => {
    openAt("/recap/2026/mina?month=12");
    const index = indexOf("2026", "2026-12", "2026-11");
    index.periods.find((period) => period.id === "2026-12")!.channels = [OTHER_CHANNEL];
    stubFetch({ [INDEX_URL]: json(index) });
    renderViewer();
    await notFoundHeading();
    expect(listedRecaps()).toEqual(["2026 直播回顧", "2026 年 11 月直播回顧"]);
    expect(screen.getByRole("link", { name: "2026 直播回顧" })).toHaveAttribute("href", "/recap/2026/mina");
  });

  it("offers every recap when the month is not a month, without asking for a document", async () => {
    openAt("/recap/2026/mina?month=13");
    const fetchMock = stubFetch(published());
    renderViewer();
    await notFoundHeading();
    expect(listedRecaps()).toEqual(ALL_FOUR);
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toEqual([INDEX_URL]);
  });

  it.each(["13", "0", "00", "abc", "", "1.5", "-1", "011", " 1"])("calls ?month=%j not a month", async (month) => {
    openAt(`/recap/2026/mina?month=${encodeURIComponent(month)}`);
    const fetchMock = stubFetch(published());
    renderViewer();
    await notFoundHeading();
    expect(requestsFor(fetchMock, documentUrl("2026"))).toBe(0);
    expect(requestsFor(fetchMock, documentUrl("2026-11"))).toBe(0);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("is that for a year that has no recap yet, as every channel's page for the next year is until it has", async () => {
    stubFetch(published());
    renderViewer({ year: 2027 });
    await notFoundHeading();
    expect(listedRecaps()).toEqual(ALL_FOUR);
  });

  it("says nothing of the cause in a word of its own", async () => {
    stubFetch({});
    renderViewer();
    await notFoundHeading();
    for (const word of ["退出", "未公開", "還沒", "尚未", "沒有", "已經", "刪除", "下架", "因為", "原因"]) {
      expect(document.body.textContent, word).not.toContain(word);
    }
  });
});

describe("a recap that cannot be read", () => {
  it("says 回顧暫時讀不到，請稍後再試 when the index cannot be read, and tries again with a force on 重試", async () => {
    await visit();
    // The index is gone from the cache; the document is not, and it is fresh.
    for (const key of Object.keys(localStorage)) if (key.endsWith("/index.json")) localStorage.removeItem(key);
    const failing = stubFetch(published({ [INDEX_URL]: status(500) }));
    renderViewer();
    await screen.findByText(UNREADABLE);
    expect(screen.queryByRole("region")).toBeNull();
    expect(requestsFor(failing, documentUrl("2026"))).toBe(0);

    const working = stubFetch(published());
    await userEvent.click(screen.getByRole("button", { name: "重試" }));
    await screen.findByRole("region", { name: "封面" });
    expect(screen.queryByText(UNREADABLE)).toBeNull();
    // A copy that was still fresh is asked about all the same: that is what a retry is for.
    expect(requestsFor(working, documentUrl("2026"))).toBe(1);
    expect(requestsFor(working, INDEX_URL)).toBe(1);
  });

  it("shows the skeleton again while a retry is on its way, and can be retried again", async () => {
    stubFetch({ [INDEX_URL]: status(500) });
    renderViewer();
    await screen.findByText(UNREADABLE);
    let release!: (response: Response) => void;
    stubFetch({ [INDEX_URL]: () => new Promise<Response>((resolve) => { release = resolve; }) });
    await userEvent.click(screen.getByRole("button", { name: "重試" }));
    expect(screen.getByRole("status")).toHaveTextContent("載入中");
    expect(screen.queryByText(UNREADABLE)).toBeNull();
    release(new Response("no", { status: 503 }));
    await screen.findByText(UNREADABLE);
    stubFetch(published());
    await userEvent.click(screen.getByRole("button", { name: "重試" }));
    await screen.findByRole("region", { name: "封面" });
  });

  it("gives the retry button a thumb's size, and the message its place in the night", async () => {
    stubFetch({ [INDEX_URL]: status(500) });
    const { container } = renderViewer();
    await screen.findByText(UNREADABLE);
    expect(screen.getByRole("button", { name: "重試" })).toHaveClass("min-h-12");
    expect(container.querySelector(".recap-night")).not.toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(UNREADABLE);
  });

  it.each<[string, Answers]>([
    ["the document cannot be read", { [documentUrl("2026")]: status(500) }],
    ["the document is not JSON", { [documentUrl("2026")]: () => new Response("<html>") }],
    ["the document is not a recap", { [documentUrl("2026")]: json({ version: "2.0.0" }) }],
    ["the index is not an index", { [INDEX_URL]: json({ nothing: true }) }],
    ["the index cannot be read", { [INDEX_URL]: status(503) }],
    ["the network is down", { [INDEX_URL]: () => Promise.reject(new TypeError("Failed to fetch")) }],
  ])("is unreadable when %s", async (_cause, answers) => {
    stubFetch(published(answers));
    renderViewer();
    await screen.findByText(UNREADABLE);
    expect(screen.queryByRole("heading", { name: NOT_FOUND })).toBeNull();
    expect(screen.getByRole("button", { name: "重試" })).toBeInTheDocument();
  });

  it("is unreadable, not broken, when the document lists a card it has no data for", async () => {
    const doc = yearDocument();
    doc.content = null;
    stubFetch(published({ [documentUrl("2026")]: json(doc) }));
    renderViewer();
    await screen.findByText(UNREADABLE);
    expect(screen.getByRole("button", { name: "重試" })).toBeInTheDocument();
  });

  it("is unreadable when none of the cards the document lists is one this page draws", async () => {
    const doc = yearDocument();
    doc.cards = ["songs", "growth"];
    stubFetch(published({ [documentUrl("2026")]: json(doc) }));
    renderViewer();
    await screen.findByText(UNREADABLE);
  });

  it("skips a card of a kind it does not draw, and counts the others", async () => {
    const doc = yearDocument();
    doc.cards = ["cover", "songs", "totals", "growth", "summary"];
    stubFetch(published({ [documentUrl("2026")]: json(doc) }));
    renderViewer();
    await screen.findByRole("region", { name: "封面" });
    expect(labelsOf()).toEqual(["封面", "猜猜看", "直播時數", "收藏卡"]);
    expect(screen.getByText("1 / 4")).toBeInTheDocument();
  });

  // The review of the whole branch: a badge this page has no words for, from a Worker newer than the page, used to make the recap unreadable.
  it("draws the badges it knows, and not one it has no name for, instead of saying that the recap cannot be read", async () => {
    const doc = yearDocument();
    doc.badges = [doc.badges![0]!, { id: "nightOwl" as BadgeId, tier: 1, value: 3, from: null, to: null }, ...doc.badges!.slice(1)];
    stubFetch(published({ [documentUrl("2026")]: json(doc) }));
    renderViewer();
    await screen.findByRole("region", { name: "成就" });
    expect(screen.queryByText(UNREADABLE)).toBeNull();
    expect(labelsOf()).toEqual(YEAR_LABELS);
    const badges = within(screen.getByRole("region", { name: "成就" }));
    expect(badges.getAllByTestId("badge-name").map((name) => name.textContent)).toEqual(["500 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "週年台", "累計 500 場"]);
  });

  // The final review (S1): a document whose badges are all of kinds this page has no words for used to say 「回顧暫時讀不到」 for the whole deck.
  it("draws the deck without the 成就 card, instead of saying that the recap cannot be read, when it knows none of the badges", async () => {
    const doc = yearDocument();
    doc.badges = [
      { id: "nightOwl" as BadgeId, tier: 1, value: 3, from: null, to: null },
      { id: "constructor" as BadgeId, tier: 1, value: 3, from: null, to: null },
    ];
    stubFetch(published({ [documentUrl("2026")]: json(doc) }));
    renderViewer();
    await screen.findByRole("region", { name: "封面" });
    expect(screen.queryByText(UNREADABLE)).toBeNull();
    expect(screen.queryByRole("region", { name: "成就" })).toBeNull();
    expect(labelsOf()).toEqual(YEAR_LABELS.filter((label) => label !== "成就"));
    expect(screen.getByText("1 / 13")).toBeInTheDocument();
  });
});

// Review Focus 4: a recap that was withdrawn after a reader's browser kept a copy of it.
describe("a recap that was withdrawn after it was cached", () => {
  /** After a visit that left the index and the document in the cache, `elapsed` goes by. */
  async function visitAndWait(elapsed: number) {
    await visit();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + elapsed });
  }

  it.each([
    ["ten minutes, when the document is still fresh and the index is not", 10 * MINUTE],
    ["two hours, when neither is fresh", 2 * HOUR],
  ])("shows 找不到這份回顧, and never the cached document, when the index no longer lists the channel after %s", async (_after, elapsed) => {
    await visitAndWait(elapsed);
    const fetchMock = stubFetch(published({ [INDEX_URL]: json(indexWithoutMina("2026", "2026-11")) }));
    const cards = watchForCards();
    renderViewer();
    await notFoundHeading();
    expect(cards.seen()).toBe(false);
    // Nor is it so much as asked for.
    expect(requestsFor(fetchMock, documentUrl("2026"))).toBe(0);
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByText("1 / 14")).toBeNull();
  });

  it("shows 找不到這份回顧 when the index is gone altogether", async () => {
    await visitAndWait(10 * MINUTE);
    stubFetch({ [INDEX_URL]: status(404) });
    const cards = watchForCards();
    renderViewer();
    await notFoundHeading();
    expect(cards.seen()).toBe(false);
  });

  it("shows 找不到這份回顧, and never the cached document, when the index lists the channel but the document is gone", async () => {
    await visitAndWait(2 * HOUR);
    let answer!: (response: Response) => void;
    stubFetch(published({ [documentUrl("2026")]: () => new Promise<Response>((resolve) => { answer = resolve; }) }));
    const cards = watchForCards();
    renderViewer();
    // The stale copy is in the cache, and the data host has not answered yet: the page waits, with its skeleton.
    expect(await screen.findByRole("status")).toHaveTextContent("載入中");
    expect(screen.queryByRole("region")).toBeNull();
    answer(new Response("gone", { status: 404 }));
    await notFoundHeading();
    expect(cards.seen()).toBe(false);
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("shows no cached document when the data host cannot be reached either", async () => {
    await visitAndWait(2 * HOUR);
    stubFetch({ [INDEX_URL]: () => Promise.reject(new TypeError("Failed to fetch")) });
    const cards = watchForCards();
    renderViewer();
    await screen.findByText(UNREADABLE);
    expect(cards.seen()).toBe(false);
  });

  it("shows the document the data host has now, not the one it kept, when both are still published", async () => {
    await visitAndWait(2 * HOUR);
    const renamed = yearDocument();
    renamed.channel.displayName = "汐月ミナ（改名）";
    stubFetch(published({ [documentUrl("2026")]: json(renamed) }));
    renderViewer();
    await screen.findByRole("region", { name: "封面" });
    // The top bar and the cover both carry the name, so it is read where the bar holds it.
    expect(within(screen.getByRole("button", { name: "關閉回顧" }).parentElement!).getByText("汐月ミナ（改名）")).toBeInTheDocument();
  });
});

describe("the not-found state", () => {
  it("lists the recaps it is given, in order, as links, under a heading of its own", () => {
    render(<RecapNotFound others={[{ label: "2026 直播回顧", href: "/recap/2026/mina" }, { label: "2026 年 11 月直播回顧", href: "/recap/2026/mina?month=11" }]} />);
    expect(screen.getByRole("heading", { level: 1, name: NOT_FOUND })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "也可以看看" })).toBeInTheDocument();
    const links = within(screen.getByRole("list")).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/recap/2026/mina", "/recap/2026/mina?month=11"]);
    for (const link of [...links, screen.getByRole("link", { name: "看所有直播回顧" })]) expect(link).toHaveClass("min-h-12");
  });

  it("has no list at all when it is given nothing to list", () => {
    render(<RecapNotFound others={[]} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText("也可以看看")).toBeNull();
  });
});

describe("the page of /recap/404", () => {
  it("says 找不到這份回顧 and links to every recap, with no list of others", () => {
    render(<NotFoundPage />);
    expect(screen.getByRole("heading", { name: NOT_FOUND })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "看所有直播回顧" })).toHaveAttribute("href", "/recap");
    expect(screen.queryByText("也可以看看")).toBeNull();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("is kept out of the search engines, and is titled for what it says", () => {
    expect(notFoundMetadata.robots).toEqual({ index: false });
    expect(notFoundMetadata.title).toBe("找不到這份回顧｜timeline.oshi.tw");
  });

  it("is the night, on its own", () => {
    const { container } = render(<NotFoundPage />);
    expect(container.querySelector(".recap-night")).not.toBeNull();
    expect(container.querySelectorAll("[data-star]")).toHaveLength(9);
  });
});

describe("the page of a recap", () => {
  // A recap page is built only for a channel that the registry has a slug for, so this borrows a registry channel: the slug in the literal
  // is real, and every name and number around it is made up.
  const [FOMIRA_ID, fomira] = Object.entries(channelProfiles).find(([, profile]) => profile.slug === "hitomi")!;

  /** What the build read: an index in which the channel's name is spelled the way its recap spells it. */
  function buildDataListing(id: string, displayName: string): RecapBuildData {
    const index = recapIndex();
    for (const period of index.periods) period.channels = [{ id, displayName }];
    return { index, document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
  }

  beforeEach(() => { build.data = buildDataListing(FOMIRA_ID, "碧Fomira"); });

  it("is a page for every alias of every channel, in every year from the first to the year of the build", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-01T00:00:00+08:00") });
    const params = generateStaticParams();
    expect(params).toHaveLength(2 * channelAliases.size);
    expect(new Set(params.map(({ year, slug }) => `${year}/${slug}`)).size).toBe(params.length);
    for (const [slug] of channelAliases) {
      expect(params).toContainEqual({ year: "2026", slug });
      expect(params).toContainEqual({ year: "2027", slug });
    }
    expect(params).toContainEqual({ year: "2026", slug: "実hitomi" });
  });

  it("builds a year's pages when the year has begun in Taipei, and not before", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-31T15:59:00Z") });
    expect(new Set(generateStaticParams().map(({ year }) => year))).toEqual(new Set(["2026"]));
    vi.setSystemTime(new Date("2026-12-31T16:00:00Z"));
    expect(new Set(generateStaticParams().map(({ year }) => year))).toEqual(new Set(["2026", "2027"]));
  });

  it("makes no page the build did not ask for", () => {
    expect(dynamicParams).toBe(false);
  });

  it("shows an alias on the channel's main slug, under the name its recap goes by, with the avatar of its profile", async () => {
    const page = await RecapPage({ params: Promise.resolve({ year: "2026", slug: "実hitomi" }) });
    expect(page.type).toBe(RecapViewer);
    expect(page.props).toEqual({
      channelId: FOMIRA_ID, slug: "hitomi", year: 2026, name: "碧Fomira", avatar: fomira.avatar, palette: DEFAULT_PALETTE,
    });
    const encoded = await RecapPage({ params: Promise.resolve({ year: "2027", slug: encodeURIComponent("実hitomi") }) });
    expect(encoded.props).toMatchObject({ channelId: FOMIRA_ID, slug: "hitomi", year: 2027 });
    const byId = await RecapPage({ params: Promise.resolve({ year: "2026", slug: FOMIRA_ID }) });
    expect(byId.props).toMatchObject({ channelId: FOMIRA_ID, slug: "hitomi" });
  });

  // The palette was computed before the build, from the avatar (Task 3), and the page hands it to the viewer, so that even the skeleton is in it.
  it("gives the viewer the palette that the build holds for the channel, whichever address the page is for", async () => {
    const asked: string[] = [];
    build.data = { ...buildDataListing(FOMIRA_ID, "碧Fomira"), palette: (channelId) => { asked.push(channelId); return YELLOW; } };
    const page = await RecapPage({ params: Promise.resolve({ year: "2026", slug: "実hitomi" }) });
    expect(page.props).toMatchObject({ channelId: FOMIRA_ID, palette: YELLOW });
    expect(asked).toEqual([FOMIRA_ID]);
    const byId = await RecapPage({ params: Promise.resolve({ year: "2027", slug: FOMIRA_ID }) });
    expect(byId.props).toMatchObject({ palette: YELLOW });
  });

  it("calls a channel by the name of the channel registry until a recap lists it", async () => {
    build.data = buildDataListing("UCotherFictional000000000", "別人");
    const page = await RecapPage({ params: Promise.resolve({ year: "2026", slug: "hitomi" }) });
    expect(page.props).toMatchObject({ name: fomira.name });
  });

  it("titles, links and describes the page for search engines and link previews", async () => {
    const canonical = "https://timeline.oshi.tw/recap/2026/hitomi";
    const title = "碧Fomira的 2026 直播回顧｜timeline.oshi.tw";
    const description = "你推這一年播了多久？點進來看看";
    const metadata = await generateMetadata({ params: Promise.resolve({ year: "2026", slug: "実hitomi" }) });
    expect(metadata).toMatchObject({
      title, description, alternates: { canonical },
      openGraph: { type: "website", locale: "zh_TW", siteName: "timeline.oshi.tw", title, description, url: canonical },
    });
  });

  it("names a year no recap has been published for, the way it names the year that has one", () => {
    expect(recapMetadata(FOMIRA_ID, 2027, buildDataListing(FOMIRA_ID, "碧Fomira"))).toMatchObject({
      title: "碧Fomira的 2027 直播回顧｜timeline.oshi.tw",
      alternates: { canonical: "https://timeline.oshi.tw/recap/2027/hitomi" },
      openGraph: { url: "https://timeline.oshi.tw/recap/2027/hitomi" },
    });
    expect(() => recapMetadata("UCnobodyFictional0000000000", 2026, buildDataListing(FOMIRA_ID, "碧Fomira"))).toThrow("Unknown channel profile");
  });
});

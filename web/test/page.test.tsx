import { applyUrlsLikeNext } from "./next-navigation";
import { isDeepStrictEqual } from "node:util";
import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import Home from "@/app/page";
import TimelinePage from "@/app/components/TimelinePage";
import TimelineLoading from "@/app/components/TimelineLoading";
import type { Snapshot, SnapshotStream } from "@/lib/types";
import { taipeiDayKey } from "@/lib/time";
import fixture from "./fixtures/snapshot.json";
import { BRIGHT, PASTEL, channel } from "./fixtures/timeline";
import { channelPath, channelProfiles } from "@/lib/channel-aliases";
import { NO_LOOKS } from "@/lib/channel-looks";
import { archiveIndexUrl, archiveMonthUrl, SNAPSHOT_URL } from "@/lib/snapshot";
import { json, requestsFor, status, stubFetch } from "./recap/fetch-stub";
import twitchSnapshot from "../public/twitch-sample/snapshot.json";
import twitchIndex from "../public/twitch-sample/archive/index.json";
import twitchMonth from "../public/twitch-sample/archive/2026-10.json";

// The home page is sent what the build knew of the recaps, which the real thing reads from web/.recap-data: whatever the last build left there.
// These tests are about the timeline, so for them nothing is published (the entry points are tested in test/recap/timeline-recap.test.tsx).
vi.mock("@/lib/recap/build-data", async (importOriginal) => {
  const { EMPTY_RECAP_INDEX } = await import("@/lib/recap/data");
  return {
    ...(await importOriginal<typeof import("@/lib/recap/build-data")>()),
    readRecapBuildData: () => ({ index: EMPTY_RECAP_INDEX, document: () => null, listedPalettes: () => ({}), timelineFont: () => null }),
  };
});

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const HOUR = 3_600_000;
/** ISO timestamp offset from the real clock, so fixtures always land on today's rail. */
const at = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
/**
 * A fixed instant inside today's Taipei day (10:00). A plain "two hours ago" would
 * slide into yesterday whenever the suite runs just after midnight, and the forward
 * rail drops finished streams from previous days.
 */
const todayTaipei = () => `${taipeiDayKey(new Date().toISOString())}T02:00:00Z`;
/** Holds the clock that the page reads (`Date.now`) at `iso`, until the `afterEach` above puts it back. */
const clockAt = (iso: string) => vi.spyOn(Date, "now").mockReturnValue(Date.parse(iso));

/**
 * The paragraph whose text, all of it, is `text`. A sentence with a number in it is set in several spans, so that no one text node holds the whole of it
 * and `getByText` with the sentence finds nothing; the text of the paragraph is what a reader reads.
 */
const sentence = (text: string) => (_: string, element: Element | null) => element?.tagName === "P" && element.textContent === text;

/** The VTuber picker's trigger; its name carries the current selection. */
const pickerTrigger = () => screen.getByRole("button", { name: /^VTuber 篩選/ });
async function openPicker() {
  if (!screen.queryByRole("dialog", { name: "選擇 VTuber 或團體" })) await userEvent.click(pickerTrigger());
}
async function pickVTuber(name: string) {
  await openPicker();
  await userEvent.click(screen.getByRole("option", { name }));
}
async function pickGroup(name: string) {
  await openPicker();
  await userEvent.click(screen.getByRole("button", { name }));
}
async function searchFor(text: string) {
  await openPicker();
  await userEvent.type(screen.getByLabelText("搜尋 VTuber"), text);
}
/**
 * The name card's h1, once the card is drawn. Before it the page's one h1 is read and not seen (`sr-only`) and already has the VTuber's name, so a heading that is found by its
 * name is the card's only when it is not that one.
 */
const nameCardHeading = (name: string) => waitFor(() => {
  const heading = screen.getByRole("heading", { level: 1, name });
  expect(heading).not.toHaveClass("sr-only");
  return heading;
});

const filterFixture = {
  version: "1.0.0",
  generated_at: "2026-07-21T18:40:41.302Z",
  heavy_refreshed_at: "2026-07-21T18:40:41.302Z",
  channels: {
    "channel-kotone": {
      name: "琴音",
      handle: "@kotone",
      avatar: null,
      group: "辰光企劃",
      nationality: "TW",
      youtube_subs: 1,
      twvtuber_id: "kotone",
    },
    "channel-fenu": {
      name: "Fenu",
      handle: "@fenu",
      avatar: null,
      group: null,
      nationality: "TW",
      youtube_subs: 1,
      twvtuber_id: "fenu",
    },
  },
  groups: ["辰光企劃"],
  live: [],
  upcoming: [
    {
      videoId: "video-kotone",
      channelId: "channel-kotone",
      title: "琴音的直播",
      thumbnail: null,
      url: "https://example.com/kotone",
      scheduledStart: at(3 * HOUR),
    },
    {
      videoId: "video-fenu",
      channelId: "channel-fenu",
      title: "Fenu 的直播",
      thumbnail: null,
      url: "https://example.com/fenu",
      scheduledStart: at(4 * HOUR),
    },
  ],
  recent: [],
  milestones: [],
} satisfies Snapshot;

/** Three days out, so it stays on the forward rail rather than falling into history. */
const FUTURE_MILESTONE_DATE = at(3 * 24 * HOUR).slice(0, 10);
/** Tomorrow in Taipei, a day that the home page lists ahead: it shows today's and tomorrow's, and no more. */
const TOMORROW_MILESTONE_DATE = taipeiDayKey(at(24 * HOUR));

const typeFilterFixture = {
  ...filterFixture,
  live: [{
    videoId: "video-live",
    channelId: "channel-kotone",
    title: "現在正在直播",
    thumbnail: null,
    url: "https://example.com/live",
    actualStart: at(-HOUR),
  }],
  upcoming: [{
    videoId: "video-upcoming",
    channelId: "channel-fenu",
    title: "稍後預定直播",
    thumbnail: null,
    url: "https://example.com/upcoming",
    scheduledStart: at(3 * HOUR),
  }],
  recent: [{
    videoId: "video-completed",
    channelId: "channel-kotone",
    title: "已完成的直播",
    thumbnail: null,
    url: "https://example.com/completed",
    actualStart: todayTaipei(),
    actualEnd: todayTaipei(),
  }],
  milestones: [{
    channelId: "channel-fenu",
    type: "anniversary",
    date: TOMORROW_MILESTONE_DATE,
  }],
} satisfies Snapshot;

describe("Home page", () => {
  it("shows Twitch history in All and completed-month views under the same VTuber", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(
      url.endsWith("archive/index.json") ? twitchIndex : url.endsWith("2026-10.json") ? twitchMonth : twitchSnapshot,
    )));
    render(<Home />);
    await screen.findByText("直播紀錄 · 無重播");
    expect(screen.getByText("【示範資料】晚安雜談，今天一起聊聊")).toBeInTheDocument();
    await pickVTuber("示範 VTuber");
    await userEvent.click(screen.getByRole("button", { name: "已完成直播" }));
    expect(await screen.findByText("【示範資料】一起蓋一座海邊小屋")).toBeInTheDocument();
    expect(screen.queryByText("【示範資料】晚安雜談，今天一起聊聊")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "前往 Twitch 頻道" })).toHaveAttribute("href", "https://www.twitch.tv/");
  });
  it("shows loading, then loads the snapshot and renders the river + controls", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 })));
    render(<Home />);
    expect(screen.getByText("載入中…")).toBeInTheDocument();
    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    await waitFor(() => expect(screen.getAllByRole("link").length).toBeGreaterThan(0));
  });

  it("shows an error state when the fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    render(<Home />);
    await waitFor(() => expect(screen.getByText(/載入失敗/)).toBeInTheDocument());
  });

  it("retries after an error and loads the river", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    render(<Home />);
    await waitFor(() => expect(screen.getByText(/載入失敗/)).toBeInTheDocument());
    const retryButton = screen.getByRole("button", { name: "重試" });

    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 })));
    await userEvent.click(retryButton);

    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
  });

  it("filters the river by search query", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 })));
    render(<Home />);
    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    const before = screen.getAllByRole("link").length;
    await searchFor("zzzznotarealname");
    await waitFor(() => expect(screen.queryByText(/沒有符合的直播動態/)).toBeInTheDocument());
    expect(screen.queryAllByRole("link").length).toBeLessThan(before);
  });

  it("shows a VTuber by the recap name on cards and in the picker, and finds them by their channel title", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 })));
    const live = fixture.live[0]!;
    const channelTitle = (fixture.channels as Record<string, { name: string }>)[live.channelId]!.name;
    render(<TimelinePage looks={{ names: { [live.channelId]: "測試用名字" }, palettes: {}, font: null }} />);

    const card = (await screen.findByText(live.title)).closest("a")!;
    expect(within(card).getByText("測試用名字")).toBeInTheDocument();
    expect(within(card).queryByText(channelTitle)).not.toBeInTheDocument();

    await searchFor(channelTitle);
    expect(screen.getByRole("option", { name: "測試用名字" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: channelTitle })).not.toBeInTheDocument();
  });

  it("preloads the timeline's font and declares it when the build made one", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 })));
    const FONT = "/fonts/timeline-huninn-0123456789.woff2";
    const fontPreloads = () => [...document.head.querySelectorAll('link[rel="preload"][as="font"]')];
    const faces = () => [...document.querySelectorAll("style")].filter((style) => style.textContent?.includes("Timeline Huninn"));

    // React keeps a preload link in the head after the render that made it, so the page that has no font is the first.
    const withoutFont = render(<TimelinePage looks={{ names: {}, palettes: {}, font: null }} />);
    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    expect(fontPreloads()).toEqual([]);
    expect(faces()).toEqual([]);
    expect(withoutFont.container.firstElementChild).toHaveClass("tl-type");
    withoutFont.unmount();

    const withFont = render(<TimelinePage looks={{ names: {}, palettes: {}, font: FONT }} />);
    // Both are there before the data is: they are asked for outside what waits for the link, so the exported page has them.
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
    expect(withFont.container.firstElementChild).toHaveClass("tl-type");
    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
  });

  describe("a VTuber that only the registry knows, as a link can name one before the data host does", () => {
    const stubSnapshot = () => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 })));
    // A channel of the registry that the fixture's snapshot does not list.
    const id = Object.keys(channelProfiles).find((channelId) => !Object.hasOwn(fixture.channels, channelId))!;

    it("is named by its recap, as the rest are, with the registry's name under it as the channel's title", async () => {
      stubSnapshot();
      window.history.replaceState(null, "", `/?channel=${id}`);
      render(<TimelinePage looks={{ names: { [id]: "測試用名字" }, palettes: {}, font: null }} />);
      const name = await nameCardHeading("測試用名字");
      expect(name.nextElementSibling).toHaveTextContent(channelProfiles[id]!.name);
      // The registry's name is that title and no other word of the page.
      expect(screen.getAllByText(channelProfiles[id]!.name)).toHaveLength(1);
    });

    it("keeps the registry's name when no recap names it, and writes it once", async () => {
      stubSnapshot();
      window.history.replaceState(null, "", `/?channel=${id}`);
      render(<TimelinePage looks={{ names: {}, palettes: {}, font: null }} />);
      const name = await nameCardHeading(channelProfiles[id]!.name);
      expect(name.nextElementSibling).toBeNull();
      expect(screen.getAllByText(channelProfiles[id]!.name)).toHaveLength(1);
    });
  });

  describe("the look of the page", () => {
    // Two channels, c01 and c02, each with a stream to come, so that the page has VTubers to pick between.
    const lookSnapshot = {
      version: "1.0.0",
      generated_at: "2026-12-15T12:30:00.000Z",
      heavy_refreshed_at: "2026-12-15T12:30:00.000Z",
      channels: { c01: channel("c01"), c02: channel("c02") },
      groups: [],
      live: [],
      upcoming: [
        { videoId: "v-c01", channelId: "c01", title: "測試用直播一", thumbnail: null, url: "https://example.test/c01", scheduledStart: at(3 * HOUR) },
        { videoId: "v-c02", channelId: "c02", title: "測試用直播二", thumbnail: null, url: "https://example.test/c02", scheduledStart: at(4 * HOUR) },
      ],
      recent: [],
      milestones: [],
    } satisfies Snapshot;
    const stubLookSnapshot = () => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(lookSnapshot), { status: 200 })));
    /** The page of c01 has a palette, and c02 has none. */
    const looks = { names: {}, palettes: { c01: BRIGHT }, font: null };
    const rootOf = (container: HTMLElement) => container.firstElementChild as HTMLElement;

    it("paints the home page on the house paper, with the night ready behind it for dark mode", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(fixture), { status: 200 })));
      const { container } = render(<Home />);
      const root = rootOf(container);
      expect(root).toHaveAttribute("data-look", "house");
      expect(root).toHaveClass("tl-page", "tl-type");
      // The night is the first thing in the page and stands fixed behind it; only the dark theme shows it.
      const night = root.querySelector(".recap-night")!;
      expect(night).toBe(root.firstElementChild);
      expect(night).toHaveClass("pointer-events-none", "fixed", "inset-0", "-z-10", "hidden", "dark:block");
      expect(night.querySelectorAll("[data-star]")).toHaveLength(9);
      // The roles of the page are the house's, so that what is painted in the base has a colour.
      expect(root.style.getPropertyValue("--recap-base")).toBe("#6B6375");
      expect(root.style.getPropertyValue("--recap-light")).toBe("#F7F5F2");
      // The house's count colours are set by globals.css, and a VTuber's root writes its own on itself as variables. On the house's root such a variable would beat the rule that sets the house's.
      const style = root.getAttribute("style") ?? "";
      expect(style).toContain("--recap-base");
      expect(style).not.toMatch(/--tl-count-/);
      await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    });

    it("paints a VTuber page in the VTuber's colours in its first render, before any data", () => {
      const html = renderToString(<TimelinePage channelId="c01" name="c01" looks={looks} />);
      expect(html).toContain('data-look="vtuber"');
      expect(html).toContain(`--recap-light:${BRIGHT.light}`);
      expect(html).toContain(`--tl-count-bg:${BRIGHT.strong}`);
      expect(html).not.toContain("recap-night");
    });

    it("keeps the house look for a VTuber without a palette, with the neutral roles on the root", () => {
      const html = renderToString(<TimelinePage channelId="c01" name="c01" looks={NO_LOOKS} />);
      expect(html).toContain('data-look="house"');
      expect(html).toContain("--recap-base:#6B6375");
      expect(html).toContain("recap-night");
    });

    it("does not take a property that every object has for the palette of the VTuber", () => {
      for (const id of ["constructor", "toString"]) {
        expect(renderToString(<TimelinePage channelId={id} name={id} looks={looks} />)).toContain('data-look="house"');
      }
    });

    it("takes the colours of the VTuber a ?channel= link picks, once the page reads the link", async () => {
      stubLookSnapshot();
      window.history.replaceState(null, "", "/?channel=c01");
      // The address is read in the browser, so the exported page has no VTuber's colours in it.
      expect(renderToString(<TimelinePage looks={looks} />)).toContain('data-look="house"');
      const { container } = render(<TimelinePage looks={looks} />);
      const root = rootOf(container);
      await waitFor(() => expect(root).toHaveAttribute("data-look", "vtuber"));
      expect(root.style.getPropertyValue("--recap-light")).toBe(BRIGHT.light);
      expect(root.style.getPropertyValue("--tl-count-bg")).toBe(BRIGHT.strong);
      expect(root.querySelector(".recap-night")).toBeNull();
      await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    });

    it("keeps the house look when the VTuber a ?channel= link picks has no palette", async () => {
      stubLookSnapshot();
      window.history.replaceState(null, "", "/?channel=c02");
      const { container } = render(<TimelinePage looks={looks} />);
      await waitFor(() => expect(pickerTrigger()).toHaveTextContent("c02"));
      expect(rootOf(container)).toHaveAttribute("data-look", "house");
      expect(rootOf(container).style.getPropertyValue("--recap-base")).toBe("#6B6375");
      expect(rootOf(container).querySelector(".recap-night")).not.toBeNull();
    });

    it("goes back to the house look when the reader lets the VTuber go, and into another's colours when they pick one", async () => {
      stubLookSnapshot();
      window.history.replaceState(null, "", "/?channel=c01");
      const { container } = render(<TimelinePage looks={{ ...looks, palettes: { c01: BRIGHT, c02: PASTEL } }} />);
      await waitFor(() => expect(rootOf(container).style.getPropertyValue("--recap-light")).toBe(BRIGHT.light));

      await pickVTuber("c02");
      await waitFor(() => expect(rootOf(container).style.getPropertyValue("--recap-light")).toBe(PASTEL.light));
      expect(rootOf(container)).toHaveAttribute("data-look", "vtuber");

      await pickVTuber("全部 VTuber");
      await waitFor(() => expect(rootOf(container)).toHaveAttribute("data-look", "house"));
      expect(rootOf(container).style.getPropertyValue("--recap-light")).toBe("#F7F5F2");
      expect(rootOf(container).querySelector(".recap-night")).not.toBeNull();
    });

    it("keeps a VTuber page in the VTuber's colours once it has read its own address", async () => {
      stubLookSnapshot();
      const [id] = Object.keys(channelProfiles);
      window.history.replaceState(null, "", channelPath(id!)!);
      const { container } = render(<TimelinePage channelId={id} looks={{ ...looks, palettes: { [id!]: BRIGHT } }} />);
      await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
      expect(rootOf(container)).toHaveAttribute("data-look", "vtuber");
      expect(rootOf(container).style.getPropertyValue("--recap-light")).toBe(BRIGHT.light);
    });
  });

  describe("the top bar of the page", () => {
    // A page with one VTuber selected has the way back to all of them where the wordmark is, whichever way the VTuber was chosen: a /v/ page, a ?channel=
    // link, or the picker. The two channels of the filter fixture, each with a stream to come, give the picker someone to choose.
    const stubSnapshot = () => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })));
    const wordmark = () => screen.queryByRole("link", { name: "timeline.oshi.tw 首頁" });
    const wayBack = () => screen.queryByRole("link", { name: "所有 VTuber" });

    it("gives a VTuber's view the way back, from a ?channel= link too", async () => {
      stubSnapshot();
      window.history.replaceState(null, "", "/?channel=channel-kotone");
      render(<TimelinePage looks={NO_LOOKS} />);

      await waitFor(() => expect(pickerTrigger()).toHaveTextContent("琴音"));
      expect(wayBack()).toHaveAttribute("href", "/");
      expect(wordmark()).not.toBeInTheDocument();
    });

    it("has the way back in the static HTML of a /v/ page, and the wordmark in the home page's", () => {
      // The words 所有 VTuber are the picker's as well, once it is there to say them, so it is the header's links that are read, not the page's text.
      const headerLinks = (html: string) => {
        const holder = document.createElement("div");
        holder.innerHTML = html;
        return [...holder.querySelectorAll("header a")].map((link) => link.textContent);
      };

      const vtuber = renderToString(<TimelinePage channelId="channel-kotone" name="琴音" looks={NO_LOOKS} />);
      expect(headerLinks(vtuber)).toEqual(["所有 VTuber"]);
      expect(vtuber).not.toContain("timeline.oshi.tw 首頁");

      const home = renderToString(<TimelinePage looks={NO_LOOKS} />);
      expect(home).toContain("timeline.oshi.tw 首頁");
      expect(headerLinks(home)).toEqual(["timeline.oshi.tw"]);
    });

    it("turns into the way back as the reader picks a VTuber, and into the wordmark again as they let them go", async () => {
      stubSnapshot();
      render(<TimelinePage looks={NO_LOOKS} />);
      await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
      expect(wordmark()).toBeInTheDocument();
      expect(wayBack()).not.toBeInTheDocument();

      await pickVTuber("琴音");
      await waitFor(() => expect(wayBack()).toBeInTheDocument());
      expect(wordmark()).not.toBeInTheDocument();

      await pickVTuber("全部 VTuber");
      await waitFor(() => expect(wordmark()).toBeInTheDocument());
      expect(wayBack()).not.toBeInTheDocument();
    });
  });

  // The button of the picker shows who is live while nobody is chosen (site redesign §7.3): up to three faces, the latest start first, from the snapshot as
  // the page has it, and whichever type is chosen, since the type says what is listed and not who is on air.
  describe("the faces on the picker's button", () => {
    /** Five channels, each live since the hours ago that it is given, and a picture of its own. */
    const onAir = (hoursAgo: Record<string, number>): Snapshot => ({
      ...filterFixture,
      channels: Object.fromEntries(Object.keys(hoursAgo).map((id) => [id, channel(id, { avatar: `https://example.test/${id}.png` })])),
      groups: [],
      live: Object.entries(hoursAgo).map(([id, hours]) => ({
        videoId: `v-${id}`, channelId: id, title: `直播 ${id}`, thumbnail: null, url: `https://example.test/${id}`, actualStart: at(-hours * HOUR),
      })),
      upcoming: [],
    });
    const facesOf = () => [...pickerTrigger().querySelectorAll(".tl-face img")].map((picture) => picture.getAttribute("src"));

    it("shows the faces of three of those who are live, the latest start first, and keeps them when a type is chosen", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(onAir({ c01: 5, c02: 1, c03: 4, c04: 2, c05: 3 })), { status: 200 })));
      render(<TimelinePage looks={NO_LOOKS} />);
      await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());

      expect(facesOf()).toEqual(["https://example.test/c02.png", "https://example.test/c04.png", "https://example.test/c05.png"]);
      expect(pickerTrigger()).toHaveTextContent("所有 VTuber");

      await userEvent.click(screen.getByRole("button", { name: "預定直播" }));
      expect(facesOf()).toEqual(["https://example.test/c02.png", "https://example.test/c04.png", "https://example.test/c05.png"]);
    });

    it("shows no faces when nobody is live, and the chosen VTuber's own ringed face once somebody is chosen", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })));
      render(<TimelinePage looks={NO_LOOKS} />);
      await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());

      expect(pickerTrigger().querySelector(".tl-face")).toBeNull();
      expect(pickerTrigger()).toHaveTextContent("所有 VTuber");

      await pickVTuber("琴音");
      expect(pickerTrigger()).toHaveTextContent("琴音");
      expect(pickerTrigger().querySelector(".tl-face")).toBeNull();
      expect(pickerTrigger().querySelector(".tl-avatar-ring")).not.toBeNull();
    });
  });

  // The page of one VTuber (site redesign §9): their name card, the three numbers under it, and the status sticker. The clock is the moment of the mockups,
  // Tuesday 2026-12-15 at 20:30 in Taipei, so that the day and the month a test names are what they get whenever the suite runs, and every time below is
  // written in Taipei's. The numbers come from the snapshot and from the archive's file for this month, which the page asks for itself.
  describe("a VTuber's page", () => {
    const INDEX_URL = archiveIndexUrl(SNAPSHOT_URL);
    const monthUrl = (month: string) => archiveMonthUrl(INDEX_URL, month);
    const THIS_MONTH = "2026-12";
    const channels = {
      c01: channel("c01", { name: "Test Ch. c01", group: "測試用團體", avatar: "https://example.test/c01.png" }),
      c02: channel("c02"),
    };
    /** A stream of a channel. Its title names it, and its video's id is made of the title. */
    const listed = (id: string, fields: Partial<SnapshotStream> & { title: string }): SnapshotStream => ({
      videoId: `v-${fields.title}`, channelId: id, thumbnail: null, url: `https://example.test/${id}`, ...fields,
    });
    /** A finished stream of c01 that began on `day` of December at 20:00. */
    const finished = (title: string, day: string, month = THIS_MONTH) => listed("c01", {
      title, actualStart: `${month}-${day}T20:00:00+08:00`, actualEnd: `${month}-${day}T22:00:00+08:00`,
    });
    const snapshot: Snapshot = {
      version: "1.0.0", generated_at: "2026-12-15T12:30:00.000Z", heavy_refreshed_at: "2026-12-15T12:30:00.000Z",
      channels, groups: ["測試用團體"],
      live: [
        listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" }),
        listed("c02", { title: "別人在播的直播", actualStart: "2026-12-15T20:10:00+08:00" }),
      ],
      upcoming: [
        listed("c01", { title: "明晚的直播", scheduledStart: "2026-12-16T22:00:00+08:00" }),
        listed("c01", { title: "週五的直播", scheduledStart: "2026-12-18T20:00:00+08:00" }),
        // A stream with no time is not counted among those to come.
        listed("c01", { title: "時間未定的直播" }),
        listed("c02", { title: "別人明晚的直播", scheduledStart: "2026-12-16T21:00:00+08:00" }),
      ],
      recent: [finished("上週的直播", "09"), { ...finished("別人上週的直播", "10"), channelId: "c02" }],
      milestones: [],
    };
    /** The archive's index: this month and last, which have streams of c01, and the month in which c01's first milestone, their debut, is. */
    const archiveIndex = (months: string[] = [THIS_MONTH, "2026-11", "2021-08"]) => ({
      version: "1.0.0", generated_at: "2026-12-15T12:30:00Z", facets: "channel",
      months: months.map((month) => month === "2021-08"
        ? { month, streams: 0, milestones: 1, by_channel: { c01: { streams: 0, milestones: 1 } } }
        : { month, streams: 1, milestones: 0, by_channel: { c01: { streams: 1, milestones: 0 } } }),
    });
    const monthFile = (month: string, streams: SnapshotStream[]) => ({
      version: "1.0.0", generated_at: "2026-12-15T12:30:00Z", month, channels, streams, milestones: [],
    });
    /** December's file: streams of c01 on the 1st and the 3rd, and one of c02 on the 2nd. The 9th and the 15th are in the snapshot. */
    const december = () => json(monthFile(THIS_MONTH, [
      finished("月初的直播", "01"), finished("月初第三天的直播", "03"), { ...finished("別人月初的直播", "02"), channelId: "c02" },
    ]));
    const november = () => json(monthFile("2026-11", [finished("十一月的直播", "20", "2026-11")]));

    /**
     * The data host. The index lists the months that it is given, unless it is told to answer in another way, and a month that is not answered for is a 404, as
     * on the real one.
     */
    function serve(
      answers: Record<string, () => Response | Promise<Response>> = { [THIS_MONTH]: december(), "2026-11": november() },
      months?: string[],
      index: () => Response | Promise<Response> = json(archiveIndex(months)),
    ) {
      return stubFetch({
        [SNAPSHOT_URL]: json(snapshot),
        [INDEX_URL]: index,
        ...Object.fromEntries(Object.entries(answers).map(([month, answer]) => [monthUrl(month), answer])),
      });
    }
    const looks = { names: { c01: "測試用名字" }, palettes: { c01: BRIGHT }, font: null };
    const open = async (path = "/?channel=c01", name = "測試用名字") => {
      clockAt("2026-12-15T20:30:00+08:00");
      window.history.replaceState(null, "", path);
      render(<TimelinePage looks={looks} />);
      return nameCardHeading(name);
    };
    /**
     * The data host with the archive's index held back until the returned function is called. It is let go when the test ends, whatever the test's end: the page
     * keeps a request that is still out for the next one to share, and a test that failed while it held one would leave every test after it waiting for it.
     */
    function serveIndexLater() {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      onTestFinished(() => release());
      serve(undefined, undefined, () => gate.then(() => new Response(JSON.stringify(archiveIndex()))));
      return release;
    }
    /** The three tiles, as number, unit and label. A tile that is still being counted has no number. */
    const tiles = () => [...screen.getByText(/有開台/).closest(".tl-panel")!.parentElement!.children].map((tile) => [
      tile.querySelector(".tl-num-big")?.textContent ?? null, tile.querySelector(".tl-num-big")?.nextElementSibling?.textContent ?? null, tile.lastElementChild!.textContent,
    ]);
    const daysTile = () => screen.getByText(/有開台/).closest(".tl-panel")!;
    const careerTile = () => screen.getByText(/出道到現在/).closest(".tl-panel")!;
    /** The holo card's frame, and the place that it holds under the picture for the debut month, which is the one paragraph of it that is hidden from a screen reader. */
    const holo = () => document.querySelector<HTMLElement>(".tl-holo")!;
    const debutPlace = () => holo().querySelector("p[aria-hidden='true']");
    const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

    it("opens on the name card, the numbers and the status, in the order of the page", async () => {
      const fetchMock = serve();
      const name = await open();

      // The name is the recap's, and the platform's own is under it. The group follows, then the sticker of the status, counted from the live stream's start.
      expect(name.nextElementSibling).toHaveTextContent("Test Ch. c01");
      const column = name.parentElement!;
      expect(within(column).getByText("測試用團體")).toBeInTheDocument();
      expect(column).toHaveTextContent("直播中 · 26 分");
      // The debut month is the earliest month of the archive with a milestone of theirs, written on the card with the picture.
      const card = screen.getByTestId("palette-avatar");
      expect(card.querySelector("img")).toHaveAttribute("src", "https://example.test/c01.png");
      expect(screen.getByText("2021.08 出道")).toBeInTheDocument();

      // Their days this month: the 1st and the 3rd from the archive's file, the 9th and today from the snapshot. The 2nd is c02's. Their streams to come: two, and
      // the stream with no time is not one of them. Their years since the debut.
      await waitFor(() => expect(tiles()).toEqual([["4", "天", "12 月有開台"], ["2", "場", "接下來"], ["5", "年", "出道到現在"]]));
      // The file of this month is asked for once, though the page asks for it twice: for the numbers, and for the history that opens on it.
      expect(requestsFor(fetchMock, monthUrl(THIS_MONTH))).toBe(1);

      // The block that the card and the numbers replace is gone, and the page has no other h1: the name is its heading.
      expect(screen.queryByText("直播動態與重要里程碑")).not.toBeInTheDocument();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      // The header, the card, the numbers, and then the filters.
      const header = screen.getByRole("banner");
      const numbers = daysTile().parentElement!;
      expect(header.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(name.compareDocumentPosition(numbers) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(numbers.compareDocumentPosition(pickerTrigger()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    // The one h1 of the page is the name card's, and the card is drawn with the data. Until it is, when the data cannot be had, and where the VTuber is not known, an h1 that is read and not
    // seen is in its place, and it goes when the card comes, so that the page has one h1 all the way: the VTuber's name where the page has it, and the site's name where it does not.
    describe("its heading where there is no name card", () => {
      /** Each h1 of the page, as its words and whether it is read and not seen. */
      const headings = () => screen.getAllByRole("heading", { level: 1 }).map((heading) => [heading.textContent, heading.classList.contains("sr-only")]);

      it("is the VTuber's name while the page loads, and the card's when it is drawn", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        onTestFinished(() => release());
        stubFetch({
          [SNAPSHOT_URL]: () => gate.then(json(snapshot)),
          [INDEX_URL]: json(archiveIndex()),
          [monthUrl(THIS_MONTH)]: december(),
          [monthUrl("2026-11")]: november(),
        });
        window.history.replaceState(null, "", "/?channel=c01");
        render(<TimelinePage looks={looks} />);

        expect(screen.getByText("載入中…")).toBeInTheDocument();
        expect(headings()).toEqual([["測試用名字", true]]);

        await act(async () => { release(); });
        await screen.findByText("Test Ch. c01");
        expect(headings()).toEqual([["測試用名字", false]]);
      });

      it("is there when the data cannot be had", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
        window.history.replaceState(null, "", "/?channel=c01");
        render(<TimelinePage looks={looks} />);

        await screen.findByText("載入失敗，請稍後再試。");
        expect(headings()).toEqual([["測試用名字", true]]);
      });

      it("is the site's name where the VTuber is not known, since the page has no name to give them", async () => {
        serve();
        window.history.replaceState(null, "", "/?channel=c03");
        render(<TimelinePage looks={looks} />);

        await screen.findByText(/找不到這個 VTuber/);
        expect(headings()).toEqual([["timeline.oshi.tw", true]]);
      });

      it("is the registry's name for a VTuber that no recap names, which is the name that the exported page says", () => {
        const [id] = Object.keys(channelProfiles);
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        onTestFinished(() => release());
        vi.stubGlobal("fetch", vi.fn(() => gate.then(() => new Response("no", { status: 500 }))));
        window.history.replaceState(null, "", channelPath(id!)!);
        render(<TimelinePage channelId={id} name={channelProfiles[id!]!.name} looks={{ names: {}, palettes: {}, font: null }} />);

        expect(headings()).toEqual([[channelProfiles[id!]!.name, true]]);
      });

      it("is the home page's own, its wordmark, where no VTuber is picked: the page has no other", () => {
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        onTestFinished(() => release());
        vi.stubGlobal("fetch", vi.fn(() => gate.then(() => new Response("no", { status: 500 }))));
        render(<TimelinePage looks={looks} />);

        expect(screen.getByText("載入中…")).toBeInTheDocument();
        expect(headings()).toEqual([["timeline.oshi.tw", false]]);
      });
    });

    it("counts the numbers of the VTuber who is chosen, and those of the next one when another is chosen", async () => {
      // The index counts the stream of c02 that this month's file has, as the archive's would.
      const counted = archiveIndex();
      serve(undefined, undefined, json({
        ...counted,
        months: counted.months.map((month) => month.month === THIS_MONTH
          ? { ...month, streams: 2, by_channel: { ...month.by_channel, c02: { streams: 1, milestones: 0 } } }
          : month),
      }));
      await open();
      await waitFor(() => expect(tiles()[1]).toEqual(["2", "場", "接下來"]));

      await pickVTuber("c02");
      const other = await nameCardHeading("c02");
      expect(other.parentElement).toHaveTextContent("直播中 · 20 分");
      // c02 has one stream to come and no debut that the archive knows, so there are two tiles: the days, and the streams to come. Their days are the 2nd, from
      // the file of this month that the page has read already, the 10th and today.
      await waitFor(() => expect(tiles()).toEqual([["3", "天", "12 月有開台"], ["1", "場", "接下來"]]));
    });

    it("reads this month's archive for the days a VTuber streamed, while history shows another month", async () => {
      const fetchMock = serve();
      await open(`/?channel=c01&month=2026-11`);

      // History is on November and says so; December's streams are not in it, for all that the page has read the file.
      expect(await screen.findByText("十一月的直播")).toBeInTheDocument();
      await waitFor(() => expect(tiles()[0]).toEqual(["4", "天", "12 月有開台"]));
      expect(screen.queryByText("月初的直播")).not.toBeInTheDocument();
      // Each file is asked for once. December's is the numbers', and November's is the history's.
      expect(requestsFor(fetchMock, monthUrl(THIS_MONTH))).toBe(1);
      expect(requestsFor(fetchMock, monthUrl("2026-11"))).toBe(1);
    });

    it("does not read this month's archive on a page that is no VTuber's", async () => {
      const fetchMock = serve();
      clockAt("2026-12-15T20:30:00+08:00");
      window.history.replaceState(null, "", "/?type=recent&month=2026-11");
      render(<TimelinePage looks={looks} />);
      expect(await screen.findByText("十一月的直播")).toBeInTheDocument();
      await settle();
      expect(requestsFor(fetchMock, monthUrl(THIS_MONTH))).toBe(0);
      expect(screen.queryByText(/有開台/)).not.toBeInTheDocument();
    });

    it("holds a place for the days until the file comes, and shows no 0 first", async () => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      // Let go at the end of the test, as serveIndexLater's is: a request left out would hold the tests after this one.
      onTestFinished(() => release());
      serve({ [THIS_MONTH]: () => gate.then(() => new Response(JSON.stringify(monthFile(THIS_MONTH, [finished("月初的直播", "01")])))), "2026-11": november() });
      await open("/?channel=c01&month=2026-11");

      await waitFor(() => expect(daysTile()).toBeInTheDocument());
      expect(daysTile().querySelector(".sr-only")).toHaveTextContent("讀取中");
      expect(daysTile().querySelector(".tl-num-big")).toBeNull();
      // The other two are known: they do not wait for the file.
      expect(tiles().slice(1)).toEqual([["2", "場", "接下來"], ["5", "年", "出道到現在"]]);

      await act(async () => { release(); });
      // The 1st, the 9th and today.
      await waitFor(() => expect(tiles()[0]).toEqual(["3", "天", "12 月有開台"]));
      expect(daysTile().querySelector(".sr-only")).toBeNull();
    });

    it("keeps the place when this month's archive cannot be read, and says nothing of it", async () => {
      const unhandled: unknown[] = [];
      const note = (reason: unknown) => { unhandled.push(reason); };
      process.on("unhandledRejection", note);
      try {
        const fetchMock = serve({ [THIS_MONTH]: status(500), "2026-11": november() });
        await open("/?channel=c01&month=2026-11");

        await waitFor(() => expect(requestsFor(fetchMock, monthUrl(THIS_MONTH))).toBe(1));
        await settle();
        // No 0, no number counted from the snapshot alone: the days of the month that the file would have told are not known.
        expect(daysTile().querySelector(".sr-only")).toHaveTextContent("讀取中");
        expect(daysTile().querySelector(".tl-num-big")).toBeNull();
        // The rest of the page is there, and no error is shown for a number that is a tile.
        expect(tiles().slice(1)).toEqual([["2", "場", "接下來"], ["5", "年", "出道到現在"]]);
        expect(screen.getByText("十一月的直播")).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(unhandled).toEqual([]);
      } finally {
        process.off("unhandledRejection", note);
      }
    });

    it("counts from the snapshot alone while the archive has no file for this month yet", async () => {
      const fetchMock = serve({ "2026-11": november() }, ["2026-11", "2021-08"]);
      await open("/?channel=c01&month=2026-11");

      // The 9th and today: no file is listed, so none is asked for, and no place is held for one.
      await waitFor(() => expect(tiles()[0]).toEqual(["2", "天", "12 月有開台"]));
      expect(requestsFor(fetchMock, monthUrl(THIS_MONTH))).toBe(0);
    });

    // An index that counts by channel says which VTuber has streams in which month's file, so a month that it counts no stream of theirs in has no day of theirs to count: the file is not asked for.
    it("does not read this month's archive when the index counts no stream of the VTuber in it, and counts the days from the snapshot", async () => {
      const fetchMock = serve();
      await open("/?channel=c02", "c02");

      // The index counts c01's streams only. The 10th and today are c02's, from the snapshot; the file has a stream of theirs on the 2nd as well, and it is not read, so that day is not counted.
      await waitFor(() => expect(tiles()[0]).toEqual(["2", "天", "12 月有開台"]));
      await settle();
      expect(requestsFor(fetchMock, monthUrl(THIS_MONTH))).toBe(0);
    });

    // The archive can take a stream out of a month. Once what the page has is no longer fresh, it asks for the index and this month's file again, and the file may
    // be the slower to come. An index that counts no stream of the VTuber in this month any more is not outdone by the file that the page held before it: the file
    // is not waited for then, so the days are the snapshot's, and no day of the old file is counted.
    it("stops counting the days of this month's file once a fresh index counts no stream of the VTuber in it", async () => {
      const counted = archiveIndex();
      const taken = { ...counted, months: counted.months.map((month) => month.month === THIS_MONTH ? { ...month, by_channel: { c02: { streams: 1, milestones: 0 } } } : month) };
      const theirs = { ...finished("別人月初的直播", "02"), channelId: "c02" };
      let index: object = counted;
      let december: () => Response | Promise<Response> = json(monthFile(THIS_MONTH, [finished("月初的直播", "01"), finished("月初第三天的直播", "03"), theirs]));
      const fetchMock = serve({ [THIS_MONTH]: () => december(), "2026-11": november() }, undefined, () => json(index)());
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      try {
        // History is on November, so the numbers are what reads December's file.
        await open("/?channel=c01&month=2026-11");
        // The 1st and the 3rd from the file, the 9th and today from the snapshot.
        await waitFor(() => expect(tiles()[0]).toEqual(["4", "天", "12 月有開台"]));

        // c01's streams of December are taken out. The index that says so comes at once, and the file that says so is held until the index has been read.
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        onTestFinished(() => release());
        index = taken;
        december = () => gate.then(() => json(monthFile(THIS_MONTH, [theirs]))());
        clockAt("2026-12-15T20:36:00+08:00");
        await act(async () => { vi.advanceTimersByTime(60_000); });
        await waitFor(() => expect(requestsFor(fetchMock, INDEX_URL)).toBe(2));
        await settle();
        await act(async () => { release(); });
        await settle();

        // The 9th and today, from the snapshot.
        expect(tiles()[0]).toEqual(["2", "天", "12 月有開台"]);
      } finally {
        vi.useRealTimers();
      }
    });

    // The index counts a VTuber's milestones in a month as it counts their streams, and a milestone is no day of theirs: a month in which it counts only a milestone of theirs has nothing for the days.
    it("does not read this month's archive when the index counts only a milestone of the VTuber in it", async () => {
      const counted = archiveIndex();
      const served = {
        ...counted,
        months: counted.months.map((month) => month.month === THIS_MONTH
          ? { ...month, milestones: 1, by_channel: { ...month.by_channel, c02: { streams: 0, milestones: 1 } } }
          : month),
      };
      const fetchMock = serve(undefined, undefined, json(served));
      // The type is 直播中, so that history, which would read the file for the milestone, is not on this month.
      await open("/?channel=c02&type=live", "c02");

      await waitFor(() => expect(tiles()[0]).toEqual(["2", "天", "12 月有開台"]));
      await settle();
      expect(requestsFor(fetchMock, monthUrl(THIS_MONTH))).toBe(0);
    });

    // Counts that are not there, or that do not add up to the months' totals, say nothing of a VTuber. The page takes such an index for one without `facets` (a month of it may still carry
    // its counts), and the file is read whenever the index lists the month.
    it.each([
      ["the index does not count by channel", () => ({ ...archiveIndex(), facets: undefined })],
      ["the counts of the index by channel do not add up", () => ({ ...archiveIndex(), months: archiveIndex().months.map((month) => ({ ...month, streams: month.streams + 1 })) })],
    ])("still reads this month's archive when %s", async (_, served) => {
      const fetchMock = serve(undefined, undefined, json(served()));
      await open("/?channel=c02", "c02");

      // The 2nd, from the file that was read, and the 10th and today from the snapshot.
      await waitFor(() => expect(tiles()[0]).toEqual(["3", "天", "12 月有開台"]));
      expect(requestsFor(fetchMock, monthUrl(THIS_MONTH))).toBe(1);
    });

    // The debut month is in the archive's index, and the index and the snapshot are read side by side, so the snapshot may be the first to come. Until the index has
    // answered it is not known whether a VTuber has a debut, so the row does not have two tiles that become three: the third is held, as the days' is.
    it("holds a third place for the years since the debut until the archive's index has answered, and fills it in then", async () => {
      const release = serveIndexLater();
      await open();

      // The streams to come are the snapshot's and are there. The days wait for the index, as the years do, and the row already has its three tiles.
      await waitFor(() => expect(tiles()).toEqual([[null, null, "12 月有開台"], ["2", "場", "接下來"], [null, null, "出道到現在"]]));
      expect(careerTile().parentElement).toHaveClass("grid-cols-3");
      expect(careerTile().querySelector(".sr-only")).toHaveTextContent("讀取中");
      expect(careerTile().querySelector(".tl-num-big")).toBeNull();

      await act(async () => { release(); });
      await waitFor(() => expect(tiles()).toEqual([["4", "天", "12 月有開台"], ["2", "場", "接下來"], ["5", "年", "出道到現在"]]));
      expect(careerTile().querySelector(".sr-only")).toBeNull();
    });

    it("leaves the third tile out only once the archive's index has said that a VTuber has no debut, and then has two tiles", async () => {
      const release = serveIndexLater();
      await open("/?channel=c02", "c02");

      // c02 has no milestone in the archive, which the page cannot know before the index comes.
      await waitFor(() => expect(tiles()).toEqual([[null, null, "12 月有開台"], ["1", "場", "接下來"], [null, null, "出道到現在"]]));
      expect(careerTile().parentElement).toHaveClass("grid-cols-3");

      await act(async () => { release(); });
      // Their days are the 10th and today, the snapshot's: the index counts no stream of theirs in this month, so the file is not read.
      await waitFor(() => expect(tiles()).toEqual([["2", "天", "12 月有開台"], ["1", "場", "接下來"]]));
      expect(screen.queryByText(/出道到現在/)).not.toBeInTheDocument();
      expect(daysTile().parentElement).toHaveClass("grid-cols-2");
    });

    it("keeps the third place, as the days' place, when the archive's index cannot be read", async () => {
      const fetchMock = serve(undefined, undefined, status(500));
      await open();

      await waitFor(() => expect(requestsFor(fetchMock, INDEX_URL)).toBe(1));
      await settle();
      // Neither a number counted from what the page has nor a tile that is left out: what the index would have told is not known.
      expect(tiles()).toEqual([[null, null, "12 月有開台"], ["2", "場", "接下來"], [null, null, "出道到現在"]]);
      expect(careerTile().querySelector(".sr-only")).toHaveTextContent("讀取中");
    });

    // The debut month is written at the foot of the holo card, in the frame of the picture, and it too comes with the archive's index. A line that is drawn when the
    // index answers makes the frame a line taller then, which the eye sees as the picture jumping, so its place is held as the third tile's is.
    it("holds the place of the debut month under the picture until the archive's index has answered, and writes it then", async () => {
      const release = serveIndexLater();
      await open();

      // Nothing says yet whether there is a debut, so there is a place and no word.
      await waitFor(() => expect(debutPlace()).not.toBeNull());
      expect(holo()).not.toHaveTextContent("出道");

      await act(async () => { release(); });
      await waitFor(() => expect(holo()).toHaveTextContent("2021.08 出道"));
      expect(debutPlace()).toBeNull();
    });

    it("keeps the place of the debut month when the archive's index cannot be read", async () => {
      const fetchMock = serve(undefined, undefined, status(500));
      await open();

      await waitFor(() => expect(requestsFor(fetchMock, INDEX_URL)).toBe(1));
      await settle();
      // What the index would have said is not known for good: the place stays, and no month is written that is not known.
      expect(debutPlace()).not.toBeNull();
      expect(holo()).not.toHaveTextContent("出道");
    });

    it("leaves neither the line nor its place for a VTuber with no debut month", async () => {
      const release = serveIndexLater();
      await open("/?channel=c02", "c02");

      // Until the index has answered, nothing says that c02 has no debut, so the place is held for them as for any VTuber.
      await waitFor(() => expect(debutPlace()).not.toBeNull());

      await act(async () => { release(); });
      // c02 has no milestone in the archive: the row is two tiles then, and the card has no line and no place for one, only the picture. Their days are the snapshot's, as the
      // index counts no stream of theirs in this month.
      await waitFor(() => expect(tiles()).toEqual([["2", "天", "12 月有開台"], ["1", "場", "接下來"]]));
      expect(debutPlace()).toBeNull();
      expect(holo()).not.toHaveTextContent("出道");
      expect(holo().children).toHaveLength(1);
    });
  });

  it("returns to the top of the results after a filter change made far down the rail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(typeFilterFixture), { status: 200 })),
    );
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "預定直播" })).toBeInTheDocument());
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");

    // Still near the top: the new results are already in view, so nothing moves.
    await userEvent.click(screen.getByRole("button", { name: "預定直播" }));
    expect(scroll).not.toHaveBeenCalled();

    // Scrolled far down the rail: jump back so the new results start in view.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -2000, 300, 40));
    await userEvent.click(screen.getByRole("button", { name: "重要里程碑" }));
    expect(scroll).toHaveBeenCalledWith({ block: "start" });
  });

  // The jump goes to a marker that stands right over the sticky bar, with the margin that the bar rests at (`top-2`, 8 px), so that the bar sits where it sticks and the results start under it.
  it("jumps to a marker that rests the bar where it sticks, 8 px from the top", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(typeFilterFixture), { status: 200 })),
    );
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "預定直播" })).toBeInTheDocument());
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -2000, 300, 40));

    await userEvent.click(screen.getByRole("button", { name: "重要里程碑" }));
    const marker = scroll.mock.contexts[0] as Element;
    expect(marker).toHaveAttribute("aria-hidden", "true");
    expect(marker).toHaveClass("scroll-mt-2");
    expect(marker.nextElementSibling).toHaveClass("tl-bar");
  });

  it("offers a way back from a type with nothing in it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })),
    );
    window.history.replaceState(null, "", "/?type=live");
    render(<Home />);
    await waitFor(() => expect(screen.getByText("目前沒有符合的直播動態")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "改看所有 VTuber" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "改看全部類型" }));

    expect(screen.getByRole("link", { name: /琴音的直播/ })).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });

  it("offers a way back from a search with nothing in it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })),
    );
    window.history.replaceState(null, "", "/?q=zzzznotarealname&type=upcoming");
    render(<Home />);
    await waitFor(() => expect(screen.getByText("目前沒有符合的直播動態")).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "改看所有 VTuber" }));

    expect(screen.getByRole("link", { name: /Fenu 的直播/ })).toBeInTheDocument();
    expect(window.location.search).toBe("?type=upcoming");
  });

  it("filters the river by VTuber and restores every channel", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })),
    );
    render(<Home />);

    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    expect(screen.getByRole("link", { name: /琴音的直播/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Fenu 的直播/ })).toBeInTheDocument();

    await pickVTuber("琴音");

    // On their page their stream is the first that is listed, so it is the big card: its title is no link, and the way to the stream is its button.
    expect(screen.getByText("琴音的直播").closest(".tl-card-big")).not.toBeNull();
    expect(screen.getByRole("link", { name: "先去等" })).toHaveAttribute("href", "https://example.com/kotone");
    expect(screen.queryByRole("link", { name: /Fenu 的直播/ })).not.toBeInTheDocument();
    expect(pickerTrigger()).toHaveTextContent("琴音");

    await pickVTuber("全部 VTuber");

    expect(screen.getByRole("link", { name: /琴音的直播/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Fenu 的直播/ })).toBeInTheDocument();
  });

  it("finds a VTuber by search, then lets the search go once one is chosen", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })),
    );
    render(<Home />);
    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());

    await searchFor("fen");
    expect(screen.queryByRole("option", { name: "琴音" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Enter}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(pickerTrigger()).toHaveTextContent("Fenu");
    expect(new URLSearchParams(window.location.search).get("channel")).toBe("channel-fenu");
    expect(new URLSearchParams(window.location.search).has("q")).toBe(false);
  });

  it("clears the VTuber and company together from the picker", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })),
    );
    window.history.replaceState(null, "", "/?group=%E8%BE%B0%E5%85%89%E4%BC%81%E5%8A%83&channel=channel-kotone");
    render(<Home />);
    await waitFor(() => expect(pickerTrigger()).toHaveTextContent("琴音"));

    await userEvent.click(screen.getByRole("button", { name: "清除 VTuber 與團體篩選" }));

    expect(window.location.search).toBe("");
    expect(screen.getByRole("link", { name: /Fenu 的直播/ })).toBeInTheDocument();
  });

  it("filters by company, narrows VTuber choices, and clears an incompatible VTuber selection", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })),
    );
    render(<Home />);

    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    await pickGroup("辰光企劃");

    expect(screen.getByRole("link", { name: /琴音的直播/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Fenu 的直播/ })).not.toBeInTheDocument();

    // The picker stays open on the company's members.
    expect(screen.getByRole("option", { name: "琴音" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Fenu" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: "琴音" }));
    expect(pickerTrigger()).toHaveTextContent("琴音");

    // Re-picking the same company must not disturb the channel selection.
    await pickGroup("辰光企劃");
    expect(pickerTrigger()).toHaveTextContent("琴音");

    await pickGroup("個人勢");

    expect(screen.queryByRole("link", { name: /琴音的直播/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Fenu 的直播/ })).toBeInTheDocument();
    expect(pickerTrigger()).toHaveTextContent("個人勢");
    expect(pickerTrigger()).not.toHaveTextContent("琴音");

    await pickGroup("全部團體");
    expect(screen.getByRole("link", { name: /琴音的直播/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Fenu 的直播/ })).toBeInTheDocument();
  });

  it("switches to a company typed into the search", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })),
    );
    render(<Home />);
    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());

    await searchFor("辰光");
    await userEvent.click(screen.getByRole("option", { name: "辰光企劃" }));

    const params = new URLSearchParams(window.location.search);
    expect(params.get("group")).toBe("辰光企劃");
    expect(params.has("q")).toBe(false);
    expect(screen.getByRole("link", { name: /琴音的直播/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Fenu 的直播/ })).not.toBeInTheDocument();
  });

  it("shows a search that still narrows a linked VTuber", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })),
    );
    window.history.replaceState(null, "", "/?channel=channel-fenu&q=%E7%90%B4");
    render(<Home />);

    await waitFor(() => expect(pickerTrigger()).toHaveTextContent("Fenu"));
    expect(pickerTrigger()).toHaveTextContent("「琴」");
  });

  it("shows current activity and expanded history together in all types", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(typeFilterFixture), { status: 200 })),
    );
    render(<Home />);

    await waitFor(() => expect(screen.getByRole("button", { name: "正在直播" })).toBeInTheDocument());
    // Three sections, in this order: what is live, what is ahead, and history.
    const live = screen.getByRole("region", { name: /正在直播/ });
    const ahead = screen.getByRole("region", { name: /接下來/ });
    expect(within(live).getByText("現在正在直播")).toBeInTheDocument();
    expect(within(ahead).getByText("稍後預定直播")).toBeInTheDocument();
    expect(within(ahead).getByText("出道週年")).toBeInTheDocument();
    const history = await screen.findByRole("region", { name: /歷史紀錄/ });
    expect(within(history).getByText("已完成的直播")).toBeInTheDocument();
    expect(live.compareDocumentPosition(ahead) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ahead.compareDocumentPosition(history) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // What these three replace: one section for both, and the rows that folded a day's finished streams away.
    expect(screen.queryByRole("region", { name: /直播與預定活動/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /今天稍早/ })).not.toBeInTheDocument();
  });

  // The sections of the rail (site redesign §8): what is live, what is ahead, and history. The clock is the moment of the mockups, Tuesday 2026-12-15 at
  // 20:30 in Taipei, so that the day a test names is the day it gets whenever the suite runs, and every time below is written in Taipei's.
  describe("the sections of the rail", () => {
    const company = { group: "測試用團體" };
    const channels = { c01: channel("c01", company), c02: channel("c02", company), c03: channel("c03") };
    const snapshotOf = (parts: Partial<Snapshot>): Snapshot => ({
      version: "1.0.0", generated_at: "2026-12-15T12:30:00.000Z", heavy_refreshed_at: "2026-12-15T12:30:00.000Z",
      channels, groups: [company.group], live: [], upcoming: [], recent: [], milestones: [], ...parts,
    });
    /** A stream of the channel. Its title names it, so that a test reads which one it is, and its video's id is made of the title. */
    const listed = (id: string, fields: Partial<SnapshotStream> & { title: string }): SnapshotStream => ({
      videoId: `v-${fields.title}`, channelId: id, thumbnail: null, url: `https://example.test/${id}`, ...fields,
    });
    const stubSnapshot = (snapshot: Snapshot) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(snapshot), { status: 200 })));
    /** The words on the stickers of a section, in order. */
    const stickers = (section: HTMLElement) => [...section.querySelectorAll(".tl-sticker")].map((sticker) => sticker.textContent);
    /** The titles of the streams that a section lists, in order. */
    const titles = (section: HTMLElement) => within(section).getAllByRole("link").map((link) => link.querySelector(".tl-card-title")!.textContent);
    /** The title of a milestone's card: the VTuber and what the day is. */
    const milestoneCard = (text: string) => (_: string, element: Element | null) => element?.classList.contains("tl-card-title") === true && element.textContent === text;

    it("lists what is live under 正在直播, the latest start first, with how many are live", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        live: [
          // The one with the most watching began first: the order is by start, and not by who is watching.
          listed("c01", { title: "最早開的直播", actualStart: "2026-12-15T18:26:00+08:00", concurrentViewers: 900 }),
          listed("c02", { title: "最晚開的直播", actualStart: "2026-12-15T20:04:00+08:00", concurrentViewers: 10 }),
          listed("c03", { title: "中間開的直播", actualStart: "2026-12-15T19:10:00+08:00", concurrentViewers: 300 }),
        ],
      }));
      render(<Home />);

      const live = await screen.findByRole("region", { name: /正在直播/ });
      expect(titles(live)).toEqual(["最晚開的直播", "中間開的直播", "最早開的直播"]);
      // Each row says when its stream began, and the heading says how many are live.
      expect(within(live).getAllByText(/^\d\d:\d\d$/).map((clock) => clock.textContent)).toEqual(["20:04", "19:10", "18:26"]);
      expect(within(live).getByRole("heading")).toHaveAccessibleName("正在直播3場");
      expect(within(live).getByText("3")).toHaveClass("tl-num-big");
      // What is live is live now, so no day is written on it.
      expect(stickers(live)).toEqual([]);
    });

    it("keeps 正在直播 and says nobody is live when nobody is", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({ upcoming: [listed("c01", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })] }));
      render(<Home />);

      const live = await screen.findByRole("region", { name: "正在直播" });
      expect(within(live).getByText("現在沒有人在播")).toBeInTheDocument();
      // The words alone: a sticker would count nobody.
      expect(live.querySelector(".tl-num-big")).toBeNull();
      expect(within(live).queryByRole("link")).not.toBeInTheDocument();
    });

    it("counts what is live in the site's pink on the home page, and in the VTuber's base on their page", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({ live: [listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" })] }));
      const home = render(<Home />);
      const onHome = (await screen.findByRole("region", { name: /正在直播/ })).querySelector(".tl-num-big");
      expect(onHome).toHaveClass("bg-[var(--tl-count-bg)]", "text-[var(--tl-count-fg)]");
      home.unmount();

      window.history.replaceState(null, "", "/?channel=c01");
      render(<Home />);
      const onPage = (await screen.findByRole("region", { name: /正在直播/ })).querySelector(".tl-num-big");
      expect(onPage).toHaveClass("bg-recap-base", "text-recap-on-base");
    });

    it("shows only today and tomorrow ahead on the home page, and a way to the rest that keeps the group", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        upcoming: [
          listed("c01", { title: "今晚的直播", scheduledStart: "2026-12-15T21:00:00+08:00" }),
          listed("c02", { title: "明晚的直播", scheduledStart: "2026-12-16T22:00:00+08:00" }),
          listed("c01", { title: "週五的直播", scheduledStart: "2026-12-18T20:00:00+08:00" }),
          // Another company's, which the group leaves out, so that the button does not count it.
          listed("c03", { title: "別的團體的直播", scheduledStart: "2026-12-19T20:00:00+08:00" }),
        ],
      }));
      // A search as well as the group: both narrow what the home page lists, and both are kept.
      window.history.replaceState(null, "", `/?group=${encodeURIComponent(company.group)}&q=c0`);
      render(<Home />);

      const ahead = await screen.findByRole("region", { name: /接下來/ });
      expect(stickers(ahead)).toEqual(["今天", "明天"]);
      expect(titles(ahead)).toEqual(["今晚的直播", "明晚的直播"]);
      // The home page counts no streams in the heading, and says how many more there are on the button.
      expect(ahead.querySelector(".tl-num-big")).toBeNull();
      await userEvent.click(within(ahead).getByRole("button", { name: "看之後的 1 場" }));

      const params = new URLSearchParams(window.location.search);
      expect(params.get("type")).toBe("upcoming");
      expect(params.get("group")).toBe(company.group);
      expect(params.get("q")).toBe("c0");
      const all = await screen.findByRole("region", { name: /接下來/ });
      expect(titles(all)).toEqual(["今晚的直播", "明晚的直播", "週五的直播"]);
      expect(stickers(all)).toEqual(["今天", "明天", "12/18"]);
      expect(screen.queryByText("別的團體的直播")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /看之後的/ })).not.toBeInTheDocument();
    });

    it("lists the nearest day that has anything when today and tomorrow have nothing, and a button for the days after it", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        upcoming: [
          listed("c01", { title: "週五的直播", scheduledStart: "2026-12-18T20:00:00+08:00" }),
          listed("c02", { title: "週六的直播", scheduledStart: "2026-12-19T20:00:00+08:00" }),
        ],
      }));
      render(<Home />);

      const ahead = await screen.findByRole("region", { name: /接下來/ });
      expect(titles(ahead)).toEqual(["週五的直播"]);
      expect(stickers(ahead)).toEqual(["12/18"]);
      expect(within(ahead).getByRole("button", { name: "看之後的 1 場" })).toBeInTheDocument();
    });

    it("keeps undated streams off the home page, and lists them last under 時間未定 in 預定", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        upcoming: [
          listed("c01", { title: "沒公布時間的直播" }),
          // A weekly schedule's post, parked far out, and a stream that was due two hours ago and never began: neither says when it will be on.
          listed("c02", { title: "放了半年的直播", scheduledStart: "2027-06-01T20:00:00+08:00" }),
          listed("c03", { title: "兩小時前就該開的直播", scheduledStart: "2026-12-15T18:30:00+08:00" }),
          listed("c01", { title: "今晚的直播", scheduledStart: "2026-12-15T21:00:00+08:00" }),
        ],
      }));
      render(<Home />);

      const ahead = await screen.findByRole("region", { name: /接下來/ });
      expect(titles(ahead)).toEqual(["今晚的直播"]);
      expect(screen.queryByText("時間未定")).not.toBeInTheDocument();
      // They are not counted in the way to the rest either: it is for the streams that are scheduled.
      expect(screen.queryByRole("button", { name: /看之後的/ })).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "預定直播" }));

      const all = await screen.findByRole("region", { name: /接下來/ });
      // What is scheduled first. Then the group with no believable time: by the time that it was announced for, and the stream with none last.
      expect(stickers(all)).toEqual(["今天", "時間未定"]);
      expect(titles(all)).toEqual(["今晚的直播", "兩小時前就該開的直播", "放了半年的直播", "沒公布時間的直播"]);
      // Their axis says 待定, and the sticker has no date after it.
      expect(within(all).getAllByText("待定")).toHaveLength(3);
      expect(within(all).getByText("時間未定").parentElement!.querySelector(".tl-num")).toBeNull();
    });

    it("says nothing is scheduled when nothing is", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({ live: [listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" })] }));
      const home = render(<Home />);

      const ahead = await screen.findByRole("region", { name: "接下來" });
      expect(within(ahead).getByText("還沒有排定的直播")).toBeInTheDocument();
      expect(within(ahead).queryByRole("button")).not.toBeInTheDocument();
      home.unmount();

      // A VTuber's page says it too, and a count of none is no sticker.
      window.history.replaceState(null, "", "/?channel=c01");
      render(<Home />);
      const onPage = await screen.findByRole("region", { name: "接下來" });
      expect(within(onPage).getByText("還沒有排定的直播")).toBeInTheDocument();
      expect(onPage.querySelector(".tl-num-big")).toBeNull();
    });

    it("says nothing is scheduled on the home page that has only streams with no believable time, and shows them in 預定", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({ upcoming: [listed("c01", { title: "沒公布時間的直播" })] }));
      render(<Home />);

      const ahead = await screen.findByRole("region", { name: "接下來" });
      expect(within(ahead).getByText("還沒有排定的直播")).toBeInTheDocument();
      expect(screen.queryByText("沒公布時間的直播")).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "預定直播" }));

      const all = await screen.findByRole("region", { name: /接下來/ });
      expect(stickers(all)).toEqual(["時間未定"]);
      expect(titles(all)).toEqual(["沒公布時間的直播"]);
      expect(screen.queryByText("還沒有排定的直播")).not.toBeInTheDocument();
    });

    it("lists everything ahead on a VTuber's page, counts only what is scheduled, and shows 正在直播 only while the VTuber is live", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        upcoming: [
          listed("c01", { title: "今晚的直播", scheduledStart: "2026-12-15T21:00:00+08:00" }),
          listed("c01", { title: "下週的直播", scheduledStart: "2026-12-22T21:00:00+08:00" }),
          listed("c01", { title: "沒公布時間的直播" }),
          listed("c02", { title: "別人的直播", scheduledStart: "2026-12-15T22:00:00+08:00" }),
        ],
        milestones: [{ channelId: "c01", type: "anniversary", date: "2026-12-20" }],
      }));
      window.history.replaceState(null, "", "/?channel=c01");
      render(<Home />);

      const ahead = await screen.findByRole("region", { name: /接下來/ });
      // Not live, so there is no 正在直播.
      expect(screen.queryByRole("region", { name: /正在直播/ })).not.toBeInTheDocument();
      // The sticker counts the scheduled streams: not the milestone, and not the stream with no time.
      expect(within(ahead).getByRole("heading")).toHaveAccessibleName("接下來2場");
      expect(ahead.querySelector(".tl-num-big")).toHaveClass("bg-recap-base", "text-recap-on-base");
      // Everything is listed, later days too, and the streams with no time last. The first stream is the big card and is off the rail, so today, which it was the only
      // stream of, has no sticker of its own there.
      expect(stickers(ahead)).toEqual(["12/20", "12/22", "時間未定"]);
      expect(within(ahead).getByText("今晚的直播").closest(".tl-card-big")).not.toBeNull();
      expect(within(ahead).getByText("下週的直播")).toBeInTheDocument();
      expect(within(ahead).getByText("沒公布時間的直播")).toBeInTheDocument();
      expect(within(ahead).getByText(milestoneCard("c01 出道週年"))).toBeInTheDocument();
      expect(screen.queryByText("別人的直播")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /看之後的/ })).not.toBeInTheDocument();
    });

    // The big card of a VTuber's page (site redesign §9.4): the first stream that the page lists, drawn large at the head of its section and taken off the rail.
    // It is the newest live stream where 正在直播 is shown and has one, and the first scheduled stream of 接下來 otherwise. Its parts are in big-card.test.tsx.
    /** The titles of the cards that a section has on its rail, in order: the big card is not among them. A card's title is the first of its words in the title's colour. */
    const railTitles = (section: HTMLElement) => [...section.querySelectorAll(".tl-card:not(.tl-card-big)")].map((card) => card.querySelector(".tl-card-title")!.textContent);
    const bigCardOf = (section: HTMLElement) => section.querySelector<HTMLElement>(".tl-card-big")!;

    it("draws a VTuber's newest live stream as the big card, and a second one on the rail", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        live: [
          listed("c01", { title: "早開的直播", actualStart: "2026-12-15T19:00:00+08:00" }),
          listed("c01", { title: "晚開的直播", actualStart: "2026-12-15T20:04:00+08:00" }),
          listed("c02", { title: "別人在播的直播", actualStart: "2026-12-15T20:10:00+08:00" }),
        ],
      }));
      window.history.replaceState(null, "", "/?channel=c01");
      render(<Home />);

      const live = await screen.findByRole("region", { name: /正在直播/ });
      const big = bigCardOf(live);
      // The one that began last: when it began and how long it has run, and the way to it.
      expect(big).toHaveTextContent("晚開的直播");
      expect(big).toHaveTextContent("20:04 開台，已經播了 26 分");
      expect(within(big).getByRole("link", { name: "去看直播" })).toHaveAttribute("href", "https://example.test/c01");
      // It is the first thing in the section, under the heading, which counts both of the VTuber's streams. The other is on the rail after it, in a card of
      // its own, and neither is drawn twice.
      expect(live.querySelector("h2")!.nextElementSibling).toBe(big);
      expect(within(live).getByRole("heading")).toHaveAccessibleName("正在直播2場");
      expect(railTitles(live)).toEqual(["早開的直播"]);
      expect(big.compareDocumentPosition(live.querySelector(".tl-card-live")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(screen.getAllByText("晚開的直播")).toHaveLength(1);
      expect(screen.getAllByText("早開的直播")).toHaveLength(1);
      expect(screen.queryByText("別人在播的直播")).not.toBeInTheDocument();
      // The sticker of the name card counts from the newest of the two, as the big card does, and not from the one that began before it.
      const status = screen.getByRole("heading", { level: 1 }).parentElement!;
      expect(status).toHaveTextContent("直播中 · 26 分");
      expect(status).not.toHaveTextContent("1 小時");
    });

    it("draws the next scheduled stream as the big card when the VTuber is not live, and not again below it", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        upcoming: [
          listed("c01", { title: "下週的直播", scheduledStart: "2026-12-22T21:00:00+08:00" }),
          listed("c01", { title: "今晚的直播", scheduledStart: "2026-12-15T21:00:00+08:00" }),
          listed("c01", { title: "明晚的直播", scheduledStart: "2026-12-16T22:00:00+08:00" }),
          // Sooner than all of them, and another VTuber's: it is not on this page.
          listed("c02", { title: "別人的直播", scheduledStart: "2026-12-15T20:45:00+08:00" }),
        ],
      }));
      window.history.replaceState(null, "", "/?channel=c01");
      render(<Home />);

      const ahead = await screen.findByRole("region", { name: /接下來/ });
      // Not live, so the page has no 正在直播, and the first stream it lists is the one that starts next.
      expect(screen.queryByRole("region", { name: /正在直播/ })).not.toBeInTheDocument();
      const big = bigCardOf(ahead);
      expect(big).toHaveTextContent("今晚的直播");
      expect(big).toHaveTextContent("今天 21:00 開台，還有 30 分");
      expect(within(big).getByRole("link", { name: "先去等" })).toHaveAttribute("href", "https://example.test/c01");
      expect(ahead.querySelector("h2")!.nextElementSibling).toBe(big);
      // The heading counts it with the others. It is off the rail: drawn once, and today, which it was the only stream of, has no sticker of its own there.
      expect(within(ahead).getByRole("heading")).toHaveAccessibleName("接下來3場");
      expect(screen.getAllByText("今晚的直播")).toHaveLength(1);
      expect(railTitles(ahead)).toEqual(["明晚的直播", "下週的直播"]);
      expect(stickers(ahead)).toEqual(["明天", "12/22"]);
      expect(screen.queryByText("別人的直播")).not.toBeInTheDocument();
    });

    it("has no big card on the home page, in 已完成 or in 里程碑", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      const finished = listed("c01", { title: "播完的直播", actualStart: "2026-12-15T18:00:00+08:00", actualEnd: "2026-12-15T19:00:00+08:00" });
      const snapshot = snapshotOf({
        live: [listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
        upcoming: [listed("c01", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
        recent: [finished],
      });
      vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.endsWith("/archive/index.json") ? {
          version: "1.0.0", generated_at: "2026-12-15T12:30:00Z", facets: "channel",
          months: [{ month: "2026-12", streams: 1, milestones: 0, by_channel: { c01: { streams: 1, milestones: 0 } } }],
        } : url.endsWith("/archive/2026-12.json") ? {
          version: "1.0.0", month: "2026-12", channels, streams: [finished], milestones: [],
        } : snapshot;
        return new Response(JSON.stringify(body), { status: 200 });
      }));

      // The home page is no VTuber's: its live stream is a card of the rail, as every stream on it is.
      const home = render(<Home />);
      const live = await screen.findByRole("region", { name: /正在直播/ });
      expect(within(live).getByText("正在播的直播").closest(".tl-card-live")).not.toBeNull();
      expect(home.container.querySelector(".tl-card-big")).toBeNull();
      home.unmount();

      // 已完成 lists what is over, and a VTuber's page in it has neither 正在直播 nor 接下來, so the live stream and the one to come are not drawn at all.
      window.history.replaceState(null, "", "/?channel=c01&type=recent");
      const over = render(<Home />);
      expect(await screen.findByText("播完的直播")).toBeInTheDocument();
      expect(over.container.querySelector(".tl-card-big")).toBeNull();
      expect(screen.queryByText("正在播的直播")).not.toBeInTheDocument();
      expect(screen.queryByText("晚上的直播")).not.toBeInTheDocument();
      over.unmount();

      // 里程碑 lists milestones, and a VTuber's page in it has neither 正在直播 nor 接下來. The name card comes with the snapshot, which has the VTuber's live stream and the one to come, so once it is
      // drawn the two are left out because the view has no place for them, and not because they have not come yet.
      window.history.replaceState(null, "", "/?channel=c01&type=milestone");
      const milestones = render(<Home />);
      await nameCardHeading("c01");
      expect(milestones.container.querySelector(".tl-card-big")).toBeNull();
      expect(screen.queryByText("正在播的直播")).not.toBeInTheDocument();
      expect(screen.queryByText("晚上的直播")).not.toBeInTheDocument();
    });

    // The first stream that the page lists is one that has a time, or is on air: a milestone is no stream, and a stream with no believable time is the last thing
    // the section lists and not the first. A milestone of the day comes before its streams on the rail, and the big card is the stream after it.
    it("never makes a milestone or a stream with no time the big card", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        upcoming: [listed("c01", { title: "沒公布時間的直播" })],
        milestones: [{ channelId: "c01", type: "anniversary", date: "2026-12-15" }],
      }));
      window.history.replaceState(null, "", "/?channel=c01");
      const first = render(<Home />);

      const ahead = await screen.findByRole("region", { name: /接下來/ });
      expect(first.container.querySelector(".tl-card-big")).toBeNull();
      // Both are on the rail: today's milestone under today's sticker, and the stream under the group that has no time.
      expect(within(ahead).getByText(milestoneCard("c01 出道週年"))).toBeInTheDocument();
      expect(railTitles(ahead)).toEqual(["c01 出道週年", "沒公布時間的直播"]);
      expect(stickers(ahead)).toEqual(["今天", "時間未定"]);
      first.unmount();

      // A stream with a time is the big card, whichever of the day's items comes first on the rail: the milestone is there still, with its day.
      localStorage.clear();
      stubSnapshot(snapshotOf({
        upcoming: [listed("c01", { title: "沒公布時間的直播" }), listed("c01", { title: "今晚的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
        milestones: [{ channelId: "c01", type: "anniversary", date: "2026-12-15" }],
      }));
      const second = render(<Home />);
      await waitFor(() => expect(second.container.querySelector(".tl-card-big")).not.toBeNull());
      const withBig = screen.getByRole("region", { name: /接下來/ });
      expect(bigCardOf(withBig)).toHaveTextContent("今晚的直播");
      expect(railTitles(withBig)).toEqual(["c01 出道週年", "沒公布時間的直播"]);
      expect(stickers(withBig)).toEqual(["今天", "時間未定"]);
      expect(second.container.querySelectorAll(".tl-card-big")).toHaveLength(1);
    });

    it("draws the newest live stream as the big card in 直播中, and the empty state when the VTuber is not live", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        live: [
          listed("c01", { title: "早開的直播", actualStart: "2026-12-15T19:00:00+08:00" }),
          listed("c01", { title: "晚開的直播", actualStart: "2026-12-15T20:04:00+08:00" }),
        ],
        upcoming: [listed("c01", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
      }));
      window.history.replaceState(null, "", "/?channel=c01&type=live");
      const view = render(<Home />);

      const live = await screen.findByRole("region", { name: /正在直播/ });
      expect(bigCardOf(live)).toHaveTextContent("晚開的直播");
      expect(railTitles(live)).toEqual(["早開的直播"]);
      // 直播中 lists what is on air and nothing else, so the stream to come is not the big card there.
      expect(screen.queryByRole("region", { name: /接下來/ })).not.toBeInTheDocument();
      expect(screen.queryByText("晚上的直播")).not.toBeInTheDocument();
      view.unmount();

      // Nobody of c01's is live: the empty state shows, as it did, and there is no big card.
      localStorage.clear();
      stubSnapshot(snapshotOf({ live: [listed("c02", { title: "別人在播的直播", actualStart: "2026-12-15T20:10:00+08:00" })] }));
      const empty = render(<Home />);
      expect(await screen.findByText("目前沒有符合的直播動態")).toBeInTheDocument();
      expect(empty.container.querySelector(".tl-card-big")).toBeNull();
    });

    it("draws the first scheduled stream as the big card in 預定, live or not, ahead of the days and the streams with no time", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        // 預定 does not list what is live, so the live stream is not the page's first.
        live: [listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
        upcoming: [
          listed("c01", { title: "沒公布時間的直播" }),
          listed("c01", { title: "明晚的直播", scheduledStart: "2026-12-16T22:00:00+08:00" }),
          listed("c01", { title: "今晚的直播", scheduledStart: "2026-12-15T21:00:00+08:00" }),
        ],
      }));
      window.history.replaceState(null, "", "/?channel=c01&type=upcoming");
      render(<Home />);

      const ahead = await screen.findByRole("region", { name: /接下來/ });
      expect(screen.queryByRole("region", { name: /正在直播/ })).not.toBeInTheDocument();
      expect(bigCardOf(ahead)).toHaveTextContent("今晚的直播");
      expect(ahead.querySelector("h2")!.nextElementSibling).toBe(bigCardOf(ahead));
      expect(railTitles(ahead)).toEqual(["明晚的直播", "沒公布時間的直播"]);
      expect(stickers(ahead)).toEqual(["明天", "時間未定"]);
    });

    // Nothing is left of a section once its first stream is the big card, and that is no empty section: the empty state says that nothing matched.
    it("leaves a section with the big card alone in it, and not the empty state, when nothing else is on the rail", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        live: [listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
        upcoming: [listed("c01", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
      }));
      window.history.replaceState(null, "", "/?channel=c01");
      const view = render(<Home />);

      const live = await screen.findByRole("region", { name: /正在直播/ });
      // The live stream is the big card, and its section is that and the heading: nothing is left for the rail. The stream to come is a card of the rail under
      // 接下來, since the page has the one big card.
      expect(live.children).toHaveLength(2);
      expect(live.children[1]).toBe(bigCardOf(live));
      expect(view.container.querySelectorAll(".tl-card-big")).toHaveLength(1);
      expect(railTitles(await screen.findByRole("region", { name: /接下來/ }))).toEqual(["晚上的直播"]);
      expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
      view.unmount();

      // Only the one stream to come: it is the big card, and its section is that and the heading, with no sticker of a day and no empty state.
      localStorage.clear();
      stubSnapshot(snapshotOf({ upcoming: [listed("c01", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })] }));
      const alone = render(<Home />);
      await waitFor(() => expect(alone.container.querySelector(".tl-card-big")).not.toBeNull());
      const ahead = screen.getByRole("region", { name: /接下來/ });
      expect(ahead.children).toHaveLength(2);
      expect(alone.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
      expect(stickers(ahead)).toEqual([]);
    });

    it("hands the big card on to the next stream when the one that is live ends", async () => {
      const now = Date.parse("2026-12-15T20:30:00+08:00");
      const clock = vi.spyOn(Date, "now").mockReturnValue(now);
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      let page: ReturnType<typeof render> | undefined;
      try {
        const running = listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" });
        const next = listed("c01", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" });
        let snapshot = snapshotOf({ live: [running], upcoming: [next] });
        vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(snapshot), { status: 200 })));
        window.history.replaceState(null, "", "/?channel=c01");
        page = render(<Home />);

        const live = await screen.findByRole("region", { name: /正在直播/ });
        expect(bigCardOf(live)).toHaveTextContent("20:04 開台，已經播了 26 分");
        // A minute on, the clock has moved and the card says so.
        clock.mockReturnValue(now + 60_000);
        await act(async () => { vi.advanceTimersByTime(60_000); });
        await waitFor(() => expect(bigCardOf(screen.getByRole("region", { name: /正在直播/ }))).toHaveTextContent("20:04 開台，已經播了 27 分"));

        // The next snapshot has the stream among the finished ones: the page has no 正在直播, and the first stream that it lists is the one to come.
        snapshot = snapshotOf({
          generated_at: "2026-12-15T12:32:00.000Z",
          upcoming: [next],
          recent: [{ ...running, actualEnd: "2026-12-15T20:31:30+08:00" }],
        });
        clock.mockReturnValue(now + 120_000);
        await act(async () => { vi.advanceTimersByTime(60_000); });

        await waitFor(() => expect(screen.queryByRole("region", { name: /正在直播/ })).not.toBeInTheDocument());
        const ahead = screen.getByRole("region", { name: /接下來/ });
        expect(bigCardOf(ahead)).toHaveTextContent("晚上的直播");
        expect(bigCardOf(ahead)).toHaveTextContent("今天 21:00 開台，還有 28 分");
        expect(page.container.querySelectorAll(".tl-card-big")).toHaveLength(1);
      } finally {
        page?.unmount();
        vi.useRealTimers();
      }
    });

    it("lists what is live in 直播中 and nothing else", async () => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        live: [listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
        upcoming: [listed("c02", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
      }));
      window.history.replaceState(null, "", "/?type=live");
      render(<Home />);

      const live = await screen.findByRole("region", { name: /正在直播/ });
      expect(titles(live)).toEqual(["正在播的直播"]);
      expect(screen.queryByRole("region", { name: /接下來/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: /歷史紀錄/ })).not.toBeInTheDocument();
      expect(screen.queryByText("晚上的直播")).not.toBeInTheDocument();
    });

    // 正在直播 is for 全部 and 直播中: in the other types the home page has no such section, not even its sentence that nobody is live. Somebody is live here, so it is the type that leaves the
    // section out, and not a world with nobody on air. The filter's buttons are drawn with the data: once the chosen one is pressed, the page has what its sections are made of.
    const TYPES_WITHOUT_LIVE = [["已完成", "recent", "已完成直播"], ["里程碑", "milestone", "重要里程碑"], ["預定", "upcoming", "預定直播"]] as const;

    it.each(TYPES_WITHOUT_LIVE)("lists no 正在直播 on the home page in %s", async (_, type, button) => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        live: [listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
        upcoming: [listed("c02", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
      }));
      window.history.replaceState(null, "", `/?type=${type}`);
      render(<Home />);

      await screen.findByRole("button", { name: button, pressed: true });
      expect(screen.queryByRole("region", { name: /正在直播/ })).not.toBeInTheDocument();
      expect(screen.queryByText("現在沒有人在播")).not.toBeInTheDocument();
    });

    // 接下來 is for 全部 and 預定, as 正在直播 is for 全部 and 直播中: 已完成 and 里程碑 list history, and the page has no section of what is ahead there, on the home page or on a VTuber's page. A stream is
    // to come in this world, so it is the type that leaves the section out, and not a world with nothing scheduled.
    const TYPES_WITHOUT_AHEAD = [["已完成", "recent", "已完成直播"], ["里程碑", "milestone", "重要里程碑"]] as const;

    it.each(TYPES_WITHOUT_AHEAD)("lists no 接下來 in %s, on the home page or on a VTuber's page", async (_, type, button) => {
      clockAt("2026-12-15T20:30:00+08:00");
      stubSnapshot(snapshotOf({
        live: [listed("c01", { title: "正在播的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
        upcoming: [listed("c01", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
      }));
      window.history.replaceState(null, "", `/?type=${type}`);
      const homePage = render(<Home />);

      await screen.findByRole("button", { name: button, pressed: true });
      expect(screen.queryByRole("region", { name: /接下來/ })).not.toBeInTheDocument();
      homePage.unmount();

      localStorage.clear();
      window.history.replaceState(null, "", `/?channel=c01&type=${type}`);
      render(<Home />);

      await nameCardHeading("c01");
      await screen.findByRole("button", { name: button, pressed: true });
      expect(screen.queryByRole("region", { name: /接下來/ })).not.toBeInTheDocument();
    });

    it("moves today's milestone from history to 接下來", async () => {
      // At 07:30 in Taipei it is still the day before in UTC, which is not today's.
      clockAt("2026-12-15T07:30:00+08:00");
      const yesterdays = { channelId: "c02", type: "anniversary" as const, date: "2026-12-14" };
      const todays = { channelId: "c01", type: "anniversary" as const, date: "2026-12-15" };
      vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.endsWith("/archive/index.json") ? {
          // Written this morning, so that the archive holds today's milestone already.
          version: "1.0.0", generated_at: "2026-12-14T23:30:00Z", facets: "channel",
          months: [{ month: "2026-12", streams: 0, milestones: 2, by_channel: { c01: { streams: 0, milestones: 1 }, c02: { streams: 0, milestones: 1 } } }],
        } : url.endsWith("/archive/2026-12.json") ? {
          version: "1.0.0", month: "2026-12", channels, streams: [], milestones: [yesterdays, todays],
        } : snapshotOf({ milestones: [yesterdays, todays] });
        return new Response(JSON.stringify(body), { status: 200 });
      }));
      render(<Home />);

      const ahead = await screen.findByRole("region", { name: /接下來/ });
      expect(stickers(ahead)).toEqual(["今天"]);
      expect(within(ahead).getByText(milestoneCard("c01 出道週年"))).toBeInTheDocument();
      expect(within(ahead).getByText("全天")).toBeInTheDocument();
      const history = await screen.findByRole("region", { name: /歷史紀錄/ });
      expect(within(history).getByText(milestoneCard("c02 出道週年"))).toBeInTheDocument();
      // Once, and as today's: history no longer has it.
      expect(within(history).queryByText(milestoneCard("c01 出道週年"))).not.toBeInTheDocument();
      expect(screen.getAllByText(milestoneCard("c01 出道週年"))).toHaveLength(1);
    });

    it("takes a stream that has ended out of 正在直播 on the next snapshot", async () => {
      const now = Date.parse("2026-12-15T20:30:00+08:00");
      const clock = vi.spyOn(Date, "now").mockReturnValue(now);
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      let page: ReturnType<typeof render> | undefined;
      try {
        const ending = listed("c01", { title: "要結束的直播", actualStart: "2026-12-15T19:00:00+08:00" });
        const staying = listed("c02", { title: "還在播的直播", actualStart: "2026-12-15T20:00:00+08:00" });
        let snapshot = snapshotOf({ live: [ending, staying] });
        vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(snapshot), { status: 200 })));
        page = render(<Home />);

        const live = await screen.findByRole("region", { name: /正在直播/ });
        expect(titles(live)).toEqual(["還在播的直播", "要結束的直播"]);
        expect(within(live).getByRole("heading")).toHaveAccessibleName("正在直播2場");

        // A minute on, the next snapshot has the stream among the finished ones.
        snapshot = snapshotOf({
          generated_at: "2026-12-15T12:31:00.000Z",
          live: [staying],
          recent: [{ ...ending, actualEnd: "2026-12-15T20:30:30+08:00" }],
        });
        clock.mockReturnValue(now + 60_000);
        await act(async () => { vi.advanceTimersByTime(60_000); });

        await waitFor(() => expect(titles(screen.getByRole("region", { name: /正在直播/ }))).toEqual(["還在播的直播"]));
        expect(screen.getByRole("region", { name: /正在直播/ })).toHaveAccessibleName("正在直播1場");
        // The finished stream is history now.
        expect(titles(await screen.findByRole("region", { name: /歷史紀錄/ }))).toEqual(["要結束的直播"]);

        // And when the next snapshot has nobody live, the section stays and says so.
        snapshot = snapshotOf({ generated_at: "2026-12-15T12:32:00.000Z", recent: [{ ...ending, actualEnd: "2026-12-15T20:30:30+08:00" }, { ...staying, actualEnd: "2026-12-15T20:31:30+08:00" }] });
        clock.mockReturnValue(now + 120_000);
        await act(async () => { vi.advanceTimersByTime(60_000); });

        await waitFor(() => expect(screen.getByRole("region", { name: "正在直播" })).toHaveTextContent("現在沒有人在播"));
      } finally {
        page?.unmount();
        vi.useRealTimers();
      }
    });

    it("regroups at midnight", async () => {
      const before = Date.parse("2026-12-15T23:59:00+08:00");
      const clock = vi.spyOn(Date, "now").mockReturnValue(before);
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      let page: ReturnType<typeof render> | undefined;
      try {
        stubSnapshot(snapshotOf({ upcoming: [listed("c01", { title: "午夜過後的直播", scheduledStart: "2026-12-16T00:30:00+08:00" })] }));
        page = render(<Home />);

        const tomorrow = await screen.findByRole("region", { name: /接下來/ });
        expect(stickers(tomorrow)).toEqual(["明天"]);
        expect(within(tomorrow).getByText("12/16 週三")).toBeInTheDocument();
        expect(titles(tomorrow)).toEqual(["午夜過後的直播"]);

        // A minute later it is past midnight: the day that was tomorrow is today, and the page left open says so.
        clock.mockReturnValue(before + 60_000);
        await act(async () => { vi.advanceTimersByTime(60_000); });

        await waitFor(() => expect(stickers(screen.getByRole("region", { name: /接下來/ }))).toEqual(["今天"]));
        const today = screen.getByRole("region", { name: /接下來/ });
        expect(within(today).getByText("12/16 週三")).toBeInTheDocument();
        expect(titles(today)).toEqual(["午夜過後的直播"]);
      } finally {
        page?.unmount();
        vi.useRealTimers();
      }
    });

    // A search or a group that finds nothing anywhere (site redesign §8.6: the filter of who applies to every section, and the empty state is the answer to a filter
    // that finds nothing). The two sentences of §8.2 and §8.3 are written for a world with nobody live and nothing scheduled, and a filter does not make the world so,
    // so with nothing in any section the page says it once, with the empty state and its ways out, and not under two headings that say it again.
    describe("a search or a group that finds nothing in any section", () => {
      const live = listed("c02", { title: "別人在播的直播", actualStart: "2026-12-15T20:04:00+08:00" });
      const tonight = listed("c02", { title: "晚上的直播", scheduledStart: "2026-12-15T21:00:00+08:00" });
      const noSections = () => {
        expect(screen.queryByRole("region", { name: /正在直播/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("region", { name: /接下來/ })).not.toBeInTheDocument();
        expect(screen.queryByText("現在沒有人在播")).not.toBeInTheDocument();
        expect(screen.queryByText("還沒有排定的直播")).not.toBeInTheDocument();
      };

      it("answers a search with the empty state and its way out, and no section over them", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({ live: [live], upcoming: [tonight] }));
        window.history.replaceState(null, "", "/?q=zzzznotarealname");
        render(<Home />);

        const empty = (await screen.findByText("目前沒有符合的直播動態")).closest("[role='status']") as HTMLElement;
        noSections();
        // The search is on and no type is, so the one way out is to look at every VTuber.
        expect(within(empty).getByRole("button", { name: "改看所有 VTuber" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "改看全部類型" })).not.toBeInTheDocument();
        expect(empty.querySelectorAll("button")).toHaveLength(1);

        // The way out brings the sections back, with their streams.
        await userEvent.click(within(empty).getByRole("button", { name: "改看所有 VTuber" }));
        expect(within(await screen.findByRole("region", { name: /正在直播/ })).getByText("別人在播的直播")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: /接下來/ })).getByText("晚上的直播")).toBeInTheDocument();
        expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
      });

      it("answers a group the same way", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        // The only streams are c03's, which is in no group, so the group has nothing to list.
        stubSnapshot(snapshotOf({
          live: [listed("c03", { title: "沒有團體的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
          upcoming: [listed("c03", { title: "沒有團體的晚上直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
        }));
        window.history.replaceState(null, "", `/?group=${encodeURIComponent(company.group)}`);
        render(<Home />);

        expect(await screen.findByText("目前沒有符合的直播動態")).toBeInTheDocument();
        noSections();
        expect(screen.getByRole("button", { name: "改看所有 VTuber" })).toBeInTheDocument();
      });

      // The search of nothing but spaces is read as no search, and the group is still on: a group that finds nothing still gets the empty state, with the way out of the group.
      it("answers a group that finds nothing with the empty state when the search is nothing but spaces", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({
          live: [listed("c03", { title: "沒有團體的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
          upcoming: [listed("c03", { title: "沒有團體的晚上直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
        }));
        window.history.replaceState(null, "", `/?q=%20&group=${encodeURIComponent(company.group)}`);
        render(<Home />);

        expect(await screen.findByText("目前沒有符合的直播動態")).toBeInTheDocument();
        noSections();
        expect(screen.getByRole("button", { name: "改看所有 VTuber" })).toBeInTheDocument();
      });

      it("answers a search in 預定 and in 直播中 the same way, with both ways out", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({ live: [live], upcoming: [tonight] }));
        window.history.replaceState(null, "", "/?q=zzzznotarealname&type=upcoming");
        const upcoming = render(<Home />);

        expect(await screen.findByText("目前沒有符合的直播動態")).toBeInTheDocument();
        noSections();
        expect(screen.getByRole("button", { name: "改看全部類型" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "改看所有 VTuber" })).toBeInTheDocument();
        upcoming.unmount();

        localStorage.clear();
        window.history.replaceState(null, "", "/?q=zzzznotarealname&type=live");
        render(<Home />);
        expect(await screen.findByText("目前沒有符合的直播動態")).toBeInTheDocument();
        noSections();
        expect(screen.getByRole("button", { name: "改看全部類型" })).toBeInTheDocument();
      });

      // 已完成 and 里程碑 list history, and neither 正在直播 nor 接下來 is in them. A search that finds nothing there is still answered by the empty state alone, with both ways out in it: the one that
      // loosens the type and the one that loosens the search.
      it("answers a search in 已完成 and in 里程碑 the same way, with both ways out", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({ live: [live], upcoming: [tonight] }));
        window.history.replaceState(null, "", "/?q=zzzznotarealname&type=recent");
        const recent = render(<Home />);

        const emptyRecent = (await screen.findByText("目前沒有符合的直播動態")).closest("[role='status']") as HTMLElement;
        noSections();
        expect(within(emptyRecent).getByRole("button", { name: "改看全部類型" })).toBeInTheDocument();
        expect(within(emptyRecent).getByRole("button", { name: "改看所有 VTuber" })).toBeInTheDocument();
        recent.unmount();

        localStorage.clear();
        window.history.replaceState(null, "", "/?q=zzzznotarealname&type=milestone");
        render(<Home />);

        const emptyMilestone = (await screen.findByText("目前沒有符合的直播動態")).closest("[role='status']") as HTMLElement;
        noSections();
        expect(within(emptyMilestone).getByRole("button", { name: "改看全部類型" })).toBeInTheDocument();
        expect(within(emptyMilestone).getByRole("button", { name: "改看所有 VTuber" })).toBeInTheDocument();
      });

      // 直播中 lists 正在直播 and nothing else, so a group with nobody on air in it is answered by the empty state in the section's place, with both ways out in it.
      it("answers a group in 直播中 the same way, with both ways out", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        // The only streams are c03's, which is in no group, so the group has nothing to list.
        stubSnapshot(snapshotOf({
          live: [listed("c03", { title: "沒有團體的直播", actualStart: "2026-12-15T20:04:00+08:00" })],
          upcoming: [listed("c03", { title: "沒有團體的晚上直播", scheduledStart: "2026-12-15T21:00:00+08:00" })],
        }));
        window.history.replaceState(null, "", `/?group=${encodeURIComponent(company.group)}&type=live`);
        render(<Home />);

        const empty = (await screen.findByText("目前沒有符合的直播動態")).closest("[role='status']") as HTMLElement;
        noSections();
        expect(within(empty).getByRole("button", { name: "改看全部類型" })).toBeInTheDocument();
        expect(within(empty).getByRole("button", { name: "改看所有 VTuber" })).toBeInTheDocument();
      });

      // The footer of history says, for the kind that is on, that the archive has nothing in it: one sentence each for 全部, 已完成 and 里程碑. Under a search that finds nothing the archive of the
      // search is empty because the search found nobody, and the empty state above it says so once, so the footer does not say, under it, that the archive is.
      const FOOTER_SENTENCES = ["目前還沒有歷史封存。", "目前還沒有已完成直播封存。", "目前還沒有已發生的里程碑封存。"];
      const KINDS = [["全部", "", "目前還沒有歷史封存。"], ["已完成", "type=recent", "目前還沒有已完成直播封存。"], ["里程碑", "type=milestone", "目前還沒有已發生的里程碑封存。"]] as const;

      it.each(KINDS)("shows no footer sentence about an empty archive under the empty state of a search, in %s", async (_, type) => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({ live: [live], upcoming: [tonight] }));
        window.history.replaceState(null, "", `/?q=zzzznotarealname${type && `&${type}`}`);
        render(<Home />);

        expect(await screen.findByText("目前沒有符合的直播動態")).toBeInTheDocument();
        for (const sentence of FOOTER_SENTENCES) expect(screen.queryByText(sentence)).not.toBeInTheDocument();
      });

      it.each(KINDS)("still says in the footer that the archive is empty when nothing is searched, in %s", async (_, type, sentence) => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({}));
        window.history.replaceState(null, "", type ? `/?${type}` : "/");
        render(<Home />);

        expect(await screen.findByText(sentence)).toBeInTheDocument();
        expect(FOOTER_SENTENCES.filter((other) => screen.queryByText(other) !== null)).toEqual([sentence]);
      });

      // One match anywhere and the sections are the sections of the spec: 正在直播 says that nobody is on air, and 接下來 lists the stream.
      it("keeps both sections, as they are written, when the search finds one stream", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({
          live: [live],
          upcoming: [listed("c01", { title: "c01 的晚上直播", scheduledStart: "2026-12-15T21:00:00+08:00" }), tonight],
        }));
        window.history.replaceState(null, "", "/?q=c01");
        render(<Home />);

        const ahead = await screen.findByRole("region", { name: /接下來/ });
        expect(titles(ahead)).toEqual(["c01 的晚上直播"]);
        const nobody = screen.getByRole("region", { name: "正在直播" });
        expect(within(nobody).getByText("現在沒有人在播")).toBeInTheDocument();
        // The stream is something, so the page has no empty state to add.
        expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
        expect(screen.queryByText("還沒有排定的直播")).not.toBeInTheDocument();
      });

      it("keeps the section that has the match, and says nothing is scheduled in the one that has none", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({ live: [live, listed("c01", { title: "c01 在播的直播", actualStart: "2026-12-15T20:10:00+08:00" })], upcoming: [tonight] }));
        window.history.replaceState(null, "", "/?q=c01");
        render(<Home />);

        const nowLive = await screen.findByRole("region", { name: /正在直播/ });
        expect(titles(nowLive)).toEqual(["c01 在播的直播"]);
        expect(within(screen.getByRole("region", { name: "接下來" })).getByText("還沒有排定的直播")).toBeInTheDocument();
        expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
      });

      // The home page leaves out the streams with no believable time (§8.3), and they are a match all the same: the search did not find nothing, so the page does not say that it did.
      it("keeps the sections when the only match is a stream with no believable time, which the home page leaves out", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({ upcoming: [listed("c01", { title: "沒公布時間的直播" })] }));
        window.history.replaceState(null, "", "/?q=c01");
        render(<Home />);

        const nobody = await screen.findByRole("region", { name: "正在直播" });
        expect(within(nobody).getByText("現在沒有人在播")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "接下來" })).getByText("還沒有排定的直播")).toBeInTheDocument();
        expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
      });

      // Without a search or a group nothing changes: an empty world says that nobody is live and that nothing is scheduled, as it did.
      it("leaves an empty world as it was when no search and no group is on", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({}));
        render(<Home />);

        const nobody = await screen.findByRole("region", { name: "正在直播" });
        expect(within(nobody).getByText("現在沒有人在播")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "接下來" })).getByText("還沒有排定的直播")).toBeInTheDocument();
      });

      // A search of nothing but spaces is no search either: the filters trim it, so it narrows nothing, and the page does not take an empty world for a search that found nothing.
      // The box of history under the sections has nothing to list in this world, with a search or without one, and says so; what it must not do is offer a way out of a search that is not on.
      it("leaves an empty world as it was when the search is nothing but spaces", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({}));
        window.history.replaceState(null, "", "/?q=%20%20");
        render(<Home />);

        const nobody = await screen.findByRole("region", { name: "正在直播" });
        expect(within(nobody).getByText("現在沒有人在播")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "接下來" })).getByText("還沒有排定的直播")).toBeInTheDocument();
        expect(await screen.findByText("目前沒有符合的直播動態")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "改看所有 VTuber" })).not.toBeInTheDocument();
      });

      // A VTuber's page is no search and no group: with nothing to list there, 接下來 still says so, as it did.
      it("leaves a VTuber's page, which is no search and no group, as it was", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({ live: [live], upcoming: [tonight] }));
        window.history.replaceState(null, "", "/?channel=c01");
        render(<Home />);

        const ahead = await screen.findByRole("region", { name: "接下來" });
        expect(within(ahead).getByText("還沒有排定的直播")).toBeInTheDocument();
      });

      it("does not say that nothing matches while the archive cannot be read, since it may hold what the search is for", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        const served = JSON.stringify(snapshotOf({ live: [live], upcoming: [tonight] }));
        vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input).endsWith("/archive/index.json")
          ? new Response("no", { status: 500 }) : new Response(served, { status: 200 })));
        window.history.replaceState(null, "", "/?q=zzzznotarealname");
        render(<Home />);

        expect(await screen.findByText("歷史紀錄暫時無法載入，請稍後重試。")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "重試讀取封存" })).toBeInTheDocument();
        expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
        // Nothing has been decided, so the sections stay as they are written, as they do while the archive is waited for, and a retry that succeeds does not move them.
        expect(within(screen.getByRole("region", { name: "正在直播" })).getByText("現在沒有人在播")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "接下來" })).getByText("還沒有排定的直播")).toBeInTheDocument();
      });

      it("leaves the sections as they are, and says what is wrong with the month, when the link's month is not one", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        stubSnapshot(snapshotOf({ live: [live], upcoming: [tonight] }));
        window.history.replaceState(null, "", "/?q=zzzznotarealname&month=2026-99");
        render(<Home />);

        expect(await screen.findByText("連結中的月份格式無效，請重新選擇月份。")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: "正在直播" })).getByText("現在沒有人在播")).toBeInTheDocument();
        expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
      });

      it("waits for the archive before it says that nothing matches, and shows the sections as they are until it has", async () => {
        clockAt("2026-12-15T20:30:00+08:00");
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        onTestFinished(() => release());
        const INDEX = archiveIndexUrl(SNAPSHOT_URL);
        stubFetch({
          [SNAPSHOT_URL]: json(snapshotOf({ live: [live], upcoming: [tonight] })),
          [INDEX]: () => gate.then(() => new Response(JSON.stringify({
            version: "1.0.0", generated_at: "2026-12-15T12:30:00Z", facets: "channel", months: [],
          }))),
        });
        window.history.replaceState(null, "", "/?q=zzzznotarealname");
        render(<Home />);

        // The archive may hold what the search is for, so the page does not say that nothing matches yet. What it has is as it is written.
        await screen.findByText("正在讀取歷史紀錄…");
        expect(screen.getByText("現在沒有人在播")).toBeInTheDocument();
        expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();

        await act(async () => { release(); });
        expect(await screen.findByText("目前沒有符合的直播動態")).toBeInTheDocument();
        noSections();
      });
    });
  });

  // The boxes that the page says its states in (site redesign §7.9): loading, an error, nothing found, a VTuber that is not known, a month that is not there, and history
  // that is waited for or cannot be had. Each is a panel of the page's look with the block of a card behind it and its words in the quiet colour, and each button in
  // one is the page's pill. The old look of the site's boxes was `.glass`, and the filter bar's was `.glass-toolbar`: the timeline draws none of it.
  describe("the states of the page", () => {
    const INDEX_URL = archiveIndexUrl(SNAPSHOT_URL);
    /** A state's box: the panel of the page, in the page's quiet colour, with only layout beside it. */
    const noteOf = (words: Parameters<typeof screen.getByText>[0]) => {
      const box = screen.getByText(words).closest("[role='status']") as HTMLElement;
      expect(box).toHaveClass("tl-panel", "tl-block", "text-[var(--tl-muted)]");
      // The panel's rules are in no layer: colour, border, radius and shadow are not asked for beside them, and none of them is the glass.
      expect(box.className).not.toMatch(/\b(?:bg|border|rounded|shadow)-|glass|text-text-/);
      return box;
    };
    /** A button of a state: the page's pill, which has the look and the 44 px, whose ring the page draws and whose colours do not fade. */
    const pillOf = (name: string) => {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveClass("tl-pill-button");
      expect(button.className).not.toMatch(/\b(?:bg|border|rounded|shadow)-|glass|text-text-|focus-visible|ring-|outline-|\btransition-(?:colors|all)\b/);
      return button;
    };
    const noGlass = (container: HTMLElement) => {
      // Something of the page is there to be looked at, and none of it is drawn in the old look.
      expect(container.querySelector(".tl-page")).not.toBeNull();
      expect(container.querySelectorAll(".glass, .glass-toolbar")).toHaveLength(0);
    };

    it("draws no part of the timeline in the old glass", async () => {
      // The error, with its retry.
      vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
      const failed = render(<Home />);
      await screen.findByText("載入失敗，請稍後再試。");
      noteOf("載入失敗，請稍後再試。");
      pillOf("重試");
      noGlass(failed.container);
      failed.unmount();

      // Nothing found, with its two ways out.
      localStorage.clear();
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(filterFixture), { status: 200 })));
      window.history.replaceState(null, "", "/?q=zzzznotarealname&type=upcoming");
      const empty = render(<Home />);
      await screen.findByText("目前沒有符合的直播動態");
      const emptyBox = noteOf("目前沒有符合的直播動態");
      pillOf("改看全部類型");
      pillOf("改看所有 VTuber");
      // The moon and the words are what they were.
      expect(emptyBox).toHaveTextContent("🌙");
      noGlass(empty.container);
      empty.unmount();

      // A VTuber that is not known.
      localStorage.clear();
      stubArchive();
      window.history.replaceState(null, "", "/?channel=unknown");
      const unknown = render(<Home />);
      await screen.findByText(/找不到這個 VTuber/);
      noteOf(/找不到這個 VTuber/);
      pillOf("查看全部 VTuber");
      noGlass(unknown.container);
      unknown.unmount();

      // A month that is not there.
      localStorage.clear();
      stubArchive();
      window.history.replaceState(null, "", "/?channel=channel-kotone&type=recent&month=2026-06");
      const missing = render(<Home />);
      await screen.findByText(sentence("2026 年 6 月 沒有符合篩選的封存。"));
      noteOf(sentence("2026 年 6 月 沒有符合篩選的封存。"));
      pillOf("查看最新月份");
      noGlass(missing.container);
      missing.unmount();

      // History that cannot be had: the archive's index is not answered, and a month's file is not, and each has the box and the button of the footer.
      localStorage.clear();
      vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input).endsWith("/archive/index.json")
        ? new Response("no", { status: 500 }) : new Response(JSON.stringify(typeFilterFixture), { status: 200 })));
      window.history.replaceState(null, "", "/?type=recent");
      const noIndex = render(<Home />);
      await screen.findByText("歷史紀錄暫時無法載入，請稍後重試。");
      noteOf("歷史紀錄暫時無法載入，請稍後重試。");
      pillOf("重試讀取封存");
      noGlass(noIndex.container);
      noIndex.unmount();

      localStorage.clear();
      const fetchMock = stubArchive();
      const served = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (input) => String(input).endsWith("/archive/2026-07.json") ? new Response("no", { status: 500 }) : served(input));
      window.history.replaceState(null, "", "/");
      const noMonth = render(<Home />);
      await screen.findByText("歷史紀錄暫時無法載入，請稍後重試。");
      noteOf("歷史紀錄暫時無法載入，請稍後重試。");
      pillOf("重新載入這個月");
      noGlass(noMonth.container);
      noMonth.unmount();

      // History that is waited for, and a page that is. Both are held until the test ends, whatever its end: a request that is still out is kept for the next test to share.
      localStorage.clear();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      onTestFinished(() => release());
      stubFetch({
        [SNAPSHOT_URL]: json(typeFilterFixture),
        [INDEX_URL]: () => gate.then(() => new Response(JSON.stringify({ version: "1.0.0", generated_at: "2026-07-21T19:00:00Z", months: [] }))),
      });
      window.history.replaceState(null, "", "/");
      const waiting = render(<Home />);
      await screen.findByText("正在讀取歷史紀錄…");
      noteOf("正在讀取歷史紀錄…");
      noGlass(waiting.container);
      waiting.unmount();

      localStorage.clear();
      vi.stubGlobal("fetch", vi.fn(() => gate.then(() => new Response("no", { status: 500 }))));
      const loading = render(<Home />);
      noteOf("載入中…");
      noGlass(loading.container);
    });

    it("draws the loading of the page's first paint in the same box, with its words", () => {
      const named = render(<TimelineLoading name="測試用名字" />);
      const box = named.container.querySelector("[role='status']");
      expect(box).toHaveClass("tl-panel", "tl-block", "text-[var(--tl-muted)]");
      expect(box).toHaveTextContent("正在載入 測試用名字 的直播時間軸…");
      expect(named.container.querySelectorAll(".glass")).toHaveLength(0);
      named.unmount();

      const unnamed = render(<TimelineLoading />);
      expect(unnamed.container.firstElementChild).toHaveClass("tl-panel", "tl-block", "text-[var(--tl-muted)]");
      expect(unnamed.container.firstElementChild).toHaveTextContent("載入中…");
      expect(unnamed.container.firstElementChild).toHaveAttribute("role", "status");
    });

    // The page that is exported for a VTuber is this loading and the top bar, and it is what a reader or a crawler has before the data comes: it has the VTuber's name as its one h1, read and
    // not seen, which the name card takes over. The home page's has none of its own, since the wordmark of its top bar is its heading.
    it("is the heading of a VTuber's page in the exported HTML, where the name card is not yet, and the home page's has none", () => {
      const named = render(<TimelineLoading name="測試用名字" />);
      const heading = screen.getByRole("heading", { level: 1 });
      expect(heading).toHaveTextContent("測試用名字");
      expect(heading).toHaveClass("sr-only");
      // The heading comes before the words of the loading, as the page's heading comes first.
      expect(heading.compareDocumentPosition(named.container.querySelector("[role='status']")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(renderToString(<TimelineLoading name="測試用名字" />).match(/<h1\b/g)).toHaveLength(1);
      named.unmount();

      render(<TimelineLoading />);
      expect(screen.queryByRole("heading")).not.toBeInTheDocument();
      expect(renderToString(<TimelineLoading />)).not.toContain("<h1");
    });

    it("draws the footer of history in the page's own colours, with its buttons as the page's pill", async () => {
      stubArchive();
      window.history.replaceState(null, "", "/");
      render(<Home />);

      // The older month is a button that the footer offers, and the footer says what it says in the page's quiet colour: the old look's slate would be 4.4:1 on the paper.
      const older = await screen.findByRole("button", { name: "看更早的 2026 年 6 月" });
      expect(older).toHaveClass("tl-pill-button");
      expect(older.className).not.toMatch(/\bopacity-|glass|focus-visible|ring-|outline-|\btransition-(?:colors|all)\b/);
      // While the month that it names is being read the button is disabled: it keeps its words legible and shows that it waits with the cursor, and not with an opacity.
      expect(older).toHaveClass("disabled:cursor-wait");
      const footer = older.parentElement!;
      expect(footer).toHaveClass("text-[var(--tl-muted)]");
      expect(footer.className).not.toMatch(/text-text-/);
    });

    it("draws the notice of a failed refresh as the same kind of box, with its retry as the pill", async () => {
      const now = Date.now();
      const clock = vi.spyOn(Date, "now").mockReturnValue(now);
      vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
      let page: ReturnType<typeof render> | undefined;
      try {
        const fetchMock = stubArchive();
        window.history.replaceState(null, "", "/?type=upcoming");
        page = render(<Home />);
        await waitFor(() => expect(screen.getByText("稍後預定直播")).toBeInTheDocument());

        // The next refresh fails: what the page has stays, and it says so.
        fetchMock.mockRejectedValue(new Error("offline"));
        clock.mockReturnValue(now + 60_000);
        await act(async () => { vi.advanceTimersByTime(60_000); });

        const box = noteOf("資料更新失敗，暫時顯示上次載入的資料。");
        expect(within(box).getByRole("button", { name: "重試更新" })).toBe(pillOf("重試更新"));
        expect(screen.getByText("稍後預定直播")).toBeInTheDocument();
      } finally {
        page?.unmount();
        vi.useRealTimers();
      }
    });
  });

  it("loads archive history even when recent snapshot streams already match the selected channel", async () => {
    const fetchMock = stubArchive({ ...typeFilterFixture, live: [], upcoming: [], milestones: [] });
    window.history.replaceState(null, "", "/?channel=channel-kotone");
    render(<Home />);

    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    expect(monthRequests(fetchMock, "2026-07")).toBe(1);
    expect(screen.getByRole("button", { name: "全部類型" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /場已結束/ })).not.toBeInTheDocument();
    expect(screen.queryByText("目前沒有人開台")).not.toBeInTheDocument();
  });

  it("quickly filters the river by content type and restores it with 全部類型", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(typeFilterFixture), { status: 200 })),
    );
    render(<Home />);

    await waitFor(() => expect(screen.getByRole("button", { name: "正在直播" })).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "正在直播" }));
    expect(screen.getByText("現在正在直播")).toBeInTheDocument();
    expect(screen.queryByText("稍後預定直播")).not.toBeInTheDocument();
    expect(screen.queryByText("出道週年")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "重要里程碑" }));
    expect(screen.queryByText("現在正在直播")).not.toBeInTheDocument();
    expect(screen.getByText("出道週年")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "已完成直播" }));
    expect(screen.getByText("已完成的直播")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "全部類型" }));
    expect(screen.getByText("現在正在直播")).toBeInTheDocument();
    expect(screen.getByText("稍後預定直播")).toBeInTheDocument();
    expect(screen.getByText("出道週年")).toBeInTheDocument();
  });

  const archiveMonth = (
    month: string,
    videoId: string,
    title: string,
    actualEnd: string,
    channelId = "channel-kotone",
  ) => ({
    version: "1.0.0",
    generated_at: "2026-07-21T19:00:00Z",
    month,
    channels: typeFilterFixture.channels,
    streams: [{
      videoId,
      channelId,
      title,
      thumbnail: null,
      url: `https://example.com/${videoId}`,
      actualEnd,
    }],
    milestones: [],
  });

  /** Two archived months, so "one month at a time" is observable. */
  function stubArchive(snapshot: Snapshot = typeFilterFixture) {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/archive/index.json")) {
        return new Response(JSON.stringify({
          version: "1.0.0",
          generated_at: "2026-07-21T19:00:00Z",
          facets: "channel",
          months: [
            {
              month: "2026-07", streams: 1, milestones: 0,
              by_channel: { "channel-kotone": { streams: 1, milestones: 0 } },
            },
            {
              month: "2026-06", streams: 1, milestones: 0,
              by_channel: { "channel-fenu": { streams: 1, milestones: 0 } },
            },
          ],
        }), { status: 200 });
      }
      if (url.endsWith("/archive/2026-07.json")) {
        return new Response(JSON.stringify(archiveMonth(
          "2026-07", "archive-july", "七月封存直播", "2026-07-10T10:00:00Z",
        )), { status: 200 });
      }
      if (url.endsWith("/archive/2026-06.json")) {
        return new Response(JSON.stringify(archiveMonth(
          "2026-06", "archive-june", "六月封存直播", "2026-06-10T10:00:00Z", "channel-fenu",
        )), { status: 200 });
      }
      return new Response(JSON.stringify(snapshot), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  const monthRequests = (fetchMock: ReturnType<typeof stubArchive>, month: string) =>
    fetchMock.mock.calls.filter(([input]) => String(input).endsWith(`/archive/${month}.json`)).length;

  it("restores the shared month from persistent cache after the entire page remounts", async () => {
    const fetchMock = stubArchive();
    window.history.replaceState(null, "", "/?channel=channel-fenu&month=2026-06");
    const firstPage = render(<Home />);
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    firstPage.unmount();
    fetchMock.mockClear();

    render(<Home />);
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "全部類型" })).toHaveAttribute("aria-pressed", "true");
    expect(pickerTrigger()).toHaveTextContent("Fenu");
    expect(screen.queryByText("七月封存直播")).not.toBeInTheDocument();
    // None of the timeline's own data is asked for again. The recap index is asked for on every mount while nothing is published: a 404 is not kept.
    expect(fetchMock.mock.calls.filter(([input]) => !String(input).includes("/recap/"))).toEqual([]);
  });

  it("shows the VTubers of an archive month by their recap names too", async () => {
    stubArchive();
    // Not a VTuber's page, where a card names the platform and not the VTuber.
    window.history.replaceState(null, "", "/?type=recent&month=2026-06");
    render(<TimelinePage looks={{ names: { "channel-fenu": "測試用名字" }, palettes: {}, font: null }} />);

    // The snapshot has nothing of June, so the card is the archive month's own.
    const card = (await screen.findByText("六月封存直播")).closest("a")!;
    expect(within(card).getByText("測試用名字")).toBeInTheDocument();
    expect(within(card).queryByText("Fenu")).not.toBeInTheDocument();
  });

  it("hides upcoming activity when the clock passes six hours even if refreshing fails", async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let page: ReturnType<typeof render> | undefined;
    try {
      const fetchMock = stubArchive({
        ...typeFilterFixture,
        upcoming: [{ ...typeFilterFixture.upcoming[0]!, scheduledStart: new Date(now - 6 * HOUR + 30_000).toISOString() }],
      });
      window.history.replaceState(null, "", "/?type=upcoming");
      page = render(<Home />);
      await waitFor(() => expect(screen.getByText("稍後預定直播")).toBeInTheDocument());

      fetchMock.mockRejectedValue(new Error("offline"));
      clock.mockReturnValue(now + 60_000);
      await act(async () => { vi.advanceTimersByTime(60_000); });

      expect(screen.queryByText("稍後預定直播")).not.toBeInTheDocument();
      expect(screen.getByText("資料更新失敗，暫時顯示上次載入的資料。")).toBeInTheDocument();
    } finally {
      page?.unmount();
      vi.useRealTimers();
    }
  });

  it("shows cached activity while revalidating, then updates it without a loading screen", async () => {
    const fetchMock = stubArchive();
    window.history.replaceState(null, "", "/?type=upcoming");
    const firstPage = render(<Home />);
    await waitFor(() => expect(screen.getByText("稍後預定直播")).toBeInTheDocument());
    firstPage.unmount();
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61_000);
    let finish!: (response: Response) => void;
    // The snapshot is what is held back. The recap index, which the page asks for as well, is answered at once, so that it is not the one `finish` ends.
    fetchMock.mockImplementation((input) => String(input).includes("/recap/")
      ? Promise.resolve(new Response("not here", { status: 404 }))
      : new Promise<Response>((resolve) => { finish = resolve; }));

    render(<Home />);
    await waitFor(() => expect(screen.getByText("稍後預定直播")).toBeInTheDocument());
    expect(screen.queryByText("載入中…")).not.toBeInTheDocument();
    await act(async () => finish(new Response(JSON.stringify({
      ...typeFilterFixture,
      upcoming: [{ ...typeFilterFixture.upcoming[0], title: "更新後的預定直播" }],
    }))));
    await waitFor(() => expect(screen.getByText("更新後的預定直播")).toBeInTheDocument());
    expect(screen.queryByText("稍後預定直播")).not.toBeInTheDocument();
  });

  it("keeps stale history visible after a background failure and replaces it on retry", async () => {
    const fetchMock = stubArchive();
    const originalFetch = fetchMock.getMockImplementation()!;
    const firstPage = render(<Home />);
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    firstPage.unmount();
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 61 * 60_000);
    let finish!: (response: Response) => void;
    fetchMock.mockImplementation((input) => String(input).endsWith("/archive/2026-07.json")
      ? new Promise((resolve) => { finish = resolve; }) : originalFetch(input));

    render(<Home />);
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    expect(screen.queryByText("正在讀取歷史紀錄…")).not.toBeInTheDocument();
    await act(async () => finish(new Response("failed", { status: 503 })));
    await waitFor(() => expect(screen.getByRole("button", { name: "重新載入這個月" })).toBeInTheDocument());
    expect(screen.getByText("七月封存直播")).toBeInTheDocument();
    expect(screen.queryByText("歷史紀錄暫時無法載入，請稍後重試。")).not.toBeInTheDocument();

    fetchMock.mockImplementation(async (input) => String(input).endsWith("/archive/2026-07.json")
      ? new Response(JSON.stringify(archiveMonth("2026-07", "corrected", "更正後的封存直播", "2026-07-10T10:00:00Z")))
      : originalFetch(input));
    await userEvent.click(screen.getByRole("button", { name: "重新載入這個月" }));
    await waitFor(() => expect(screen.getByText("更正後的封存直播")).toBeInTheDocument());
    expect(screen.queryByText("七月封存直播")).not.toBeInTheDocument();
  });

  it("opens a channel's latest history in all types when it has no current activity", async () => {
    const fetchMock = stubArchive({ ...typeFilterFixture, upcoming: [], milestones: [] });
    render(<Home />);
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    expect(screen.getByText("現在正在直播")).toBeInTheDocument();

    await pickVTuber("Fenu");

    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "全部類型" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "歷史封存" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "歷史紀錄2026 年 6 月" })).toBeInTheDocument();
    expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
    expect(screen.queryByText("現在正在直播")).not.toBeInTheDocument();
    expect(monthRequests(fetchMock, "2026-07")).toBe(1);
    expect(window.location.search).not.toContain("type=");
  });

  it("navigates, shares, and restores months without changing the all-types filter", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    const fetchMock = stubArchive({ ...filterFixture, upcoming: [] });
    render(<Home />);
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    expect(monthRequests(fetchMock, "2026-06")).toBe(0);

    await user.click(screen.getByRole("button", { name: "分享目前篩選" }));
    expect(write).toHaveBeenLastCalledWith(`${window.location.origin}/?month=2026-07`);
    await user.click(screen.getByRole("button", { name: "看更早的 2026 年 6 月" }));
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    expect(screen.queryByText("七月封存直播")).not.toBeInTheDocument();
    expect(window.location.search).toBe("?month=2026-06");
    expect(screen.getByRole("button", { name: "全部類型" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => window.history.back());
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    expect(monthRequests(fetchMock, "2026-07")).toBe(1);
  });

  it("opens an explicit all-types month even when current activity is available", async () => {
    const fetchMock = stubArchive();
    window.history.replaceState(null, "", "/?channel=channel-fenu&month=2026-06");
    render(<Home />);
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    expect(screen.getByText("稍後預定直播")).toBeInTheDocument();
    expect(screen.getByText("出道週年")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "全部類型" })).toHaveAttribute("aria-pressed", "true");
    expect(window.location.search).toBe("?channel=channel-fenu&month=2026-06");
    expect(monthRequests(fetchMock, "2026-07")).toBe(0);

    await userEvent.click(screen.getByRole("button", { name: "預定直播" }));
    expect(screen.getByText("稍後預定直播")).toBeInTheDocument();
    expect(window.location.search).not.toContain("month=");
  });

  it("includes archived milestones when all types has no current activity", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.endsWith("/archive/index.json") ? {
        version: "1.0.0", generated_at: "2026-07-21T19:00:00Z", facets: "channel",
        months: [
          { month: "2026-06", streams: 0, milestones: 1, by_channel: { "channel-fenu": { streams: 0, milestones: 1 } } },
          // The debut, which says which anniversary June's is.
          { month: "2024-06", streams: 0, milestones: 1, by_channel: { "channel-fenu": { streams: 0, milestones: 1 } } },
        ],
      } : url.endsWith("/archive/2026-06.json") ? {
        version: "1.0.0", month: "2026-06", channels: filterFixture.channels,
        streams: [], milestones: [{ channelId: "channel-fenu", type: "anniversary", date: "2026-06-10" }],
      } : { ...filterFixture, upcoming: [],
        // A past milestone is not visible on the forward rail either.
        milestones: [{ channelId: "channel-fenu", type: "anniversary", date: "2026-06-10" }],
      };
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    window.history.replaceState(null, "", "/?channel=channel-fenu");
    render(<Home />);
    // The card's first line is the name and the milestone, whose number is set apart in Nunito, so it is read as one line of text.
    await waitFor(() => expect(screen.getByText((_, element) => element?.classList.contains("tl-card-title") === true && element.textContent === "Fenu 出道 2 週年")).toBeInTheDocument());
    expect(screen.queryByRole("region", { name: "歷史封存" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "歷史紀錄2026 年 6 月" })).toBeInTheDocument();
    expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
  });

  it("shows loading and retry states instead of an empty result while all-types history loads", async () => {
    const fetchMock = stubArchive(filterFixture);
    const originalFetch = fetchMock.getMockImplementation()!;
    let releaseMonth!: (response: Response) => void;
    fetchMock.mockImplementation((input: RequestInfo | URL) => String(input).endsWith("/archive/2026-07.json")
      ? new Promise<Response>((resolve) => { releaseMonth = resolve; }) : originalFetch(input));
    render(<Home />);
    await waitFor(() => expect(monthRequests(fetchMock, "2026-07")).toBe(1));
    expect(screen.getByText("正在讀取歷史紀錄…")).toBeInTheDocument();
    expect(screen.getByText("琴音的直播")).toBeInTheDocument();
    expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();

    await act(async () => releaseMonth(new Response("failed", { status: 500 })));
    await waitFor(() => expect(screen.getByRole("button", { name: "重新載入這個月" })).toBeInTheDocument());
    expect(screen.getByText("琴音的直播")).toBeInTheDocument();
    expect(screen.queryByText("目前沒有符合的直播動態")).not.toBeInTheDocument();
    fetchMock.mockImplementation(originalFetch);
    await userEvent.click(screen.getByRole("button", { name: "重新載入這個月" }));
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
  });

  it("keeps live activity visible while navigating history and does not open a future milestone month", async () => {
    const futureMilestone = { channelId: "channel-kotone", type: "anniversary" as const, date: "2099-01-01" };
    const fetchMock = stubArchive({ ...typeFilterFixture, milestones: [futureMilestone] });
    render(<Home />);
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    expect(screen.getByText("現在正在直播")).toBeInTheDocument();
    // The home page lists only today and tomorrow ahead, so a milestone in 2099 is not on it (a VTuber's page lists it: the next test).
    expect(screen.queryByText("出道週年")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "2099 年" })).not.toBeInTheDocument();
    expect(monthRequests(fetchMock, "2099-01")).toBe(0);
    const counts = screen.getByRole("region", { name: "依內容類型篩選" }).textContent;

    await userEvent.click(screen.getByRole("button", { name: "看更早的 2026 年 6 月" }));
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    expect(screen.getByText("現在正在直播")).toBeInTheDocument();
    expect(screen.getByText("稍後預定直播")).toBeInTheDocument();
    expect(screen.queryByText("七月封存直播")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "依內容類型篩選" }).textContent).toBe(counts);
    expect(screen.getByRole("button", { name: "全部類型" })).toHaveAttribute("aria-pressed", "true");
    expect(window.location.search).toBe("?month=2026-06");
  });

  // The button that takes the page to an earlier month scrolls to the box that holds the history, and the box lands under the sticky bar: its scroll margin is the bar's room (globals.css), which puts it 8 px
  // under the bar's bottom edge. It is the box that has the history in it, with the spacing above it that history has.
  it("scrolls to the box of the history when it goes to an earlier month, and the box keeps the bar's room over it", async () => {
    stubArchive();
    render(<Home />);
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    const scroll = vi.spyOn(Element.prototype, "scrollIntoView");

    await userEvent.click(screen.getByRole("button", { name: "看更早的 2026 年 6 月" }));
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    const at = scroll.mock.calls.findIndex(([options]) => (options as ScrollIntoViewOptions).behavior === "smooth");
    expect(at).toBeGreaterThanOrEqual(0);
    expect(scroll.mock.calls[at]).toEqual([{ behavior: "smooth", block: "start" }]);
    const box = scroll.mock.contexts[at] as Element;
    expect(box).toContainElement(screen.getByText("六月封存直播"));
    expect(box).toHaveClass("mt-7", "scroll-mt-[var(--tl-bar-room)]");
    // It has that margin and no other: a second one, of another side or of a variant or in a style, would add to the room or take from it.
    expect(box.className.split(/\s+/).filter((token) => token.includes("scroll-m"))).toEqual(["scroll-mt-[var(--tl-bar-room)]"]);
    expect(box.getAttribute("style") ?? "").not.toMatch(/scroll-m/);
  });

  // 「看更早的 …」 lands the box of the history once the month that it goes to is drawn in it. While the month is read the box holds one line that says so, and the page is that much
  // shorter: a smooth scroll that set off then would stop at the foot of the short page, and not every engine carries it on when the month comes in.
  describe("the landing of the box of the history", () => {
    const JUNE_URL = archiveMonthUrl(archiveIndexUrl(SNAPSHOT_URL), "2026-06");
    /**
     * Watches the page's calls of `scrollIntoView` from now on. `landings` gives the elements that the landings among them were made on, in order: a landing is the smooth scroll that
     * brings an element's top in, and the jump of a filter change is not smooth.
     */
    const watchScrolls = () => {
      const scroll = vi.spyOn(Element.prototype, "scrollIntoView");
      const landings = () => scroll.mock.calls.flatMap((call, at) => (
        isDeepStrictEqual(call, [{ behavior: "smooth", block: "start" }]) ? [scroll.mock.contexts[at] as Element] : []));
      return { scroll, landings };
    };
    /**
     * Holds every read of June's file from now on, until `answer` gives it June's file as `stubArchive` has it or `fail` gives it a 500. What is still held is let go when the test ends,
     * whatever its end: the page keeps a request that is still out for the next test to share.
     */
    const holdJune = (fetchMock: ReturnType<typeof stubArchive>) => {
      const served = fetchMock.getMockImplementation()!;
      let answerWith!: (response: Response | Promise<Response>) => void;
      const held = new Promise<Response>((resolve) => { answerWith = resolve; });
      onTestFinished(() => answerWith(new Response("gone", { status: 503 })));
      fetchMock.mockImplementation((input) => String(input) === JUNE_URL ? held : served(input));
      return { answer: () => answerWith(served(JUNE_URL)), fail: () => answerWith(new Response("failed", { status: 500 })) };
    };
    const olderButton = () => screen.getByRole("button", { name: "看更早的 2026 年 6 月" });
    /** Lets what the page has started run its course: a read that has been answered, and what the page does with it. */
    const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

    it("waits for an earlier month that is still being read, and lands its box once the month is drawn", async () => {
      const fetchMock = stubArchive();
      render(<Home />);
      await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
      const june = holdJune(fetchMock);
      const { landings } = watchScrolls();

      await userEvent.click(olderButton());
      expect(screen.getByText("正在讀取歷史紀錄…")).toBeInTheDocument();
      expect(landings()).toEqual([]);

      await act(async () => june.answer());
      await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
      expect(landings()).toHaveLength(1);
      expect(landings()[0]).toContainElement(screen.getByText("六月封存直播"));
    });

    it("lands the box on the retry when the earlier month cannot be read", async () => {
      const fetchMock = stubArchive();
      render(<Home />);
      await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
      const june = holdJune(fetchMock);
      const { landings } = watchScrolls();

      await userEvent.click(olderButton());
      expect(screen.getByText("正在讀取歷史紀錄…")).toBeInTheDocument();
      expect(landings()).toEqual([]);

      // The retry is in the footer of the history, and the footer is in the box.
      await act(async () => june.fail());
      await waitFor(() => expect(screen.getByRole("button", { name: "重新載入這個月" })).toBeInTheDocument());
      expect(landings()).toHaveLength(1);
      expect(landings()[0]).toContainElement(screen.getByRole("button", { name: "重新載入這個月" }));
    });

    // Under Next's own router the address that the button pushes is drawn in a later render than anything else that the press sets, as on the site. A failure of the month on screen
    // that is still there when the earlier month's address comes in would land the box at once, and a render that the press brings with the old address would drop the landing.
    it("waits for an earlier month after the month on screen could not be read, and lands its box once that month is drawn", async () => {
      applyUrlsLikeNext();
      const fetchMock = stubArchive();
      const served = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (input) => String(input).endsWith("/archive/2026-07.json") ? new Response("failed", { status: 500 }) : served(input));
      render(<Home />);
      await waitFor(() => expect(screen.getByRole("button", { name: "重新載入這個月" })).toBeInTheDocument());
      const june = holdJune(fetchMock);
      const { landings } = watchScrolls();

      await userEvent.click(olderButton());
      // June is asked for once its address has come in.
      await waitFor(() => expect(monthRequests(fetchMock, "2026-06")).toBe(1));
      expect(landings()).toEqual([]);
      expect(screen.getByText("正在讀取歷史紀錄…")).toBeInTheDocument();

      await act(async () => june.answer());
      await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
      expect(landings()).toHaveLength(1);
      expect(landings()[0]).toContainElement(screen.getByText("六月封存直播"));
    });

    // On 已完成 the navigator goes to a month without a landing, so the page can have June before 「看更早的 …」 goes to it.
    it("lands at once on an earlier month that the page already has", async () => {
      const fetchMock = stubArchive();
      window.history.replaceState(null, "", "/?type=recent");
      render(<Home />);
      await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
      const { scroll, landings } = watchScrolls();
      await userEvent.click(screen.getByRole("button", { name: "2026 年 6 月" }));
      await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
      await userEvent.click(screen.getByRole("button", { name: "2026 年 7 月" }));
      await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
      scroll.mockClear();
      // From here on a read of June's file never comes back, so a landing that waited for one would never come.
      holdJune(fetchMock);

      await userEvent.click(olderButton());
      expect(landings()).toHaveLength(1);
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(landings()[0]).toContainElement(screen.getByText("六月封存直播"));
    });

    it("does not land when the reader has moved on before the month came", async () => {
      const fetchMock = stubArchive();
      window.history.replaceState(null, "", "/?type=recent");
      render(<Home />);
      await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
      const june = holdJune(fetchMock);
      const { landings } = watchScrolls();

      await userEvent.click(olderButton());
      expect(screen.getByText("正在讀取歷史紀錄…")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "2026 年 7 月" }));
      await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
      await act(async () => june.answer());
      await settle();
      expect(landings()).toEqual([]);

      // The landing was dropped when the reader moved on, and not kept for later: opening June now, from the navigator, is no 「看更早的 …」, and the box is not landed on.
      await userEvent.click(screen.getByRole("button", { name: "2026 年 6 月" }));
      await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
      await settle();
      expect(landings()).toEqual([]);
    });
  });

  it("lists a milestone that is far ahead on a VTuber's page, and opens no month for it", async () => {
    const futureMilestone = { channelId: "channel-kotone", type: "anniversary" as const, date: "2099-01-01" };
    const fetchMock = stubArchive({ ...typeFilterFixture, milestones: [futureMilestone] });
    window.history.replaceState(null, "", "/?channel=channel-kotone");
    render(<Home />);

    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    const ahead = screen.getByRole("region", { name: /接下來/ });
    expect(within(ahead).getByText("出道週年")).toBeInTheDocument();
    // A day of another year carries the year, so that it does not read as one that has gone by.
    expect(within(ahead).getByText("2099/1/1")).toHaveClass("tl-sticker");
    expect(screen.queryByRole("button", { name: "2099 年" })).not.toBeInTheDocument();
    expect(monthRequests(fetchMock, "2099-01")).toBe(0);
  });

  it("opens completed history at the newest archived month, and loads only that month", async () => {
    const fetchMock = stubArchive();
    render(<Home />);

    await waitFor(() => expect(screen.getByRole("button", { name: "已完成直播" })).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "已完成直播" }));

    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "2026 年 7 月" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("六月封存直播")).not.toBeInTheDocument();
    expect(monthRequests(fetchMock, "2026-06")).toBe(0);
  });

  it("scopes type badges and archive month totals to the selected VTuber", async () => {
    stubArchive();
    render(<Home />);

    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    await pickVTuber("琴音");

    expect(screen.getByRole("button", { name: "正在直播" })).toHaveTextContent("1");
    // What is to come has no count of its own: only 直播中 keeps one.
    expect(screen.getByRole("button", { name: "預定直播" })).not.toHaveTextContent(/\d/);

    await userEvent.click(screen.getByRole("button", { name: "已完成直播" }));

    // The total is set with its numbers in Nunito, so that its words are in several spans: it is the span that has them all.
    await waitFor(() => expect(screen.getByText((_, element) => element?.tagName === "SPAN" && /^共 1 場/.test(element.textContent ?? ""))).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "2026 年 7 月" })).toHaveTextContent("1 場");
    expect(screen.getByRole("button", { name: "2026 年 6 月" })).toBeDisabled();
  });

  it("shows the chosen month alone, so the rail never grows past one month", async () => {
    stubArchive();
    render(<Home />);

    await waitFor(() => expect(screen.getByRole("button", { name: "已完成直播" })).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "已完成直播" }));
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    // This month's finished stream comes from the snapshot, not the archive — a month
    // view that quietly kept it would not be one month.
    expect(screen.queryByText("已完成的直播")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "2026 年 6 月" }));

    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    expect(screen.queryByText("七月封存直播")).not.toBeInTheDocument();
  });

  it("carries on into the previous month from the end of the rail", async () => {
    stubArchive();
    render(<Home />);

    await waitFor(() => expect(screen.getByRole("button", { name: "已完成直播" })).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "已完成直播" }));
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "看更早的 2026 年 6 月" }));

    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
  });

  it("lists milestones still ahead soonest first, above history that opens on the last month already past", async () => {
    // Upcoming anniversaries arrive on the snapshot, not the archive. Listed on their
    // own, they no longer drag history onto a month that has not happened yet.
    const soon = at(24 * HOUR).slice(0, 10);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.endsWith("/archive/index.json") ? {
        version: "1.0.0", generated_at: "2026-07-21T19:00:00Z", facets: "channel",
        months: [
          { month: "2026-06", streams: 0, milestones: 1, by_channel: { "channel-kotone": { streams: 0, milestones: 1 } } },
          { month: "2024-06", streams: 0, milestones: 1, by_channel: { "channel-kotone": { streams: 0, milestones: 1 } } },
          { month: "2023-08", streams: 0, milestones: 1, by_channel: { "channel-fenu": { streams: 0, milestones: 1 } } },
        ],
      } : url.endsWith("/archive/2026-06.json") ? {
        version: "1.0.0", month: "2026-06", channels: filterFixture.channels, streams: [],
        milestones: [{ channelId: "channel-kotone", type: "anniversary", date: "2026-06-10" }],
      } : {
        ...typeFilterFixture,
        milestones: [
          { channelId: "channel-fenu", type: "anniversary", date: FUTURE_MILESTONE_DATE },
          { channelId: "channel-kotone", type: "anniversary", date: soon },
        ],
      };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/?type=milestone");
    render(<Home />);

    const upcoming = await screen.findByRole("region", { name: /即將到來/ });
    const [first, second] = within(upcoming).getAllByRole("listitem");
    expect(first).toHaveTextContent("琴音");
    expect(second).toHaveTextContent("Fenu");
    expect(second).toHaveTextContent(`出道 ${Number(FUTURE_MILESTONE_DATE.slice(0, 4)) - 2023} 週年`);
    expect(second).toHaveTextContent(/還有 \d 天/);

    await waitFor(() => expect(screen.getByText("6/10")).toBeInTheDocument());
    expect(screen.getByText("6/10").closest("li")).toHaveTextContent("出道 2 週年");
    expect(screen.getByRole("button", { name: "2026 年 6 月" })).toHaveAttribute("aria-pressed", "true");
    expect(monthRequests(fetchMock, FUTURE_MILESTONE_DATE.slice(0, 7))).toBe(0);
  });

  it("names the VTuber on a card of the home page and the platform on a card of a VTuber's page", async () => {
    // A second stream of 琴音, so that their page has a card on its rail: the first stream that it lists is the big card, which names neither.
    const later = {
      videoId: "video-kotone-later", channelId: "channel-kotone", title: "琴音晚一點的直播", thumbnail: null,
      url: "https://example.com/kotone-later", scheduledStart: at(5 * HOUR),
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ...filterFixture, upcoming: [...filterFixture.upcoming, later] }), { status: 200 })));
    render(<Home />);

    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    const onHome = screen.getByRole("link", { name: /琴音的直播/ });
    expect(onHome).toHaveAttribute("data-page", "home");
    expect(within(onHome).getByText("琴音")).toBeInTheDocument();

    await pickVTuber("琴音");

    const onPage = screen.getByRole("link", { name: /琴音晚一點的直播/ });
    expect(onPage).toHaveAttribute("data-page", "vtuber");
    expect(within(onPage).queryByText("琴音")).not.toBeInTheDocument();
    expect(within(onPage).getByText("YouTube")).toBeInTheDocument();
    // Their first stream is the big card, and is not on the rail as well.
    expect(screen.getByText("琴音的直播").closest(".tl-card-big")).not.toBeNull();
    expect(screen.queryByRole("link", { name: /琴音的直播/ })).not.toBeInTheDocument();
  });

  it("lists today's milestone once, as today's, when history opens on this month", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-09-27T04:00:00Z"));
    const channels = { ...filterFixture.channels, "channel-sayo": { ...filterFixture.channels["channel-fenu"], name: "小夜" } };
    const past = { channelId: "channel-kotone", type: "anniversary" as const, date: "2026-09-20" };
    const todays = { channelId: "channel-fenu", type: "anniversary" as const, date: "2026-09-27" };
    const later = { channelId: "channel-sayo", type: "anniversary" as const, date: "2026-09-29" };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.endsWith("/archive/index.json") ? {
        // Written this morning, so the archive already holds today's milestone.
        version: "1.0.0", generated_at: "2026-09-27T01:00:00Z", facets: "channel",
        months: [{ month: "2026-09", streams: 0, milestones: 2, by_channel: {
          "channel-kotone": { streams: 0, milestones: 1 }, "channel-fenu": { streams: 0, milestones: 1 },
        } }],
      } : url.endsWith("/archive/2026-09.json") ? {
        version: "1.0.0", month: "2026-09", channels, streams: [], milestones: [past, todays],
      } : { ...filterFixture, channels, upcoming: [], milestones: [past, todays, later] };
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    window.history.replaceState(null, "", "/?type=milestone");
    render(<Home />);

    const upcoming = await screen.findByRole("region", { name: /即將到來/ });
    const [first, second] = within(upcoming).getAllByRole("listitem");
    expect(first).toHaveTextContent("Fenu");
    expect(first).toHaveTextContent("今天");
    expect(second).toHaveTextContent("小夜");
    expect(second).toHaveTextContent("還有 2 天");

    await waitFor(() => expect(screen.getByText("9/20")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "2026 年 9 月" })).toHaveAttribute("aria-pressed", "true");
    // Counted once, in the list above, not again in history.
    expect(screen.getByRole("button", { name: "2026 年 9 月" })).toHaveTextContent("1 筆");
    expect(screen.getAllByText("Fenu")).toHaveLength(1);
    expect(screen.getAllByText("小夜")).toHaveLength(1);
  });

  // 即將到來 is a section of the rail like 正在直播 and 接下來 (site redesign §7.9, the same language): a landmark that its 21 px heading names, with the count of its milestones after the
  // words in the page's quiet colour, set in Nunito. The old heading was a 16 px line in the slate of the old look, and its count was 4.4:1 on the paper.
  it("draws 即將到來 as a section of the rail, with the count of its milestones after the words in the quiet colour", async () => {
    const soon = at(24 * HOUR).slice(0, 10);
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.endsWith("/archive/index.json") ? {
        version: "1.0.0", generated_at: "2026-07-21T19:00:00Z", facets: "channel",
        months: [{ month: "2026-06", streams: 0, milestones: 1, by_channel: { "channel-kotone": { streams: 0, milestones: 1 } } }],
      } : url.endsWith("/archive/2026-06.json") ? {
        version: "1.0.0", month: "2026-06", channels: filterFixture.channels, streams: [],
        milestones: [{ channelId: "channel-kotone", type: "anniversary", date: "2026-06-10" }],
      } : {
        ...typeFilterFixture,
        milestones: [
          { channelId: "channel-fenu", type: "anniversary", date: FUTURE_MILESTONE_DATE },
          { channelId: "channel-kotone", type: "anniversary", date: soon },
        ],
      };
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    window.history.replaceState(null, "", "/?type=milestone");
    render(<Home />);

    const upcoming = await screen.findByRole("region", { name: /即將到來/ });
    const heading = within(upcoming).getByRole("heading", { level: 2 });
    expect(upcoming).toHaveAttribute("aria-labelledby", "upcoming-milestones-heading");
    expect(heading).toHaveAttribute("id", "upcoming-milestones-heading");

    // The heading and the room round the section are those of the rail's other sections, and none of the old look's names is on either.
    expect(upcoming).toHaveClass("mt-7");
    expect(heading).toHaveClass("mb-2.5", "flex", "items-center", "gap-2", "text-[21px]", "sm:text-[24px]");
    for (const element of [upcoming, heading]) expect(element.className).not.toMatch(/text-text-|font-(?:bold|semibold|extrabold)|text-base|text-xs/);
    expect(heading).toHaveTextContent(/^即將到來\s*2 筆$/);

    // The count is the heading's aside, in Nunito and in the quiet colour, which is 4.5:1 on the paper in every look; no weight is asked for.
    const count = within(heading).getByText((_, element) => element?.tagName === "SPAN" && element.textContent === "2 筆" && element.classList.contains("text-[var(--tl-muted)]"));
    expect(count.className).not.toMatch(/text-text-|font-/);
    expect([...count.querySelectorAll(".tl-num")].map((digits) => digits.textContent)).toEqual(["2"]);
    expect(within(upcoming).getAllByRole("listitem")).toHaveLength(2);
  });

  it("opens milestone history where it normally would when a link names a month still ahead", async () => {
    // The previous milestone view shared whichever month it had open, usually next month.
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-09-27T04:00:00Z"));
    const ahead = { channelId: "channel-fenu", type: "anniversary" as const, date: "2026-10-03" };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.endsWith("/archive/index.json") ? {
        version: "1.0.0", generated_at: "2026-09-27T01:00:00Z", facets: "channel",
        months: [{ month: "2026-06", streams: 0, milestones: 1, by_channel: { "channel-kotone": { streams: 0, milestones: 1 } } }],
      } : url.endsWith("/archive/2026-06.json") ? {
        version: "1.0.0", month: "2026-06", channels: filterFixture.channels, streams: [],
        milestones: [{ channelId: "channel-kotone", type: "anniversary", date: "2026-06-10" }],
      } : { ...filterFixture, upcoming: [], milestones: [ahead] };
      return new Response(JSON.stringify(body), { status: 200 });
    }));
    window.history.replaceState(null, "", "/?type=milestone&month=2026-10");
    render(<Home />);

    const upcoming = await screen.findByRole("region", { name: /即將到來/ });
    expect(within(upcoming).getByRole("listitem")).toHaveTextContent("Fenu");
    await waitFor(() => expect(screen.getByText("6/10")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "2026 年 6 月" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(/沒有符合篩選的封存/)).not.toBeInTheDocument();
  });

  it("clears a month's failure once a month that does load is chosen", async () => {
    const fetchMock = stubArchive();
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/archive/index.json")) {
        return new Response(JSON.stringify({
          version: "1.0.0",
          generated_at: "2026-07-21T19:00:00Z",
          months: [
            { month: "2026-07", streams: 1, milestones: 0 },
            { month: "2026-06", streams: 1, milestones: 0 },
          ],
        }), { status: 200 });
      }
      if (url.endsWith("/archive/2026-07.json")) {
        return new Response(JSON.stringify(archiveMonth(
          "2026-07", "archive-july", "七月封存直播", "2026-07-10T10:00:00Z",
        )), { status: 200 });
      }
      if (url.endsWith("/archive/2026-06.json")) return new Response("nope", { status: 500 });
      return new Response(JSON.stringify(typeFilterFixture), { status: 200 });
    });
    render(<Home />);

    await waitFor(() => expect(screen.getByRole("button", { name: "已完成直播" })).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "已完成直播" }));
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "2026 年 6 月" }));
    await waitFor(() => expect(screen.getByText("載入失敗")).toBeInTheDocument());

    // July is already in hand, so nothing fetches — and nothing would clear the failure.
    await userEvent.click(screen.getByRole("button", { name: "2026 年 7 月" }));

    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    expect(screen.queryByText("載入失敗")).not.toBeInTheDocument();
  });

  it("keeps a month it has already read, so stepping back and forth is free", async () => {
    const fetchMock = stubArchive();
    render(<Home />);

    await waitFor(() => expect(screen.getByRole("button", { name: "已完成直播" })).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "已完成直播" }));
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "更早的月份" }));
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "更新的月份" }));
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());

    expect(monthRequests(fetchMock, "2026-07")).toBe(1);
  });

  it("opens a shared channel and month without fetching or resetting to the latest month", async () => {
    const fetchMock = stubArchive();
    window.history.replaceState(null, "", "/?channel=channel-fenu&type=recent&month=2026-06");
    render(<Home />);

    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    expect(pickerTrigger()).toHaveTextContent("Fenu");
    expect(monthRequests(fetchMock, "2026-07")).toBe(0);
    expect(window.location.search).toContain("month=2026-06");
  });

  it("restores a previous and next month through browser history", async () => {
    stubArchive();
    window.history.replaceState(null, "", "/?type=recent&month=2026-07");
    render(<Home />);
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: "2026 年 6 月" }));
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
    await act(async () => window.history.back());
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    await act(async () => window.history.forward());
    await waitFor(() => expect(screen.getByText("六月封存直播")).toBeInTheDocument());
  });

  it("explains a missing or invalid requested month without substituting another month", async () => {
    const fetchMock = stubArchive();
    window.history.replaceState(null, "", "/?channel=channel-kotone&type=recent&month=2026-06");
    render(<Home />);
    await waitFor(() => expect(screen.getByText(sentence("2026 年 6 月 沒有符合篩選的封存。"))).toBeInTheDocument());
    expect(monthRequests(fetchMock, "2026-06")).toBe(0);
    expect(monthRequests(fetchMock, "2026-07")).toBe(0);
    act(() => window.history.replaceState(null, "", "/?type=recent&month=2026-99"));
    expect(screen.getByText("連結中的月份格式無效，請重新選擇月份。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "查看最新月份" }));
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
  });

  it("keeps an unknown channel selected and explains the invalid link", async () => {
    stubArchive();
    window.history.replaceState(null, "", "/?channel=unknown");
    render(<Home />);
    await waitFor(() => expect(screen.getByText(/找不到這個 VTuber/)).toBeInTheDocument());
    expect(screen.queryByText("稍後預定直播")).not.toBeInTheDocument();
    expect(window.location.search).toBe("?channel=unknown");
    await userEvent.click(screen.getByRole("button", { name: "查看全部 VTuber" }));
    expect(screen.getByText("稍後預定直播")).toBeInTheDocument();
  });

  it("pins the displayed archive month in a copied link and offers a clean channel link", async () => {
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    stubArchive();
    window.history.replaceState(null, "", "/?channel=channel-kotone&type=recent");
    render(<Home />);
    await waitFor(() => expect(screen.getByText("七月封存直播")).toBeInTheDocument());
    // One share button on a VTuber's page; both links live in its menu.
    expect(screen.getAllByRole("button", { name: /分享/ })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "分享" }));
    await user.click(screen.getByRole("menuitem", { name: "分享目前篩選" }));
    expect(write).toHaveBeenLastCalledWith(`${window.location.origin}/?channel=channel-kotone&type=recent&month=2026-07`);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "分享" }));
    await user.click(screen.getByRole("menuitem", { name: "分享這位 VTuber" }));
    expect(write).toHaveBeenLastCalledWith(`${window.location.origin}/?channel=channel-kotone`);
  });

  it("prioritizes an alias over a conflicting channel query and clears it when selecting all", async () => {
    const channelId = "UCjv4bfP_67WLuPheS-Z8Ekg";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      ...filterFixture,
      channels: { ...filterFixture.channels, [channelId]: { ...filterFixture.channels["channel-kotone"], ...channelProfiles[channelId] } },
      upcoming: [{ ...filterFixture.upcoming[0], channelId }, filterFixture.upcoming[1]],
    }), { status: 200 })));
    window.history.replaceState(null, "", "/v/mizuki?channel=channel-fenu&type=upcoming");
    render(<Home />);
    await waitFor(() => expect(screen.getByText("琴音的直播")).toBeInTheDocument());
    expect(screen.queryByText("Fenu 的直播")).not.toBeInTheDocument();
    expect(window.location.search).toBe("?type=upcoming");
    await pickVTuber("全部 VTuber");
    expect(window.location.pathname).toBe("/");
    expect(window.location.search).toBe("?type=upcoming");
    expect(screen.getByText("Fenu 的直播")).toBeInTheDocument();
  });

  it("updates search using replace and preserves spaces and unrelated query parameters", async () => {
    stubArchive();
    window.history.replaceState(null, "", "/?utm_source=campaign");
    render(<Home />);
    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    const length = window.history.length;
    await searchFor("Fenu ch");
    expect(screen.getByLabelText("搜尋 VTuber")).toHaveValue("Fenu ch");
    expect(new URLSearchParams(window.location.search).get("q")).toBe("Fenu ch");
    expect(new URLSearchParams(window.location.search).get("utm_source")).toBe("campaign");
    expect(window.history.length).toBe(length);
  });

  it("keeps a known channel visible even when it has no activity", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => new Response(JSON.stringify(
      String(input).endsWith("/archive/index.json")
        ? { version: "1.0.0", months: [] }
        : { ...filterFixture, upcoming: [] },
    ), { status: 200 })));
    window.history.replaceState(null, "", "/?channel=channel-kotone");
    render(<Home />);
    await waitFor(() => expect(pickerTrigger()).toHaveTextContent("琴音"));
    expect(screen.getByText("目前沒有符合的直播動態")).toBeInTheDocument();
    expect(screen.queryByText(/找不到這個 VTuber/)).not.toBeInTheDocument();
  });

  it("offers a selectable URL when clipboard access is denied", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    stubArchive();
    window.history.replaceState(null, "", "/?channel=channel-kotone&type=upcoming");
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "分享" })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "分享" }));
    await user.click(screen.getByRole("menuitem", { name: "分享這位 VTuber" }));
    expect(screen.getByLabelText("分享連結")).toHaveValue(`${window.location.origin}/?channel=channel-kotone`);
    expect(screen.getByLabelText("分享連結")).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "全部類型" }));
    expect(screen.queryByLabelText("分享連結")).not.toBeInTheDocument();
  });

  it("does not bring the share menu back open on returning to a VTuber's page", async () => {
    const user = userEvent.setup();
    stubArchive();
    window.history.replaceState(null, "", "/?type=upcoming");
    render(<Home />);
    await waitFor(() => expect(pickerTrigger()).toBeInTheDocument());
    await pickVTuber("琴音");
    await user.click(screen.getByRole("button", { name: "分享" }));
    expect(screen.getByRole("menu", { name: "分享" })).toBeInTheDocument();

    await act(async () => window.history.back());
    await waitFor(() => expect(screen.getByRole("button", { name: "分享目前篩選" })).toBeInTheDocument());
    await act(async () => window.history.forward());
    await waitFor(() => expect(screen.getByRole("button", { name: "分享" })).toBeInTheDocument());

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("dismisses the share menu when back or forward moves to another view of the same VTuber", async () => {
    const user = userEvent.setup();
    stubArchive();
    window.history.replaceState(null, "", "/?channel=channel-kotone");
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "預定直播" })).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "預定直播" }));
    await user.click(screen.getByRole("button", { name: "分享" }));
    expect(screen.getByRole("menu", { name: "分享" })).toBeInTheDocument();

    await act(async () => window.history.back());

    await waitFor(() => expect(screen.getByRole("button", { name: "全部類型" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("lets a manually shown share link be dismissed", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    stubArchive();
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "分享目前篩選" })).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "分享目前篩選" }));
    expect(screen.getByLabelText("分享連結")).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "關閉分享連結" }));

    expect(screen.queryByLabelText("分享連結")).not.toBeInTheDocument();
  });

  // What a share link says for itself (site redesign §7.9, the same language): the confirmation, and the field that shows the link where the clipboard would not take it. Both are
  // panels of the page, in its colours, with the block of a card behind them since they float over the page, and the ring of a focused part of them is the page's
  // (`.tl-page :focus-visible`). The hook draws this look when it is passed no other: the recap draws the same feedback in its night, with the classes of its own that it passes
  // (its tests hold them), and the button is still marked with the attribute that the night's rules read, which here has nothing to take off.
  describe("the feedback of a share link", () => {
    const OLD_LOOK = /text-text-|--bg-|--border-|accent-pink|glass|popover-surface|\bshadow-|\brounded-pill\b/;
    const NO_RING = /focus-visible|\bring-|outline-/;

    it("confirms in a panel of the page, in the ink of the look", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
      stubArchive();
      render(<Home />);
      await waitFor(() => expect(screen.getByRole("button", { name: "分享目前篩選" })).toBeInTheDocument());

      await user.click(screen.getByRole("button", { name: "分享目前篩選" }));
      const message = await screen.findByText("已複製分享連結");

      expect(message).toHaveClass("tl-panel", "tl-pop", "text-[var(--tl-fg)]");
      expect(message.className).not.toMatch(OLD_LOOK);
      // The tokens and the ring are the page's, which is where the message is.
      expect(message.closest(".tl-page")).not.toBeNull();
    });

    it("shows the link to copy by hand in a panel of the page, with a field and a button of 44 px that draw no ring", async () => {
      const user = userEvent.setup();
      vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
      stubArchive();
      render(<Home />);
      await waitFor(() => expect(screen.getByRole("button", { name: "分享目前篩選" })).toBeInTheDocument());

      await user.click(screen.getByRole("button", { name: "分享目前篩選" }));
      expect(await screen.findByText("請手動複製分享連結")).toHaveClass("tl-panel", "tl-pop", "text-[var(--tl-fg)]");

      const field = screen.getByLabelText("分享連結");
      const panel = field.parentElement!;
      expect(panel).toHaveClass("tl-panel", "tl-pop");
      expect(panel.className).not.toMatch(OLD_LOOK);
      expect(panel.closest(".tl-page")).not.toBeNull();

      // The field is a well in the panel, with the ink of the look in it, and every control is 44 px high.
      expect(field).toHaveClass("h-11", "bg-[var(--tl-well)]", "text-[var(--tl-fg)]");
      expect(field.className).not.toMatch(OLD_LOOK);
      expect(field.className).not.toMatch(NO_RING);

      // The button carries the attribute that the night's rules read, and draws no ring of its own. It is 44 px across, and its text and its fill move under a pointer that hovers,
      // and nothing else does: `transition-colors` would fade the colour of the page's ring in as well.
      const dismiss = screen.getByRole("button", { name: "關閉分享連結" });
      expect(dismiss).toHaveAttribute("data-share-dismiss");
      expect(dismiss).toHaveClass(
        "h-11", "w-11", "text-[var(--tl-muted)]", "transition-[color,background-color]",
        "hover:bg-[color-mix(in_srgb,var(--tl-fg)_8%,transparent)]", "hover:text-[var(--tl-fg)]",
      );
      expect(dismiss.className).not.toMatch(OLD_LOOK);
      expect(dismiss.className).not.toMatch(NO_RING);
      expect(dismiss.className).not.toMatch(/\btransition-(?:colors|all)\b/);
    });
  });

  it("reaches the share button after the filters, in the order a wide screen shows them", async () => {
    stubArchive();
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "分享目前篩選" })).toBeInTheDocument());

    const picker = pickerTrigger();
    const lastType = screen.getByRole("button", { name: "重要里程碑" });
    const share = screen.getByRole("button", { name: "分享目前篩選" });
    expect(picker.compareDocumentPosition(lastType) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lastType.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("drops a share result that arrives after the filters have changed", async () => {
    const user = userEvent.setup();
    let fail!: (error: Error) => void;
    vi.spyOn(navigator.clipboard, "writeText").mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    stubArchive();
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "分享目前篩選" })).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "分享目前篩選" }));
    await user.click(screen.getByRole("button", { name: "預定直播" }));
    // The copy fails only now, for a link to filters that are no longer on screen.
    await act(async () => fail(new Error("denied")));

    expect(screen.queryByLabelText("分享連結")).not.toBeInTheDocument();
    expect(screen.queryByText("請手動複製分享連結")).not.toBeInTheDocument();
  });

  it("does not pull focus to a late share link once the reader has moved on", async () => {
    const user = userEvent.setup();
    let fail!: (error: Error) => void;
    vi.spyOn(navigator.clipboard, "writeText").mockReturnValue(new Promise((_, reject) => { fail = reject; }));
    stubArchive();
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "分享目前篩選" })).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "分享目前篩選" }));
    await user.click(pickerTrigger());
    // The copy fails while the picker holds focus; the link still appears, but focus stays put.
    await act(async () => fail(new Error("denied")));

    expect(screen.getByLabelText("分享連結")).not.toHaveFocus();
    expect(screen.getByRole("combobox", { name: "搜尋 VTuber" })).toHaveFocus();
  });

  it("reports only the latest of two overlapping shares", async () => {
    const user = userEvent.setup();
    const pending: Array<{ succeed: () => void; fail: (error: Error) => void }> = [];
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(() => new Promise<void>((resolve, reject) => {
      pending.push({ succeed: resolve, fail: reject });
    }));
    stubArchive();
    render(<Home />);
    await waitFor(() => expect(screen.getByRole("button", { name: "分享目前篩選" })).toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "分享目前篩選" }));
    await user.click(screen.getByRole("button", { name: "分享目前篩選" }));
    await act(async () => pending[1]!.succeed());
    await act(async () => pending[0]!.fail(new Error("denied")));

    expect(screen.getByText("已複製分享連結")).toBeInTheDocument();
    expect(screen.queryByLabelText("分享連結")).not.toBeInTheDocument();
  });
});

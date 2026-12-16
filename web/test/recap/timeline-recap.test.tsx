import "../next-navigation";
import { Profiler, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "@/app/page";
import ChannelAliasPage from "@/app/v/[slug]/page";
import TimelinePage from "@/app/components/TimelinePage";
import { channelProfiles } from "@/lib/channel-aliases";
import type { RecapBuildData } from "@/lib/recap/build-data";
import { RECAP_BASE_URL, recapIndexUrl } from "@/lib/recap/data";
import { withChannelOnly, withoutChannels } from "@/lib/recap/entries";
import { DEFAULT_PALETTE } from "@/lib/recap/palette";
import type { RecapIndex } from "@/lib/recap/types";
import { archiveIndexUrl, SNAPSHOT_URL } from "@/lib/snapshot";
import type { Snapshot } from "@/lib/types";
import { MINA_ID, recapIndex } from "../fixtures/recap";
import { BANNED_WORDS } from "./copy-guard";
import { type Answer, json, requestsFor, status, stubFetch } from "./fetch-stub";

// The entry points on the timeline (UI §9.1, §9.2): the banner on the home page and the link on the page of a VTuber. The pages hand the
// timeline the index that the build knew, thinned to what each of them reads, and the timeline asks the data host for the live one after
// it has mounted. The banner and the link are in the render that brings the timeline's content, so that nothing is pushed down or flashes.
// The VTuber of the pages is a channel of the site's registry, since the page of one needs a slug there; the index names it as it likes.

// What the build read, for the pages that hand the index over: the real thing reads web/.recap-data, which is whatever the last build left there.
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
const DISMISSED_2026 = "recap-banner-dismissed:2026";
const idOf = (slug: string): string => Object.entries(channelProfiles).find(([, profile]) => profile.slug === slug)![0];
const HITOMI = idOf("hitomi");
const HITOMI_NAME = channelProfiles[HITOMI]!.name;
const FILTERS = /^VTuber 篩選/;

const JANUARY = Date.parse("2027-01-10T12:00:00+08:00");
const MARCH = Date.parse("2027-03-02T12:00:00+08:00");
const BEFORE_PUBLICATION = Date.parse("2027-01-05T11:59:00+08:00");

const BANNER_TITLE = "你推這一年播了多久？";
const BANNER_TEXT = "最常幾點開台、最長的一場有多長，點進去就知道。";
// The name of the link to the hub starts with what it says (WCAG 2.5.3, Label in Name): 「去看看」, and then the year.
const GO_LINK = "去看看 2026 直播回顧";

/** The fixtures' index, in which 實Hitomi stands where 汐月ミナ does: the registry's channel, whom the pages of the timeline have a slug for. */
function indexOfHitomi(): RecapIndex {
  const index = recapIndex();
  for (const period of index.periods) period.channels = [{ id: HITOMI, displayName: "Hitomi" }];
  return index;
}

/** What a page of the site is given of it: the index thinned to what the page reads. */
const forHome = (index: RecapIndex = recapIndex()) => withoutChannels(index);
const forHitomi = (index: RecapIndex = indexOfHitomi()) => withChannelOnly(index, HITOMI);

const snapshot = (): Snapshot => ({
  version: "1.0.0", generated_at: "2027-01-10T04:00:00Z", heavy_refreshed_at: "2027-01-10T04:00:00Z",
  channels: {}, groups: [], live: [], upcoming: [], recent: [], milestones: [],
});
const archive = () => ({ version: "1.0.0", generated_at: "2027-01-10T04:00:00Z", facets: "channel", months: [] });

/** The data host: the snapshot, an archive with no month in it, and the recap index as the test has it (the fixtures' by default). */
function serve(recap: () => Answer = json(recapIndex())) {
  return stubFetch({ [SNAPSHOT_URL]: json(snapshot()), [archiveIndexUrl(SNAPSHOT_URL)]: json(archive()), [INDEX_URL]: recap });
}

// What a test sets up and must not leave to the next one is undone when the test is over, whether it passed or not: an answer that it holds
// back is given (a request that is still open is shared by whatever asks for it next, in the next test as well), a listener is taken off.
const atTheEnd: (() => void)[] = [];
function held(body: unknown) {
  let give!: (response: Response) => void;
  const promise = new Promise<Response>((resolve) => { give = resolve; });
  let given = false;
  /** Gives the answer: the body that was held, or `instead`, which is a Response as it is and anything else as JSON. */
  const release = (instead?: unknown) => {
    if (given) return;
    given = true;
    const answer = instead === undefined ? body : instead;
    give(answer instanceof Response ? answer : new Response(JSON.stringify(answer)));
  };
  atTheEnd.push(() => release());
  return { answer: () => promise, release };
}

/** Time for an answer that has been given to be taken up by the page, whether or not it shows anything of it. */
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

/** The promises that rejected with nobody to take it up, as Node reports them, from now until the test is over. */
function unhandledRejections(): unknown[] {
  const reasons: unknown[] = [];
  const note = (reason: unknown) => { reasons.push(reason); };
  process.on("unhandledRejection", note);
  atTheEnd.push(() => { process.off("unhandledRejection", note); });
  return reasons;
}

const Bare = ({ children }: { children: ReactNode }) => <>{children}</>;

/** The page at `path`, once the timeline's own content is on it. `Wrap` is what the page is rendered in (`watch(...).Profile`, say). */
async function open(path: string, props: ComponentProps<typeof TimelinePage> = {}, Wrap: ComponentType<{ children: ReactNode }> = Bare) {
  window.history.replaceState(null, "", path);
  const view = render(<Wrap><TimelinePage {...props} /></Wrap>);
  await screen.findByRole("button", { name: FILTERS });
  await settle();
  return view;
}

const banner = () => screen.queryByRole("region", { name: "2026 直播回顧" });
const yearLink = () => screen.queryByRole("link", { name: /的 2026 直播回顧/ });

/**
 * What the page is at every commit of it: whether it still says 「載入中…」, whether the timeline's own content is there (its bar of filters),
 * and whether the entry point is. A Profiler hears each commit as it is made, which a look at the page from outside cannot do when one commit
 * follows another before it looks, as they do in a test. `Profile` is what the page is rendered in, so that it is heard from its first commit.
 */
function watch(entry: () => Element | null) {
  const states: { loading: boolean; content: boolean; entry: boolean }[] = [];
  const sample = () => {
    states.push({
      loading: document.body.textContent?.includes("載入中…") ?? false,
      content: document.body.textContent?.includes("VTuber 篩選") ?? false,
      entry: entry() !== null,
    });
  };
  const Profile = ({ children }: { children: ReactNode }) => <Profiler id="page" onRender={sample}>{children}</Profiler>;
  return { states, Profile };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: JANUARY });
  vi.spyOn(console, "error");
  build.data = null;
});

afterEach(async () => {
  try {
    for (const undo of atTheEnd.splice(0)) undo();
    await settle();
    // No act() warning, no React error, no console noise from any of these tests.
    expect(console.error).not.toHaveBeenCalled();
  } finally {
    // Whatever that found, a test that failed does not hand its spy, its stubs and its clock to the next one.
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    build.data = null;
  }
});

describe("the banner on the home page", () => {
  it("is a night block in the year's words, between the header and the filters, with a way to the hub and a way to close it", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    const region = screen.getByRole("region", { name: "2026 直播回顧" });
    expect(within(region).getByRole("heading", { level: 2, name: BANNER_TITLE })).toBeInTheDocument();
    expect(within(region).getByText(BANNER_TEXT)).toBeInTheDocument();
    const go = within(region).getByRole("link", { name: GO_LINK });
    expect(go).toHaveTextContent("去看看");
    // What the link says is in its name, so that a reader who speaks to the page can say what they see.
    expect(go).toHaveAccessibleName(expect.stringContaining(go.textContent ?? ""));
    expect(go).toHaveAttribute("href", "/recap");
    expect(within(region).getByRole("button", { name: "關閉回顧橫幅" })).toBeInTheDocument();

    // The night block of 24 px on the light site, which has its own stars.
    const block = region.parentElement!;
    expect(block).toHaveClass("recap-night", "rounded-[24px]");
    expect(block.querySelectorAll("[data-star]")).toHaveLength(9);

    const header = screen.getByRole("heading", { level: 1 });
    const filters = screen.getByRole("button", { name: FILTERS });
    expect(header.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(region.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("links to /recap with a plain <a>, so that the recap loads as a page of its own", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    // The mock leaves a mark on every Link of the page, and the header's is one.
    expect(screen.getByRole("link", { name: "timeline.oshi.tw 首頁" })).toHaveAttribute("data-next-link");
    expect(screen.getByRole("link", { name: GO_LINK })).not.toHaveAttribute("data-next-link");
  });

  it("has hit areas of 44 px: the button of the link is 48 high and the close button 44 by 44", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    expect(screen.getByRole("link", { name: GO_LINK })).toHaveClass("min-h-12");
    expect(screen.getByRole("button", { name: "關閉回顧橫幅" })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: "關閉回顧橫幅" })).toHaveAttribute("type", "button");
  });

  it("gives the headline the whole width of the block, and leaves the room for the close button to the label beside it", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    const region = banner()!;
    const heading = within(region).getByRole("heading", { level: 2, name: BANNER_TITLE });
    // At 390 px the block leaves 318 px, and the headline is 280 px wide at 28 px. With room kept for the 44 px button it would have 274, and
    // 「久？」 would be on a row of its own. The button is in the corner, above the first row of the headline, so the headline needs none.
    expect(heading).not.toHaveClass("pr-11");
    // Where it does have to wrap, at 320 px, it breaks in halves and not eight characters and two.
    expect(heading).toHaveClass("text-balance");
    // The label is the row that the button stands beside, and keeps its room.
    expect(document.getElementById(region.getAttribute("aria-labelledby")!)).toHaveClass("pr-11");
  });

  it("balances the rows of the description, so that a last row of two characters does not stand alone", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    // At 390 px its 23 characters at 15 px do not fit in the 318 px of the block, and the last row is 「道。」. Balanced, they are 12 and 11.
    expect(within(banner()!).getByText(BANNER_TEXT)).toHaveClass("text-balance");
  });

  it("speaks to the reader as an entry point may, and uses no word that the recap may not", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    const text = banner()!.textContent ?? "";
    for (const word of BANNED_WORDS.filter((banned) => banned !== "你")) expect(text).not.toContain(word);
    expect(text.replaceAll("你推", "")).not.toContain("你");
  });

  it("closes with 「關閉回顧橫幅」, writes the key of the year, and stays closed when the page is opened again", async () => {
    const user = userEvent.setup();
    serve();
    const first = await open("/", { recapIndex: forHome() });
    expect(localStorage.getItem(DISMISSED_2026)).toBeNull();
    await user.click(screen.getByRole("button", { name: "關閉回顧橫幅" }));
    expect(banner()).toBeNull();
    expect(localStorage.getItem(DISMISSED_2026)).not.toBeNull();
    // The timeline is where it was.
    expect(screen.getByRole("button", { name: FILTERS })).toBeInTheDocument();

    first.unmount();
    await open("/", { recapIndex: forHome() });
    expect(banner()).toBeNull();
  });

  it("is never in the page of a reader who closed it before, not for a moment", async () => {
    localStorage.setItem(DISMISSED_2026, "1");
    serve();
    const seen = watch(banner);
    await open("/", { recapIndex: forHome() }, seen.Profile);
    expect(seen.states.some((state) => state.content)).toBe(true);
    expect(seen.states.some((state) => state.entry)).toBe(false);
  });

  it("is not closed by the key of another year", async () => {
    localStorage.setItem("recap-banner-dismissed:2025", "1");
    serve();
    await open("/", { recapIndex: forHome() });
    expect(banner()).not.toBeNull();
  });

  it("closes for as long as the page is open when the browser will not keep what is written to its storage", async () => {
    const user = userEvent.setup();
    serve();
    await open("/", { recapIndex: forHome() });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    await user.click(screen.getByRole("button", { name: "關閉回顧橫幅" }));
    expect(banner()).toBeNull();
  });

  it("is there, and the timeline with it, when the browser will not let the page read its storage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("denied", "SecurityError"); });
    serve();
    await open("/", { recapIndex: forHome() });
    expect(banner()).not.toBeNull();
    expect(screen.getByRole("button", { name: FILTERS })).toBeInTheDocument();
  });

  it("is in the render that brings the timeline's content, and neither before it nor after it", async () => {
    const snapshotAnswer = held(snapshot());
    stubFetch({ [SNAPSHOT_URL]: snapshotAnswer.answer, [archiveIndexUrl(SNAPSHOT_URL)]: json(archive()), [INDEX_URL]: json(recapIndex()) });
    const seen = watch(banner);
    window.history.replaceState(null, "", "/");
    render(<seen.Profile><TimelinePage recapIndex={forHome()} /></seen.Profile>);
    await settle();
    expect(screen.getByText("載入中…")).toBeInTheDocument();
    expect(banner()).toBeNull();

    await act(async () => { snapshotAnswer.release(); });
    await screen.findByRole("button", { name: FILTERS });
    await settle();
    expect(banner()).not.toBeNull();
    expect(seen.states.some((state) => state.content)).toBe(true);
    // Whenever the content was there, so was the banner; and it was never there while the page said it was loading.
    expect(seen.states.filter((state) => state.content).every((state) => state.entry)).toBe(true);
    expect(seen.states.filter((state) => state.loading).some((state) => state.entry)).toBe(false);
  });

  it("is not there while nothing has loaded and the snapshot cannot be had", async () => {
    stubFetch({ [SNAPSHOT_URL]: status(500), [archiveIndexUrl(SNAPSHOT_URL)]: status(500), [INDEX_URL]: json(recapIndex()) });
    window.history.replaceState(null, "", "/");
    render(<TimelinePage recapIndex={forHome()} />);
    expect(await screen.findByText("載入失敗，請稍後再試。")).toBeInTheDocument();
    await settle();
    expect(banner()).toBeNull();
  });

  it.each([
    ["from 3/1 on, Taipei time", MARCH],
    ["before the year's recap is published", BEFORE_PUBLICATION],
  ])("is not there %s", async (_when, now) => {
    vi.setSystemTime(now);
    serve();
    await open("/", { recapIndex: forHome() });
    expect(banner()).toBeNull();
    expect(screen.queryByRole("link", { name: /直播回顧/ })).toBeNull();
  });

  it("is not there when only months are published", async () => {
    const months = recapIndex();
    months.periods = months.periods.filter((period) => period.kind === "month");
    serve(json(months));
    await open("/", { recapIndex: forHome(months) });
    expect(banner()).toBeNull();
    expect(screen.queryByRole("link", { name: /直播回顧/ })).toBeNull();
  });

  it("is not there when nothing is published, which the data host says with a 404", async () => {
    serve(status(404));
    await open("/", { recapIndex: forHome({ ...recapIndex(), periods: [] }) });
    expect(banner()).toBeNull();
  });

  it("is not there on the page of a VTuber", async () => {
    serve(json(indexOfHitomi()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    expect(banner()).toBeNull();
  });

  it("is not there on the home page filtered to a VTuber, whether the channel is known or not", async () => {
    serve(json(indexOfHitomi()));
    const first = await open(`/?channel=${HITOMI}`, { recapIndex: forHome(indexOfHitomi()) });
    expect(banner()).toBeNull();
    first.unmount();

    await open("/?channel=UCunknownFictional00000000", { recapIndex: forHome(indexOfHitomi()) });
    expect(banner()).toBeNull();
  });

  it("is still there when the home page is filtered by anything else", async () => {
    serve();
    await open("/?type=recent&q=hi", { recapIndex: forHome() });
    expect(banner()).not.toBeNull();
  });
});

describe("the link on the page of a VTuber", () => {
  it("is a panel after the name and the numbers of the channel and before the filters, with the year's recap and the months besides it", async () => {
    serve(json(indexOfHitomi()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    const link = screen.getByRole("link", { name: /的 2026 直播回顧/ });
    expect(link).toHaveAttribute("href", "/recap/2026/hitomi");
    expect(link).toHaveTextContent("Hitomi的 2026 直播回顧");
    expect(link).toHaveTextContent("也有 10 到 12 月的月回顧");
    expect(screen.queryByRole("region", { name: "2026 直播回顧" })).toBeNull();

    // The card of the page's colours that the whole site draws, and no longer a block of the night: nothing of the night is round it.
    expect(link).toHaveClass("tl-panel");
    expect(link.closest(".recap-night")).toBeNull();
    expect(link.querySelector(".recap-night")).toBeNull();

    const name = screen.getByRole("heading", { level: 1, name: HITOMI_NAME });
    const numbers = screen.getByText(/有開台/).closest(".tl-panel")!.parentElement!;
    const filters = screen.getByRole("button", { name: FILTERS });
    expect(name.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(numbers.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(link.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is one link over the whole panel, with the VTuber's small holo card at its left end, an arrow in the quiet colour at its right end, and no way to close it", async () => {
    serve(json(indexOfHitomi()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    const link = screen.getByRole("link", { name: /的 2026 直播回顧/ });
    // The panel is the link itself: it holds the card, the words and the arrow, and there is nothing in it to press but itself.
    expect(link.querySelector("a, button")).toBeNull();
    expect(screen.queryByRole("button", { name: /關閉/ })).toBeNull();
    // The small card is the fixed gradient's frame with the VTuber's picture in it, tilted 6 degrees to the left. It is decoration, and the link has its words.
    const holo = link.querySelector<HTMLElement>(".tl-holo")!;
    expect(link.firstElementChild).toBe(holo);
    expect(holo).toHaveClass("-rotate-6");
    expect(holo).toHaveAttribute("aria-hidden", "true");
    expect(within(holo).getByTestId("palette-avatar").querySelector("img")).toHaveAttribute("src", channelProfiles[HITOMI]!.avatar!);
    expect(link).toHaveAccessibleName(expect.stringMatching(/^Hitomi的 2026 直播回顧/));
    const arrow = link.querySelector("svg.lucide-chevron-right");
    expect(arrow).not.toBeNull();
    expect(arrow).toHaveAttribute("aria-hidden", "true");
    expect(arrow).toHaveClass("text-[var(--tl-muted)]");
    expect(link.lastElementChild).toBe(arrow);
    expect(link).toHaveClass("min-h-14");
    // The panel's colour, border and radius are `.tl-panel`'s, and no rule of a layer wins over them: only layout is asked for beside it.
    expect(link.className).not.toMatch(/\b(?:bg|border|rounded|text|shadow)-/);
  });

  it("has no transition of its own, so that its focus ring does not fade in, and underlines its title under a pointer", async () => {
    serve(json(indexOfHitomi()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    const link = screen.getByRole("link", { name: /的 2026 直播回顧/ });
    // A fade of the colours would fade the ring of a focused link, which the page draws.
    expect(link.outerHTML).not.toMatch(/transition/);
    expect(link).toHaveClass("group");
    expect(link.querySelector("span.block")).toHaveClass("group-hover:underline");
  });

  it("is a plain <a>, so that the recap loads as a page of its own", async () => {
    serve(json(indexOfHitomi()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    expect(screen.getByRole("link", { name: /的 2026 直播回顧/ })).not.toHaveAttribute("data-next-link");
  });

  it("goes to the main slug of the VTuber, though the page was reached by another of their names", async () => {
    serve(json(indexOfHitomi()));
    await open(`/v/${HITOMI}`, { name: HITOMI_NAME, recapIndex: forHitomi() });
    expect(screen.getByRole("link", { name: /的 2026 直播回顧/ })).toHaveAttribute("href", "/recap/2026/hitomi");
  });

  it("goes to the newest month recap from 3/1 on, with no note and the month in its words", async () => {
    vi.setSystemTime(MARCH);
    serve(json(indexOfHitomi()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    const link = screen.getByRole("link", { name: "Hitomi的 2026 年 12 月直播回顧" });
    expect(link).toHaveAttribute("href", "/recap/2026/hitomi?month=12");
    expect(link.textContent).toBe("Hitomi的 2026 年 12 月直播回顧");
  });

  // hydai, 2026-12-09: a lone character on the last line of a title is a defect. The title is the name of the VTuber and the words of the
  // period, so it wraps at a name of some length: it is balanced, and each number in it is held to its unit.
  it.each([
    ["a year's", JANUARY, "Hitomi的 2026 直播回顧", ["2026 直"]],
    ["a month's", MARCH, "Hitomi的 2026 年 12 月直播回顧", ["2026 年", "12 月"]],
  ])("balances its title, and holds the numbers of %s to their units", async (_which, now, words, pairs) => {
    vi.setSystemTime(now);
    serve(json(indexOfHitomi()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    const title = screen.getByRole("link", { name: /的 2026 / }).querySelector("span.block")!;
    expect(title).toHaveTextContent(words);
    expect(title).toHaveClass("text-balance");
    expect([...title.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(pairs);
  });

  it("is not there for a VTuber the index does not list", async () => {
    serve(json(recapIndex()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi(recapIndex()) });
    expect(yearLink()).toBeNull();
    expect(screen.queryByRole("link", { name: /直播回顧/ })).toBeNull();
    // The rest of the page is there.
    expect(screen.getByRole("heading", { level: 1, name: HITOMI_NAME })).toBeInTheDocument();
  });

  it("is not there when no recap is published", async () => {
    serve(status(404));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi({ ...indexOfHitomi(), periods: [] }) });
    expect(screen.queryByRole("link", { name: /直播回顧/ })).toBeNull();
  });

  it("is on the home page as well when it is filtered to the VTuber by ?channel=, where the name of the channel is", async () => {
    serve(json(indexOfHitomi()));
    await open(`/?channel=${HITOMI}`, { recapIndex: forHome(indexOfHitomi()) });
    // The home page is sent no VTuber lists, so there is nothing to link to until the data host answers; it has by now.
    const link = screen.getByRole("link", { name: /的 2026 直播回顧/ });
    expect(link).toHaveAttribute("href", "/recap/2026/hitomi");
    expect(banner()).toBeNull();
  });

  it("is in the render that brings the timeline's content, and neither before it nor after it", async () => {
    const snapshotAnswer = held(snapshot());
    stubFetch({ [SNAPSHOT_URL]: snapshotAnswer.answer, [archiveIndexUrl(SNAPSHOT_URL)]: json(archive()), [INDEX_URL]: json(indexOfHitomi()) });
    const seen = watch(yearLink);
    window.history.replaceState(null, "", "/v/hitomi");
    render(<seen.Profile><TimelinePage name={HITOMI_NAME} recapIndex={forHitomi()} /></seen.Profile>);
    await settle();
    expect(screen.getByText("載入中…")).toBeInTheDocument();
    expect(yearLink()).toBeNull();

    await act(async () => { snapshotAnswer.release(); });
    await screen.findByRole("button", { name: FILTERS });
    await settle();
    expect(yearLink()).not.toBeNull();
    expect(seen.states.some((state) => state.content)).toBe(true);
    expect(seen.states.filter((state) => state.content).every((state) => state.entry)).toBe(true);
    expect(seen.states.filter((state) => state.loading).some((state) => state.entry)).toBe(false);
  });
});

describe("the live index", () => {
  it("is asked for once, from the data host, after the page has mounted", async () => {
    const fetchMock = serve();
    await open("/", { recapIndex: forHome() });
    expect(requestsFor(fetchMock, INDEX_URL)).toBe(1);
    expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("/recap/"))).toHaveLength(1);
  });

  it("brings the banner of a recap that was published after the build", async () => {
    serve(json(recapIndex()));
    await open("/", { recapIndex: forHome({ ...recapIndex(), periods: [] }) });
    expect(banner()).not.toBeNull();
  });

  it("brings the banner when the page was not given an index at all", async () => {
    serve(json(recapIndex()));
    await open("/");
    expect(banner()).not.toBeNull();
  });

  it("brings the link of a recap that was published after the build, with the lists of VTubers that the pages leave out", async () => {
    serve(json(indexOfHitomi()));
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi({ ...indexOfHitomi(), periods: [] }) });
    expect(screen.getByRole("link", { name: /的 2026 直播回顧/ })).toHaveAttribute("href", "/recap/2026/hitomi");
  });

  it("takes the banner away once the data host no longer lists the year, and says nothing of it", async () => {
    const live = held(recapIndex());
    serve(live.answer);
    await open("/", { recapIndex: forHome() });
    expect(banner()).not.toBeNull();
    const months = recapIndex();
    months.periods = months.periods.filter((period) => period.kind === "month");
    await act(async () => { live.release(months); });
    await waitFor(() => expect(banner()).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("takes the link away from a VTuber who has withdrawn since the build", async () => {
    const live = held(indexOfHitomi());
    serve(live.answer);
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    expect(yearLink()).not.toBeNull();
    // The year and every month are still published, and list somebody else.
    await act(async () => { live.release(recapIndex()); });
    await waitFor(() => expect(yearLink()).toBeNull());
    expect(screen.getByRole("heading", { level: 1, name: HITOMI_NAME })).toBeInTheDocument();
  });

  it("takes the banner away when the data host says that nothing is published: a 404 reads as an index with no period", async () => {
    const live = held(recapIndex());
    serve(live.answer);
    await open("/", { recapIndex: forHome() });
    expect(banner()).not.toBeNull();
    await act(async () => { live.release(new Response("not here", { status: 404 })); });
    await waitFor(() => expect(banner()).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each<[string, () => Answer]>([
    ["answers with an error", status(500)],
    ["cannot be reached", () => { throw new TypeError("Failed to fetch"); }],
    ["answers with something that is not an index", json({ version: "2.0.0", periods: [] })],
  ])("keeps the index of the build, and says nothing, when the data host %s", async (_why, answer) => {
    const unhandled = unhandledRejections();
    const fetchMock = serve(answer);
    const first = await open("/", { recapIndex: forHome() });
    expect(requestsFor(fetchMock, INDEX_URL)).toBe(1);
    expect(banner()).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/失敗|讀不到|無法/)).toBeNull();
    first.unmount();

    serve(answer);
    await open("/v/hitomi", { name: HITOMI_NAME, recapIndex: forHitomi() });
    expect(yearLink()).not.toBeNull();
    // The failure is taken up where the request is made, so that no rejection is left with nobody to answer for it.
    expect(unhandled).toEqual([]);
  });

  it("is not asked for again by the page's own refresh of the timeline", async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: JANUARY });
    const fetchMock = serve();
    await open("/", { recapIndex: forHome() });
    const snapshots = requestsFor(fetchMock, SNAPSHOT_URL);
    await act(async () => { vi.advanceTimersByTime(60_000); });
    await settle();
    expect(requestsFor(fetchMock, SNAPSHOT_URL)).toBeGreaterThan(snapshots);
    expect(requestsFor(fetchMock, INDEX_URL)).toBe(1);
  });
});

describe("the pages that hand the timeline its index", () => {
  /** What the build read: the fixtures' index in which 汐月ミナ and 實Hitomi are listed in every period. */
  function builtIndex(): RecapIndex {
    const index = recapIndex();
    for (const period of index.periods) period.channels.push({ id: HITOMI, displayName: "Hitomi" });
    return index;
  }

  it("has the home page send it with no VTuber in any period, and the rest of it as it was", () => {
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    const sent = (Home().props as ComponentProps<typeof TimelinePage>).recapIndex!;
    expect(sent.periods.map((period) => period.channels)).toEqual([[], [], [], []]);
    expect(sent).toEqual(withoutChannels(builtIndex()));
    expect(sent.periods.map((period) => period.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
    expect(JSON.stringify(sent)).not.toContain(MINA_ID);
  });

  it("has the home page send it the recap names and the palettes that the build lists", () => {
    const listed = { [HITOMI]: DEFAULT_PALETTE };
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => listed, timelineFont: () => null };
    const props = Home().props as ComponentProps<typeof TimelinePage>;
    expect(props.looks).toEqual({ names: { [MINA_ID]: "汐月ミナ", [HITOMI]: "Hitomi" }, palettes: listed, font: null });
  });

  it("has the home page send it the font that the build made for the timeline, or none", () => {
    const FONT = "/fonts/timeline-huninn-0123456789.woff2";
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => FONT };
    expect((Home().props as ComponentProps<typeof TimelinePage>).looks!.font).toBe(FONT);
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    expect((Home().props as ComponentProps<typeof TimelinePage>).looks!.font).toBeNull();
  });

  it("has the page of a VTuber send it with that VTuber only, and the VTuber's recap name", async () => {
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: "hitomi" }) });
    const props = element.props as ComponentProps<typeof TimelinePage>;
    expect(props.channelId).toBe(HITOMI);
    expect(props.name).toBe("Hitomi");
    expect(props.looks!.names[HITOMI]).toBe("Hitomi");
    expect(props.recapIndex!.periods.map((period) => period.channels)).toEqual(
      Array.from({ length: 4 }, () => [{ id: HITOMI, displayName: "Hitomi" }]),
    );
    expect(props.recapIndex).toEqual(withChannelOnly(builtIndex(), HITOMI));
    expect(JSON.stringify(props.recapIndex)).not.toContain(MINA_ID);
  });

  it("has the page of a VTuber send it the names and the palettes of every VTuber, since the reader can move to any of them", async () => {
    const listed = { [MINA_ID]: DEFAULT_PALETTE };
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => listed, timelineFont: () => null };
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: "hitomi" }) });
    const props = element.props as ComponentProps<typeof TimelinePage>;
    expect(props.looks).toEqual({ names: { [MINA_ID]: "汐月ミナ", [HITOMI]: "Hitomi" }, palettes: listed, font: null });
  });

  it("has the page of a VTuber send the font that the build made for the timeline, as the home page does", async () => {
    const FONT = "/fonts/timeline-huninn-0123456789.woff2";
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => FONT };
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: "hitomi" }) });
    expect((element.props as ComponentProps<typeof TimelinePage>).looks!.font).toBe(FONT);
  });

  it("has the page of a VTuber that no recap lists send the name the registry has for them", async () => {
    build.data = { index: recapIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: "hitomi" }) });
    const props = element.props as ComponentProps<typeof TimelinePage>;
    expect(props.name).toBe(HITOMI_NAME);
    expect(props.looks!.names).not.toHaveProperty(HITOMI);
  });

  it("has the page of a VTuber send it for the VTuber of an alias, who is the same VTuber", async () => {
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: HITOMI }) });
    const props = element.props as ComponentProps<typeof TimelinePage>;
    expect(props.channelId).toBe(HITOMI);
    expect(props.recapIndex!.periods.every((period) => period.channels.length === 1 && period.channels[0]!.id === HITOMI)).toBe(true);
  });

  it("sends an index with no period while nothing is published, which is what the build reads then", async () => {
    build.data = { index: { ...recapIndex(), periods: [] }, document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    expect((Home().props as ComponentProps<typeof TimelinePage>).recapIndex!.periods).toEqual([]);
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: "hitomi" }) });
    expect((element.props as ComponentProps<typeof TimelinePage>).recapIndex!.periods).toEqual([]);
  });
});

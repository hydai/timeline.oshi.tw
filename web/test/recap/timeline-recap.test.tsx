import "../next-navigation";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Profiler, type ComponentProps, type ComponentType, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "@/app/page";
import ChannelAliasPage from "@/app/v/[slug]/page";
import TimelinePage from "@/app/components/TimelinePage";
import { NEUTRAL_PALETTE } from "@/app/components/look";
import { channelProfiles } from "@/lib/channel-aliases";
import type { RecapBuildData } from "@/lib/recap/build-data";
import { RECAP_BASE_URL, recapIndexUrl } from "@/lib/recap/data";
import { pickBannerFaces, withChannelOnly, withYearChannels } from "@/lib/recap/entries";
import { DEFAULT_PALETTE } from "@/lib/recap/palette";
import { paletteVars } from "@/app/components/recap/surfaces";
import type { RecapIndex } from "@/lib/recap/types";
import { archiveIndexUrl, SNAPSHOT_URL } from "@/lib/snapshot";
import type { Snapshot } from "@/lib/types";
import { MINA_ID, recapIndex } from "../fixtures/recap";
import { BRIGHT, channel, PASTEL } from "../fixtures/timeline";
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
const FOMIRA = idOf("hitomi");
// Two names, from two places. FOMIRA_NAME is the registry's own name for the channel: the page of /v/[slug] sends it as the page's name when no recap
// lists the VTuber, and these tests hand it to the page as its name in the same way. The links to the recap take the made-up 「Fomira」 from the
// recap index instead (indexOfFomira).
const FOMIRA_NAME = channelProfiles[FOMIRA]!.name;
const FILTERS = /^VTuber 篩選/;

const JANUARY = Date.parse("2027-01-10T12:00:00+08:00");
const MARCH = Date.parse("2027-03-02T12:00:00+08:00");
const BEFORE_PUBLICATION = Date.parse("2027-01-05T11:59:00+08:00");

const BANNER_TITLE = "你推這一年播了多久？";
const BANNER_TEXT = "最常幾點開台、最長的一場有多長，點進去就知道。";
// The name of the link to the hub starts with what it says (WCAG 2.5.3, Label in Name): 「去看看」, and then the year.
const GO_LINK = "去看看 2026 直播回顧";

/** The fixtures' index, in which the registry's channel with the slug `hitomi` (FOMIRA here) stands where 汐月ミナ does: the pages of the timeline have a slug for it. */
function indexOfFomira(): RecapIndex {
  const index = recapIndex();
  for (const period of index.periods) period.channels = [{ id: FOMIRA, displayName: "Fomira" }];
  return index;
}

/** What a page of the site is given of it: the index thinned to what the page reads. The home page reads the VTubers of the year, for the faces on the banner. */
const forHome = (index: RecapIndex = recapIndex()) => withYearChannels(index);
const forFomira = (index: RecapIndex = indexOfFomira()) => withChannelOnly(index, FOMIRA);

const snapshot = (): Snapshot => ({
  version: "1.0.0", generated_at: "2027-01-10T04:00:00Z", heavy_refreshed_at: "2027-01-10T04:00:00Z",
  channels: {}, groups: [], live: [], upcoming: [], recent: [], milestones: [],
});
const archive = () => ({ version: "1.0.0", generated_at: "2027-01-10T04:00:00Z", facets: "channel", months: [] });

/** The data host: the snapshot, an archive with no month in it, and the recap index as the test has it (the fixtures' by default). */
function serve(recap: () => Answer = json(recapIndex())) {
  return stubFetch({ [SNAPSHOT_URL]: json(snapshot()), [archiveIndexUrl(SNAPSHOT_URL)]: json(archive()), [INDEX_URL]: recap });
}

// The faces on the banner: six VTubers of the fictional kind, c01 to c06, whom the snapshot knows, each with a picture of their own, and who all have a recap
// in the year. The index of the build lists the year's channels, and a month beside it lists somebody else.
const FACE_IDS = ["c01", "c02", "c03", "c04", "c05", "c06"];
const avatarOf = (id: string) => `https://example.test/${id}.png`;
const snapshotOf = (ids: string[] = FACE_IDS): Snapshot => ({
  ...snapshot(),
  channels: Object.fromEntries(ids.map((id) => [id, channel(id, { name: `測試用名字 ${id}`, avatar: avatarOf(id) })])),
});
function indexOfYear(ids: string[] = FACE_IDS): RecapIndex {
  const index = recapIndex();
  for (const period of index.periods) period.channels = period.kind === "year" ? ids.map((id) => ({ id, displayName: `測試用名字 ${id}` })) : [{ id: "c07", displayName: "測試用名字 c07" }];
  return index;
}
/** The data host with this snapshot and this index. */
function serveFaces(snap: Snapshot, index: RecapIndex = indexOfYear()) {
  return stubFetch({ [SNAPSHOT_URL]: json(snap), [archiveIndexUrl(SNAPSHOT_URL)]: json(archive()), [INDEX_URL]: json(index) });
}
/** The pictures on the faces of the banner, one for each face, in the order that the faces lie in the stack: the first at the left. */
const facePictures = () => [...banner()!.querySelectorAll(".tl-banner-face img")].map((picture) => picture.getAttribute("src"));
/** The column of the banner's copy, which is what keeps the room for the stack of faces at its right. */
const textColumnOf = (region: HTMLElement) => document.getElementById(region.getAttribute("aria-labelledby")!)!.parentElement!;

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
  it("is a pink paper block in the year's words, between the header and the filters, with a way to the hub and a way to close it", async () => {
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

    // The paper of the default pink, which `.tl-banner` turns into the block of the light site and of the dark one: it is the block itself, and no night is in it or round it.
    expect(region).toHaveClass("tl-banner");
    expect(region.closest(".recap-night")).toBeNull();
    expect(region.querySelector(".recap-night")).toBeNull();
    expect(region.querySelector("[data-star]")).toBeNull();
    for (const [name, value] of Object.entries(paletteVars(DEFAULT_PALETTE))) expect(region.style.getPropertyValue(name)).toBe(value);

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

  it("has hit areas of 44 px: the button of the link is 44 high and the close button 44 by 44", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    expect(screen.getByRole("link", { name: GO_LINK })).toHaveClass("min-h-11");
    expect(screen.getByRole("button", { name: "關閉回顧橫幅" })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: "關閉回顧橫幅" })).toHaveAttribute("type", "button");
  });

  // The page draws the ring of a focused control (`.tl-page :focus-visible`), and a transition of the colours would include the outline's and fade the ring in.
  it("leaves the focus ring to the page: it asks for none of its own, and its link and its button have no transition that fades one in", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    const region = banner()!;
    for (const control of [within(region).getByRole("link", { name: GO_LINK }), within(region).getByRole("button", { name: "關閉回顧橫幅" })]) {
      expect(control.className).not.toMatch(/(?:^|\s)(?:[\w-]+:)*(?:ring|outline)-/);
      expect(control.className).not.toMatch(/transition-(?:colors|all)\b/);
    }
  });

  it("draws its link and its close button in the block's own colours, and the hover of the button as the text colour at 10%", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    const region = banner()!;
    expect(within(region).getByRole("link", { name: GO_LINK })).toHaveClass("bg-[var(--banner-button-bg)]", "text-[var(--banner-button-fg)]");
    expect(within(region).getByRole("button", { name: "關閉回顧橫幅" })).toHaveClass(
      "text-[var(--banner-fg)]", "hover:bg-[color-mix(in_srgb,var(--banner-fg)_10%,transparent)]",
    );
  });

  // The block is painted with the roles of its palette and the tokens that `.tl-banner` makes of them. A colour written in the component would be one that no rule of the
  // stylesheet knows of, and that no test of the contrast reads.
  it("writes no colour of its own: the roles and the tokens paint it", () => {
    const source = readFileSync(join(import.meta.dirname, "../../app/components/RecapBanner.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
    expect(source).not.toMatch(/#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(/);
  });

  // At 390 px the block leaves the copy 196 px beside three faces, and at 320 px 153, since the faces take their room. The site's Chinese keeps its phrases whole (keep-all),
  // so a headline that is one run of ten characters has no place to break, and it was cut at the edge of the block at 320. It is two phrases with the one place a row may
  // break between them: 「你推這一年」 and 「播了多久？」.
  it("breaks the headline between its two phrases, so that no row of it is cut and none is left with a character or two", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    const heading = within(banner()!).getByRole("heading", { level: 2, name: BANNER_TITLE });
    expect([...heading.childNodes].map((node) => (node instanceof HTMLElement ? node.tagName : node.textContent))).toEqual(["你推這一年", "WBR", "播了多久？"]);
    // Where the two phrases do not fit one row they are halves, and a phrase that could not fit a row breaks inside it and is not cut.
    expect(heading).toHaveClass("text-balance", "wrap-anywhere");
  });

  it("balances the rows of the description, and breaks them after its marks and nowhere inside a phrase", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    const text = within(banner()!).getByText(BANNER_TEXT);
    // The description is three phrases, 「最常幾點開台、」, 「最長的一場有多長，」 and 「點進去就知道。」, and a row breaks after a mark (keep-all): the last row is a phrase of seven
    // characters. A row that could not hold a phrase breaks inside it and is not cut.
    expect(text).toHaveClass("text-balance", "wrap-anywhere");
  });

  it("keeps the label above the copy in the quiet colour of the block, with its year held to its unit", async () => {
    serve();
    await open("/", { recapIndex: forHome() });
    const region = banner()!;
    const label = document.getElementById(region.getAttribute("aria-labelledby")!)!;
    expect(label).toHaveTextContent("2026 直播回顧");
    expect(label).toHaveClass("text-[var(--banner-label)]");
    // 「2026 直」 is one run that a row does not break inside, and its digits are Nunito's.
    expect([...label.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(["2026 直"]);
    expect(label.querySelector(".tl-num")).toHaveTextContent("2026");
    expect(label.compareDocumentPosition(within(region).getByRole("heading", { level: 2 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
    serve(json(indexOfFomira()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
    expect(banner()).toBeNull();
  });

  it("is not there on the home page filtered to a VTuber, whether the channel is known or not", async () => {
    serve(json(indexOfFomira()));
    const first = await open(`/?channel=${FOMIRA}`, { recapIndex: forHome(indexOfFomira()) });
    expect(banner()).toBeNull();
    first.unmount();

    await open("/?channel=UCunknownFictional00000000", { recapIndex: forHome(indexOfFomira()) });
    expect(banner()).toBeNull();
  });

  it("is still there when the home page is filtered by anything else", async () => {
    serve();
    await open("/?type=recent&q=hi", { recapIndex: forHome() });
    expect(banner()).not.toBeNull();
  });
});

// Three VTubers of the year stand at the right of the banner, as small cards in their own colours (site redesign §8.5). They are chosen from the VTubers that the year's
// recap lists and the snapshot knows (it has their pictures), and drawn once, when the banner comes into the page. Nobody is the same one each time, so that the banner
// does not seem to recommend anyone.
describe("the faces on the banner", () => {
  /** The faces that a draw gives: `pickBannerFaces` itself, from the one random that a test sets. */
  const drawn = (ids: string[], random: number) => pickBannerFaces(ids, 3, () => random);

  it("shows three VTubers of the year, drawn when the page opens, and the same three after a refresh", async () => {
    vi.useRealTimers();
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: JANUARY });
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    serveFaces(snapshotOf());
    await open("/", { recapIndex: forHome(indexOfYear()) });
    expect(facePictures()).toEqual(drawn(FACE_IDS, 0.99).map(avatarOf));
    expect(facePictures()).toHaveLength(3);
    // The draw that the refresh would make if it drew again gives other faces, so that the check below can tell.
    expect(drawn(FACE_IDS, 0)).not.toEqual(drawn(FACE_IDS, 0.99));

    // The page asks for its snapshot again after a minute, and has a stream in it that the first did not.
    random.mockReturnValue(0);
    const refreshed = serveFaces({
      ...snapshotOf(), generated_at: "2027-01-10T04:01:00Z",
      live: [{ videoId: "v-c03", channelId: "c03", title: "測試用直播", thumbnail: null, url: "https://example.test/c03", actualStart: "2027-01-10T03:30:00Z" }],
    });
    await act(async () => { vi.advanceTimersByTime(60_000); });
    await settle();
    expect(requestsFor(refreshed, SNAPSHOT_URL)).toBeGreaterThan(0);
    expect(screen.getByText("測試用直播")).toBeInTheDocument();
    expect(facePictures()).toEqual(drawn(FACE_IDS, 0.99).map(avatarOf));
  });

  it("draws again each time the page is opened, and never the same VTuber twice in one banner", async () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.99);
    serveFaces(snapshotOf());
    const first = await open("/", { recapIndex: forHome(indexOfYear()) });
    expect(facePictures()).toEqual(drawn(FACE_IDS, 0.99).map(avatarOf));
    first.unmount();

    random.mockReturnValue(0);
    await open("/", { recapIndex: forHome(indexOfYear()) });
    expect(facePictures()).toEqual(drawn(FACE_IDS, 0).map(avatarOf));
    expect(new Set(facePictures()).size).toBe(3);
  });

  it("draws from the VTubers that the year lists and the snapshot knows, and from nobody else", async () => {
    // The snapshot knows c01 to c08, the year lists c99 (whom the snapshot does not know), c05, c04 and c03. A random that always says 0 takes the first of what is left.
    vi.spyOn(Math, "random").mockReturnValue(0);
    serveFaces(snapshotOf([...FACE_IDS, "c08"]), indexOfYear(["c99", "c05", "c04", "c03"]));
    await open("/", { recapIndex: forHome(indexOfYear(["c99", "c05", "c04", "c03"])) });
    expect(facePictures()).toEqual(["c05", "c04", "c03"].map(avatarOf));
  });

  it("draws what there is when fewer than three qualify, and no stack and no room for it when none does", async () => {
    const stack = () => banner()!.querySelector("[aria-hidden='true']:has(.tl-banner-face)");
    // Two of the year's three are known to the snapshot.
    serveFaces(snapshotOf(["c01", "c02"]), indexOfYear(["c01", "c02", "c99"]));
    const two = await open("/", { recapIndex: forHome(indexOfYear(["c01", "c02", "c99"])) });
    expect(facePictures()).toHaveLength(2);
    expect(new Set(facePictures())).toEqual(new Set(["c01", "c02"].map(avatarOf)));
    const roomForTwo = textColumnOf(banner()!).className;
    expect(roomForTwo).toMatch(/\bpr-/);
    two.unmount();

    serveFaces(snapshotOf(["c01"]), indexOfYear(["c01", "c99"]));
    const one = await open("/", { recapIndex: forHome(indexOfYear(["c01", "c99"])) });
    expect(facePictures()).toEqual([avatarOf("c01")]);
    expect(textColumnOf(banner()!).className).toMatch(/\bpr-/);
    expect(textColumnOf(banner()!).className).not.toBe(roomForTwo);
    one.unmount();

    // Nobody of the year is known to the snapshot, or the year lists nobody: the block is the copy alone.
    for (const [ids, index] of [[["c01"], indexOfYear(["c99"])], [["c01"], indexOfYear([])]] as const) {
      serveFaces(snapshotOf([...ids]), index);
      const none = await open("/", { recapIndex: forHome(index) });
      const region = banner()!;
      expect(region.querySelector(".tl-banner-face")).toBeNull();
      expect(region.querySelector("[data-sparkle]")).toBeNull();
      expect(stack()).toBeNull();
      expect(textColumnOf(region).className).not.toMatch(/\bpr-/);
      // The block is as it was: the copy, the link and the button.
      expect(within(region).getByRole("heading", { level: 2, name: BANNER_TITLE })).toBeInTheDocument();
      expect(within(region).getByRole("link", { name: GO_LINK })).toBeInTheDocument();
      none.unmount();
    }
  });

  it("draws each face as a small card in the base of its own VTuber, the neutral one for a VTuber that the build has no palette for", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    serveFaces(snapshotOf());
    await open("/", {
      recapIndex: forHome(indexOfYear()),
      looks: { names: {}, palettes: { c01: BRIGHT, c02: PASTEL }, font: null },
    });
    const faces = [...banner()!.querySelectorAll<HTMLElement>(".tl-banner-face")];
    expect(faces.map((face) => face.style.getPropertyValue("--recap-base"))).toEqual([BRIGHT.base, PASTEL.base, NEUTRAL_PALETTE.base]);
    // The roles that the card, its block, its dots and the picture's fallback read are on the card: what a card is drawn from is the VTuber's.
    const [bright] = faces;
    for (const role of ["strong", "on-base", "soft"]) expect(bright!.style.getPropertyValue(`--recap-${role}`)).not.toBe("");
    expect(bright!.style.getPropertyValue("--recap-strong")).toBe(BRIGHT.strong);
    expect(bright!.style.getPropertyValue("--recap-base-dots")).toBe(paletteVars(BRIGHT)["--recap-base-dots"]);
  });

  it("tilts them −12°, 3° and 14° in the order of the draw, over each other from the first to the last, with a gold star beside them", async () => {
    serveFaces(snapshotOf());
    await open("/", { recapIndex: forHome(indexOfYear()) });
    const faces = [...banner()!.querySelectorAll<HTMLElement>(".tl-banner-face")];
    expect(faces).toHaveLength(3);
    expect(faces[0]).toHaveClass("-rotate-12");
    expect(faces[1]).toHaveClass("rotate-3");
    expect(faces[2]).toHaveClass("rotate-[14deg]");
    // Each one lies over the one before it, since a later element of a stack is painted over an earlier one, and the faces are positioned and none has a z-index.
    for (const face of faces) {
      expect(face).toHaveClass("absolute");
      expect(face.className).not.toMatch(/\bz-/);
    }
    const stars = banner()!.querySelectorAll<SVGElement>("[data-sparkle]");
    expect(stars).toHaveLength(1);
    expect(stars[0]!.getAttribute("style")).toMatch(/fill:\s*(?:#FBBF24|rgb\(251,\s*191,\s*36\))/i);
  });

  it("is decoration: hidden from a screen reader, out of the way of a click, and below the close button that stands in its corner", async () => {
    serveFaces(snapshotOf());
    await open("/", { recapIndex: forHome(indexOfYear()) });
    const region = banner()!;
    const stack = region.querySelector(".tl-banner-face")!.closest("[aria-hidden='true']")!;
    expect(stack).toHaveAttribute("aria-hidden", "true");
    expect(stack).toHaveClass("pointer-events-none");
    expect(stack.contains(region.querySelector("[data-sparkle]"))).toBe(true);
    expect(stack.querySelector("a, button")).toBeNull();
    expect(within(region).queryAllByRole("img")).toEqual([]);
    // The block's links and buttons are the two that it had, and the stack is not among the copy.
    expect(within(region).getAllByRole("link")).toHaveLength(1);
    expect(within(region).getAllByRole("button")).toHaveLength(1);
    expect(stack.contains(document.getElementById(region.getAttribute("aria-labelledby")!))).toBe(false);
    // The faces are drawn after the copy and before the button, so that the button, which is last, is over any of them.
    const close = within(region).getByRole("button", { name: "關閉回顧橫幅" });
    expect(textColumnOf(region).compareDocumentPosition(stack) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(stack.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The stack clips what leaves the block at the right edge, and the block itself clips nothing: the ring of the close button, which lies out of its corner, is whole.
    expect(stack).toHaveClass("overflow-hidden");
    expect(region).not.toHaveClass("overflow-hidden");
  });

  it("shows the initial of a VTuber who has no picture, or whose picture fails to load, and never a broken one", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const snap = snapshotOf(["c01", "c02", "c03"]);
    snap.channels.c01 = channel("c01", { name: "零號", avatar: null });
    serveFaces(snap, indexOfYear(["c01", "c02", "c03"]));
    await open("/", { recapIndex: forHome(indexOfYear(["c01", "c02", "c03"])) });
    const faces = [...banner()!.querySelectorAll<HTMLElement>(".tl-banner-face")];
    // No picture at all: the initial of the name, on the soft of the VTuber, and no image.
    expect(faces[0]!.querySelector("img")).toBeNull();
    expect(faces[0]).toHaveTextContent("零");
    // A picture that fails to load is the initial too, once the browser says so.
    const picture = faces[1]!.querySelector("img")!;
    expect(picture).toHaveAttribute("src", avatarOf("c02"));
    fireEvent.error(picture);
    expect(faces[1]!.querySelector("img")).toBeNull();
    expect(faces[1]).toHaveTextContent("測");
    // The pictures are above the fold, so they are asked for at once.
    expect(faces[2]!.querySelector("img")).not.toHaveAttribute("loading");
  });

  // The page shows a VTuber by the name that their recap gives them (`showNames`), and the initial on a face is the first letter of the name that the page shows. A channel's
  // own name can start with another letter than the recap's, and the face must not take that one.
  it("draws the initial of a VTuber's recap name when they have no picture, not of their channel's name", async () => {
    // A random of 0 takes the first of the year's VTubers each time, and the year lists c01 first.
    vi.spyOn(Math, "random").mockReturnValue(0);
    const snap = snapshotOf();
    snap.channels.c01 = channel("c01", { name: "乙名字", avatar: null });
    serveFaces(snap);
    await open("/", { recapIndex: forHome(indexOfYear()), looks: { names: { c01: "甲名字" }, palettes: {}, font: null } });
    const [first] = banner()!.querySelectorAll<HTMLElement>(".tl-banner-face");
    expect(first!.querySelector("img")).toBeNull();
    expect(first).toHaveTextContent("甲");
    expect(first).not.toHaveTextContent("乙");
  });
});

describe("the link on the page of a VTuber", () => {
  it("is a panel after the name and the numbers of the channel and before the filters, with the year's recap and the months besides it", async () => {
    serve(json(indexOfFomira()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
    const link = screen.getByRole("link", { name: /的 2026 直播回顧/ });
    expect(link).toHaveAttribute("href", "/recap/2026/hitomi");
    expect(link).toHaveTextContent("Fomira的 2026 直播回顧");
    expect(link).toHaveTextContent("也有 10 到 12 月的月回顧");
    expect(screen.queryByRole("region", { name: "2026 直播回顧" })).toBeNull();

    // The card of the page's colours that the whole site draws, and no longer a block of the night: nothing of the night is round it.
    expect(link).toHaveClass("tl-panel");
    expect(link.closest(".recap-night")).toBeNull();
    expect(link.querySelector(".recap-night")).toBeNull();

    const name = screen.getByRole("heading", { level: 1, name: FOMIRA_NAME });
    const numbers = screen.getByText(/有開台/).closest(".tl-panel")!.parentElement!;
    const filters = screen.getByRole("button", { name: FILTERS });
    expect(name.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(numbers.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(link.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is one link over the whole panel, with the VTuber's small holo card at its left end, an arrow in the quiet colour at its right end, and no way to close it", async () => {
    serve(json(indexOfFomira()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
    const link = screen.getByRole("link", { name: /的 2026 直播回顧/ });
    // The panel is the link itself: it holds the card, the words and the arrow, and there is nothing in it to press but itself.
    expect(link.querySelector("a, button")).toBeNull();
    expect(screen.queryByRole("button", { name: /關閉/ })).toBeNull();
    // The small card is the fixed gradient's frame with the VTuber's picture in it, tilted 6 degrees to the left. It is decoration, and the link has its words.
    const holo = link.querySelector<HTMLElement>(".tl-holo")!;
    expect(link.firstElementChild).toBe(holo);
    expect(holo).toHaveClass("-rotate-6");
    expect(holo).toHaveAttribute("aria-hidden", "true");
    expect(within(holo).getByTestId("palette-avatar").querySelector("img")).toHaveAttribute("src", channelProfiles[FOMIRA]!.avatar!);
    expect(link).toHaveAccessibleName(expect.stringMatching(/^Fomira的 2026 直播回顧/));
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
    serve(json(indexOfFomira()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
    const link = screen.getByRole("link", { name: /的 2026 直播回顧/ });
    // A fade of the colours would fade the ring of a focused link, which the page draws.
    expect(link.outerHTML).not.toMatch(/transition/);
    expect(link).toHaveClass("group");
    expect(link.querySelector("span.block")).toHaveClass("group-hover:underline");
  });

  it("is a plain <a>, so that the recap loads as a page of its own", async () => {
    serve(json(indexOfFomira()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
    expect(screen.getByRole("link", { name: /的 2026 直播回顧/ })).not.toHaveAttribute("data-next-link");
  });

  it("goes to the main slug of the VTuber, though the page was reached by another of their names", async () => {
    serve(json(indexOfFomira()));
    await open(`/v/${FOMIRA}`, { name: FOMIRA_NAME, recapIndex: forFomira() });
    expect(screen.getByRole("link", { name: /的 2026 直播回顧/ })).toHaveAttribute("href", "/recap/2026/hitomi");
  });

  it("goes to the newest month recap from 3/1 on, with no note and the month in its words", async () => {
    vi.setSystemTime(MARCH);
    serve(json(indexOfFomira()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
    const link = screen.getByRole("link", { name: "Fomira的 2026 年 12 月直播回顧" });
    expect(link).toHaveAttribute("href", "/recap/2026/hitomi?month=12");
    expect(link.textContent).toBe("Fomira的 2026 年 12 月直播回顧");
  });

  // hydai, 2026-12-09: a lone character on the last line of a title is a defect. The title is the name of the VTuber and the words of the
  // period, so it wraps at a name of some length: it is balanced, and each number in it is held to its unit.
  it.each([
    ["a year's", JANUARY, "Fomira的 2026 直播回顧", ["2026 直"]],
    ["a month's", MARCH, "Fomira的 2026 年 12 月直播回顧", ["2026 年", "12 月"]],
  ])("balances its title, and holds the numbers of %s to their units", async (_which, now, words, pairs) => {
    vi.setSystemTime(now);
    serve(json(indexOfFomira()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
    const title = screen.getByRole("link", { name: /的 2026 / }).querySelector("span.block")!;
    expect(title).toHaveTextContent(words);
    expect(title).toHaveClass("text-balance");
    expect([...title.querySelectorAll("span.whitespace-pre")].map((span) => span.textContent)).toEqual(pairs);
  });

  it("is not there for a VTuber the index does not list", async () => {
    serve(json(recapIndex()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira(recapIndex()) });
    expect(yearLink()).toBeNull();
    expect(screen.queryByRole("link", { name: /直播回顧/ })).toBeNull();
    // The rest of the page is there.
    expect(screen.getByRole("heading", { level: 1, name: FOMIRA_NAME })).toBeInTheDocument();
  });

  it("is not there when no recap is published", async () => {
    serve(status(404));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira({ ...indexOfFomira(), periods: [] }) });
    expect(screen.queryByRole("link", { name: /直播回顧/ })).toBeNull();
  });

  it("is on the home page as well when it is filtered to the VTuber by ?channel=, where the name of the channel is", async () => {
    serve(json(indexOfFomira()));
    await open(`/?channel=${FOMIRA}`, { recapIndex: forHome(indexOfFomira()) });
    // The home page is sent no VTuber lists, so there is nothing to link to until the data host answers; it has by now.
    const link = screen.getByRole("link", { name: /的 2026 直播回顧/ });
    expect(link).toHaveAttribute("href", "/recap/2026/hitomi");
    expect(banner()).toBeNull();
  });

  it("is in the render that brings the timeline's content, and neither before it nor after it", async () => {
    const snapshotAnswer = held(snapshot());
    stubFetch({ [SNAPSHOT_URL]: snapshotAnswer.answer, [archiveIndexUrl(SNAPSHOT_URL)]: json(archive()), [INDEX_URL]: json(indexOfFomira()) });
    const seen = watch(yearLink);
    window.history.replaceState(null, "", "/v/hitomi");
    render(<seen.Profile><TimelinePage name={FOMIRA_NAME} recapIndex={forFomira()} /></seen.Profile>);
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
    serve(json(indexOfFomira()));
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira({ ...indexOfFomira(), periods: [] }) });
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
    const live = held(indexOfFomira());
    serve(live.answer);
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
    expect(yearLink()).not.toBeNull();
    // The year and every month are still published, and list somebody else.
    await act(async () => { live.release(recapIndex()); });
    await waitFor(() => expect(yearLink()).toBeNull());
    expect(screen.getByRole("heading", { level: 1, name: FOMIRA_NAME })).toBeInTheDocument();
  });

  // The faces are drawn once, from what the build lists, and what the data host answers after that replaces what the build knew: a VTuber who has withdrawn since the build, whom the
  // page is told of only when the answer comes, is no longer shown from the stale list, and nobody is drawn in their place.
  describe("on the faces of the banner", () => {
    const yearOfC02To06 = () => indexOfYear(["c02", "c03", "c04", "c05", "c06"]);
    /** The page with a random of 0, which draws the first three that the build lists (c01, c02 and c03); the data host's answer is held until the test gives it. */
    async function openHolding(answer: unknown, snap: Snapshot = snapshotOf()) {
      vi.spyOn(Math, "random").mockReturnValue(0);
      const live = held(answer);
      stubFetch({ [SNAPSHOT_URL]: json(snap), [archiveIndexUrl(SNAPSHOT_URL)]: json(archive()), [INDEX_URL]: live.answer });
      await open("/", { recapIndex: forHome(indexOfYear()) });
      expect(facePictures()).toEqual(["c01", "c02", "c03"].map(avatarOf));
      return live;
    }
    /** What the faces lie in, which is as wide as the faces that there are (the layer that clips it is its parent). */
    const stackOfFaces = () => banner()!.querySelector(".tl-banner-face")!.parentElement!;

    it("takes the face of a VTuber away who has withdrawn since the build, keeps the other two, and draws nobody in their place", async () => {
      const live = await openHolding(yearOfC02To06());
      const roomForThree = textColumnOf(banner()!).className;
      // All three are drawn, and the stack is as wide as three faces.
      expect(banner()!.querySelectorAll(".tl-banner-face")).toHaveLength(3);
      expect(stackOfFaces()).toHaveClass("w-[138px]");
      await act(async () => { live.release(); });
      // The year is still published and lists everybody but c01. A draw made again would give c02, c03 and c04, so that three faces would be there.
      await waitFor(() => expect(facePictures()).toEqual(["c02", "c03"].map(avatarOf)));
      const faces = [...banner()!.querySelectorAll<HTMLElement>(".tl-banner-face")];
      expect(faces).toHaveLength(2);
      // The two that are left take the first two places, and not the second and the third that they had, and the stack is as wide as two faces.
      expect(faces[0]).toHaveClass("left-0 top-[18px] -rotate-12");
      expect(faces[1]).toHaveClass("left-10 top-0 rotate-3");
      expect(stackOfFaces()).toHaveClass("w-[102px]");
      // The copy's room follows the faces that are there.
      expect(textColumnOf(banner()!).className).toMatch(/\bpr-/);
      expect(textColumnOf(banner()!).className).not.toBe(roomForThree);
    });

    it("leaves no stack and no room for one when the data host lists none of the three that were drawn", async () => {
      const live = await openHolding(indexOfYear(["c04", "c05", "c06"]));
      await act(async () => { live.release(); });
      await waitFor(() => expect(banner()!.querySelector(".tl-banner-face")).toBeNull());
      const region = banner()!;
      expect(region.querySelector("[data-sparkle]")).toBeNull();
      expect(region.querySelector(".pointer-events-none")).toBeNull();
      expect(textColumnOf(region).className).not.toMatch(/\bpr-/);
      // The banner itself is still there, with the year and the way to the hub.
      expect(within(region).getByRole("link", { name: GO_LINK })).toBeInTheDocument();
    });

    it("takes the face of a VTuber away whom the snapshot no longer knows once it is taken in again", async () => {
      vi.useRealTimers();
      vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: JANUARY });
      vi.spyOn(Math, "random").mockReturnValue(0);
      serveFaces(snapshotOf());
      await open("/", { recapIndex: forHome(indexOfYear()) });
      expect(facePictures()).toEqual(["c01", "c02", "c03"].map(avatarOf));
      // The page asks for its snapshot again after a minute, and the data host no longer has c02 in it.
      const refreshed = serveFaces({ ...snapshotOf(["c01", "c03", "c04", "c05", "c06"]), generated_at: "2027-01-10T04:01:00Z" });
      await act(async () => { vi.advanceTimersByTime(60_000); });
      await settle();
      expect(requestsFor(refreshed, SNAPSHOT_URL)).toBeGreaterThan(0);
      expect(facePictures()).toEqual(["c01", "c03"].map(avatarOf));
    });

    it("draws nobody again when the data host lists others as well: the three stay", async () => {
      const live = await openHolding(indexOfYear(["c08", ...FACE_IDS]), snapshotOf([...FACE_IDS, "c08"]));
      await act(async () => { live.release(); });
      await settle();
      // A draw made again, with the random at 0, would take c08, who is first of the list now, and c01 and c02.
      expect(facePictures()).toEqual(["c01", "c02", "c03"].map(avatarOf));
    });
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
    await open("/v/hitomi", { name: FOMIRA_NAME, recapIndex: forFomira() });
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
  /** What the build read: the fixtures' index in which 汐月ミナ and the registry's channel with the slug `hitomi` (FOMIRA) are listed in every period. */
  function builtIndex(): RecapIndex {
    const index = recapIndex();
    for (const period of index.periods) period.channels.push({ id: FOMIRA, displayName: "Fomira" });
    return index;
  }

  it("has the home page send it with the VTubers of the year and none of the months, and the rest of it as it was", () => {
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    const sent = (Home().props as ComponentProps<typeof TimelinePage>).recapIndex!;
    // The banner draws three of the year's VTubers, so the year keeps its list; the months, which the home page reads nothing of, have none.
    expect(sent.periods.map((period) => period.channels)).toEqual([
      [{ id: MINA_ID, displayName: "汐月ミナ" }, { id: FOMIRA, displayName: "Fomira" }], [], [], [],
    ]);
    expect(sent).toEqual(withYearChannels(builtIndex()));
    expect(sent.periods.map((period) => period.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
    expect(JSON.stringify(sent)).toContain(MINA_ID);
  });

  it("has the home page send it the recap names and the palettes that the build lists", () => {
    const listed = { [FOMIRA]: DEFAULT_PALETTE };
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => listed, timelineFont: () => null };
    const props = Home().props as ComponentProps<typeof TimelinePage>;
    expect(props.looks).toEqual({ names: { [MINA_ID]: "汐月ミナ", [FOMIRA]: "Fomira" }, palettes: listed, font: null });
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
    expect(props.channelId).toBe(FOMIRA);
    expect(props.name).toBe("Fomira");
    expect(props.looks!.names[FOMIRA]).toBe("Fomira");
    expect(props.recapIndex!.periods.map((period) => period.channels)).toEqual(
      Array.from({ length: 4 }, () => [{ id: FOMIRA, displayName: "Fomira" }]),
    );
    expect(props.recapIndex).toEqual(withChannelOnly(builtIndex(), FOMIRA));
    expect(JSON.stringify(props.recapIndex)).not.toContain(MINA_ID);
  });

  it("has the page of a VTuber send it the names and the palettes of every VTuber, since the reader can move to any of them", async () => {
    const listed = { [MINA_ID]: DEFAULT_PALETTE };
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => listed, timelineFont: () => null };
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: "hitomi" }) });
    const props = element.props as ComponentProps<typeof TimelinePage>;
    expect(props.looks).toEqual({ names: { [MINA_ID]: "汐月ミナ", [FOMIRA]: "Fomira" }, palettes: listed, font: null });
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
    expect(props.name).toBe(FOMIRA_NAME);
    expect(props.looks!.names).not.toHaveProperty(FOMIRA);
  });

  it("has the page of a VTuber send it for the VTuber of an alias, who is the same VTuber", async () => {
    build.data = { index: builtIndex(), document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: FOMIRA }) });
    const props = element.props as ComponentProps<typeof TimelinePage>;
    expect(props.channelId).toBe(FOMIRA);
    expect(props.recapIndex!.periods.every((period) => period.channels.length === 1 && period.channels[0]!.id === FOMIRA)).toBe(true);
  });

  it("sends an index with no period while nothing is published, which is what the build reads then", async () => {
    build.data = { index: { ...recapIndex(), periods: [] }, document: () => null, palette: () => DEFAULT_PALETTE, listedPalettes: () => ({}), timelineFont: () => null };
    expect((Home().props as ComponentProps<typeof TimelinePage>).recapIndex!.periods).toEqual([]);
    const element = await ChannelAliasPage({ params: Promise.resolve({ slug: "hitomi" }) });
    expect((element.props as ComponentProps<typeof TimelinePage>).recapIndex!.periods).toEqual([]);
  });
});

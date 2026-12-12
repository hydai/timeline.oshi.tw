import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, recapContext, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { expectImageSafe, expectNoTextUnder, expectOnlyRolesAndFixedColours, expectSparkles } from "./card-helpers";
import { byWholeText, textsOf } from "./text-queries";
import { gluedIn, HELD_OR_CUT, platformsCard, year } from "./year-cards";

// The platforms card (UI §6.9, §13) in the three modes of UI §7.4: the page, and the story and post images, which show no link and no
// table. Every expected string is written out by hand from the spec and the fixture, 汐月ミナ's 2026. jsdom lays nothing out, so what a
// browser does with these classes (the bar, the balanced lines, the glued numbers) is shown in the task's screenshots and measurements,
// not here.

const MODES: CardMode[] = ["page", "story", "post"];

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  // No React warning from any of these renders: a missing key, an unknown prop.
  expect(errors).toEqual([]);
});

// The platforms card (spec §8.5, §11, §13, §14) is a lead that says when and who, Twitch's share in tenths set large, and a white panel: the time
// compared, one bar of whole percents with each percent from 12% inside its segment, the 同時 key when there is time on both, and a legend of each platform's
// hours and sessions. Under the panel are the notes on what was compared. It lies on the soft surface, in the roles of the VTuber's palette, which a test can
// only read as the classes that name them: what the colours come to is shown in the task's screenshots, with the palettes of the trial deck.
describe("the platforms card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  /** The year with `youtube` and `twitch` minutes in the window, and `both` of them on both. */
  const split = (youtube: number, twitch: number, both = 0) => year((doc) => {
    doc.platforms!.youtube.minutes = youtube; doc.platforms!.twitch.minutes = twitch; doc.platforms!.bothMinutes = both;
  });
  const bar = () => screen.getByTestId("platform-bar");
  const segments = () => within(bar()).getAllByTestId("platform-segment");
  const kinds = () => segments().map((segment) => segment.getAttribute("data-kind"));
  const grows = () => segments().map((segment) => segment.style.flexGrow);
  const labels = () => segments().map((segment) => segment.textContent);
  const legend = () => within(screen.getByTestId("platform-legend")).getAllByRole("listitem");
  const hoursOf = (item: HTMLElement) => within(item).getByTestId("legend-hours");

  // Spec §8.5, §12: the lead says when the window starts and who at 18 px, and Twitch's share in tenths is set large at 34 px, balanced. The heading
  // is named by the whole sentence, which a share says, and the deck names the card, so the card does not print its label.
  it("leads with when and who, and says Twitch's share in tenths", () => {
    render(platformsCard("page"));
    const lead = screen.getByTestId("platforms-lead");
    expect(lead.textContent).toBe("10 月起，汐月ミナ有");
    expect(lead).toHaveClass("text-[18px]", "leading-[1.4]", ...HEADLINE.split(" "));
    expect(gluedIn(lead)).toEqual(["10 月", "汐月ミナ"]);
    const big = screen.getByRole("heading", { level: 2, name: "10 月起，四成的時間在 Twitch" });
    expect(big.textContent).toBe("四成的時間在 Twitch");
    expect(big).toHaveClass("text-[34px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(big.className.match(/text-\[\d+px\]/g)).toEqual(["text-[34px]"]);
    expect(big.className).not.toMatch(/font-/);
    expect(gluedIn(big)).toEqual(["四成"]);
    expect(screen.queryByText("YouTube 和 Twitch")).toBeNull();
    // The white panel opens with the time compared, at 14 px in the strong colour, its numbers held to their units.
    const panel = screen.getByTestId("platforms-panel");
    expect(panel).toHaveClass("rounded-[18px]", "border-2", "border-recap-line", "bg-white", "text-recap-ink");
    const total = byWholeText("10/1 到 12/31 一共播了 151 小時", panel);
    expect(total).toHaveClass("text-[14px]", "text-recap-strong", "text-balance", "break-keep");
    expect(gluedIn(total)).toEqual(["10/1 到", "12/31 一", "151 小時"]);
    cleanup();
    // A window that is the whole year starts with the year.
    render(platformsCard("page", year((doc) => { doc.platforms!.window.from = "2026-01-01"; })));
    expect(screen.getByTestId("platforms-lead").textContent).toBe("2026 年，汐月ミナ有");
    expect(screen.getByRole("heading", { level: 2, name: "這一年，四成的時間在 Twitch" }).textContent).toBe("四成的時間在 Twitch");
    expect(byWholeText("這一年一共播了 151 小時")).toBeInTheDocument();
  });

  // Spec §13, §14, Review Focus 2: one bar, 28 px tall, its segments 2 px apart with 4 px corners, each as long as its percent. A segment prints its
  // percent inside from 12%, in the numbers' label font at 13 px: YouTube's in the onBase on the base, Twitch's in the ink on the accent. The bar is an image
  // whose name says every percent, which a narrower segment does not print.
  it("splits the bar into whole percents that add up to 100, printed inside a segment from 12%", () => {
    render(platformsCard("page"));
    expect(screen.getByRole("img", { name: "YouTube 58%，Twitch 42%" })).toBe(bar());
    expect(bar()).toHaveClass("flex", "h-7", "gap-0.5");
    expect(kinds()).toEqual(["youtube", "twitch"]);
    expect(grows()).toEqual(["58", "42"]);
    expect(labels()).toEqual(["58%", "42%"]);
    const [youtube, twitch] = segments();
    expect(youtube).toHaveClass("rounded-[4px]", "bg-recap-base", "text-recap-on-base");
    expect(twitch).toHaveClass("rounded-[4px]", "bg-recap-accent", "text-recap-ink");
    for (const segment of segments()) {
      expect(segment).toHaveClass("flex", "basis-0", "items-center");
      // A label sits 8 px in from the segment's start, and nearer its middle in a segment too narrow for that: a 12% segment at 320 px is 28.8 px, for a
      // label of 28. It never wraps, and nothing cuts it.
      const label = segment.firstElementChild!;
      expect(label).toHaveClass("recap-num-label", "text-[13px]", "whitespace-nowrap", "pl-[clamp(0px,calc(50%_-_14px),8px)]");
      expect(`${segment.className} ${label.className}`).not.toMatch(/overflow-|truncate|line-clamp|min-w-0/);
    }
    cleanup();
    // 12% prints its percent, and 11% does not.
    render(platformsCard("page", split(8800, 1200)));
    expect(grows()).toEqual(["88", "12"]);
    expect(labels()).toEqual(["88%", "12%"]);
    cleanup();
    render(platformsCard("page", split(8900, 1100)));
    expect(screen.getByRole("img", { name: "YouTube 89%，Twitch 11%" })).toBe(bar());
    expect(grows()).toEqual(["89", "11"]);
    expect(labels()).toEqual(["89%", ""]);
    expect(segments()[1]!.childElementCount).toBe(0);
    cleanup();
    // A platform with no whole percent has no segment, and the bar is the other's, whole; its name still says both.
    render(platformsCard("page", split(10000, 30)));
    expect(screen.getByRole("img", { name: "YouTube 100%，Twitch 0%" })).toBe(bar());
    expect(kinds()).toEqual(["youtube"]);
    expect(labels()).toEqual(["100%"]);
  });

  // The time on both is the middle segment, in the palette's line with its percent in the ink from 12%, and a key under the bar names it, a 12 px
  // swatch of the line and the words at 13 px. The bar's name says all three. Nothing is striped any more, so there is no word of stripes.
  it("adds the 同時 segment in the line colour, with its key, and names every segment to a screen reader", () => {
    render(platformsCard("page", edge()));
    expect(screen.getByRole("img", { name: "YouTube 55%，同時 7%，Twitch 38%" })).toBe(bar());
    expect(kinds()).toEqual(["youtube", "both", "twitch"]);
    expect(grows()).toEqual(["55", "7", "38"]);
    expect(labels()).toEqual(["55%", "", "38%"]);
    expect(segments()[1]).toHaveClass("rounded-[4px]", "bg-recap-line", "text-recap-ink");
    const key = screen.getByTestId("both-key");
    expect(key.textContent).toBe("同時開 7%");
    expect(key).toHaveClass("text-[13px]", "text-balance", "break-keep");
    const swatch = key.firstElementChild!;
    expect(swatch).toHaveClass("h-3", "w-3", "rounded-[3px]", "bg-recap-line");
    expect(swatch).toHaveAttribute("aria-hidden", "true");
    expect(bar().compareDocumentPosition(key) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/斜紋/)).toBeNull();
    cleanup();
    // A third of the time on both is wide enough for its percent, which is in the ink on the line.
    render(platformsCard("page", split(2000, 2000, 1000)));
    expect(labels()).toEqual(["34%", "33%", "33%"]);
    expect(screen.getByTestId("both-key").textContent).toBe("同時開 33%");
    cleanup();
    // The fixture year has no time on both: no segment, and no key.
    render(platformsCard("page"));
    expect(kinds()).not.toContain("both");
    expect(screen.queryByTestId("both-key")).toBeNull();
  });

  // Spec §8.5: under the bar, each platform's swatch and name at 15 px, its hours in the numbers' font at 40 px in the strong colour with 「小時」 at 15 px,
  // and its sessions at 14 px in the strong colour. The bar has the percents, so the legend has none.
  it("puts each platform's hours and sessions in the legend, and no percent", () => {
    render(platformsCard("page"));
    const [youtube, twitch] = legend();
    expect(legend().map((item) => item.getAttribute("data-kind"))).toEqual(["youtube", "twitch"]);
    expect(within(youtube!).getByText("YouTube")).toHaveClass("text-[15px]");
    expect(within(twitch!).getByText("Twitch")).toHaveClass("text-[15px]");
    expect(hoursOf(youtube!).textContent).toBe("88");
    expect(hoursOf(twitch!).textContent).toBe("63");
    for (const item of legend()) {
      const hours = hoursOf(item);
      expect(hours).toHaveClass("recap-num", "text-[40px]", "text-recap-strong");
      expect(hours.nextElementSibling!.textContent).toBe("小時");
      expect(hours.nextElementSibling).toHaveClass("text-[15px]");
      expect(hours.parentElement).toHaveClass("flex", "items-baseline", "whitespace-nowrap");
      expect(item.textContent).not.toContain("%");
    }
    const sessions = legend().map((item) => within(item).getByTestId("legend-sessions"));
    expect(sessions.map((element) => element.textContent)).toEqual(["36 場", "18 場"]);
    for (const element of sessions) {
      expect(element).toHaveClass("recap-num-label", "text-[14px]", "text-recap-strong");
      expect(gluedIn(element)).toHaveLength(1);
    }
    // Each platform is told by its name as well as its swatch: the base's and the accent's, 12 px with 3 px corners, which a screen reader is not told of.
    const swatches = legend().map((item) => item.querySelector("[aria-hidden='true']")!);
    expect(swatches[0]).toHaveClass("h-3", "w-3", "rounded-[3px]", "bg-recap-base");
    expect(swatches[1]).toHaveClass("h-3", "w-3", "rounded-[3px]", "bg-recap-accent");
  });

  // An hours number of more than three characters, 「1,100」, is 107 px at 40 px, which with 「小時」 is wider than a column of a story's legend (136 px): it is
  // set at 32 px in both columns, and at 30 px on a page under 360 px, whose columns are 116 px. Three characters, 「999」 or 「0.8」, keep 40 px.
  it.each(MODES)("sets the legend's hours a step smaller in both columns when one has more than three characters, in the %s", (mode) => {
    const sizesOf = (ctx: RecapContext) => {
      const { unmount } = render(platformsCard(mode, ctx));
      const found = legend().map((item) => [hoursOf(item).textContent, hoursOf(item).className.match(/(?:max-\[359px\]:)?text-\[\d+px\]/g)]);
      unmount();
      return found;
    };
    const short = mode === "post" ? ["text-[32px]"] : ["text-[40px]"];
    const long = mode === "page" ? ["text-[32px]", "max-[359px]:text-[30px]"] : ["text-[32px]"];
    expect(sizesOf(recapContext())).toEqual([["88", short], ["63", short]]);
    expect(sizesOf(split(59940, 45))).toEqual([["999", short], ["0.8", short]]);
    expect(sizesOf(split(66000, 3780))).toEqual([["1,100", long], ["63", long]]);
  });

  // Spec §11: the page says what was compared and the whole year's YouTube under the panel, at 14 px in the strong colour, one to a line. A story
  // carries the fact of the whole year and not the note on what was counted, which the foot of every image says; a post drops both.
  it("notes the coverage and the whole year on the page, the year alone in a story, and neither in a post", () => {
    const COVERAGE = "Twitch 從 10/1 才開始收錄，所以只比這段。";
    const YEAR = "整年算的話，YouTube 播了 164 場、449 小時。";
    const notesIn = (mode: CardMode, ctx = recapContext()) => {
      const { unmount } = render(platformsCard(mode, ctx));
      const notes = screen.queryByTestId("platforms-notes");
      const found = notes === null ? [] : [...notes.children].map((note) => {
        expect(note.tagName).toBe("P");
        expect(note).toHaveClass("text-[14px]", "leading-[1.7]", "text-balance", "break-keep", "text-recap-strong");
        return note.textContent;
      });
      if (notes !== null) expect(screen.getByTestId("platforms-panel").compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      unmount();
      return found;
    };
    expect(notesIn("page")).toEqual([COVERAGE, YEAR]);
    expect(notesIn("story")).toEqual([YEAR]);
    expect(notesIn("post")).toEqual([]);
    // A window that is the whole year has nothing to note.
    for (const mode of MODES) expect(notesIn(mode, year((doc) => { doc.platforms!.window.from = "2026-01-01"; }))).toEqual([]);
    render(platformsCard("page"));
    expect(gluedIn(byWholeText(YEAR))).toEqual(["164 場", "449 小時"]);
    expect(gluedIn(byWholeText(COVERAGE))).toEqual(["10/1 才"]);
  });

  // A table cannot shrink to the 1 px that `sr-only` asks of it, so the block around it is held to 1 px and clips it. Only the page has it.
  it("wraps the table for a screen reader in its own sr-only box", () => {
    render(platformsCard("page"));
    const table = screen.getByRole("table", { name: "兩個平台各播了多少" });
    expect(table.parentElement).toHaveClass("sr-only");
    expect(table).not.toHaveClass("sr-only");
    const rows = within(table).getAllByRole("row");
    expect(rows.map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent))).toEqual([
      ["平台", "場數", "播了多久", "佔比"], ["YouTube", "36 場", "88 小時", "58%"], ["Twitch", "18 場", "63 小時", "42%"],
    ]);
    cleanup();
    for (const mode of ["story", "post"] as const) {
      const { unmount } = render(platformsCard(mode));
      expect(screen.queryByRole("table")).toBeNull();
      unmount();
    }
  });

  // Spec §11: a story is the page's card without the note on what was counted and the table; a post (§11's 「大標、面板」) has the big words a step
  // smaller, 30 px, the least of §12's 30 to 40, and the panel whole, with its legend's hours at 32 px.
  it("draws the story as the page is, but for the note on what was counted, and the post with its big words and the panel", () => {
    /** What a mode shows, but the table, which is the page's alone, for a screen reader (above), and the lines that say `left`. */
    const texts = (mode: CardMode, left: string[] = []) => {
      const { container, unmount } = render(platformsCard(mode, edge()));
      expect(container.querySelectorAll("a, button, [tabindex]")).toHaveLength(0);
      const shown = container.cloneNode(true) as HTMLElement;
      shown.querySelector("div.sr-only")?.remove();
      for (const line of [...shown.querySelectorAll("p")].filter((p) => left.includes(p.textContent ?? ""))) line.remove();
      unmount();
      return textsOf(shown);
    };
    expect(texts("story")).toEqual(texts("page", ["Twitch 從 10/1 才開始收錄，所以只比這段。"]));
    expect(texts("story")).toContain("整年算的話，YouTube 播了");
    render(platformsCard("post", edge()));
    expect(screen.getByRole("heading", { level: 2, name: "10 月起，四成的時間在 Twitch" })).toHaveClass("text-[30px]", ...HEADLINE.split(" "));
    expect(screen.getByTestId("platforms-lead")).toHaveClass("text-[15px]");
    expect(screen.getByRole("img", { name: "YouTube 55%，同時 7%，Twitch 38%" })).toHaveClass("h-7");
    expect(screen.getByTestId("both-key")).toBeInTheDocument();
    expect(legend()).toHaveLength(2);
    expect(screen.queryByTestId("platforms-notes")).toBeNull();
  });

  // Like release 1's post headline, every wording is whole, at the post's size and under HEADLINE, never held to a line and never cut. A share
  // of two characters is a line of the 320 px body at 30 px, and one of four, 「不到一成」 or 「幾乎全部」, takes two, balanced.
  it.each<[string, RecapContext, string, string]>([
    ["a window that is the whole year", year((doc) => { doc.platforms!.window.from = "2026-01-01"; }), "這一年，四成的時間在 Twitch", "四成的時間在 Twitch"],
    ["a window that starts on the 1st of a month", recapContext(), "10 月起，四成的時間在 Twitch", "四成的時間在 Twitch"],
    ["a start in the middle of a month, and a share of four characters", year((doc) => {
      doc.platforms!.window.from = "2026-10-15"; doc.platforms!.twitch.minutes = 100;
    }), "10/15 起，不到一成的時間在 Twitch", "不到一成的時間在 Twitch"],
    ["almost all of the time", split(100, 5000), "10 月起，幾乎全部的時間在 Twitch", "幾乎全部的時間在 Twitch"],
  ])("writes %s in full in every mode, under HEADLINE, held to no line and cut by nothing", (_name, ctx, headline, big) => {
    for (const mode of MODES) {
      const { unmount } = render(platformsCard(mode, ctx));
      const heading = screen.getByRole("heading", { level: 2, name: headline });
      expect(heading.textContent).toBe(big);
      expect(heading).toHaveClass(mode === "post" ? "text-[30px]" : "text-[34px]", ...HEADLINE.split(" "));
      expect(heading.className).not.toMatch(HELD_OR_CUT);
      unmount();
    }
  });

  // The lead sets a name as the rhythm card's does (NameLead). Every name that is published is set whole, up to the longest (NAME_22): a wider name than 7
  // full-width characters sets a post's lead a step smaller, 14 px for 15. Only a name beyond the longest cuts the lead, to two lines on the page and in a
  // story and one in a post, with the whole lead in its `title`, and nothing else of the card changes for it.
  it.each(MODES)("sets a long name whole, a step smaller in a post, and cuts only a name beyond the longest that is published, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size] of [["汐月ミナ", full!], [NAME_22, long!]] as const) {
      const { unmount } = render(platformsCard(mode, named(name)));
      const lead = screen.getByTestId("platforms-lead");
      expect(lead.textContent, name).toBe(`10 月起，${name}有`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      unmount();
    }
    render(platformsCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("platforms-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2", ...HEADLINE.split(" "));
    expect(lead).toHaveAttribute("title", `10 月起，${NAME_BEYOND}有`);
    expect(lead.childElementCount).toBe(0);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("四成的時間在 Twitch");
    expect(labels()).toEqual(["58%", "42%"]);
  });

  // Spec §6: the mockup's one star, white, over the panel's right end: 22 px on the page and in a story, and 16 px in a post, for the eye alone.
  it("puts the mockup's white star over the panel's right end, which says nothing to a screen reader", () => {
    for (const [mode, size] of [["page", "22"], ["story", "22"], ["post", "16"]] as const) {
      const { container, unmount } = render(platformsCard(mode));
      expectSparkles(container, 1, 1, mode);
      const star = container.querySelector("[data-sparkle]")!;
      expect(star).toHaveAttribute("width", size);
      expect(star.getAttribute("style")).toMatch(/fill:\s*(?:#FFFFFF|rgb\(255,\s*255,\s*255\))/i);
      expect(star).toHaveAttribute("aria-hidden", "true");
      expect(star.parentElement!.contains(screen.getByTestId("platforms-panel"))).toBe(true);
      unmount();
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), named(NAME_BEYOND), split(66000, 3780)]) {
      const { container, unmount } = render(platformsCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only one it writes itself is the star's white. Spec §12: no bold,
  // and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), split(2000, 2000, 1000)]) {
      const { container, unmount } = render(platformsCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the platforms, on the soft surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "platforms")!;
    expect(surfaceOf(view)).toBe("soft");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("platforms")).toHaveClass("relative", "text-surface-fg");
    expect(screen.getByRole("img", { name: "YouTube 58%，Twitch 42%" })).toBeInTheDocument();
  });
});

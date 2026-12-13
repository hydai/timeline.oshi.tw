import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { surfaceOf } from "@/app/components/recap/surfaces";
import type { RecapContext } from "@/lib/recap/views/context";
import { cardViews } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, recapContext, yearDebutDocument, yearDocument, yearEdgeDocument, youtube } from "../fixtures/recap";
import { expectImageSafe, expectNoTextUnder, expectOnlyRolesAndFixedColours, expectSparkles, sizeOf, stubBrowser } from "./card-helpers";
import { byWholeText } from "./text-queries";
import { gluedIn, HELD_OR_CUT, milestonesCard, year } from "./year-cards";

// The milestones card (UI §6.10, §13) in the three modes of UI §7.4: the page, and the story and post images, which show no link and no
// table. Every expected string is written out by hand from the spec and the fixture, 汐月ミナ's 2026. jsdom lays nothing out, so what a
// browser does with these classes (the row of medals, the balanced lines, the glued numbers) is shown in the task's screenshots and
// measurements, not here.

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

// The milestones card (spec §8.6, §10, §11, §17.7) is a lead that says when and who, the headline's milestone as a dated sentence, and a medal
// for each milestone, in one row of up to three: the headline's first, then the rest by date. The rings alternate the sticker yellow and the line colour, the
// ribbons the accent and the sticker yellow, and the medals pop 80 ms apart on the page. Under the first medal is what its day held and the stream's title,
// and under each of the others its dated sentence; on the page each is the link to its stream, and the medals past three are a list under the row. Under
// them is a light box of the VTuber's whole record on timeline, and on the page the day it starts. It lies on the deep surface, in the roles of the
// VTuber's palette, which a test can only read as the classes that name them: what the colours come to is shown in the task's screenshots.
describe("the milestones card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  const debut = () => recapContext(yearDebutDocument());
  /** The year whose second medal is the 1,000 hours of the edge year, the longest of the sentences that a threshold has. */
  const hours = () => year((doc) => { doc.lifetime!.crossed = [yearEdgeDocument().lifetime!.crossed[1]!]; });
  /** The year with no milestone, which the 500th stream heads. */
  const crossedOnly = () => year((doc) => { doc.milestones = []; });
  const medals = () => screen.getAllByTestId("medal");
  const widths = () => medals().map((medal) => medal.style.width);
  const captions = () => screen.queryAllByTestId("milestone-caption");
  /** Each caption of the post of `ctx`, read as its words, its size, whether it is cut and its `title`; each is one line. */
  const postCaptions = (ctx: RecapContext) => {
    const { unmount } = render(milestonesCard("post", ctx));
    const read = captions().map((caption) => {
      const line = caption.querySelector("p")!;
      return [line.textContent?.replaceAll("\u2060", "").replaceAll("\u00a0", " "), sizeOf(line), line.className.includes("line-clamp-1"), line.getAttribute("title")];
    });
    for (const caption of captions()) expect(caption.querySelectorAll("p")).toHaveLength(1);
    unmount();
    return read;
  };
  /** What a medal's face says: the word over the number, the number and the word under it, each that it has. */
  const faceOf = (medal: HTMLElement) =>
    ["medal-above", "medal-value", "medal-below"].map((id) => within(medal).queryByTestId(id)?.textContent ?? null);

  // Spec §8.6, §12: the lead says when and who at 18 px, and the headline is the first medal's sentence at 34 px, balanced as every headline is. The deck
  // names the card, so the card does not print its label.
  it("leads with when and who, and heads the card with the day of its first milestone", () => {
    render(milestonesCard("page"));
    const lead = screen.getByTestId("milestones-lead");
    expect(lead.textContent).toBe("2026 年，汐月ミナ");
    expect(lead).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    const heading = screen.getByRole("heading", { level: 2, name: "8/20 出道 3 週年" });
    expect(heading).toHaveClass("text-[34px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(gluedIn(heading)).toEqual(["8/20 出", "3 週年"]);
    expect(heading.className).not.toMatch(HELD_OR_CUT);
    expect(screen.queryByText("里程碑")).toBeNull();
    cleanup();
    render(milestonesCard("page", debut()));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("8/20 出道");
    cleanup();
    render(milestonesCard("post"));
    expect(screen.getByTestId("milestones-lead")).toHaveClass("text-[15px]");
    expect(screen.getByRole("heading", { level: 2, name: "8/20 出道 3 週年" })).toHaveClass("text-[30px]", ...HEADLINE.split(" "));
  });

  // Review Focus 2, spec §8.6, §11: a row holds three medals at most, at 150 px alone, 140 px two to a row and 100 px three to a row; the page lists the
  // rest under the row, each its sentence with its link. A story keeps the row of three and no list, and a post the first two, at 110 px.
  it("draws three medals in a row and lists the rest on the page; a story keeps three and a post two", () => {
    render(milestonesCard("page", edge()));
    expect(screen.getByTestId("medal-row")).toHaveAttribute("data-count", "3");
    expect(widths()).toEqual(["100px", "100px", "100px"]);
    const list = screen.getByTestId("milestone-list");
    expect(list.tagName).toBe("UL");
    expect(within(list).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["11/24 是 timeline 上的第 500 場"]);
    expect(within(list).getByRole("link", { name: "11/24 是 timeline 上的第 500 場" })).toHaveAttribute(
      "href", "https://www.youtube.com/watch?v=minaCross01",
    );
    cleanup();
    for (const [mode, ctx, sizes] of [
      ["story", edge(), ["100px", "100px", "100px"]],
      ["post", edge(), ["110px", "110px"]],
      ["page", recapContext(), ["140px", "140px"]],
      ["story", recapContext(), ["140px", "140px"]],
      ["post", recapContext(), ["110px", "110px"]],
      ["page", debut(), ["150px"]],
      ["story", debut(), ["150px"]],
      ["post", debut(), ["110px"]],
    ] as const) {
      const { unmount } = render(milestonesCard(mode, ctx));
      expect(widths(), mode).toEqual(sizes);
      expect(screen.getByTestId("medal-row"), mode).toHaveAttribute("data-count", String(sizes.length));
      expect(screen.queryByTestId("milestone-list"), mode).toBeNull();
      unmount();
    }
  });

  // A face has the number over its unit, and a debut 出道 alone. The faces restate the headline and the sentences, which a screen reader is given, so
  // the medals say nothing to it.
  it("faces each medal with a number and its unit, and a debut with 出道 alone", () => {
    render(milestonesCard("page", edge()));
    expect(medals().map(faceOf)).toEqual([[null, "3", "週年"], [null, "300", "場"], [null, "1,000", "小時"]]);
    for (const medal of medals()) expect(medal.closest("[aria-hidden='true']")).not.toBeNull();
    cleanup();
    render(milestonesCard("page", debut()));
    expect(medals().map(faceOf)).toEqual([["出道", null, null]]);
  });

  // Under the first medal, what its day held at 14 px and the stream's title at 12 px in the palette's soft, the mockup's muted colour; under each of
  // the others, its dated sentence at 14 px. On the page a caption with a link is that link, to its stream in a new tab. A first medal with no stream has
  // no caption.
  it("says what the day held under the first medal, with its title, and a dated sentence under the others", () => {
    render(milestonesCard("page"));
    const [first, second] = captions();
    const [day, title] = [...first!.querySelectorAll("p")];
    expect(day!.textContent).toBe("當天開了週年台");
    expect(day).toHaveClass("text-[14px]", "text-balance", "break-keep");
    expect(title).toHaveClass("text-[12px]", "text-recap-soft");
    expect(byWholeText("〈【3週年】謝謝一路陪伴〉", first)).toBe(title);
    expect(byWholeText("11/24 是 timeline 上的第 500 場", second)).toHaveClass("text-[14px]", "text-balance", "break-keep");
    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.textContent?.replaceAll("\u2060", ""), link.getAttribute("href")])).toEqual([
      ["當天開了週年台〈【3週年】謝謝一路陪伴〉", "https://www.youtube.com/watch?v=minaAnniv01"],
      ["11/24 是 timeline 上的第 500 場", "https://www.youtube.com/watch?v=minaCross01"],
    ]);
    expect(first).toContainElement(links[0]!);
    expect(second).toContainElement(links[1]!);
    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link).toHaveAttribute("title", "看這一場");
    }
    cleanup();
    // The edge year's anniversary has no stream: its medal has no caption, and the two others have their sentences.
    render(milestonesCard("page", edge()));
    expect(screen.getAllByTestId("milestone").map((column) => within(column).queryByTestId("milestone-caption")?.textContent ?? null)).toEqual([
      null, "4/2 是 timeline 上的第 300 場", "6/1 在 timeline 上累計到 1,000 小時",
    ]);
    cleanup();
    // A threshold that heads the card has the title alone under its medal.
    render(milestonesCard("story", crossedOnly()));
    expect(captions()[0]!.textContent?.replaceAll("\u2060", "")).toBe("〈【雜談】週二晚間閒聊〉");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("links a Twitch stream to the channel, and links none when the channel has no Twitch page", () => {
    const withTwitch = (twitchUrl: string | null) =>
      year((doc) => {
        doc.channel.twitchUrl = twitchUrl;
        const stream = { ...doc.lifetime!.crossed[0]!.stream, platform: "twitch" as const, url: null, thumbnail: null };
        doc.lifetime!.crossed[0]!.stream = stream;
        doc.milestones![0]!.stream = { ...stream, id: "twitch:anniv" };
      });
    const linked = render(milestonesCard("page", withTwitch("https://www.twitch.tv/mina_fictional")));
    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.getAttribute("href"), link.getAttribute("title")])).toEqual([
      ["https://www.twitch.tv/mina_fictional", "前往 Twitch 頻道"], ["https://www.twitch.tv/mina_fictional", "前往 Twitch 頻道"],
    ]);
    linked.unmount();
    render(milestonesCard("page", withTwitch(null)));
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(captions().map((caption) => caption.textContent?.replaceAll("\u2060", ""))).toEqual([
      "當天開了週年台〈【雜談】週二晚間閒聊〉", "11/24 是 timeline 上的第 500 場",
    ]);
  });

  // Spec §8.6: the rings alternate the sticker yellow and the palette's line colour, and the ribbons its accent and the sticker yellow.
  it("alternates the rings and the ribbons", () => {
    for (const mode of MODES) {
      const { unmount } = render(milestonesCard(mode, edge()));
      const rings = medals().map((medal) => within(medal).getByTestId("medal-ring"));
      const ribbons = medals().map((medal) => within(medal).getAllByTestId("medal-ribbon"));
      expect(rings.map((ring) => (ring.classList.contains("bg-[#FDE68A]") ? "yellow" : ring.classList.contains("bg-recap-line") ? "line" : "?")), mode).toEqual(
        ["yellow", "line", "yellow"].slice(0, mode === "post" ? 2 : 3),
      );
      for (const [index, pair] of ribbons.entries()) {
        for (const ribbon of pair) expect(ribbon, `${mode} ${index}`).toHaveClass(index % 2 === 0 ? "bg-recap-accent" : "bg-[#FDE68A]");
      }
      unmount();
    }
  });

  // The title of the stream is the VTuber's own words and is cut to two lines on the page and in a story, so it is plain text, its numbers held to their
  // units by no-break spaces and word joiners, with the whole title in `title`, which holds neither.
  it.each(["page", "story"] as const)("sets the title of the stream in the %s card as plain text, with no element inside it", (mode) => {
    const title = "【3 週年】感謝 3 年來的陪伴";
    const ctx = year((doc) => {
      doc.milestones![0]!.stream = { ...doc.milestones![0]!.stream!, title };
    });
    const { container } = render(milestonesCard(mode, ctx));
    const cut = container.querySelector<HTMLElement>("p[title]")!;
    expect(cut).toHaveAttribute("title", `〈${title}〉`);
    expect(cut.textContent).toBe("〈【3\u00a0週\u2060年】感謝 3\u00a0年來的陪伴〉");
    expect(cut.childElementCount).toBe(0);
    expect(cut).toHaveClass("line-clamp-2", "text-pretty", "wrap-anywhere");
  });

  // Spec §11, decision 4: a post's caption is one line. It steps down from its size, 14 px for the day and the sentences and 12 px for a title, a pixel at a
  // time, until it fits the half of the body that its column is, and not under 10 px; one that does not fit at 10 px is cut there with 「…」, the whole
  // caption in `title`. The first medal's caption is what its day held, or its title when there is no day. A threshold of hours says its day in a post's
  // words (the test after this one), which keep 14 px.
  it("sets each caption of a post on one line, a size smaller where it needs to, and cuts only what does not fit at 10 px", () => {
    expect(postCaptions(recapContext())).toEqual([["當天開了週年台", 14, false, null], ["11/24 是 timeline 上的第 500 場", 10, false, null]]);
    expect(postCaptions(edge())).toEqual([["4/2 是 timeline 上的第 300 場", 11, false, null]]);
    expect(postCaptions(debut())).toEqual([["出道當天的直播", 14, false, null]]);
    expect(postCaptions(crossedOnly())).toEqual([["〈【雜談】週二晚間閒聊〉", 12, false, null]]);
    expect(postCaptions(hours())).toEqual([["當天開了週年台", 14, false, null], ["6/1 累計到 1,000 小時", 14, false, null]]);
    // A title of 39 characters is 390 px at 10 px, past the 320 px of a medal alone: it is cut, the whole of it in `title`.
    const long = "〈【雜談】週二晚間閒聊，聊聊這個月發生的事情，還有下個月的直播計畫跟大家報告〉";
    const longTitle = year((doc) => {
      doc.milestones = [];
      doc.lifetime!.crossed[0]!.stream = { ...doc.lifetime!.crossed[0]!.stream, title: long.slice(1, -1) };
    });
    expect(postCaptions(longTitle)).toEqual([[long, 10, true, long]]);
    render(milestonesCard("post"));
    for (const caption of captions()) expect(caption.querySelector("p")).toHaveClass("whitespace-nowrap");
  });

  // A post's caption under a medal of two is one line of 156 px, where a threshold of hours in its whole words, 「6/1 在 timeline 上累計到 1,000 小時」,
  // was cut at 10 px into another number, 「…累計到 1,00…」. In a post alone it drops 「在 timeline 上」, which the box under the row says, and the widest it
  // can be, on a day of two digits and two, still fits at 13 px. Everything else keeps the whole words: the story's and the page's captions, the page's
  // list, a post's big words when the threshold heads the card, and in a post a threshold of streams (the test before this one), a debut and an anniversary.
  it("drops 「在 timeline 上」 from a threshold of hours in a post's caption alone, and keeps it everywhere else", () => {
    const yearEnd = year((doc) => {
      doc.lifetime!.crossed = [
        { kind: "hours", value: 1000, date: "2026-12-28", stream: youtube("minaCross04", "【雜談】年末的閒聊", "2026-12-28T12:00:00Z", "2026-12-28T14:00:00Z") },
      ];
    });
    expect(postCaptions(yearEnd)).toEqual([["當天開了週年台", 14, false, null], ["12/28 累計到 1,000 小時", 13, false, null]]);
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(milestonesCard(mode, hours()));
      expect(captions()[1]!.textContent, mode).toBe("6/1 在 timeline 上累計到 1,000 小時");
      unmount();
    }
    // The page lists a threshold of hours past the row of three in its whole words.
    const listed = yearEdgeDocument();
    const [sessions, thousandHours, fiveHundredth] = listed.lifetime!.crossed;
    listed.lifetime!.crossed = [sessions!, fiveHundredth!, { ...thousandHours!, date: "2026-12-02" }];
    const page = render(milestonesCard("page", recapContext(listed)));
    expect(within(screen.getByTestId("milestone-list")).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "12/2 在 timeline 上累計到 1,000 小時",
    ]);
    page.unmount();
    // A threshold of hours that heads the card is a post's big words, whole, and its caption is its stream's title.
    render(milestonesCard("post", year((doc) => {
      doc.milestones = [];
      doc.lifetime!.crossed = [yearEdgeDocument().lifetime!.crossed[1]!];
    })));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("6/1 在 timeline 上累計到 1,000 小時");
    expect(captions().map((caption) => caption.textContent?.replaceAll("\u2060", ""))).toEqual(["〈【歌回】六月第一天的歌回〉"]);
  });

  // Spec §8.6: the box of what the VTuber has on timeline is light with ink words, its lead at 12 px in the strong colour and the numbers at 22 px in their
  // own font; the day the records start is under it, on the deep surface.
  it("shows what the VTuber has on timeline in a light box, with the day the records start under it", () => {
    render(milestonesCard("page"));
    const box = screen.getByTestId("lifetime-box");
    expect(box).toHaveClass("bg-recap-light", "text-recap-ink");
    expect(byWholeText("在 timeline 上累計", box)).toHaveClass("text-[12px]", "text-recap-strong");
    const value = byWholeText("562 場 · 1,620 小時", box);
    expect(value).toHaveClass("recap-num-label", "text-[22px]");
    // The whole number is glued, 「1,620」 and not only its last group. The dot between the two counts is held to the count before it, in
    // the same run.
    expect(gluedIn(value)).toEqual(["562 場 ·", "1,620 小時"]);
    const note = screen.getByTestId("lifetime-note");
    expect(byWholeText("從 2023/8/20 開始收錄，只算這之後的直播。")).toBe(note);
    expect(note).toHaveClass("text-[12px]", "text-recap-soft", "text-balance", "break-keep");
    expect(box).not.toContainElement(note);
  });

  // The note says what was counted, which an image leaves to its foot. The box is in all three.
  it("leaves the counting note off every share image", () => {
    for (const mode of MODES) {
      for (const ctx of [recapContext(), edge(), debut()]) {
        const { container, unmount } = render(milestonesCard(mode, ctx));
        expect(screen.getByTestId("lifetime-box"), mode).toBeInTheDocument();
        expect(screen.queryByTestId("lifetime-note") !== null, mode).toBe(mode === "page");
        expect(container.textContent?.includes("開始收錄"), mode).toBe(mode === "page");
        unmount();
      }
    }
  });

  it("leaves the box and its note out when the document has no lifetime", () => {
    for (const mode of MODES) {
      const { container, unmount } = render(milestonesCard(mode, year((doc) => { doc.lifetime = null; })));
      expect(screen.getByRole("heading", { level: 2, name: "8/20 出道 3 週年" })).toBeInTheDocument();
      expect(screen.queryByTestId("lifetime-box")).toBeNull();
      expect(screen.queryByTestId("lifetime-note")).toBeNull();
      expect(container.textContent).not.toContain("累計");
      unmount();
    }
  });

  // Spec §10: on the page the medals pop when the card comes into view, each 80 ms after the one before; an image draws its own card, still,
  // with every medal whole.
  describe("the medals that pop", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("pops the medals 80 ms apart on the page, and draws them still in a share image", () => {
      const browser = stubBrowser();
      const page = render(milestonesCard("page", edge()));
      const root = page.container.querySelector("[data-motion]")!;
      expect(root).toBe(screen.getByTestId("milestones"));
      expect(root).toHaveAttribute("data-motion", "pending");
      expect(medals().map((medal) => [medal.classList.contains("recap-pop"), medal.style.animationDelay])).toEqual([
        [true, "0ms"], [true, "80ms"], [true, "160ms"],
      ]);
      browser.seeAll();
      expect(root).toHaveAttribute("data-motion", "play");
      page.unmount();
      for (const mode of ["story", "post"] as const) {
        const frame = render(milestonesCard(mode, edge()));
        expect(frame.container.querySelectorAll("[data-motion]")).toHaveLength(1);
        expect(frame.container.querySelector("[data-motion]")).toHaveAttribute("data-motion", "still");
        for (const medal of medals()) {
          expect(within(medal).getAllByTestId("medal-ribbon")).toHaveLength(2);
          expect(within(medal).getByTestId("medal-face")).toBeInTheDocument();
        }
        frame.unmount();
      }
    });

    // A page under 360 px is 280 px across at 320 px: three medals of 100 px and their room do not fit it, nor two of 140 px with theirs, so the page steps
    // them down there, as the other cards step down under 360 px (`max-[359px]:`). An image is 360 px wide whatever the screen, and keeps its sizes.
    it("steps the medals down on a page under 360 px, so that the row fits it, and keeps an image's sizes", () => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query === "(width < 359px)", media: query, addEventListener: () => {}, removeEventListener: () => {},
      }));
      for (const [mode, ctx, sizes] of [
        ["page", edge(), ["88px", "88px", "88px"]],
        ["page", recapContext(), ["120px", "120px"]],
        ["page", debut(), ["150px"]],
        ["story", edge(), ["100px", "100px", "100px"]],
        ["post", recapContext(), ["110px", "110px"]],
      ] as const) {
        const { unmount } = render(milestonesCard(mode, ctx));
        expect(widths(), mode).toEqual(sizes);
        unmount();
      }
    });
  });

  // Review Focus 2: a row of exactly three medals with a day under the first, an anniversary with its stream and two thresholds, or a debut with its
  // stream and two. Its day, 「當天開了週年台」 or 「出道當天的直播」, has no place to break and is 98 px at 14 px: a column of a page under 360 px is 88
  // px at 320, so the day is 12 px there (84 px). The page alone steps it down: a story is 360 px wide whatever the screen, and its columns are 101 px.
  describe("a row of three with a day", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    /** The anniversary with its stream, and the thresholds of 4/2 and 11/24. */
    const anniversaryThree = () => year((doc) => { doc.lifetime!.crossed = [yearEdgeDocument().lifetime!.crossed[0]!, ...doc.lifetime!.crossed]; });
    /** The debut with its stream, and two thresholds after it: the 100th stream on 10/21 and 500 hours on 12/2. */
    const debutThree = () => {
      const doc = yearDebutDocument();
      const [sessions, hours] = yearEdgeDocument().lifetime!.crossed;
      doc.lifetime = { ...doc.lifetime!, sessions: 120, minutes: 31200, crossed: [
        { ...sessions!, value: 100, date: "2026-10-21" }, { ...hours!, value: 500, date: "2026-12-02" },
      ] };
      return recapContext(doc);
    };
    const narrowPage = (narrow: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({
      matches: narrow && query === "(width < 359px)", media: query, addEventListener: () => {}, removeEventListener: () => {},
    }));
    /** The size of each line of each caption in the row, the first medal's day first. */
    const captionSizes = () => captions().map((caption) => [...caption.querySelectorAll("p")].map((line) => line.className.match(/text-\[\d+px\]/g)));

    it("draws exactly three medals as a full row and no list, on the page and in a story, and the first two in a post", () => {
      for (const [ctx, sentences] of [
        [anniversaryThree(), ["8/20 出道 3 週年", "4/2 是 timeline 上的第 300 場", "11/24 是 timeline 上的第 500 場"]],
        [debutThree(), ["8/20 出道", "10/21 是 timeline 上的第 100 場", "12/2 在 timeline 上累計到 500 小時"]],
      ] as const) {
        for (const [mode, count] of [["page", 3], ["story", 3], ["post", 2]] as const) {
          const { unmount } = render(milestonesCard(mode, ctx));
          expect(screen.getByTestId("medal-row"), mode).toHaveAttribute("data-count", String(count));
          expect(screen.getByTestId("medal-row"), mode).toHaveClass(count === 3 ? "grid-cols-3" : "grid-cols-2");
          expect(screen.getAllByTestId("milestone"), mode).toHaveLength(count);
          expect(medals(), mode).toHaveLength(count);
          expect(screen.queryByTestId("milestone-list"), mode).toBeNull();
          expect(screen.getByRole("heading", { level: 2 }).textContent, mode).toBe(sentences[0]);
          if (mode !== "post") expect(captions()[1]!.textContent?.replaceAll("\u2060", "").replaceAll("\u00a0", " "), mode).toBe(sentences[1]);
          if (mode !== "post") expect(captions()[2]!.textContent?.replaceAll("\u2060", "").replaceAll("\u00a0", " "), mode).toBe(sentences[2]);
          unmount();
        }
      }
    });

    it("sets the first medal's day at 12 px in a row of three on a page under 360 px, and at 14 px at 360 px and in a story", () => {
      for (const [ctx, day] of [[anniversaryThree(), "當天開了週年台"], [debutThree(), "出道當天的直播"]] as const) {
        narrowPage(true);
        let view = render(milestonesCard("page", ctx));
        expect(widths()).toEqual(["88px", "88px", "88px"]);
        expect(captions()[0]!.querySelector("p")!.textContent).toBe(day);
        expect(captionSizes()).toEqual([[["text-[12px]"], ["text-[12px]"]], [["text-[14px]"]], [["text-[14px]"]]]);
        expect(captions()[0]!.querySelector("p")).toHaveClass("text-balance", "break-keep");
        view.unmount();
        // A story on a narrow screen is the same 360 px image.
        view = render(milestonesCard("story", ctx));
        expect(widths()).toEqual(["100px", "100px", "100px"]);
        expect(captionSizes()).toEqual([[["text-[14px]"], ["text-[12px]"]], [["text-[14px]"]], [["text-[14px]"]]]);
        view.unmount();
        narrowPage(false);
        view = render(milestonesCard("page", ctx));
        expect(widths()).toEqual(["100px", "100px", "100px"]);
        expect(captionSizes()).toEqual([[["text-[14px]"], ["text-[12px]"]], [["text-[14px]"]], [["text-[14px]"]]]);
        view.unmount();
      }
      // A row of two keeps the day at 14 px on a narrow page, where its column is 132 px.
      narrowPage(true);
      render(milestonesCard("page"));
      expect(widths()).toEqual(["120px", "120px"]);
      expect(captionSizes()).toEqual([[["text-[14px]"], ["text-[12px]"]], [["text-[14px]"]]]);
    });
  });

  // The lead sets a name as the rhythm card's does (NameLead). Every name that is published is set whole, up to the longest (NAME_22): a wider name than 7
  // full-width characters sets a post's lead a step smaller, 14 px for 15. Only a name beyond the longest cuts the lead, to two lines on the page and in a
  // story and one in a post, with the whole lead in its `title`, and nothing else of the card changes for it but a post's room (the test after this one).
  it.each(MODES)("sets a long name whole, a step smaller in a post, and cuts only a name beyond the longest that is published, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size] of [["汐月ミナ", full!], [NAME_22, long!]] as const) {
      const { unmount } = render(milestonesCard(mode, named(name)));
      const lead = screen.getByTestId("milestones-lead");
      expect(lead.textContent, name).toBe(`2026 年，${name}`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      unmount();
    }
    render(milestonesCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("milestones-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2", ...HEADLINE.split(" "));
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}`);
    expect(lead.childElementCount).toBe(0);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("8/20 出道 3 週年");
    expect(widths()).toEqual(mode === "post" ? ["110px", "110px"] : ["140px", "140px"]);
  });

  // A post's frame gives a name beyond the longest that is published a second line, which leaves its body 17.5 px shorter (328.7 px of 346.2), so the row
  // and the box come 6 px closer to what is over them there, as the rhythm card's clock and panel do: a year of thresholds alone, whose big words take two
  // lines, still fits. A published name, NAME_22 the longest, keeps the room it has, as every name does on the page and in a story.
  it.each(MODES)("brings the row and the box 6 px closer in a post for a name beyond the longest that is published, in the %s", (mode) => {
    const room = { page: ["mt-6", "mt-12"], story: ["mt-6", "mt-12"], post: ["mt-3", "mt-3"] }[mode];
    const closer = mode === "post" ? ["mt-1.5", "mt-1.5"] : room;
    /** The year with no milestone, its big words a threshold's sentence on two lines. */
    const thresholds = () => {
      const doc = yearDocument();
      doc.milestones = [];
      return doc;
    };
    const cases = [
      ["汐月ミナ", yearDocument(), room], ["汐月ミナ", thresholds(), room], [NAME_22, yearDocument(), room], [NAME_22, thresholds(), room],
      [NAME_BEYOND, yearDocument(), closer], [NAME_BEYOND, thresholds(), closer], [NAME_BEYOND, yearDebutDocument(), closer],
    ] as const;
    const marginTop = (element: HTMLElement) => element.className.split(" ").filter((name) => name.startsWith("mt-"));
    for (const [name, doc, [rowAt, boxAt]] of cases) {
      const { unmount } = render(milestonesCard(mode, named(name, doc)));
      expect(marginTop(screen.getByTestId("medal-row")), name).toEqual([rowAt]);
      expect(marginTop(screen.getByTestId("lifetime-box")), name).toEqual([boxAt]);
      unmount();
    }
  });

  // Spec §6: the mockup's two stars, the sticker yellow's over the row's right end and a white one by the first medal's ribbons, for the eye alone.
  it("puts the mockup's two stars by the medals, a sticker-yellow one and a white one, which say nothing to a screen reader", () => {
    for (const [mode, sizes] of [["page", ["22", "12"]], ["story", ["22", "12"]], ["post", ["16", "10"]]] as const) {
      for (const ctx of [recapContext(), edge(), debut()]) {
        const { container, unmount } = render(milestonesCard(mode, ctx));
        expectSparkles(container, 2, 2, mode);
        const [yellow, white] = [...container.querySelectorAll("[data-sparkle]")];
        expect([yellow!.getAttribute("width"), white!.getAttribute("width")], mode).toEqual(sizes);
        expect(yellow!.getAttribute("style")).toMatch(/fill:\s*(?:#FDE68A|rgb\(253,\s*230,\s*138\))/i);
        expect(white!.getAttribute("style")).toMatch(/fill:\s*(?:#FFFFFF|rgb\(255,\s*255,\s*255\))/i);
        for (const star of [yellow!, white!]) expect(star).toHaveAttribute("aria-hidden", "true");
        expect(screen.getByTestId("medal-row")).toContainElement(yellow as HTMLElement);
        expect(screen.getAllByTestId("milestone")[0]).toContainElement(white as HTMLElement);
        unmount();
      }
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), hours(), crossedOnly(), named(NAME_BEYOND)]) {
      const { container, unmount } = render(milestonesCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only ones it writes itself are the sticker yellow of the rings, the
  // ribbons and a star, and white. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), debut(), hours()]) {
      const { container, unmount } = render(milestonesCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the milestones, on the deep surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "milestones")!;
    expect(surfaceOf(view)).toBe("deep");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("milestones")).toHaveClass("relative", "text-surface-fg");
    expect(screen.getByTestId("medal-row")).toBeInTheDocument();
  });
});

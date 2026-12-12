import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ArchetypeCard } from "@/app/components/recap/cards/ArchetypeCard";
import { CardBody, type CardMode } from "@/app/components/recap/cards/CardBody";
import { HEADLINE } from "@/app/components/recap/cards/headline";
import { widthEm } from "@/app/components/recap/cards/nameWidth";
import { surfaceOf } from "@/app/components/recap/surfaces";
import { archetypeView, cardViews, type ArchetypeView } from "@/lib/recap/views/labels";
import { NAME_22, NAME_BEYOND, recapContext, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { expectImageSafe, expectNoTextUnder, expectOnlyRolesAndFixedColours, expectSparkles } from "./card-helpers";
import { byWholeText } from "./text-queries";
import { archetypeCard, gluedIn, HELD_OR_CUT, year } from "./year-cards";

// The archetype card (UI §6.12, §13) in the three modes of UI §7.4: the page, and the story and post images, which show no link and no
// table. Every expected string is written out by hand from the spec and the fixture, 汐月ミナ's 2026. jsdom lays nothing out, so what a
// browser does with these classes (the bands, the track, the balanced lines, the glued numbers) is shown in the task's screenshots and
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

/** The `flex-grow` of an element: the length of a zone of the cadence track, as a fraction of the track. */
const growOf = (element: Element): number => parseFloat((element as HTMLElement).style.flexGrow);

/** A match for each of `values` to `digits` decimals, for lengths that are worked out as fractions of 7 and drawn as numbers. */
const closeToEach = (values: number[], digits = 6) => values.map((value) => expect.closeTo(value, digits));

// The archetype (spec §8.7, §11, §13, §14) is the lead into it and the archetype by its two axes, and a member card: white, with the name and the year in a
// title bar of the palette's base, the avatar, the band and the cadence each under its name, the four bands two by two with the archetype's own in the base,
// and the cadence's track in three zones of one hue with a dot where the weekly average is. A karaoke channel's card has the 歌回系 sticker on its
// top-right corner. Under the card the page says which stretch was looked at and links to how the archetype is told; an image carries facts and not that,
// and a post has no bands either (§11). It lies on the light surface, in the roles of the VTuber's palette, which a test can only read as the
// classes that name them: what the colours come to is shown in the task's screenshots, with the palettes of the trial deck.
describe("the archetype card", () => {
  /** The year (or `doc`) of a VTuber named `name`. */
  function named(name: string, doc = yearDocument()) {
    doc.channel.displayName = name;
    return recapContext(doc);
  }
  const edge = () => recapContext(yearEdgeDocument());
  const cells = () => screen.getAllByTestId("band-cell");
  const FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;
  /**
   * Spec §13: the track's three zones are one hue in three steps from light to dark, the light, the line and the bar: each is darker than the
   * one before on every route of the palette, where the base is as light as the soft on the pastel route and can be lighter on the bright one.
   */
  const ZONE_FILLS = ["bg-recap-light", "bg-recap-line", "bg-recap-bar"] as const;

  // Spec §8.7, §12: the lead says when and who at 18 px and leads into the headline, the archetype at 34 px, balanced as every headline is. The deck
  // names the card, so the card does not print its label. The member card is white with a line of the palette round it, its title bar the palette's
  // base with the name and the year (the year a small number's label), and under the bar the avatar and two fields, each a name at 12 px in the strong
  // colour over its value at 20 px. A post sets the lead at 15 px and the headline at 30, the least of §12's 30 to 40 px.
  it("leads into the archetype and carries it on a member card dated 2026", () => {
    render(archetypeCard("page"));
    const lead = screen.getByTestId("archetype-lead");
    expect(lead.textContent).toBe("2026 年，汐月ミナ的直播型態是");
    expect(lead).toHaveClass("text-[18px]", ...HEADLINE.split(" "));
    expect(gluedIn(lead)).toEqual(["2026 年", "汐月ミナ"]);
    const heading = screen.getByRole("heading", { level: 2, name: "黃金時段 × 穩定" });
    expect(heading).toHaveClass("text-[34px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(heading.className).not.toMatch(HELD_OR_CUT);
    expect(lead.compareDocumentPosition(heading) & FOLLOWING).toBeTruthy();
    expect(screen.queryByText("型態")).toBeNull();
    const card = screen.getByTestId("member-card");
    expect(heading.compareDocumentPosition(card) & FOLLOWING).toBeTruthy();
    expect(card).toHaveClass("bg-white", "border-2", "border-recap-line", "rounded-[18px]", "overflow-hidden", "text-recap-ink");
    const bar = screen.getByTestId("member-bar");
    expect(card).toContainElement(bar);
    expect(bar).toHaveClass("bg-recap-base", "text-recap-on-base", "min-h-[34px]");
    expect(within(bar).getByText("汐月ミナ 型態卡")).toHaveClass("text-[14px]");
    const year = within(bar).getByText("2026");
    expect(year).toHaveClass("recap-num-label", "text-[12px]", "whitespace-nowrap", "flex-none");
    expect(year).not.toHaveClass("recap-num");
    // The avatar is a portrait of 78 by 92 px with corners of 10 px, a picture for the eye: the name is in the bar and the lead.
    const avatar = within(card).getByTestId("palette-avatar");
    expect(avatar).toHaveClass("h-[92px]", "w-[78px]", "rounded-[10px]", "flex-none");
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    expect(avatar.querySelector("img")).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
    const fields = screen.getByTestId("member-fields");
    expect(fields.tagName).toBe("DL");
    expect(card).toContainElement(fields);
    const terms = within(fields).getAllByRole("term");
    const values = within(fields).getAllByRole("definition");
    expect(terms.map((term) => term.textContent)).toEqual(["時段", "頻率"]);
    expect(values.map((value) => value.textContent)).toEqual(["黃金時段", "穩定 · 每週 4.1 場"]);
    for (const term of terms) expect(term).toHaveClass("text-[12px]", "text-recap-strong", "whitespace-nowrap");
    for (const value of values) expect(value).toHaveClass("text-[20px]", "text-balance", "break-keep");
    // The cadence is held by its phrases, 「穩定 ·」 and 「每週 4.1 場」, so the one place where it breaks is the plain space after its dot. Held by its
    // dot and its number alone, every cadence that took two lines broke before its number in Chromium and WebKit at 320 px, for example
    // 「穩定 · 每週」 over 「4.1 場」.
    expect(gluedIn(values[1]!)).toEqual(["穩定 ·", "每週 4.1 場"]);
    const [phrase, next] = values[1]!.querySelectorAll("span.whitespace-pre");
    expect(phrase!.nextSibling).toBe(next!.previousSibling);
    expect(phrase!.nextSibling!.textContent).toBe(" ");
    cleanup();
    render(archetypeCard("post"));
    expect(screen.getByTestId("archetype-lead")).toHaveClass("text-[15px]");
    expect(screen.getByRole("heading", { level: 2, name: "黃金時段 × 穩定" })).toHaveClass("text-[30px]", "leading-[1.25]", ...HEADLINE.split(" "));
    expect(within(screen.getByTestId("member-bar")).getByText("汐月ミナ 型態卡")).toHaveClass("text-[14px]");
  });

  // A channel with no avatar has its initial in the palette's colours on the card, as on every redrawn card (PaletteAvatar); the share panel swaps in
  // the picture it fetched where there is one. The page loads the picture late and an image at once, since a late one is never asked for there.
  it("puts the avatar on the card, late on the page and at once in an image, and the initial where there is none", () => {
    for (const mode of MODES) {
      const { unmount } = render(archetypeCard(mode));
      const picture = screen.getByTestId("member-card").querySelector("img")!;
      expect(picture, mode).toHaveAttribute("src", "https://yt3.ggpht.com/mina-fictional=s800");
      if (mode === "page") expect(picture).toHaveAttribute("loading", "lazy");
      else expect(picture).not.toHaveAttribute("loading");
      unmount();
    }
    const doc = yearDocument();
    doc.channel.avatar = null;
    render(archetypeCard("page", recapContext(doc)));
    const avatar = within(screen.getByTestId("member-card")).getByTestId("palette-avatar");
    expect(avatar.querySelector("img")).toBeNull();
    expect(within(avatar).getByText("汐")).toHaveClass("text-recap-strong");
  });

  // Spec §8.7, §13: the four bands two by two, each its name and its whole percent at 13 px, the percent a small number's label (Nunito 800, spec
  // line 664). Only the archetype's own band is in the palette's base, with the colour on it, and the others are its light, with the ink.
  it("fills all four bands with whole percents that add up to 100, the archetype's own in the base colour", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(archetypeCard(mode));
      const grid = screen.getByTestId("band-grid");
      expect(grid.tagName, mode).toBe("UL");
      expect(grid, mode).toHaveClass("grid", "grid-cols-2");
      expect(screen.getByTestId("member-card"), mode).toContainElement(grid);
      expect(cells().map((cell) => [cell.textContent, cell.dataset.own]), mode).toEqual([
        ["晨間3%", "false"], ["午後15%", "false"], ["黃金時段57%", "true"], ["深夜25%", "false"],
      ]);
      expect(cells().reduce((sum, cell) => sum + Number.parseInt(within(cell).getByText(/%$/).textContent!, 10), 0)).toBe(100);
      for (const cell of cells()) {
        const own = cell.dataset.own === "true";
        expect(cell, mode).toHaveClass("text-[13px]", "rounded-[10px]", "whitespace-nowrap");
        expect(cell, mode).toHaveClass(...(own ? ["bg-recap-base", "text-recap-on-base"] : ["bg-recap-light", "text-recap-ink"]));
        expect(cell, mode).not.toHaveClass(...(own ? ["bg-recap-light", "text-recap-ink"] : ["bg-recap-base", "text-recap-on-base"]));
        const percent = within(cell).getByText(/%$/);
        expect(percent, mode).toHaveClass("recap-num-label");
        expect(percent, mode).not.toHaveClass("recap-num");
      }
      unmount();
    }
  });

  // Spec §8.7: a VTuber that no band decided has every band drawn and none in the base, and the site's sentence under them says why.
  it("marks no band for an allday channel and says so", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(archetypeCard(mode, edge()));
      expect(screen.getByRole("heading", { level: 2, name: "全天候 × 高頻" })).toBeInTheDocument();
      expect(within(screen.getByTestId("member-fields")).getAllByRole("definition").map((value) => value.textContent)).toEqual(["全天候", "高頻 · 每週 6.3 場"]);
      expect(cells().map((cell) => [cell.textContent, cell.dataset.own]), mode).toEqual([
        ["晨間12%", "false"], ["午後30%", "false"], ["黃金時段33%", "false"], ["深夜25%", "false"],
      ]);
      for (const cell of cells()) expect(cell, mode).toHaveClass("bg-recap-light", "text-recap-ink");
      const note = screen.getByTestId("allday-note");
      expect(note.textContent).toBe("每個時段都有播，沒有特別集中在哪一段");
      expect(note).toHaveClass("text-[13px]", "text-balance", "break-keep");
      expect(screen.getByTestId("member-card")).toContainElement(note);
      expect(screen.getByTestId("band-grid").compareDocumentPosition(note) & FOLLOWING).toBeTruthy();
      expect(note.compareDocumentPosition(screen.getByTestId("cadence-track")) & FOLLOWING).toBeTruthy();
      unmount();
    }
    render(archetypeCard("page"));
    expect(screen.queryByTestId("allday-note")).toBeNull();
    expect(screen.queryByText(/每個時段都有播/)).toBeNull();
  });

  /** The edge year, whose archetype is 全天候, with these shares of the day. */
  const edgeWith = (morning: number, afternoon: number, prime: number, night: number) => {
    const doc = yearEdgeDocument();
    doc.archetype!.evidence.shares = { morning, afternoon, prime, night };
    return recapContext(doc);
  };

  // 全天候 says that no band reached its threshold, and not that each band has streams, so the note names the bands that have them, in the order of the day. The
  // band with none stays on the card at 0%, drawn as the others are. One band that has all of the day is said alone, with nothing after it about none standing out.
  it("names the bands that an allday channel has streams in, and says of one band alone that it streams only there", () => {
    for (const mode of ["page", "story"] as const) {
      const { unmount } = render(archetypeCard(mode, edgeWith(0, 0.3, 0.4, 0.3)));
      expect(cells().map((cell) => [cell.textContent, cell.dataset.own]), mode).toEqual([
        ["晨間0%", "false"], ["午後30%", "false"], ["黃金時段40%", "false"], ["深夜30%", "false"],
      ]);
      const note = screen.getByTestId("allday-note");
      expect(note.textContent, mode).toBe("午後、黃金時段和深夜都有播，沒有特別集中在哪一段");
      expect(note, mode).toHaveClass("text-[13px]", "text-balance", "break-keep");
      expect(screen.getByTestId("member-card"), mode).toContainElement(note);
      unmount();
      render(archetypeCard(mode, edgeWith(0, 0, 0, 1)));
      expect(cells().map((cell) => [cell.textContent, cell.dataset.own]), mode).toEqual([
        ["晨間0%", "false"], ["午後0%", "false"], ["黃金時段0%", "false"], ["深夜100%", "false"],
      ]);
      expect(screen.getByTestId("allday-note").textContent, mode).toBe("只在深夜播");
      cleanup();
    }
    // A post has no bands and no note, whatever it names.
    render(archetypeCard("post", edgeWith(0, 0.3, 0.4, 0.3)));
    expect(screen.queryByTestId("allday-note")).toBeNull();
  });

  // The note is plain text, and a line of it breaks only after a 「，」 or a 「、」 (`break-keep`), so a run between two such places that is wider than the line runs
  // out of the card. jsdom lays out no lines, so each run is measured in Huninn's own advances (widthEm) against the line that the note is set on: the member
  // card, less its 2 px border on each side and the note's 14 px of padding, which is 248 px on a page of 320 px (a card of 280) and 288 px on a page from 360 px
  // and in a story (a card of 320). The note is 13 px. The note of three bands is 24 em, which is two lines, and the note of four, 18 em, is one. The widest run of
  // a note is 「午後和黃金時段都有播，」 or 「黃金時段和深夜都有播，」, 11 em, with 105 px to spare at 320 px. The second line of a note of three bands is 19.5 px
  // more in the member card, which a page grows by and a story's frame has the room for.
  it.each<[shares: [number, number, number, number], runs: string[]]>([
    [[0.2, 0.4, 0.4, 0], ["晨間、", "午後和黃金時段都有播，", "沒有特別集中在哪一段"]],
    [[0, 0.4, 0.3, 0.3], ["午後、", "黃金時段和深夜都有播，", "沒有特別集中在哪一段"]],
    [[0.3, 0, 0.4, 0.3], ["晨間、", "黃金時段和深夜都有播，", "沒有特別集中在哪一段"]],
    [[0, 0.5, 0.5, 0], ["午後和黃金時段都有播，", "沒有特別集中在哪一段"]],
    [[0, 0, 0.5, 0.5], ["黃金時段和深夜都有播，", "沒有特別集中在哪一段"]],
  ])("keeps each run of the note of the shares %j inside its line, on a page of 320 px, from 360 px and in a story", (shares, runs) => {
    for (const [where, mode, line] of [["a page of 320 px", "page", 248], ["a page from 360 px", "page", 288], ["a story", "story", 288]] as const) {
      const { unmount } = render(archetypeCard(mode, edgeWith(...shares)));
      const note = screen.getByTestId("allday-note");
      expect(note, where).toHaveClass("text-[13px]");
      // The runs that the measure reads are the ones that the card writes: the text, cut after each 「，」 and 「、」.
      const parts = note.textContent!.split(/(?<=[，、])/);
      expect(parts, where).toEqual(runs);
      const widest = Math.max(...parts.map(widthEm));
      expect(widest, where).toBeCloseTo(11, 3);
      expect(widest * 13, where).toBeLessThan(line);
      unmount();
    }
  });

  // Spec §8.7, §13: the track runs in three zones of one hue, from light to dark (ZONE_FILLS), cut where the view says (0 to 3, 3 to 5 and 5 to 7 sessions
  // of the track's 7), with a dot of the strong colour in a white ring of 3 px where the weekly average is (the fill stands out on the light and the line,
  // and the ring on the bar, on every route), and each zone's name at 12 px in the strong colour under its start. No number is on it: the weekly average
  // is in the field over it, and the thresholds are the about page's, which the card links to. The track says nothing to a screen reader, which has the
  // field.
  it("places the weekly average on a three-zone track cut at the rules' thresholds", () => {
    render(archetypeCard("page"));
    const track = screen.getByTestId("cadence-track");
    expect(screen.getByTestId("member-card")).toContainElement(track);
    const hidden = track.closest("[aria-hidden='true']")!;
    expect(hidden).not.toBeNull();
    const zones = within(track).getAllByTestId("cadence-zone");
    expect(zones.map(growOf)).toEqual(closeToEach([3 / 7, 5 / 7 - 3 / 7, 1 - 5 / 7]));
    expect(zones.map((zone) => ZONE_FILLS.filter((fill) => zone.classList.contains(fill)))).toEqual([["bg-recap-light"], ["bg-recap-line"], ["bg-recap-bar"]]);
    expect(zones[0]!.parentElement).toHaveClass("flex", "overflow-hidden", "rounded-[5px]", "h-full");
    const marker = within(track).getByTestId("cadence-marker");
    expect(parseFloat(marker.style.left)).toBeCloseTo((4.1 / 7) * 100, 1);
    expect(marker).toHaveClass("absolute", "h-5", "w-5", "rounded-full", "bg-recap-strong", "border-[3px]", "border-white");
    expect(marker).not.toHaveClass("bg-recap-base");
    const labels = within(hidden as HTMLElement).getAllByTestId("cadence-label");
    expect(labels.map((label) => label.textContent)).toEqual(["隨性", "穩定", "高頻"]);
    expect(labels.map(growOf)).toEqual(closeToEach([3 / 7, 5 / 7 - 3 / 7, 1 - 5 / 7]));
    expect(labels[0]!.parentElement).toHaveClass("text-[12px]", "text-recap-strong");
    for (const label of labels) expect(label).toHaveClass("whitespace-nowrap", "text-left");
    expect(hidden.textContent).toBe("隨性穩定高頻");
    expect(hidden.querySelectorAll(".recap-num, .recap-num-label")).toHaveLength(0);
  });

  // The review of Task 14 (I-2): every place on the track is the view's, so the card divides nothing; and the zones are the same three whatever the weekly
  // average, which the dot alone shows.
  it("draws the track from what the view gives, and works out no place on it", () => {
    const view = archetypeView(recapContext());
    const given: ArchetypeView = {
      ...view,
      track: {
        ...view.track, position: 0.6,
        zones: [{ name: "甲", start: 0, end: 0.2 }, { name: "乙", start: 0.2, end: 0.9 }, { name: "丙", start: 0.9, end: 1 }],
      },
    };
    render(<ArchetypeCard view={given} mode="page" />);
    expect(screen.getAllByTestId("cadence-zone").map(growOf)).toEqual(closeToEach([0.2, 0.9 - 0.2, 1 - 0.9]));
    expect(screen.getAllByTestId("cadence-label").map((label) => [label.textContent, growOf(label)])).toEqual([
      ["甲", expect.closeTo(0.2, 6)], ["乙", expect.closeTo(0.7, 6)], ["丙", expect.closeTo(0.1, 6)],
    ]);
    expect(parseFloat(screen.getByTestId("cadence-marker").style.left)).toBe(60);
    cleanup();
    for (const [perWeek, left] of [[0, 0], [1.5, 21.43], [4.1, 58.57], [5, 71.43], [7, 100], [12, 100]] as const) {
      const { container, unmount } = render(archetypeCard("page", year((doc) => { doc.archetype!.evidence.sessionsPerWeek = perWeek; })));
      expect(parseFloat(screen.getByTestId("cadence-marker").style.left), String(perWeek)).toBe(left);
      expect(screen.getAllByTestId("cadence-zone").map((zone) => ZONE_FILLS.find((fill) => zone.classList.contains(fill)))).toEqual([...ZONE_FILLS]);
      expect(container.querySelector("[data-current]")).toBeNull();
      unmount();
    }
  });

  // WebKit draws a whole share image at low resolution when anything in it has a box-shadow, so the dot's white ring is its border, inside its 20 px.
  it.each(MODES)("rings the dot with a border and draws no shadow, in the %s", (mode) => {
    const { container } = render(archetypeCard(mode, edge()));
    expect(container.innerHTML).not.toMatch(/shadow/i);
    const marker = screen.getByTestId("cadence-marker");
    expect(marker.children).toHaveLength(0);
    expect(marker).toHaveClass("h-5", "w-5", "border-[3px]", "border-white");
  });

  // Spec §8.7: a VTuber who sings in most of her streams has the 歌回系 sticker on the card's top-right corner, in the ink on the sticker yellow, tilted
  // 6° as the 收藏卡's is. It is placed against the card's box and not inside the card, which clips what it holds to its round corners, and it is read
  // right after the headline, as the 收藏卡's is after the title. It is a fact, so the images have it too.
  it("sticks 歌回系 on a karaoke channel's card", () => {
    for (const mode of MODES) {
      const { unmount } = render(archetypeCard(mode, edge()));
      const sticker = screen.getByTestId("archetype-sticker");
      expect(sticker.textContent, mode).toBe("歌回系");
      expect(sticker, mode).toHaveClass("absolute", "rotate-[6deg]", "rounded-full", "bg-[#FDE68A]", "text-recap-ink", "text-[13px]", "whitespace-nowrap");
      const card = screen.getByTestId("member-card");
      expect(card, mode).not.toContainElement(sticker);
      expect(sticker.parentElement, mode).toContainElement(card);
      expect(sticker.parentElement, mode).toHaveClass("relative");
      expect(screen.getByRole("heading", { level: 2 }).compareDocumentPosition(sticker) & FOLLOWING, mode).toBeTruthy();
      expect(sticker.compareDocumentPosition(card) & FOLLOWING, mode).toBeTruthy();
      unmount();
    }
    const singer = render(archetypeCard("page", year((doc) => { doc.archetype!.flavor = "karaoke"; })));
    expect(screen.getByTestId("archetype-sticker").textContent).toBe("歌回系");
    singer.unmount();
    for (const mode of MODES) {
      const { unmount } = render(archetypeCard(mode));
      expect(screen.queryByTestId("archetype-sticker"), mode).toBeNull();
      expect(screen.queryByText("歌回系"), mode).toBeNull();
      unmount();
    }
  });

  // Spec §8.7, §11: the page says which stretch was looked at, at 13 px in the strong colour and broken after its comma, and under it the link to how
  // the archetype is told, the whole sentence, underlined. An image carries facts and not what was counted, so a story has neither; a post, which drops the
  // bands as well (§11), has the lead, the headline and the card with its two fields and its track.
  it("says the window and links the rules on the page only; a post also drops the bands", () => {
    render(archetypeCard("page"));
    const stretch = screen.getByTestId("archetype-window");
    expect(byWholeText("看的是 10/1 到 12/31 的直播，這段期間兩個平台都有資料。")).toBe(stretch);
    expect(stretch).toHaveClass("text-balance", "break-keep");
    expect(stretch.parentElement).toHaveClass("text-[13px]", "text-recap-strong");
    expect(screen.getByTestId("member-card").compareDocumentPosition(stretch) & FOLLOWING).toBeTruthy();
    // The break is right after the comma: the first clause is the first line, and both platforms' data the second.
    const lines = stretch.innerHTML.split("<br>");
    expect(lines).toHaveLength(2);
    const before = document.createElement("p");
    before.innerHTML = lines[0]!;
    expect(before.textContent).toBe("看的是 10/1 到 12/31 的直播，");
    const link = screen.getByRole("link", { name: "怎麼分的，統計方式裡有寫。" });
    expect(link).toHaveAttribute("href", "/recap/about#archetype");
    expect(link).toHaveClass("underline");
    expect(stretch.compareDocumentPosition(link) & FOLLOWING).toBeTruthy();
    expect(stretch).not.toContainElement(link);
    cleanup();
    // A stretch with no comma is one line: there is nothing to break after.
    render(archetypeCard("page", edge()));
    expect(byWholeText("看的是 3/15 到 12/31 的直播。")).toBe(screen.getByTestId("archetype-window"));
    expect(screen.getByTestId("archetype-window").querySelector("br")).toBeNull();
    cleanup();
    for (const ctx of [recapContext(), edge()]) {
      const story = render(archetypeCard("story", ctx));
      expect(screen.queryByTestId("archetype-window")).toBeNull();
      expect(story.container.textContent).not.toMatch(/看的是|怎麼分的/);
      expect(screen.queryAllByRole("link")).toHaveLength(0);
      expect(screen.getByTestId("band-grid")).toBeInTheDocument();
      story.unmount();
      const post = render(archetypeCard("post", ctx));
      expect(screen.queryByTestId("archetype-window")).toBeNull();
      expect(post.container.textContent).not.toMatch(/看的是|怎麼分的/);
      expect(screen.queryAllByRole("link")).toHaveLength(0);
      expect(screen.queryByTestId("band-grid")).toBeNull();
      expect(screen.queryByTestId("allday-note")).toBeNull();
      expect(post.container.textContent).not.toMatch(/%/);
      expect(screen.getByTestId("member-fields")).toBeInTheDocument();
      expect(screen.getByTestId("cadence-track")).toBeInTheDocument();
      post.unmount();
    }
  });

  // Review Focus 3, as the 集點冊's title bar sets a name: every name that is published is set whole, up to the longest (NAME_22), a step smaller
  // when it is wider than 7 full-width characters, and takes a second line between its words where the first is not enough, which makes the bar taller.
  // Only a name beyond the longest, NAME_BEYOND's 40 characters, is cut, to two lines, with the whole title in `title` and the cut text holding nothing but
  // text. The lead is the other cards' (NameLead): whole for every published name, 14 px in a post for a wider one, and cut only beyond the longest.
  it.each(MODES)("keeps the longest published name whole in the title bar, broken between words, and cuts one beyond it, in the %s", (mode) => {
    const [full, long] = { page: ["text-[18px]", "text-[18px]"], story: ["text-[18px]", "text-[18px]"], post: ["text-[15px]", "text-[14px]"] }[mode];
    for (const [name, size, titleSize] of [["汐月ミナ", full!, "text-[14px]"], [NAME_22, long!, "text-[12px]"]] as const) {
      const { unmount } = render(archetypeCard(mode, named(name)));
      const lead = screen.getByTestId("archetype-lead");
      expect(lead.textContent, name).toBe(`2026 年，${name}的直播型態是`);
      expect(lead.className.match(/text-\[\d+px\]/g), name).toEqual([size]);
      expect(lead.className, name).not.toMatch(/line-clamp/);
      expect(lead, name).not.toHaveAttribute("title");
      const title = screen.getByTitle(`${name} 型態卡`);
      expect(title.textContent, name).toBe(`${name.replace(" /", "\u00a0/")} 型態卡`);
      expect(title.className.match(/text-\[\d+px\]/g), name).toEqual([titleSize]);
      expect(title, name).toHaveClass("min-w-0", ...HEADLINE.split(" "));
      expect(title.className, name).not.toMatch(/truncate|line-clamp|text-ellipsis|overflow-|whitespace-/);
      const bar = screen.getByTestId("member-bar");
      expect(bar.className, name).toMatch(/(?:^|\s)min-h-/);
      expect(bar.className, name).not.toMatch(/(?:^|\s)h-\d/);
      unmount();
    }
    render(archetypeCard(mode, named(NAME_BEYOND)));
    const lead = screen.getByTestId("archetype-lead");
    expect(lead).toHaveClass(long!, mode === "post" ? "line-clamp-1" : "line-clamp-2");
    expect(lead).toHaveAttribute("title", `2026 年，${NAME_BEYOND}的直播型態是`);
    expect(lead.childElementCount).toBe(0);
    const title = screen.getByTitle(`${NAME_BEYOND} 型態卡`);
    expect(title).toHaveClass("text-[12px]", "line-clamp-2", ...HEADLINE.split(" "));
    expect(title.childElementCount).toBe(0);
    expect(title.textContent).toBe(`${NAME_BEYOND.replace(" /", "\u00a0/")} 型態卡`);
    // Nothing else of the card changes for the name.
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("黃金時段 × 穩定");
  });

  // On real data a name with a separator dot broke at its dot in the story's lead, one half of the name on each line. The lead holds the name whole
  // (NameLead): where it does not fit on the line, the whole of it goes to the next.
  it.each(MODES)("holds a name with a separator dot whole in the lead, in the %s", (mode) => {
    render(archetypeCard(mode, named("星野 · ルナ")));
    const lead = screen.getByTestId("archetype-lead");
    expect(lead.textContent).toBe("2026 年，星野 · ルナ的直播型態是");
    expect(gluedIn(lead)).toEqual(["2026 年", "星野 · ルナ"]);
  });

  // Spec §6: the mockup's gold star stands on the card's top edge near its right end, for the eye alone. A karaoke channel's sticker has that corner,
  // so the star stands to the left of it there.
  it("stands the mockup's gold star on the card's top edge, left of the sticker where there is one", () => {
    for (const mode of MODES) {
      for (const [ctx, at] of [[recapContext(), "right-[14px]"], [edge(), "right-[78px]"]] as const) {
        const { container, unmount } = render(archetypeCard(mode, ctx));
        expectSparkles(container, 1, 1, mode);
        const star = container.querySelector("[data-sparkle]")!;
        expect(star, mode).toHaveAttribute("aria-hidden", "true");
        expect(star.getAttribute("width"), mode).toBe("22");
        expect(star.getAttribute("style"), mode).toMatch(/fill:\s*(?:#FBBF24|rgb\(251,\s*191,\s*36\))/i);
        expect(star, mode).toHaveClass("absolute", "-top-[22px]", at);
        expect(star.parentElement, mode).toContainElement(screen.getByTestId("member-card"));
        unmount();
      }
    }
  });

  // Spec §12: no text under 11 px on the page, or under 10 px in an image, where a pixel is three of the picture.
  it.each(MODES)("sets no text under the least size, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge(), named(NAME_BEYOND), named(NAME_22, yearEdgeDocument())]) {
      const { container, unmount } = render(archetypeCard(mode, ctx));
      expectNoTextUnder(container, mode === "page" ? 11 : 10, mode);
      unmount();
    }
  });

  // The colours of the card are the roles of the palette, whatever the palette; the only ones it writes itself are the sticker yellow of the sticker,
  // the gold of the star, and white. Spec §12: no bold, and a share image has no shadow, no backdrop, no blend and no clipped gradient.
  it.each(MODES)("is made of the palette's roles and the fixed colours alone, with nothing an image cannot draw, in the %s", (mode) => {
    for (const ctx of [recapContext(), edge()]) {
      const { container, unmount } = render(archetypeCard(mode, ctx));
      expectOnlyRolesAndFixedColours(container);
      expectImageSafe(container, mode);
      unmount();
    }
  });

  it("is the card the deck draws for the archetype, on the light surface", () => {
    const ctx = recapContext();
    const view = cardViews(ctx).find((candidate) => candidate.id === "archetype")!;
    expect(surfaceOf(view)).toBe("light");
    render(<CardBody view={view} mode="page" ctx={ctx} />);
    expect(screen.getByTestId("archetype")).toHaveClass("text-surface-fg");
    expect(screen.getByTestId("member-card")).toBeInTheDocument();
  });
});

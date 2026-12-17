import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { render, screen, within } from "@testing-library/react";
import Header from "@/app/components/Header";

const NOW = Date.parse("2026-08-22T12:40:00Z"); // 8/22 20:40 in Taipei

/** Whether a class hides the element at some width: `hidden` itself or a variant of it such as `max-sm:hidden`; `overflow-hidden` does not. */
const hidesAtSomeWidth = (element: Element) => [...element.classList].some((name) => /(^|:)hidden$/.test(name));

describe("Header", () => {
  it("renders no wall-clock time on the server", () => {
    // The site is a static export, so anything derived from Date.now() is frozen into
    // the prerendered HTML and will not match the client. A text mismatch makes React
    // throw away the server markup and re-render the root — and the root layout owns
    // <html>, so re-rendering rewrites its className and wipes the `dark` class that
    // the no-flash script set. The visible symptom is the theme resetting to light on
    // every reload, which is nowhere near where the mismatch actually is.
    const html = renderToStaticMarkup(<Header updatedAt="" nowMs={NOW} />);

    expect(html).not.toMatch(/\d{1,2}:\d{2}/);
  });

  it("shows the time alone, at every width, once mounted", () => {
    render(<Header updatedAt="" nowMs={NOW} />);

    const clock = screen.getByText("20:40");
    expect(clock).toHaveClass("tl-num");
    // The pill holds the time and nothing else to read: no date, no day of the week.
    expect(clock.parentElement).toHaveTextContent(/^20:40$/);
    expect(screen.queryByText(/8\/22|週六/)).not.toBeInTheDocument();
    // It is hidden at no width: neither it nor anything around it says `hidden`, whole or at a breakpoint.
    for (let element: HTMLElement | null = clock; element && element !== document.body; element = element.parentElement) {
      expect(hidesAtSomeWidth(element)).toBe(false);
    }
  });

  it("draws the clock as a pill of the card's colours, with the site's pink in its icon", () => {
    render(<Header updatedAt="" nowMs={NOW} />);

    const pill = screen.getByText("20:40").parentElement!;
    // `.tl-panel` is the card's colour and the page's line, and the pill is 34 px high, which makes its 18 px radius a full round.
    expect(pill).toHaveClass("tl-panel", "h-[34px]");
    const icon = pill.querySelector("svg")!;
    expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(icon).toHaveClass("text-[var(--tl-pink)]");
  });

  it("leaves the icon of the pill out under 339 px, so that the wordmark keeps its room", () => {
    render(<Header updatedAt="" nowMs={NOW} />);

    // The wordmark, the pill and the toggle need a row of 306 px, and a screen of 320 px leaves 288: the wordmark ran under the pill by 10 px, and was touching it at 330.
    // Without its icon the pill is 21 px narrower and the wordmark ends before it from 320 up. Only the icon goes: the time stays at every width, as the test above has it.
    const pill = screen.getByText("20:40").parentElement!;
    const icon = pill.querySelector("svg")!;
    expect(icon).toHaveClass("max-[339px]:hidden");
    expect(hidesAtSomeWidth(icon)).toBe(true);
    expect(hidesAtSomeWidth(pill)).toBe(false);
  });

  it("titles the home page with the wordmark", () => {
    render(<Header updatedAt="" nowMs={NOW} />);

    const title = screen.getByRole("heading", { level: 1 });
    expect(within(title).getByRole("link", { name: "timeline.oshi.tw 首頁" })).toHaveAttribute("href", "/");
    // What is read is the address, whole.
    expect(title).toHaveTextContent(/^timeline\.oshi\.tw$/);
  });

  it("sets the wordmark's dot in the site's pink, 22 px on a phone and 26 px from 640", () => {
    render(<Header updatedAt="" nowMs={NOW} />);

    // The dot is a span of its own between the two halves of the address, and nothing else of the wordmark is pink.
    const title = screen.getByRole("heading", { level: 1 });
    expect(within(title).getByText(".")).toHaveClass("text-[var(--tl-pink)]");
    expect(title.querySelectorAll("[class*='tl-pink']")).toHaveLength(1);
    expect(title).toHaveClass("text-[22px]", "sm:text-[26px]");
  });

  it("leads a VTuber page back to every VTuber, with no heading and no clock", () => {
    render(<Header updatedAt="" nowMs={NOW} page="vtuber" />);

    const back = screen.getByRole("link", { name: "所有 VTuber" });
    expect(back).toHaveAttribute("href", "/");
    expect(back.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(back).toHaveClass("text-[15px]");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
    expect(screen.queryByText("20:40")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "timeline.oshi.tw 首頁" })).not.toBeInTheDocument();
    // The toggle is still on the right.
    expect(screen.getByRole("button", { name: "切換深淺色模式" })).toBeInTheDocument();
  });

  it("keeps every control of the top bar 44 px high, and leaves its focus ring to the page", () => {
    for (const [page, link] of [["home", "timeline.oshi.tw 首頁"], ["vtuber", "所有 VTuber"]] as const) {
      const { unmount } = render(<Header updatedAt="" nowMs={NOW} page={page} />);

      expect(screen.getByRole("link", { name: link })).toHaveClass("h-11");
      const toggle = screen.getByRole("button", { name: "切換深淺色模式" });
      expect(toggle).toHaveClass("h-11", "w-11");
      // The ring that `.tl-page :focus-visible` draws is the only one: no control asks for another, and none fades it in: `transition-colors` moves `outline-color` as well,
      // so the toggle moves its text and its fill, and nothing else.
      for (const control of [...screen.getAllByRole("link"), toggle]) {
        expect(control.className).not.toMatch(/focus-visible|ring-|outline-|\btransition-(?:colors|all)\b/);
      }
      expect(toggle).toHaveClass("transition-[color,background-color]");
      unmount();
    }
  });

  it("draws the toggle as a round panel, 44 px wide before it is mounted as well", () => {
    render(<Header updatedAt="" nowMs={NOW} />);

    const toggle = screen.getByRole("button", { name: "切換深淺色模式" });
    // The panel's rule is not in a layer, so a radius utility would lose to its 18 px: the circle is the panel's own modifier, `.tl-round`, which the
    // share button has as well, and nothing is asked for on the element itself.
    expect(toggle).toHaveClass("tl-panel", "tl-round");
    expect(toggle.style.borderRadius).toBe("");
    expect(toggle.className).not.toContain("glass");

    // The server's markup, which is the page before it is mounted, keeps the room the button takes. The class of its empty box is read whole and split at the spaces,
    // so that `min-h-11`, a minimum height, does not pass for `h-11`, the height.
    const placeholder = renderToStaticMarkup(<Header updatedAt="" nowMs={NOW} />).match(/<span class="([^"]*)" aria-hidden="true">/);
    expect(placeholder).not.toBeNull();
    expect(placeholder![1]!.split(" ")).toEqual(expect.arrayContaining(["h-11", "w-11"]));
  });

  it("says how fresh the data is under either top bar, in the muted colour", () => {
    for (const page of ["home", "vtuber"] as const) {
      const { unmount } = render(<Header updatedAt="2026-08-22T12:26:00Z" nowMs={NOW} page={page} />);

      const line = screen.getByText(/資料更新於/).closest("p")!;
      expect(line).toHaveTextContent("資料更新於 14 分鐘前");
      expect(line).toHaveClass("text-xs", "text-[var(--tl-muted)]");
      unmount();
    }
  });

  it("sets the number of the freshness line in Nunito, held to its unit, as every number of the page is", () => {
    for (const page of ["home", "vtuber"] as const) {
      const { unmount } = render(<Header updatedAt="2026-08-22T12:26:00Z" nowMs={NOW} page={page} />);

      const line = screen.getByText(/資料更新於/).closest("p")!;
      // The number is in the span of `.tl-num`, which `NumberText` makes, and with the 「分」 after it it is one run that a line does not break inside.
      const number = within(line).getByText("14");
      expect(number).toHaveClass("tl-num");
      expect(number.parentElement).toHaveClass("whitespace-pre");
      expect(number.parentElement).toHaveTextContent(/^14 分$/);
      // The words are as they were, and nothing but the number is in Nunito.
      expect(line).toHaveTextContent(/^資料更新於 14 分鐘前$/);
      expect(line.querySelectorAll(".tl-num")).toHaveLength(1);
      unmount();
    }
  });

  it("writes the freshness line with no number as plain words", () => {
    render(<Header updatedAt="2026-08-22T12:39:50Z" nowMs={NOW} />);

    const line = screen.getByText(/資料更新於/).closest("p")!;
    expect(line).toHaveTextContent(/^資料更新於 剛剛$/);
    expect(line.querySelector(".tl-num")).toBeNull();
  });

  it("leaves only the freshness line under the wordmark", () => {
    render(<Header updatedAt="2026-08-22T12:26:00Z" nowMs={NOW} />);

    // The wordmark already says what the site is; restating it as a tagline is noise.
    expect(screen.queryByText(/台 V 直播時間軸/)).not.toBeInTheDocument();
    expect(screen.getByText(/資料更新於/)).toBeInTheDocument();
  });

  it("renders no freshness line at all before the snapshot arrives", () => {
    render(<Header updatedAt="" nowMs={NOW} />);

    // Otherwise an empty paragraph holds space and the header jumps when data lands.
    expect(screen.queryByText(/資料更新於/)).not.toBeInTheDocument();
  });

  it("still names the site on the server, so the shell is not blank", () => {
    const html = renderToStaticMarkup(<Header updatedAt="" nowMs={NOW} />);

    // The words, not the label: the dot is a span of its own, so the address is no longer one run in the markup.
    expect(html.replace(/<[^>]*>/g, "")).toContain("timeline.oshi.tw");
  });

  it("has the way back on the server too, for a VTuber page", () => {
    const html = renderToStaticMarkup(<Header updatedAt="" nowMs={NOW} page="vtuber" />);

    expect(html.replace(/<[^>]*>/g, "")).toContain("所有 VTuber");
    expect(html).not.toContain("<h1");
  });
});

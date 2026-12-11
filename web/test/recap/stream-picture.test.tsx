import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { StreamPicture } from "@/app/components/recap/cards/StreamPicture";

// A stream's picture (Task 11, fix round 1): the one component that the first and last streams' polaroids, the highlight's panel and the longest
// stream's ticket draw their picture with. What it does for all three is tested here, once: the thumbnail and how it is asked for, the avatar where
// there is no thumbnail, the initial where there is no avatar, and what happens when a picture does not load. Each card tests that it gives the
// picture the right source for its stream, and the box's own classes (cards-basics and cards-records).

const THUMBNAIL = "https://i.ytimg.com/vi/minaPic0001/hqdefault.jpg";
const OTHER = "https://i.ytimg.com/vi/minaPic0002/hqdefault.jpg";
const AVATAR = "https://yt3.ggpht.com/mina-fictional=s800";
const BOX = "relative overflow-hidden rounded-[8px] bg-recap-base h-[46px] w-[84px]";

beforeEach(() => {
  vi.spyOn(console, "error");
});

afterEach(() => {
  // What was logged is read before the spy is taken off, and checked after: a test that fails does not hand its spy to the next one.
  const errors = vi.mocked(console.error).mock.calls.map((call) => call.map(String).join(" "));
  vi.restoreAllMocks();
  // No React warning from any of these renders: a missing key, an unknown prop, a state update outside act().
  expect(errors).toEqual([]);
});

/** The picture of a stream in a box that a card has given its classes, its test id and the places of the avatar and of its initial. */
function picture(props: Partial<ComponentProps<typeof StreamPicture>> = {}) {
  return (
    <StreamPicture
      thumbnail={THUMBNAIL}
      avatar={AVATAR}
      name="汐月ミナ"
      lazy={false}
      testId="stream-picture"
      className={BOX}
      avatarClassName="top-1 left-[23px] h-[38px] w-[38px]"
      initialSize="text-[20px]"
      {...props}
    />
  );
}

const box = () => screen.getByTestId("stream-picture");

describe("a stream's picture", () => {
  it("is the card's box, under the card's test id and with exactly the card's classes, which a screen reader is not read", () => {
    render(picture());
    expect(box().tagName).toBe("DIV");
    expect(box()).toHaveAttribute("aria-hidden", "true");
    expect(box().className).toBe(BOX);
    expect(box().children).toHaveLength(1);
  });

  it("draws the thumbnail in it, asked for with no referrer, with no text of its own, and cropped to fill the box", () => {
    render(picture());
    const image = box().querySelector("img")!;
    expect(image).toHaveAttribute("src", THUMBNAIL);
    expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveClass("h-full", "w-full", "object-cover");
    expect(within(box()).queryByTestId("palette-avatar")).toBeNull();
  });

  it("asks for the thumbnail late on a page, and at once in an image of a card, which is drawn from a stage where a late picture is never asked for", () => {
    const page = render(picture({ lazy: true }));
    expect(box().querySelector("img")).toHaveAttribute("loading", "lazy");
    page.unmount();
    render(picture({ lazy: false }));
    expect(box().querySelector("img")).not.toHaveAttribute("loading");
  });

  it("draws the channel's avatar in it, a circle where the card says, for a stream that has no thumbnail", () => {
    render(picture({ thumbnail: null }));
    const avatar = within(box()).getByTestId("palette-avatar");
    expect(avatar.querySelector("img")).toHaveAttribute("src", AVATAR);
    expect(avatar).toHaveClass("absolute", "rounded-full", "top-1", "left-[23px]", "h-[38px]", "w-[38px]");
    expect(box().querySelectorAll("img")).toHaveLength(1);
  });

  it("takes an empty address for no thumbnail", () => {
    render(picture({ thumbnail: "" }));
    expect(box().querySelector("img")).toHaveAttribute("src", AVATAR);
    expect(within(box()).getByTestId("palette-avatar")).toBeInTheDocument();
  });

  it("asks for the avatar late on a page and at once in an image, as it does for the thumbnail", () => {
    const page = render(picture({ thumbnail: null, lazy: true }));
    expect(box().querySelector("img")).toHaveAttribute("loading", "lazy");
    page.unmount();
    render(picture({ thumbnail: null, lazy: false }));
    expect(box().querySelector("img")).not.toHaveAttribute("loading");
  });

  it("draws the initial of the channel, at the card's size, where the stream has no thumbnail and the channel no avatar", () => {
    const { container } = render(picture({ thumbnail: null, avatar: null }));
    const avatar = within(box()).getByTestId("palette-avatar");
    expect(avatar).toHaveTextContent("汐");
    expect(avatar.querySelector("span")).toHaveClass("text-[20px]");
    expect(container.querySelectorAll("img")).toHaveLength(0);
  });

  it("gives way to the avatar when the thumbnail does not load, and to the channel's initial when that does not either", () => {
    const { container } = render(picture());
    fireEvent.error(box().querySelector("img")!);
    const avatar = within(box()).getByTestId("palette-avatar");
    expect(avatar.querySelector("img")).toHaveAttribute("src", AVATAR);
    expect(avatar).toHaveClass("absolute", "rounded-full");
    expect(container.querySelectorAll("img")).toHaveLength(1);
    fireEvent.error(avatar.querySelector("img")!);
    expect(within(box()).getByTestId("palette-avatar")).toHaveTextContent("汐");
    expect(container.querySelectorAll("img")).toHaveLength(0);
  });

  it("goes to the initial at once when the thumbnail does not load and the channel has no avatar", () => {
    const { container } = render(picture({ avatar: null }));
    fireEvent.error(box().querySelector("img")!);
    expect(within(box()).getByTestId("palette-avatar")).toHaveTextContent("汐");
    expect(container.querySelectorAll("img")).toHaveLength(0);
  });

  it("tries another thumbnail when it is given one, though the last did not load, and not the one that did not", () => {
    const { rerender } = render(picture());
    fireEvent.error(box().querySelector("img")!);
    expect(box().querySelector("img")).toHaveAttribute("src", AVATAR);
    rerender(picture({ thumbnail: OTHER }));
    expect(box().querySelector("img")).toHaveAttribute("src", OTHER);
    expect(within(box()).queryByTestId("palette-avatar")).toBeNull();
    // The address that failed stays failed: the card is not asked again for what it could not load.
    rerender(picture({ thumbnail: THUMBNAIL }));
    expect(box().querySelector("img")).toHaveAttribute("src", AVATAR);
    expect(within(box()).getByTestId("palette-avatar")).toBeInTheDocument();
  });

  it("draws the address of the avatar that it is given, which a card has from its view, where the share panel has put the one it fetched", () => {
    render(picture({ thumbnail: null, avatar: "data:image/png;base64,AAAA" }));
    expect(within(box()).getByTestId("palette-avatar").querySelector("img")).toHaveAttribute("src", "data:image/png;base64,AAAA");
  });
});

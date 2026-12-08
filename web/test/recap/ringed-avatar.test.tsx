import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { RingedAvatar } from "@/app/components/recap/RingedAvatar";

// The ring of an avatar in the night look (UI §11): a faint white circle a few pixels wider than the picture. It is not a box-shadow:
// WebKit draws a whole share image at low resolution when anything in it has one (the review of Task 15, Ruling R40). It is a
// wider circle behind the picture, which the same faint white fills, and a negative margin takes back the room that it takes, so
// that the avatar sits where it did and no height around it changes. jsdom lays out nothing, so these tests read the styles.

afterEach(cleanup);

const AVATAR = "https://yt3.ggpht.com/mina-fictional=s800";

describe("RingedAvatar", () => {
  it("draws the avatar at its size, inside a circle that is a ring wider", () => {
    const { container } = render(<RingedAvatar src={AVATAR} name="汐月ミナ" size={40} ring={2} />);
    const picture = container.querySelector("img")!;
    expect(picture).toHaveAttribute("src", AVATAR);
    const avatar = picture.parentElement!;
    expect(avatar).toHaveStyle({ width: "40px", height: "40px" });
    const wrapper = avatar.parentElement!;
    expect(wrapper).toBe(container.firstElementChild);
    expect(wrapper).toHaveClass("rounded-full", "bg-[rgba(255,255,255,0.10)]", "flex-none");
    expect(wrapper).toHaveStyle({ padding: "2px" });
  });

  it("takes no room of its own: its margin gives back what its padding takes, on every side", () => {
    for (const [size, ring] of [[40, 2], [52, 3], [112, 4]] as const) {
      const { container, unmount } = render(<RingedAvatar src={AVATAR} name="汐月ミナ" size={size} ring={ring} />);
      expect(container.firstElementChild).toHaveStyle({ padding: `${ring}px`, margin: `-${ring}px` });
      unmount();
    }
  });

  it("draws no shadow", () => {
    const { container } = render(<RingedAvatar src={AVATAR} name="汐月ミナ" size={112} ring={4} />);
    expect(container.innerHTML).not.toMatch(/shadow/i);
  });

  it("loads the picture late when it is asked to, and at once when it is not", () => {
    const late = render(<RingedAvatar src={AVATAR} name="汐月ミナ" size={40} ring={2} lazy />);
    expect(late.container.querySelector("img")).toHaveAttribute("loading", "lazy");
    late.unmount();
    const now = render(<RingedAvatar src={AVATAR} name="汐月ミナ" size={40} ring={2} lazy={false} />);
    expect(now.container.querySelector("img")).not.toHaveAttribute("loading");
  });

  it("is hidden from a screen reader, as the avatar is, and falls back to the initial when there is no picture", () => {
    const { container } = render(<RingedAvatar src={null} name="汐月ミナ" size={40} ring={2} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("汐");
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
  });
});

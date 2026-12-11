import { afterEach, describe, expect, it, vi } from "vitest";
import DeckTrial from "@/app/recap/trial/deck/DeckTrial";
import RecapDeckTrialPage from "@/app/recap/trial/deck/page";

// The page of the fixture deck is gated as the font pilot of plan Task 1 is: only a build made with NEXT_PUBLIC_RECAP_TRIAL=1 carries it.
// Next's own `notFound` throws a special error; here it throws one that says so.
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

// The fonts of the page come from next/font, whose loaders only the build can run.
vi.mock("@/app/components/recap/fonts", () => ({ RECAP_FONT_VARIABLES: "huninn-variable nunito-variable" }));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the page of the fixture deck", () => {
  it.each(["", "0", "true", "yes"])("is a not-found page in a build made with NEXT_PUBLIC_RECAP_TRIAL=%j", (value) => {
    vi.stubEnv("NEXT_PUBLIC_RECAP_TRIAL", value);
    expect(() => RecapDeckTrialPage()).toThrow("NEXT_NOT_FOUND");
  });

  it("is a not-found page in a build that does not name the variable at all", () => {
    vi.stubEnv("NEXT_PUBLIC_RECAP_TRIAL", undefined);
    expect(() => RecapDeckTrialPage()).toThrow("NEXT_NOT_FOUND");
  });

  // The deck reads ?palette= and ?doc= from the address itself, once the page has mounted, and not through `useSearchParams`, so the page
  // needs no Suspense boundary for a static export.
  it("is the deck in a build made with NEXT_PUBLIC_RECAP_TRIAL=1", () => {
    vi.stubEnv("NEXT_PUBLIC_RECAP_TRIAL", "1");
    expect(RecapDeckTrialPage().type).toBe(DeckTrial);
  });
});

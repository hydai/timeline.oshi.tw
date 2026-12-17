import { beforeEach, vi } from "vitest";

// How a pushState reaches `usePathname` and `useSearchParams`: at once, the default, or as Next's own router brings it (`applyUrlsLikeNext`). Every test starts on the default.
const routing = vi.hoisted(() => ({ likeNext: false }));

// Model Next's documented native History integration. Browser checks also exercise
// the real router against the exported site, including metadata on path changes.
vi.mock("next/navigation", async () => {
  const { startTransition, useEffect, useState, useSyncExternalStore } = await import("react");
  const subscribe = (listener: () => void) => {
    window.addEventListener("test-url-change", listener);
    window.addEventListener("popstate", listener);
    return () => {
      window.removeEventListener("test-url-change", listener);
      window.removeEventListener("popstate", listener);
    };
  };
  const getLocation = () => window.location.href;
  // The default reads the URL where it is: a pushState is drawn in the render that its own event brings, with whatever else that event set.
  const useCurrentLocation = () => useSyncExternalStore(subscribe, getLocation, getLocation);
  // Next 16's router keeps the URL in its own state. Its pushState dispatches a restore inside `startTransition`, and its action queue sets the state when the reducer's promise
  // resolves, a microtask later (next/dist/client/components/app-router.js and app-router-instance.js). What else the event set is drawn first, with the URL as it was.
  const useRouterLocation = () => {
    const [href, setHref] = useState(getLocation);
    useEffect(() => subscribe(() => startTransition(() => {
      void Promise.resolve().then(() => setHref(getLocation()));
    })), []);
    return href;
  };
  // A test picks the way before it renders and keeps it, so a component calls the same hooks in every render.
  const useLocation = () => new URL(routing.likeNext ? useRouterLocation() : useCurrentLocation());
  const router = {
    push: (href: string) => window.history.pushState(null, "", href),
    replace: (href: string) => window.history.replaceState(null, "", href),
  };
  return {
    usePathname: () => useLocation().pathname,
    useSearchParams: () => useLocation().searchParams,
    useRouter: () => router,
  };
});

/** For the rest of the test that calls it, which calls it before it renders: a pushState reaches the page as Next's own router brings it (`useRouterLocation` above). */
export function applyUrlsLikeNext() {
  routing.likeNext = true;
}

beforeEach(() => {
  routing.likeNext = false;
  window.history.replaceState(null, "", "/");
  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method].bind(window.history);
    vi.spyOn(window.history, method).mockImplementation((...args: Parameters<History[typeof method]>) => {
      original(args[0], args[1], args[2]);
      window.dispatchEvent(new Event("test-url-change"));
    });
  }
});

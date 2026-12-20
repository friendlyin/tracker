import { describe, expect, it } from "vitest";
import { accessCookie } from "./auth";
import { RESET_SW, serviceWorker } from "./sw";

const assets = { fetch: async () => new Response("real sw") } as unknown as Fetcher;
const env = (vars: Partial<Env>) => ({ ASSETS: assets, ...vars }) as Env;
const prod = env({ ACCESS_AUD: "aud", ACCESS_TEAM_DOMAIN: "https://team.example.com" });

describe("serviceWorker", () => {
  it("gives a device that is not logged in the reset script", async () => {
    const res = await serviceWorker(new Request("https://tracker.example.workers.dev/sw.js"), prod);
    expect(await res.text()).toBe(RESET_SW);
    expect(res.headers.get("content-type")).toContain("javascript");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("does not trust an invalid login cookie", async () => {
    const req = new Request("https://tracker.example.workers.dev/sw.js", {
      headers: { cookie: "CF_Authorization=not-a-jwt" },
    });
    expect(await (await serviceWorker(req, prod)).text()).toBe(RESET_SW);
  });

  it("gives a logged-in device the real service worker", async () => {
    const dev = env({ DEV_USER_EMAIL: "dev@example.com" });
    const res = await serviceWorker(new Request("http://localhost:5173/sw.js"), dev);
    expect(await res.text()).toBe("real sw");
  });
});

describe("accessCookie", () => {
  const req = (cookie: string) =>
    new Request("https://tracker.example.workers.dev/sw.js", { headers: { cookie } });

  it("reads the Access login cookie", () => {
    expect(accessCookie(req("CF_Authorization=a.b.c"))).toBe("a.b.c");
    expect(accessCookie(req("x=1; CF_Authorization=a.b.c; y=2"))).toBe("a.b.c");
  });

  it("ignores other cookies", () => {
    expect(accessCookie(req("x=1; NOT_CF_Authorization=a.b.c"))).toBeNull();
    expect(accessCookie(new Request("https://tracker.example.workers.dev/sw.js"))).toBeNull();
  });
});

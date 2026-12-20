import { describe, expect, it } from "vitest";
import { appPath, LOGIN_RETRY_MS, loginUrl, shouldAutoLogin } from "./login";

describe("appPath", () => {
  it("keeps a path inside the app", () => {
    expect(appPath("/")).toBe("/");
    expect(appPath("/water")).toBe("/water");
    expect(appPath("/stats?period=week")).toBe("/stats?period=week");
  });

  it("falls back to / for anything else", () => {
    expect(appPath(undefined)).toBe("/");
    expect(appPath(null)).toBe("/");
    expect(appPath("")).toBe("/");
    expect(appPath("https://example.com/")).toBe("/");
    expect(appPath("//example.com/")).toBe("/");
    expect(appPath("/\\example.com")).toBe("/");
    expect(appPath("/ /example.com")).toBe("/");
    expect(appPath("water")).toBe("/");
  });

  it("never returns to the API (a login loop)", () => {
    expect(appPath("/api")).toBe("/");
    expect(appPath("/api/login?to=/")).toBe("/");
    expect(appPath("/api?x=1")).toBe("/");
    expect(appPath("/apiary")).toBe("/apiary");
  });
});

describe("loginUrl", () => {
  it("encodes where to return", () => {
    expect(loginUrl("/stats?period=week")).toBe("/api/login?to=%2Fstats%3Fperiod%3Dweek");
    expect(loginUrl("//evil")).toBe("/api/login?to=%2F");
  });
});

describe("shouldAutoLogin", () => {
  it("goes the first time and again after the pause", () => {
    expect(shouldAutoLogin(null, 1_000)).toBe(true);
    expect(shouldAutoLogin(1_000, 1_000 + LOGIN_RETRY_MS)).toBe(true);
  });

  it("does not go twice within the pause", () => {
    expect(shouldAutoLogin(1_000, 1_000 + LOGIN_RETRY_MS - 1)).toBe(false);
  });

  it("goes when the clock moved back", () => {
    expect(shouldAutoLogin(10_000, 1_000)).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { optedOut, pageView } from "./analytics.js";

const view = (url: string) => ({ type: "pageview" as const, url });

describe("page views", () => {
  it("sends only the path", () => {
    expect(
      pageView(view("https://peckless.vercel.app/connect?client_id=abc&state=xyz#top"), {}),
    ).toEqual(view("https://peckless.vercel.app/connect"));
    expect(pageView(view("https://peckless.vercel.app/stats"), {})).toEqual(
      view("https://peckless.vercel.app/stats"),
    );
  });

  it("sends nothing when the browser asks not to be tracked", () => {
    expect(optedOut({ globalPrivacyControl: true })).toBe(true);
    expect(optedOut({ doNotTrack: "1" })).toBe(true);
    expect(optedOut({ doNotTrack: "0", globalPrivacyControl: false })).toBe(false);
    expect(optedOut({})).toBe(false);
    expect(pageView(view("https://peckless.vercel.app/"), { doNotTrack: "1" })).toBeNull();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { awardLearnCounters, type Counted } from "./learnCounters.js";

const date = "2026-12-05";
const guestBaseline = {
  xp: 1000,
  daily: { date, ms: 800 },
  totals: { ms: 800, keys: 30, errors: 2 },
};
const reward = (xp: number) => ({
  date,
  xp,
  practiceMs: xp,
  lesson: { ms: xp, keys: xp / 10, errors: xp / 100 },
});

const accountId = "test-typist";

class MemoryStorage {
  getItem(key: string) {
    return Object.hasOwn(this, key) ? String(Reflect.get(this, key)) : null;
  }
  setItem(key: string, value: string) {
    Reflect.set(this, key, value);
  }
  removeItem(key: string) {
    Reflect.deleteProperty(this, key);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the learning sync path", () => {
  it("retries after a committed PUT loses its response and another writer finishes", async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal("window", { localStorage: storage });
    vi.stubGlobal("document", { visibilityState: "hidden" });
    vi.stubGlobal("navigator", {});
    let current: { data: Counted; version: number } = { data: guestBaseline, version: 1 };
    let loseResponse = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/auth/get-session") {
          return Response.json({
            user: { id: accountId, name: "Test", email: "test@example.invalid" },
          });
        }
        if (url === "/api/data") return Response.json({ learn: current });
        if (url !== "/api/data/learn") throw new Error(`Unexpected request: ${url}`);
        const sent = JSON.parse(String(init?.body)) as { data: Counted; baseVersion: number };
        if (sent.baseVersion !== current.version)
          return Response.json({ current }, { status: 409 });
        current = { data: sent.data, version: current.version + 1 };
        if (loseResponse) {
          loseResponse = false;
          throw new Error("response lost after the commit");
        }
        return Response.json({ version: current.version });
      }),
    );

    const vault = await import("./vault.js");
    const { loadLearn, updateLearn } = await import("../practice/learn.js");
    await vault.refreshSession();
    await vi.waitFor(() => expect(vault.getState().status).toBe("synced"));
    expect(loadLearn().xp).toBe(1000);
    expect(updateLearn(() => ({}), reward(100)).xp).toBe(1100);
    await vi.waitFor(() => expect(vault.getState().status).toBe("offline"));
    expect(current.data.xp).toBe(1100);

    const offlineB = awardLearnCounters(guestBaseline, "device-b", reward(200));
    current = { data: vault.merge("learn", current.data, offlineB) as Counted, version: 3 };
    await vault.pull(true);
    expect(vault.getState().status).toBe("synced");
    expect(current.data).toMatchObject({
      xp: 1300,
      totals: { ms: 1100, keys: 60, errors: 5 },
      daily: { date, ms: 1100 },
    });

    // A metadata mutation after the pull must not put an older React
    // snapshot back into the vault or erase the ledger.
    const result = updateLearn((latest) => ({ gameBest: latest.xp }));
    await vi.waitFor(() => expect(vault.getState().status).toBe("synced"));
    expect(result).toMatchObject({ xp: 1300, gameBest: 1300 });
    expect(Object.keys(current.data.learnCountersV1?.writers ?? {})).toHaveLength(2);
  });

  it("adds practice done while signed out in the same tab once signed back in", async () => {
    vi.stubGlobal("window", { localStorage: new MemoryStorage() });
    vi.stubGlobal("document", { visibilityState: "hidden" });
    vi.stubGlobal("navigator", {});
    let current: { data: Counted; version: number } = { data: guestBaseline, version: 1 };
    let signedIn = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/auth/get-session") {
          return Response.json(
            signedIn
              ? { user: { id: accountId, name: "Test", email: "test@example.invalid" } }
              : null,
          );
        }
        if (url === "/api/data") return Response.json({ learn: current });
        if (url !== "/api/data/learn") throw new Error(`Unexpected request: ${url}`);
        const sent = JSON.parse(String(init?.body)) as { data: Counted; baseVersion: number };
        if (sent.baseVersion !== current.version)
          return Response.json({ current }, { status: 409 });
        current = { data: sent.data, version: current.version + 1 };
        return Response.json({ version: current.version });
      }),
    );

    const vault = await import("./vault.js");
    const { loadLearn, updateLearn } = await import("../practice/learn.js");
    await vault.refreshSession();
    await vi.waitFor(() => expect(vault.getState().status).toBe("synced"));
    updateLearn(() => ({}), reward(300));
    await vi.waitFor(() => expect(current.data.xp).toBe(1300));
    await vi.waitFor(() => expect(vault.getState().status).toBe("synced"));

    signedIn = false;
    await vault.refreshSession();
    expect(vault.getState().status).toBe("guest");
    expect(loadLearn().xp).toBe(0);
    expect(updateLearn(() => ({}), reward(100)).xp).toBe(100);

    signedIn = true;
    await vault.refreshSession();
    await vi.waitFor(() => expect(vault.getState().status).toBe("synced"));
    expect(current.data).toMatchObject({
      xp: 1400,
      totals: { ms: 1200, keys: 70, errors: 6 },
      daily: { date, ms: 1200 },
    });
    expect(loadLearn().xp).toBe(1400);
  });
});

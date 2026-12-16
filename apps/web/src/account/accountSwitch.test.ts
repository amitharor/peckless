import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("isolates pending writes and late responses across an account switch", async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  });
  vi.stubGlobal("navigator", {});
  vi.stubGlobal("document", { visibilityState: "hidden" });
  let id = "A";
  let release!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    release = resolve;
  });
  const uploads: { account: string | null; body: string }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (url === "/api/auth/get-session") {
      return Response.json({ user: { id, name: id, email: id } });
    }
    const account = new Headers(init?.headers).get("x-peckless-account");
    if (url === "/api/data") {
      return Response.json({ settings: { version: 1, data: { owner: account } } });
    }
    if (url === "/api/data/settings") {
      uploads.push({ account, body: String(init?.body) });
      if (account === "A" && uploads.length === 1) return pending;
      return Response.json({ version: 2 });
    }
    throw new Error(`unexpected request ${url}`);
  });

  const vault = await import("./vault.js");
  vault.write("settings", { owner: "guest" });
  await vault.refreshSession();
  await vi.waitFor(() => expect(uploads).toHaveLength(1));
  expect(JSON.parse(uploads[0]?.body ?? "{}").data.owner).toBe("guest");
  id = "B";
  await vault.refreshSession();
  await vi.waitFor(() => expect(vault.getState().status).toBe("synced"));
  expect(vault.read("settings")).toEqual({ owner: "B" });

  release(Response.json({ current: { data: { owner: "A" }, version: 99 } }, { status: 409 }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(vault.read("settings")).toEqual({ owner: "B" });
  expect(uploads).toHaveLength(1);
  expect(JSON.parse(storage.get("peckless.cache.A.settings") ?? "{}").dirty).toBe(true);
  id = "A";
  await vault.refreshSession();
  await vi.waitFor(() => expect(uploads).toHaveLength(2));
  expect(uploads[1]?.account).toBe("A");
  expect(JSON.parse(uploads[1]?.body ?? "{}").data.owner).toBe("guest");
});

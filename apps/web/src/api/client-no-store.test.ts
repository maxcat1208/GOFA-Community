import { describe, expect, it, vi } from "vitest";
import { ApiClient } from "./client.js";

function jsonFetcher(payload: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json" }
  }));
}

describe("no-store read coalescing", () => {
  it("shares one fleet request for authoritative reads in the same window", async () => {
    const fetcher = jsonFetcher([{ id: "fleet-1" }]);
    const client = new ApiClient({ fetcher: fetcher as unknown as typeof fetch });

    const [first, second] = await Promise.all([
      client.query("/api/fleets", { cache: "no-store" }),
      client.query("/api/fleets", { cache: "no-store" })
    ]);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(first).toEqual(second);
  });

  it("starts a fresh request after a domain invalidation", async () => {
    const fetcher = jsonFetcher([{ id: "fleet-1" }]);
    const client = new ApiClient({ fetcher: fetcher as unknown as typeof fetch });

    const pending = client.query("/api/fleets", { cache: "no-store" });
    client.invalidateDomains("fleet");
    const next = client.query("/api/fleets", { cache: "no-store" });
    await Promise.all([pending, next]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("does not share completed responses or failures", async () => {
    const fetcher = jsonFetcher([]);
    const client = new ApiClient({fetcher});
    fetcher.mockRejectedValueOnce(new Error("network"));
    await expect(client.query("/api/fleets", {cache:"no-store"})).rejects.toThrow();
    await client.query("/api/fleets", {cache:"no-store"});
    await client.query("/api/fleets", { cache: "no-store" });

    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("keeps reads with different paging headers separate", async () => {
    const fetcher = jsonFetcher({ items: [], nextCursor: null });
    const client = new ApiClient({ fetcher: fetcher as unknown as typeof fetch });

    await Promise.all([
      client.query("/api/fleets", {
        cache: "no-store",
        headers: { "X-GOFA-Fleet-Page-Size": "1000" }
      }),
      client.query("/api/fleets", {
        cache: "no-store",
        headers: { "X-GOFA-Fleet-Page-Cursor": "next-page" }
      })
    ]);

    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

it("does not share unrelated reads or reads with an abort signal", async () => {
  const fetcher = jsonFetcher([]);
  const client = new ApiClient({fetcher});
  const signal = new AbortController().signal;
  await Promise.all([1, 2].flatMap(() => [
    client.query("/api/reports/1", {cache:"no-store"}),
    client.query("/api/fleets", {cache:"no-store",signal})
  ]));
  expect(fetcher).toHaveBeenCalledTimes(4);
});

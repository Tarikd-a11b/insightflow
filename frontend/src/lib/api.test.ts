import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, REQUEST_TIMEOUT_MS, requestSql } from "./api";

const schema = { columns: [{ name: "a", type: "DOUBLE" }], tables: [], relationships: [], glossary: [] };

/** Yanıt hiç gelmeyen, yalnızca iptal sinyaliyle reddedilen fetch. */
function hangingFetch() {
  return vi.fn((_url: string, init: RequestInit) =>
    new Promise<Response>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }),
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("istek süre sınırı", () => {
  it("takılan isteği süre dolunca anlaşılır bir hatayla bitirir", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", hangingFetch());
    const pending = requestSql("toplam?", schema as never);
    const assertion = expect(pending).rejects.toSatisfy((e) => e instanceof ApiError && e.status === 504);
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 10);
    await assertion;
  });

  it("kullanıcı durdurursa AbortError olarak kalır", async () => {
    vi.stubGlobal("fetch", hangingFetch());
    const controller = new AbortController();
    const pending = requestSql("toplam?", schema as never, controller.signal);
    controller.abort();
    await expect(pending).rejects.toSatisfy((e) => e instanceof DOMException && (e as DOMException).name === "AbortError");
  });
});

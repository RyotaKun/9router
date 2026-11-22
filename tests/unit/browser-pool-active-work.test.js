import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ browser: null, stopDisplay: vi.fn() }));
vi.mock("../../open-sse/services/obscura.js", () => ({ connectObscuraBrowser: async () => ({ browser: mocks.browser }) }));
vi.mock("../../open-sse/services/virtualDisplay.js", () => ({ ensureVirtualDisplay: async () => null, stopVirtualDisplay: mocks.stopDisplay }));
vi.mock("../../open-sse/services/lazyRuntime.js", () => ({ loadRuntimeDep: vi.fn(() => { throw new Error("No real browser allowed"); }) }));

let pool;
function context() {
  const pages = [];
  return {
    pages: () => pages,
    addCookies: vi.fn(async () => {}),
    close: vi.fn(async () => { pages.forEach(page => page.closed = true); }),
    newPage: vi.fn(async () => {
      const page = { closed: false, isClosed() { return this.closed; }, goto: vi.fn(async () => {}), close: vi.fn(async () => { page.closed = true; }) };
      pages.push(page);
      return page;
    }),
  };
}
beforeEach(async () => {
  vi.useFakeTimers();vi.resetModules();vi.stubEnv("NINEROUTER_BROWSER_POOL", "on");
  mocks.browser = { newContext: vi.fn(async () => context()), isConnected: () => true, close: vi.fn(async () => {}) };
  pool = await import("../../open-sse/services/browserPool.js");
});
afterEach(async () => { await pool.shutdownPool("test-cleanup");vi.useRealTimers();vi.unstubAllEnvs(); });

describe("browser pool active work", () => {
  it("keeps a retained media request alive past both cleanup deadlines, then cleans up", async () => {
    const pooled = await pool.acquireBrowserContext("video", {}), release = pool.retainBrowserContext(pooled);
    await vi.advanceTimersByTimeAsync(16 * 60_000);
    expect(pooled.context.close).not.toHaveBeenCalled();expect(pool.getBrowserPoolStatus().activeRequests).toBe(1);
    release();await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(pooled.context.close).toHaveBeenCalledTimes(1);expect(mocks.browser.close).toHaveBeenCalledTimes(1);
  });
  it("also protects an open non-warmup work page, without changing legacy callers", async () => {
    const pooled = await pool.acquireBrowserContext("legacy", {}), page = await pool.openPage(pooled);
    await vi.advanceTimersByTimeAsync(16 * 60_000);expect(pooled.context.close).not.toHaveBeenCalled();
    await page.close();await vi.advanceTimersByTimeAsync(5 * 60_000);expect(pooled.context.close).toHaveBeenCalledTimes(1);
  });
  it("still cleans up an idle context that only retains its warmup page", async () => {
    const creating = pool.acquireBrowserContext("warmup", { warmupUrl: "https://example.invalid" });
    await vi.advanceTimersByTimeAsync(1500);const pooled = await creating;
    expect(pooled.warmupPage.isClosed()).toBe(false);await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(pooled.context.close).toHaveBeenCalledTimes(1);
  });
  it("does not release another request's protection when a lease is released twice", async () => {
    const pooled = await pool.acquireBrowserContext("shared", {}), first = pool.retainBrowserContext(pooled), second = pool.retainBrowserContext(pooled);
    first();first();expect(pool.getBrowserPoolStatus().activeRequests).toBe(1);
    await vi.advanceTimersByTimeAsync(11 * 60_000);expect(pooled.context.close).not.toHaveBeenCalled();
    second();expect(pool.getBrowserPoolStatus().activeRequests).toBe(0);await vi.advanceTimersByTimeAsync(5 * 60_000);expect(pooled.context.close).toHaveBeenCalledTimes(1);
  });
  it("evicts an old idle context while preserving a different active request", async () => {
    const idle = await pool.acquireBrowserContext("idle", {}), active = await pool.acquireBrowserContext("active", {}), release = pool.retainBrowserContext(active);
    await vi.advanceTimersByTimeAsync(11 * 60_000);expect(idle.context.close).toHaveBeenCalledTimes(1);expect(active.context.close).not.toHaveBeenCalled();release();
  });
  it("does not revive a pool or change a replacement context when an old lease finishes", async () => {
    const old = await pool.acquireBrowserContext("replace", {}), release = pool.retainBrowserContext(old);
    await pool.shutdownPool("explicit-shutdown");await pool.acquireBrowserContext("replace", {});
    release();expect(pool.getBrowserPoolStatus().activeRequests).toBe(0);
  });
  it("can clean up a disconnected context without throwing from the timer", async () => {
    const pooled = await pool.acquireBrowserContext("disconnected", {});pooled.context.pages = () => { throw Error("closed context"); };
    await vi.advanceTimersByTimeAsync(5 * 60_000);expect(pooled.context.close).toHaveBeenCalledTimes(1);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ acquire: vi.fn(), retain: vi.fn(), releaseContext: vi.fn(), renew: vi.fn() }));
vi.mock("../../open-sse/services/browserPool.js", () => ({ acquireBrowserContext: mocks.acquire, retainBrowserContext: mocks.retain, releaseBrowserContext: mocks.releaseContext }));
vi.mock("../../open-sse/executors/base.js", () => ({ BaseExecutor: class {} }));
vi.mock("../../open-sse/executors/muse-web/session.js", async original => ({ ...await original(), renewSession: mocks.renew }));
vi.mock("../../open-sse/executors/browserExecutableCheck.js", () => ({ resolveSystemChromeExecutable: () => null, isMissingBrowserExecutable: () => false }));
import { MuseWebExecutor } from "../../open-sse/executors/muse-web.js";

beforeEach(() => { vi.useFakeTimers();vi.clearAllMocks(); });
afterEach(() => vi.useRealTimers());
function mediaPage({ download, fillError } = {}) {
  let call = 0;
  return { close: vi.fn(async () => {}), evaluate: vi.fn(async () => {
    call++;
    if (call === 1) return { attachments: [], agentCount: 0 };
    if (call === 2) { if (fillError) throw fillError;return { ok: true }; }
    if (call === 3) return "clicked";
    if (call === 4) return { attachments: [{ src: "blob:synthetic", kind: "video" }], agentCount: 1 };
    return download ? download() : { ok: true, b64: "synthetic", mime: "video/mp4" };
  }) };
}
describe("Muse media lifecycle", () => {
  it("retains activity through downloading and releases it after closing the page", async () => {
    const release = vi.fn(), executor = new MuseWebExecutor();let finish;
    const page = mediaPage({ download: () => new Promise(resolve => finish = resolve) });
    const open = vi.spyOn(executor, "_openThreadPage").mockResolvedValue({ page, releaseActivity: release });
    const result = executor.generateMedia({ prompt: "synthetic", kind: "video" });await vi.advanceTimersByTimeAsync(600);
    expect(open).toHaveBeenCalledWith(undefined, expect.objectContaining({ retain: true }));expect(release).not.toHaveBeenCalled();
    finish({ ok: true, b64: "synthetic", mime: "video/mp4" });await result;
    expect(page.close).toHaveBeenCalledTimes(1);expect(release).toHaveBeenCalledTimes(1);
    expect(page.close.mock.invocationCallOrder[0]).toBeLessThan(release.mock.invocationCallOrder[0]);
  });
  it("releases activity on a generation error", async () => {
    const release = vi.fn(), executor = new MuseWebExecutor(), page = mediaPage({ fillError: new Error("synthetic failure") });
    vi.spyOn(executor, "_openThreadPage").mockResolvedValue({ page, releaseActivity: release });
    await expect(executor.generateMedia({ prompt: "synthetic", kind: "video" })).rejects.toThrow("synthetic failure");
    expect(page.close).toHaveBeenCalledTimes(1);expect(release).toHaveBeenCalledTimes(1);
  });
  it("releases activity on an already-aborted request without sending the prompt", async () => {
    const release = vi.fn(), executor = new MuseWebExecutor(), page = mediaPage(), abort = new AbortController();abort.abort();
    vi.spyOn(executor, "_openThreadPage").mockResolvedValue({ page, releaseActivity: release });
    await expect(executor.generateMedia({ prompt: "synthetic", kind: "video", signal: abort.signal })).rejects.toThrow("Request aborted");
    expect(page.evaluate).not.toHaveBeenCalled();expect(release).toHaveBeenCalledTimes(1);
  });
  it("closes and releases an in-flight download when the client aborts", async () => {
    const release = vi.fn(), executor = new MuseWebExecutor(), abort = new AbortController();let failDownload;
    const page = mediaPage({ download: () => new Promise((_resolve, reject) => failDownload = reject) });page.close.mockImplementation(async () => failDownload?.(new Error("download interrupted")));
    vi.spyOn(executor, "_openThreadPage").mockResolvedValue({ page, releaseActivity: release });
    const result = executor.generateMedia({ prompt: "synthetic", kind: "video", signal: abort.signal });const failed = expect(result).rejects.toThrow("download interrupted");
    await vi.advanceTimersByTimeAsync(600);abort.abort();await failed;expect(release).toHaveBeenCalledTimes(1);
  });
  it("releases activity when page creation fails", async () => {
    const release = vi.fn(), executor = new MuseWebExecutor();mocks.renew.mockResolvedValue({ cookieHeader: "hatch_sess=synthetic", meta: {} });
    mocks.acquire.mockResolvedValue({ context: { addCookies: vi.fn(async () => {}), newPage: vi.fn(async () => { throw Error("page creation failed"); }) } });mocks.retain.mockReturnValue(release);
    await expect(executor._openThreadPage({ apiKey: "hatch_sess=synthetic" }, { retain: true })).rejects.toThrow("page creation failed");expect(release).toHaveBeenCalledTimes(1);
  });
  it("closes the page and releases activity if navigation fails", async () => {
    const release = vi.fn(), executor = new MuseWebExecutor(), page = { goto: vi.fn(async () => { throw Error("navigation failed"); }), close: vi.fn(async () => {}) };
    mocks.renew.mockResolvedValue({ cookieHeader: "hatch_sess=synthetic", meta: {} });mocks.retain.mockReturnValue(release);
    mocks.acquire.mockResolvedValue({ context: { addCookies: vi.fn(async () => {}), newPage: vi.fn(async () => page) } });
    await expect(executor._openThreadPage({ apiKey: "hatch_sess=synthetic" }, { retain: true })).rejects.toThrow("navigation failed");expect(page.close).toHaveBeenCalledTimes(1);expect(release).toHaveBeenCalledTimes(1);
  });
});

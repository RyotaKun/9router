import { describe, expect, it } from "vitest";
import { parseCookieString } from "../../open-sse/services/browserPool.js";
import { toMuseCookies } from "../../open-sse/executors/muse-web/session.js";

const header = "__Host-hatch_one_tap=synthetic; hatch_sess=synthetic-session";

describe("Muse cookies retain host-only scope", () => {
  for (const [name, convert] of [
    ["initial browser pool seeding", (raw) => parseCookieString(raw, ".muse.ai")],
    ["renewed Muse session seeding", toMuseCookies],
  ]) {
    it(name, () => {
      const cookies = convert(header);
      expect(cookies).toHaveLength(2);
      expect(cookies[0]).toMatchObject({ name: "__Host-hatch_one_tap", domain: "muse.ai", path: "/", secure: true });
      expect(cookies[1]).toMatchObject({ name: "hatch_sess", domain: ".muse.ai" });
    });
  }

  it("normalizes an unprefixed host without changing ordinary cookie scope", () => {
    const cookies = parseCookieString(header, "muse.ai");
    expect(cookies.map((cookie) => cookie.domain)).toEqual(["muse.ai", ".muse.ai"]);
  });
});

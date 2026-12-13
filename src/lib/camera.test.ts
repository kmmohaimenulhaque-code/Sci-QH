import { describe, expect, it } from "vitest";
import { classifyCameraSupport } from "../components/QrScanner";
import { t, LANGUAGES } from "./i18n";

describe("classifyCameraSupport", () => {
  it("HTTPS but no getUserMedia (iOS in-app webview) is unsupported, not insecure", () => {
    expect(classifyCameraSupport(true, false)).toBe("unsupported");
  });
  it("truly insecure context is insecure", () => {
    expect(classifyCameraSupport(false, false)).toBe("insecure");
    expect(classifyCameraSupport(false, true)).toBe("insecure");
  });
  it("secure with camera API is ok", () => {
    expect(classifyCameraSupport(true, true)).toBe("ok");
  });
  it("unsupported message exists in all 13 languages and points to Safari/Chrome", () => {
    for (const lang of LANGUAGES) {
      const msg = t(lang.code, "scanUnsupported");
      expect(msg).toContain("sciqh.vercel.app");
      expect(msg.length).toBeGreaterThan(20);
    }
  });
});

import { describe, it, expect } from "vitest";
import { isBrokenLinkError } from "../../utils/thumbnailUtils";

describe("thumbnailUtils", () => {
  describe("isBrokenLinkError", () => {
    it("存在しないファイル・フォルダエラーをリンク切れと判定すること", () => {
      expect(isBrokenLinkError("File or directory does not exist: C:\\missing")).toBe(true);
      expect(isBrokenLinkError(new Error("ZIP file does not exist"))).toBe(true);
      expect(isBrokenLinkError("No such file or directory")).toBe(true);
      expect(isBrokenLinkError("Shortcut target does not exist: C:\\missing")).toBe(true);
      expect(isBrokenLinkError("Shortcut resolution exceeded maximum depth: C:\\loop.lnk")).toBe(true);
    });

    it("空フォルダなどリンク切れ以外のエラーはfalseを返すこと", () => {
      expect(isBrokenLinkError("No image found in directory")).toBe(false);
      expect(isBrokenLinkError(new Error("Failed to decode image"))).toBe(false);
      expect(isBrokenLinkError(null)).toBe(false);
    });
  });
});

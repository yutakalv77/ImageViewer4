import { describe, it, expect } from "vitest";
import {
  resolveFavoriteType,
  inferFavoriteTypeFromPath,
  isSupportedFavoriteEntry,
  filterFavorites,
} from "../../utils/favoriteUtils";
import { EntryItem, FavoriteEntry } from "../../types";

describe("favoriteUtils", () => {
  describe("resolveFavoriteType", () => {
    it("typeがimageの場合はimageを返すこと", () => {
      expect(resolveFavoriteType({ type: "image" })).toBe("image");
    });

    it("typeがfolderまたは未指定の場合はfolderを返すこと（後方互換）", () => {
      expect(resolveFavoriteType({ type: "folder" })).toBe("folder");
      expect(resolveFavoriteType({})).toBe("folder");
    });
  });

  describe("inferFavoriteTypeFromPath", () => {
    it("画像拡張子のパスはimageと判定されること", () => {
      expect(inferFavoriteTypeFromPath("C:\\photos\\sample.jpg")).toBe("image");
      expect(inferFavoriteTypeFromPath("/home/user/pic.PNG")).toBe("image");
      expect(inferFavoriteTypeFromPath("D:/art/anim.webp")).toBe("image");
    });

    it("フォルダパスや非画像パスはfolderと判定されること", () => {
      expect(inferFavoriteTypeFromPath("C:\\photos")).toBe("folder");
      expect(inferFavoriteTypeFromPath("C:\\photos\\v1.0")).toBe("folder");
      expect(inferFavoriteTypeFromPath("C:\\docs\\readme.txt")).toBe("folder");
    });
  });

  describe("isSupportedFavoriteEntry", () => {
    const folderEntry: EntryItem = { name: "folder", path: "C:\\folder", is_dir: true, thumbnail_path: null };
    const imageEntry: EntryItem = { name: "a.jpg", path: "C:\\a.jpg", is_dir: false, is_archive: false, thumbnail_path: null };
    const zipEntry: EntryItem = { name: "a.zip", path: "C:\\a.zip", is_dir: false, is_archive: true, thumbnail_path: null };

    it("物理フォルダと物理画像はtrueを返し、ZIPやZIP内仮想パスはfalseを返すこと", () => {
      expect(isSupportedFavoriteEntry(folderEntry, false)).toBe(true);
      expect(isSupportedFavoriteEntry(imageEntry, false)).toBe(true);
      expect(isSupportedFavoriteEntry(zipEntry, false)).toBe(false);
      expect(isSupportedFavoriteEntry(imageEntry, true)).toBe(false);
    });
  });

  describe("filterFavorites", () => {
    const items: FavoriteEntry[] = [
      { path: "C:\\folder1", addedAt: 1 },
      { path: "C:\\pic1.jpg", addedAt: 2, type: "image" },
      { path: "C:\\folder2", addedAt: 3, type: "folder" },
    ];

    it("all / folder / image で正しく絞り込まれること", () => {
      expect(filterFavorites(items, "all")).toHaveLength(3);
      expect(filterFavorites(items, "folder").map((i) => i.path)).toEqual([
        "C:\\folder1",
        "C:\\folder2",
      ]);
      expect(filterFavorites(items, "image").map((i) => i.path)).toEqual([
        "C:\\pic1.jpg",
      ]);
    });
  });
});

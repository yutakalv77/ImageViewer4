import { EntryItem, FavoriteEntry, FavoriteFilter, FavoriteType } from "../types";

const IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".gif",
  ".webp",
  ".bmp",
  ".ico",
  ".tiff",
  ".tif",
  ".svg",
  ".avif",
]);

/**
 * お気に入りエントリの種別を解決する（未指定の既存データは後方互換のため "folder" 扱い）
 */
export function resolveFavoriteType(fav: Pick<FavoriteEntry, "type">): FavoriteType {
  return fav.type === "image" ? "image" : "folder";
}

/**
 * パスの拡張子からお気に入り種別を推定する（type未指定時のフォールバック用）
 */
export function inferFavoriteTypeFromPath(path: string): FavoriteType {
  const cleanPath = path.split("?")[0];
  const lastSlash = Math.max(cleanPath.lastIndexOf("/"), cleanPath.lastIndexOf("\\"));
  const fileName = lastSlash >= 0 ? cleanPath.slice(lastSlash + 1) : cleanPath;
  const dotIndex = fileName.lastIndexOf(".");
  if (dotIndex <= 0) return "folder";
  const ext = fileName.slice(dotIndex).toLowerCase();
  return IMAGE_EXTENSIONS.has(ext) ? "image" : "folder";
}

/**
 * ギャラリーのエントリがお気に入り登録対象（物理フォルダまたは物理画像ファイル）か判定する
 */
export function isSupportedFavoriteEntry(entry: EntryItem, isZipVirtual: boolean): boolean {
  if (isZipVirtual) return false;
  return entry.is_dir || !entry.is_archive;
}

/**
 * お気に入りエントリ配列を種別フィルタで絞り込む
 */
export function filterFavorites(
  favorites: FavoriteEntry[],
  filter: FavoriteFilter
): FavoriteEntry[] {
  if (filter === "all") return favorites;
  return favorites.filter((fav) => resolveFavoriteType(fav) === filter);
}

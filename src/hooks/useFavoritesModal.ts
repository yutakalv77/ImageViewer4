import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { FavoriteEntry, FavoriteFilter, FavoriteSortKey, SortOrder } from "../types";
import { useFileSystemContext } from "../context/FileSystemContext";
import { useUIContext } from "../context/UIContext";
import { sortFavorites } from "../utils/sortUtils";
import { filterFavorites, resolveFavoriteType } from "../utils/favoriteUtils";
import { getParentPath } from "../utils/pathUtils";

/**
 * お気に入りモーダルの編集状態・操作（フィルタ、ソート、削除、遷移、保存、クローズ）を管理するカスタムフック
 */
export function useFavoritesModal() {
  const {
    favorites,
    updateAllFavorites,
    loadDirectory,
  } = useFileSystemContext();
  const {
    isFavoritesOpen,
    setIsFavoritesOpen,
    setViewerState,
    setPendingImagePath,
  } = useUIContext();

  const [tempFavorites, setTempFavorites] = useState<FavoriteEntry[]>([]);
  const [filter, setFilter] = useState<FavoriteFilter>("all");
  const [sortKey, setSortKey] = useState<FavoriteSortKey | null>(null);
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");

  const favoritesRef = useRef(favorites);
  favoritesRef.current = favorites;

  useEffect(() => {
    if (isFavoritesOpen) {
      setTempFavorites([...favoritesRef.current]);
      setFilter("all");
      setSortKey(null);
      setSortOrder("asc");
    }
  }, [isFavoritesOpen]);

  const onClose = useCallback(() => {
    setIsFavoritesOpen(false);
  }, [setIsFavoritesOpen]);

  const handleRemove = useCallback((path: string) => {
    setTempFavorites((prev) => prev.filter((f) => f.path !== path));
  }, []);

  const handleNavigate = useCallback(
    async (pathOrEntry: string | FavoriteEntry) => {
      const targetEntry: FavoriteEntry =
        typeof pathOrEntry === "string"
          ? tempFavorites.find((f) => f.path === pathOrEntry) ?? { path: pathOrEntry, addedAt: 0 }
          : pathOrEntry;
      const type = resolveFavoriteType(targetEntry);

      setViewerState({ isOpen: false, currentIndex: -1 });
      onClose();

      if (type === "image") {
        const parentDir = getParentPath(targetEntry.path);
        const loaded = await loadDirectory(parentDir || targetEntry.path);
        if (loaded) {
          setPendingImagePath(targetEntry.path);
        }
        return;
      }

      loadDirectory(targetEntry.path);
    },
    [tempFavorites, setViewerState, loadDirectory, setPendingImagePath, onClose]
  );

  const sortKeyRef = useRef(sortKey);
  sortKeyRef.current = sortKey;

  const handleSort = useCallback((key: FavoriteSortKey) => {
    setSortOrder((prevOrder) => {
      if (sortKeyRef.current === key) {
        return prevOrder === "asc" ? "desc" : "asc";
      }
      return "asc";
    });
    setSortKey(key);
  }, []);

  const sortedFavorites = useMemo(() => {
    if (!sortKey) return tempFavorites;
    return sortFavorites(tempFavorites, sortKey, sortOrder);
  }, [tempFavorites, sortKey, sortOrder]);

  const filteredFavorites = useMemo(() => {
    return filterFavorites(sortedFavorites, filter);
  }, [sortedFavorites, filter]);

  const handleOk = useCallback(() => {
    updateAllFavorites(sortedFavorites);
    onClose();
  }, [updateAllFavorites, sortedFavorites, onClose]);

  return {
    isOpen: isFavoritesOpen,
    favorites: filteredFavorites,
    totalCount: tempFavorites.length,
    filter,
    setFilter,
    sortKey,
    sortOrder,
    onSort: handleSort,
    onClose,
    onRemove: handleRemove,
    onNavigate: handleNavigate,
    onOk: handleOk,
  };
}

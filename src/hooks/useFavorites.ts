import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { readTextFile, writeTextFile, exists, mkdir } from "@tauri-apps/plugin-fs";
import { join } from "@tauri-apps/api/path";
import { FavoriteEntry, FavoriteType } from "../types";
import { inferFavoriteTypeFromPath } from "../utils/favoriteUtils";

export function useFavorites(dataStoragePath: string) {
  const [favorites, setFavorites] = useState<FavoriteEntry[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const loadedStoragePathRef = useRef<string | null>(null);
  const skipNextSaveRef = useRef(false);
  const canAutoSaveRef = useRef(false);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const getFilePath = useCallback(async (targetPath: string) => {
    return await join(targetPath, "favorites.json");
  }, []);

  const saveFavorites = useCallback((newFavorites: FavoriteEntry[], targetPath: string) => {
    const task = saveQueueRef.current.then(async () => {
      if (!targetPath) return;
      try {
        if (!(await exists(targetPath))) {
          await mkdir(targetPath, { recursive: true });
        }
        const filePath = await getFilePath(targetPath);
        await writeTextFile(filePath, JSON.stringify(newFavorites, null, 2));
      } catch (e) {
        console.error("Failed to save favorites:", e);
      }
    });
    saveQueueRef.current = task;
    return task;
  }, [getFilePath]);

  useEffect(() => {
    if (!dataStoragePath) {
      loadedStoragePathRef.current = null;
      setIsLoaded(false);
      return;
    }

    let cancelled = false;
    loadedStoragePathRef.current = null;
    setIsLoaded(false);

    const load = async () => {
      try {
        if (!(await exists(dataStoragePath))) {
          await mkdir(dataStoragePath, { recursive: true });
        }
        if (cancelled) return;
        const filePath = await getFilePath(dataStoragePath);
        if (await exists(filePath)) {
          const content = await readTextFile(filePath);
          if (cancelled) return;
          const data = JSON.parse(content);
          skipNextSaveRef.current = true;
          canAutoSaveRef.current = true;
          setFavorites(Array.isArray(data) ? data : []);
        } else if (!cancelled) {
          skipNextSaveRef.current = true;
          canAutoSaveRef.current = true;
          setFavorites([]);
        }
      } catch (e) {
        console.error("Failed to load favorites:", e);
        if (!cancelled) {
          skipNextSaveRef.current = false;
          canAutoSaveRef.current = false;
        }
      } finally {
        if (!cancelled) {
          loadedStoragePathRef.current = dataStoragePath;
          setIsLoaded(true);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [dataStoragePath, getFilePath]);

  useEffect(() => {
    if (!isLoaded || !canAutoSaveRef.current || loadedStoragePathRef.current !== dataStoragePath) {
      return;
    }
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    saveFavorites(favorites, dataStoragePath);
  }, [favorites, isLoaded, dataStoragePath, saveFavorites]);

  const toggleFavorite = useCallback((path: string, type?: FavoriteType) => {
    canAutoSaveRef.current = true;
    const resolvedType = type ?? inferFavoriteTypeFromPath(path);
    setFavorites(prev => {
      const isFav = prev.some(f => f.path === path);
      if (isFav) {
        return prev.filter(f => f.path !== path);
      } else {
        return [...prev, { path, addedAt: Date.now(), type: resolvedType }];
      }
    });
  }, []);

  const favoritePathSet = useMemo(() => new Set(favorites.map(f => f.path)), [favorites]);

  const isFavorite = useCallback((path: string) => {
    return favoritePathSet.has(path);
  }, [favoritePathSet]);

  const updateAllFavorites = useCallback((newFavorites: FavoriteEntry[]) => {
    canAutoSaveRef.current = true;
    setFavorites(newFavorites);
  }, []);

  const updateFavoritePath = useCallback((oldPath: string, newPath: string) => {
    if (!oldPath || !newPath || oldPath === newPath) return;
    setFavorites(prev => {
      if (!prev.some(f => f.path === oldPath)) return prev;
      canAutoSaveRef.current = true;
      return prev.map(f => (f.path === oldPath ? { ...f, path: newPath } : f));
    });
  }, []);

  return {
    favorites,
    isFavorite,
    toggleFavorite,
    updateAllFavorites,
    updateFavoritePath,
    isLoaded
  };
}

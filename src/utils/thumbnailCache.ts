import { EntryItem } from "../types";

export type ThumbnailCacheListener = (path: string, thumbnailPath: string) => void;

const MAX_MEMORY_CACHE_ENTRIES = 5000;

/**
 * In-memory LRU cache for fast $O(1)$ thumbnail path lookup and cross-component synchronization.
 */
const thumbnailMemoryCache = new Map<string, string>();
const globalCacheListeners = new Set<ThumbnailCacheListener>();
const pathCacheListeners = new Map<string, Set<ThumbnailCacheListener>>();

/**
 * Gets a cached thumbnail path for the given original image path (updating LRU recency).
 */
export function getCachedThumbnailPath(path: string): string | undefined {
  const value = thumbnailMemoryCache.get(path);
  if (value !== undefined) {
    thumbnailMemoryCache.delete(path);
    thumbnailMemoryCache.set(path, value);
  }
  return value;
}

/**
 * Sets a cached thumbnail path (evicting oldest if over capacity) and notifies matching subscribers.
 */
export function setCachedThumbnailPath(path: string, thumbnailPath: string): void {
  if (thumbnailMemoryCache.has(path)) {
    thumbnailMemoryCache.delete(path);
  } else if (thumbnailMemoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
    const oldestKey = thumbnailMemoryCache.keys().next().value;
    if (oldestKey !== undefined) {
      thumbnailMemoryCache.delete(oldestKey);
    }
  }
  thumbnailMemoryCache.set(path, thumbnailPath);

  const pathSubscribers = pathCacheListeners.get(path);
  if (pathSubscribers) {
    for (const listener of pathSubscribers) {
      try {
        listener(path, thumbnailPath);
      } catch (e) {
        console.error("Error in thumbnail cache listener:", e);
      }
    }
  }

  for (const listener of globalCacheListeners) {
    try {
      listener(path, thumbnailPath);
    } catch (e) {
      console.error("Error in thumbnail cache listener:", e);
    }
  }
}

/**
 * Subscribes to thumbnail cache updates for a specific path ($O(1)$ dispatch).
 */
export function subscribeThumbnailPath(path: string, listener: ThumbnailCacheListener): () => void {
  let set = pathCacheListeners.get(path);
  if (!set) {
    set = new Set();
    pathCacheListeners.set(path, set);
  }
  set.add(listener);
  return () => {
    const currentSet = pathCacheListeners.get(path);
    if (currentSet) {
      currentSet.delete(listener);
      if (currentSet.size === 0) {
        pathCacheListeners.delete(path);
      }
    }
  };
}

/**
 * Subscribes to all new thumbnail cache entries. Returns an unsubscribe function.
 */
export function subscribeThumbnailCache(listener: ThumbnailCacheListener): () => void {
  globalCacheListeners.add(listener);
  return () => {
    globalCacheListeners.delete(listener);
  };
}

/**
 * Removes a cached thumbnail path from memory (e.g., when the cached file fails to load).
 */
export function removeCachedThumbnailPath(path: string): void {
  thumbnailMemoryCache.delete(path);
}

/**
 * Clears all cached thumbnail paths in memory.
 */
export function clearThumbnailMemoryCache(): void {
  thumbnailMemoryCache.clear();
}

/**
 * Clears all registered cache listeners (primarily for test cleanup).
 */
export function clearThumbnailCacheListeners(): void {
  globalCacheListeners.clear();
  pathCacheListeners.clear();
}

/**
 * Pure function to extract image paths that are not yet cached on disk or in memory.
 */
export function extractUncachedImagePaths(
  entries: EntryItem[],
  isMemoryCached: (path: string) => boolean = (p) => getCachedThumbnailPath(p) !== undefined
): string[] {
  return entries
    .filter((e) => !e.is_dir && !e.thumbnail_path && !isMemoryCached(e.path))
    .map((e) => e.path);
}

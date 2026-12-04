import { useState, useEffect, useCallback, useRef } from "react";
import { readTextFile, writeTextFile, exists, mkdir } from "@tauri-apps/plugin-fs";
import { join } from "@tauri-apps/api/path";
import { HistoryEntry } from "../types";

export function useHistory(storagePath: string, retentionDays: number) {
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const loadedStoragePathRef = useRef<string | null>(null);
  const skipNextSaveRef = useRef(false);
  const canAutoSaveRef = useRef(false);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const retentionDaysRef = useRef(retentionDays);
  retentionDaysRef.current = retentionDays;

  const getHistoryFilePath = useCallback(async (targetStoragePath: string) => {
    if (!targetStoragePath) return null;
    return await join(targetStoragePath, "history.json");
  }, []);

  const saveHistory = useCallback((newHistory: HistoryEntry[], targetStoragePath: string) => {
    const task = saveQueueRef.current.then(async () => {
      const filePath = await getHistoryFilePath(targetStoragePath);
      if (!filePath || !targetStoragePath) return;

      try {
        if (!(await exists(targetStoragePath))) {
          await mkdir(targetStoragePath, { recursive: true });
        }
        await writeTextFile(filePath, JSON.stringify(newHistory, null, 2));
      } catch (e) {
        console.error("Failed to save history:", e);
      }
    });
    saveQueueRef.current = task;
    return task;
  }, [getHistoryFilePath]);

  const recordHistory = useCallback((path: string) => {
    if (retentionDays === 0) return;

    canAutoSaveRef.current = true;
    const now = Date.now();
    setHistory(prev => {
      const filtered = prev.filter(e => e.path !== path);
      const updated = [{ path, lastVisited: now }, ...filtered];
      return updated.slice(0, 100);
    });
  }, [retentionDays]);

  useEffect(() => {
    if (!storagePath) {
      loadedStoragePathRef.current = null;
      setIsLoaded(false);
      return;
    }

    let cancelled = false;
    loadedStoragePathRef.current = null;
    setIsLoaded(false);

    const load = async () => {
      const filePath = await getHistoryFilePath(storagePath);
      if (!filePath || cancelled) return;

      try {
        if (await exists(filePath)) {
          const content = await readTextFile(filePath);
          if (cancelled) return;
          const parsed = JSON.parse(content);
          const data: HistoryEntry[] = Array.isArray(parsed) ? parsed : [];

          const now = Date.now();
          const days = retentionDaysRef.current;
          const pruned = data.filter(entry => {
            const diffDays = (now - entry.lastVisited) / (1000 * 60 * 60 * 24);
            return diffDays <= days;
          });

          skipNextSaveRef.current = true;
          canAutoSaveRef.current = true;
          setHistory(pruned);
        } else if (!cancelled) {
          skipNextSaveRef.current = true;
          canAutoSaveRef.current = true;
          setHistory([]);
        }
      } catch (e) {
        console.error("Failed to load history:", e);
        if (!cancelled) {
          skipNextSaveRef.current = false;
          canAutoSaveRef.current = false;
        }
      } finally {
        if (!cancelled) {
          loadedStoragePathRef.current = storagePath;
          setIsLoaded(true);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [storagePath, getHistoryFilePath]);

  useEffect(() => {
    if (!isLoaded || !canAutoSaveRef.current || loadedStoragePathRef.current !== storagePath) {
      return;
    }
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }
    saveHistory(history, storagePath);
  }, [history, isLoaded, storagePath, saveHistory]);

  return {
    history,
    recordHistory,
    isLoaded,
  };
}

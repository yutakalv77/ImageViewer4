import { useState, useCallback, useRef, useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { EntryItem, DirectoryResult, NavigationType } from "../types";
import { 
  isVirtualPath, isSearchPath, getSearchQuery, 
  isEverythingSearchPath,
  getParentPath
} from "../utils/pathUtils";
import { useFileSearch } from "./useFileSearch";
import { useNavigationHistory } from "./useNavigationHistory";
import { useScrollManager } from "./useScrollManager";

export function useFileSystem() {
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState<EntryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const history = useNavigationHistory();
  const { 
    scrollTarget, 
    saveScrollPosition, 
    getSavedScrollPosition, 
    prepareScrollForNavigation 
  } = useScrollManager();
  const lastPhysicalPathRef = useRef("");
  const searchRootMapRef = useRef<Map<string, string>>(new Map());
  const currentPathRef = useRef("");
  currentPathRef.current = currentPath;
  const pendingNavPathRef = useRef<string | null>(null);
  const lastLoadIdRef = useRef(0);
  const lastEverythingParamsRef = useRef({ maxResults: 50, cliPath: "" });

  /**
   * Internal helper to update state only if the load ID matches the latest one.
   */
  const updateStateIfLatest = useCallback((loadId: number, updates: { entries?: EntryItem[], path?: string, error?: string | null }): boolean => {
    if (loadId !== lastLoadIdRef.current) return false;
    
    if (updates.entries !== undefined) setEntries(updates.entries);
    if (updates.path !== undefined) {
      setCurrentPath(updates.path);
      if (!isVirtualPath(updates.path)) {
        lastPhysicalPathRef.current = updates.path;
      }
    }
    if (updates.error !== undefined) setError(updates.error);
    setLoading(false);
    return true;
  }, []);

  const {
    pushToHistory,
    popBack,
    popForward,
    canGoBack,
    canGoForward,
  } = history;

  const loadDirectory = useCallback(async (path: string, skipHistory = false, maxResults = 50, cliPath = "", navType: NavigationType = "open"): Promise<boolean> => {
    if (!path) return false;

    const loadId = ++lastLoadIdRef.current;
    const prevPath = currentPathRef.current;

    const commitNavigation = (resolvedPath: string, entriesResult: EntryItem[]) => {
      if (!updateStateIfLatest(loadId, { entries: entriesResult, path: resolvedPath, error: null })) {
        return false;
      }
      if (!skipHistory && prevPath && prevPath !== resolvedPath) {
        pushToHistory(prevPath);
      }
      prepareScrollForNavigation(resolvedPath, prevPath, navType);
      return true;
    };

    setLoading(true);
    try {
      // 1. Everything Search
      if (isEverythingSearchPath(path)) {
        lastEverythingParamsRef.current = { maxResults, cliPath };
        const query = getSearchQuery(path);
        const results: EntryItem[] = await invoke("search_everything", { query, maxResults, cliPath });
        return commitNavigation(path, results);
      }

      // 2. Local Search
      if (isSearchPath(path)) {
        const query = getSearchQuery(path);
        const isHistoryNav = navType === "back" || navType === "forward";
        const root = isHistoryNav
          ? (searchRootMapRef.current.get(path) || lastPhysicalPathRef.current)
          : (lastPhysicalPathRef.current || (!isVirtualPath(prevPath) ? prevPath : ""));
        if (!root) {
          return commitNavigation(path, []);
        }
        searchRootMapRef.current.set(path, root);
        const results: EntryItem[] = await invoke("search_folders", { rootPath: root, query });
        return commitNavigation(path, results);
      }

      // 3. Virtual Paths (handled by context for data, but path state is here)
      if (isVirtualPath(path)) {
        return commitNavigation(path, []);
      }

      // 4. Physical path
      const result: DirectoryResult = await invoke("get_directory_entries", { path });
      return commitNavigation(result.path, result.entries);
    } catch (e: any) {
      updateStateIfLatest(loadId, { error: e instanceof Error ? e.message : String(e) });
      return false;
    }
  }, [pushToHistory, prepareScrollForNavigation, updateStateIfLatest]);

  const fileSearch = useFileSearch({
    loadDirectory,
    onSetLastPhysicalPath: (p) => {
      lastPhysicalPathRef.current = p;
    },
  });

  const goBack = useCallback(async () => {
    const activePath = pendingNavPathRef.current ?? currentPathRef.current;
    const previous = popBack(activePath);
    if (previous) {
      pendingNavPathRef.current = previous;
      const expectedLoadId = lastLoadIdRef.current + 1;
      const { maxResults, cliPath } = lastEverythingParamsRef.current;
      const ok = await loadDirectory(previous, true, maxResults, cliPath, "back");
      if (lastLoadIdRef.current === expectedLoadId) {
        pendingNavPathRef.current = null;
        if (!ok) {
          popForward(previous);
        }
      }
    }
  }, [popBack, popForward, loadDirectory]);

  const goForward = useCallback(async () => {
    const activePath = pendingNavPathRef.current ?? currentPathRef.current;
    const next = popForward(activePath);
    if (next) {
      pendingNavPathRef.current = next;
      const expectedLoadId = lastLoadIdRef.current + 1;
      const { maxResults, cliPath } = lastEverythingParamsRef.current;
      const ok = await loadDirectory(next, true, maxResults, cliPath, "forward");
      if (lastLoadIdRef.current === expectedLoadId) {
        pendingNavPathRef.current = null;
        if (!ok) {
          popBack(next);
        }
      }
    }
  }, [popForward, popBack, loadDirectory]);

  const goUp = useCallback(() => {
    const parent = getParentPath(currentPathRef.current);
    if (parent) {
      loadDirectory(parent, false, 50, "", "up");
    }
  }, [loadDirectory]);

  return useMemo(() => ({
    currentPath,
    entries,
    setEntries,
    loading,
    error,
    canGoBack,
    canGoForward,
    loadDirectory,
    searchFolders: fileSearch.searchFolders,
    everythingSearch: fileSearch.everythingSearch,
    goUp,
    goBack,
    goForward,
    setError,
    scrollTarget,
    saveScrollPosition,
    getSavedScrollPosition,
    searchScope: fileSearch.searchScope,
    setSearchScope: fileSearch.setSearchScope,
    toggleSearchScope: fileSearch.toggleSearchScope,
    executeSearch: fileSearch.executeSearch,
  }), [
    currentPath,
    entries,
    loading,
    error,
    canGoBack,
    canGoForward,
    loadDirectory,
    fileSearch.searchFolders,
    fileSearch.everythingSearch,
    goUp,
    goBack,
    goForward,
    scrollTarget,
    saveScrollPosition,
    getSavedScrollPosition,
    fileSearch.searchScope,
    fileSearch.setSearchScope,
    fileSearch.toggleSearchScope,
    fileSearch.executeSearch,
  ]);
}

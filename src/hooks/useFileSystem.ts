import { useState, useCallback, useRef } from "react";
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
  const lastLoadIdRef = useRef(0);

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

  const loadDirectory = useCallback(async (path: string, skipHistory = false, maxResults = 50, cliPath = "", navType: NavigationType = "open") => {
    if (!path) return;

    const loadId = ++lastLoadIdRef.current;
    const prevPath = currentPath;

    const commitNavigation = (resolvedPath: string, entriesResult: EntryItem[]) => {
      if (!updateStateIfLatest(loadId, { entries: entriesResult, path: resolvedPath, error: null })) {
        return;
      }
      if (!skipHistory && prevPath && prevPath !== resolvedPath) {
        history.pushToHistory(prevPath);
      }
      prepareScrollForNavigation(resolvedPath, prevPath, navType);
    };

    setLoading(true);
    try {
      // 1. Everything Search
      if (isEverythingSearchPath(path)) {
        const query = getSearchQuery(path);
        const results: EntryItem[] = await invoke("search_everything", { query, maxResults, cliPath });
        commitNavigation(path, results);
        return;
      }

      // 2. Local Search
      if (isSearchPath(path)) {
        const query = getSearchQuery(path);
        const root = lastPhysicalPathRef.current;
        if (!root) {
          commitNavigation(path, []);
          return;
        }
        const results: EntryItem[] = await invoke("search_folders", { rootPath: root, query });
        commitNavigation(path, results);
        return;
      }

      // 3. Virtual Paths (handled by context for data, but path state is here)
      if (isVirtualPath(path)) {
        commitNavigation(path, []);
        return;
      }

      // 4. Physical path
      const result: DirectoryResult = await invoke("get_directory_entries", { path });
      commitNavigation(result.path, result.entries);
    } catch (e: any) {
      updateStateIfLatest(loadId, { error: e instanceof Error ? e.message : String(e) });
    }
  }, [currentPath, history, prepareScrollForNavigation, updateStateIfLatest]);

  const fileSearch = useFileSearch({
    loadDirectory,
    onSetLastPhysicalPath: (p) => {
      lastPhysicalPathRef.current = p;
    },
  });

  const goBack = useCallback(() => {
    const previous = history.popBack(currentPath);
    if (previous) {
      loadDirectory(previous, true, 50, "", "back");
    }
  }, [currentPath, history, loadDirectory]);

  const goForward = useCallback(() => {
    const next = history.popForward(currentPath);
    if (next) {
      loadDirectory(next, true, 50, "", "forward");
    }
  }, [currentPath, history, loadDirectory]);

  const goUp = useCallback(() => {
    const parent = getParentPath(currentPath);
    if (parent) {
      loadDirectory(parent, false, 50, "", "up");
    }
  }, [currentPath, loadDirectory]);

  return {
    currentPath,
    entries,
    setEntries,
    loading,
    error,
    canGoBack: history.canGoBack,
    canGoForward: history.canGoForward,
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
  };
}

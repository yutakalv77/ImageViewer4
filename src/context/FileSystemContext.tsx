import React, { createContext, useContext, useMemo, useCallback, useState } from "react";
import { useFileSystem } from "../hooks/useFileSystem";
import { useHistory } from "../hooks/useHistory";
import { useFavorites } from "../hooks/useFavorites";
import { useFileOperations } from "../hooks/useFileOperations";
import { open } from "@tauri-apps/plugin-dialog";
import { useTranslation } from "react-i18next";
import { useSettingsContext } from "./SettingsContext";
import { EntryItem, FavoriteFilter } from "../types";
import { VIRTUAL_PATH_FAVORITES, convertFavoriteToEntry } from "../utils/pathUtils";
import { filterFavorites } from "../utils/favoriteUtils";
import { sortEntries } from "../utils/sortUtils";

type FileSystemContextType = ReturnType<typeof useFileSystem> & {
  history: ReturnType<typeof useHistory>["history"];
  recordHistory: ReturnType<typeof useHistory>["recordHistory"];
  isHistoryLoaded: boolean;
  favorites: ReturnType<typeof useFavorites>["favorites"];
  favoriteFilter: FavoriteFilter;
  setFavoriteFilter: React.Dispatch<React.SetStateAction<FavoriteFilter>>;
  isFavorite: ReturnType<typeof useFavorites>["isFavorite"];
  toggleFavorite: ReturnType<typeof useFavorites>["toggleFavorite"];
  updateAllFavorites: ReturnType<typeof useFavorites>["updateAllFavorites"];
  displayEntries: EntryItem[];
  images: EntryItem[];
  renameEntry: (oldPath: string, newName: string, currentPath: string) => Promise<string>;
  trashEntry: (path: string, currentPath: string, options?: { confirmDelete?: boolean }) => Promise<boolean>;

  openFolderDialog: () => Promise<void>;
};

const FileSystemContext = createContext<FileSystemContextType | undefined>(undefined);

export const FileSystemProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { dataStoragePath, historyRetentionDays, sortBy, sortOrder } = useSettingsContext();
  const fs = useFileSystem();
  const { history, recordHistory, isLoaded: isHistoryLoaded } = useHistory(dataStoragePath, historyRetentionDays);
  const { favorites, isFavorite, toggleFavorite, updateAllFavorites, updateFavoritePath } = useFavorites(dataStoragePath);
  const [favoriteFilter, setFavoriteFilter] = useState<FavoriteFilter>("all");
  const { renameEntry, trashEntry } = useFileOperations(fs.loadDirectory);

  const handleRenameEntry = useCallback(async (oldPath: string, newName: string, currentPath: string) => {
    const newPath = await renameEntry(oldPath, newName, currentPath);
    if (newPath) {
      updateFavoritePath(oldPath, newPath);
    }
    return newPath;
  }, [renameEntry, updateFavoritePath]);

  const handleTrashEntry = useCallback(async (path: string, currentPath: string, options?: { confirmDelete?: boolean }) => {
    const success = await trashEntry(path, currentPath, options);
    if (success && isFavorite(path)) {
      toggleFavorite(path);
    }
    return success;
  }, [trashEntry, isFavorite, toggleFavorite]);


  const { t } = useTranslation();
  const openFolderDialog = useCallback(async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: t('file_menu.open_folder')
      });
      if (selected && typeof selected === 'string') {
        fs.loadDirectory(selected);
      }
    } catch (e: any) {
      console.error(e);
    }
  }, [fs.loadDirectory, t]);

  const isFavoritesView = fs.currentPath === VIRTUAL_PATH_FAVORITES;

  const sortedPhysicalEntries = useMemo(
    () => sortEntries(fs.entries, sortBy, sortOrder),
    [fs.entries, sortBy, sortOrder]
  );

  const sortedFavoriteEntries = useMemo(
    () =>
      isFavoritesView
        ? sortEntries(
            filterFavorites(favorites, favoriteFilter).map(convertFavoriteToEntry),
            sortBy,
            sortOrder
          )
        : [],
    [isFavoritesView, favorites, favoriteFilter, sortBy, sortOrder]
  );

  const displayEntries = isFavoritesView ? sortedFavoriteEntries : sortedPhysicalEntries;

  const images = useMemo(() => displayEntries.filter(e => !e.is_dir && !e.is_archive), [displayEntries]);


  const value = useMemo(() => ({
    ...fs,
    history,
    recordHistory,
    isHistoryLoaded,
    favorites,
    favoriteFilter,
    setFavoriteFilter,
    isFavorite,
    toggleFavorite,
    updateAllFavorites,
    displayEntries,
    images,
    renameEntry: handleRenameEntry,
    trashEntry: handleTrashEntry,
    openFolderDialog
  }), [
    fs,
    history,
    recordHistory,
    isHistoryLoaded,
    favorites,
    favoriteFilter,
    setFavoriteFilter,
    isFavorite,
    toggleFavorite,
    updateAllFavorites,
    displayEntries,
    images,
    handleRenameEntry,
    handleTrashEntry,
    openFolderDialog
  ]);

  return (
    <FileSystemContext.Provider value={value}>
      {children}
    </FileSystemContext.Provider>
  );
};

export const useFileSystemContext = () => {
  const context = useContext(FileSystemContext);
  if (context === undefined) {
    throw new Error("useFileSystemContext must be used within a FileSystemProvider");
  }
  return context;
};

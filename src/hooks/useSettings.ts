import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { appDataDir } from "@tauri-apps/api/path";
import { open } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile, exists, mkdir } from "@tauri-apps/plugin-fs";
import { join } from "@tauri-apps/api/path";
import i18n from "../i18n";
import { BackgroundSettings, StartupFolderType, ThemeMode, SortBy, SortOrder, PageNumberPosition } from "../types";
import { DEFAULT_PAGE_NUMBER_POSITION, isPageNumberPosition } from "../utils/viewerUtils";

import {
  THUMBNAIL_SIZE_DEFAULT,
  THUMBNAIL_SIZE_MIN,
  THUMBNAIL_SIZE_MAX,
  THUMBNAIL_SIZE_STEP,
  DEFAULT_HIGH_PERFORMANCE_MODE,
  DEFAULT_CONFIRM_DELETE,
} from "../constants";

export {
  THUMBNAIL_SIZE_DEFAULT,
  THUMBNAIL_SIZE_MIN,
  THUMBNAIL_SIZE_MAX,
  THUMBNAIL_SIZE_STEP,
  DEFAULT_HIGH_PERFORMANCE_MODE,
  DEFAULT_CONFIRM_DELETE,
};

export function useSettings() {
  const [dataStoragePath, setDataStoragePath] = useState<string>("");
  const [historyRetentionDays, setHistoryRetentionDays] = useState<number>(30);
  const [startupFolderType, setStartupFolderType] = useState<StartupFolderType>("none");
  const [slideInterval, setSlideInterval] = useState<number>(3);
  const [slideLoop, setSlideLoop] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<"single" | "spread">("single");
  const [readingDirection, setReadingDirection] = useState<"rtl" | "ltr">("rtl");
  const [firstPageIsCover, setFirstPageIsCover] = useState<boolean>(true);
  const [thumbnailSize, setThumbnailSize] = useState<number>(THUMBNAIL_SIZE_DEFAULT);
  const [autoCalculateColors, setAutoCalculateColors] = useState<boolean>(true);
  const [language, setLanguage] = useState<string>("ja");
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const [sortBy, setSortBy] = useState<SortBy>("name");
  const [sortOrder, setSortOrder] = useState<SortOrder>("asc");
  const [background, setBackground] = useState<BackgroundSettings>({
    path: null,
    opacity: 0.3,
    blur: 5,
    style: "cover",
  });
  const [everythingEnabled, setEverythingEnabled] = useState<boolean>(false);
  const [everythingMaxResults, setEverythingMaxResults] = useState<number>(50);
  const [everythingCliPath, setEverythingCliPath] = useState<string>("");
  const [isMenuBarPinned, setIsMenuBarPinned] = useState<boolean>(true);
  const [pageNumberPosition, setPageNumberPosition] = useState<PageNumberPosition>(DEFAULT_PAGE_NUMBER_POSITION);
  const [highPerformanceMode, setHighPerformanceMode] = useState<boolean>(DEFAULT_HIGH_PERFORMANCE_MODE);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(DEFAULT_CONFIRM_DELETE);


  const [isLoaded, setIsLoaded] = useState(false);
  const isLoadedRef = useRef(false);
  isLoadedRef.current = isLoaded;
  const skipNextThumbSaveRef = useRef(true);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const latestSettingsRef = useRef({
    dataStoragePath,
    historyRetentionDays,
    startupFolderType,
    slideInterval,
    slideLoop,
    viewMode,
    readingDirection,
    firstPageIsCover,
    thumbnailSize,
    autoCalculateColors,
    language,
    theme,
    sortBy,
    sortOrder,
    background,
    everythingEnabled,
    everythingMaxResults,
    everythingCliPath,
    isMenuBarPinned,
    pageNumberPosition,
    highPerformanceMode,
    confirmDelete,
  });
  latestSettingsRef.current = {
    dataStoragePath,
    historyRetentionDays,
    startupFolderType,
    slideInterval,
    slideLoop,
    viewMode,
    readingDirection,
    firstPageIsCover,
    thumbnailSize,
    autoCalculateColors,
    language,
    theme,
    sortBy,
    sortOrder,
    background,
    everythingEnabled,
    everythingMaxResults,
    everythingCliPath,
    isMenuBarPinned,
    pageNumberPosition,
    highPerformanceMode,
    confirmDelete,
  };

  useEffect(() => {
    i18n.changeLanguage(language);
  }, [language]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      const handleChange = (e: MediaQueryListEvent | MediaQueryList) => {
        root.setAttribute("data-theme", e.matches ? "dark" : "light");
      };
      handleChange(mediaQuery);
      mediaQuery.addEventListener("change", handleChange);
      return () => mediaQuery.removeEventListener("change", handleChange);
    } else {
      root.setAttribute("data-theme", theme);
    }
  }, [theme]);

  useEffect(() => {
    let cancelled = false;
    const loadSettings = async () => {
      try {
        const appDir = await appDataDir();
        const configPath = await join(appDir, "config.json");
        if (cancelled) return;

        if (!(await exists(configPath))) {
          if (!cancelled) {
            setDataStoragePath(appDir);
            setIsLoaded(true);
          }
          return;
        }

        const content = await readTextFile(configPath);
        if (cancelled) return;
        const config = JSON.parse(content);
        
        if (config.dataStoragePath) {
          setDataStoragePath(config.dataStoragePath);
        } else {
          setDataStoragePath(appDir);
        }
        if (config.historyRetentionDays !== undefined) setHistoryRetentionDays(config.historyRetentionDays);
        if (config.startupFolderType) setStartupFolderType(config.startupFolderType);
        if (config.slideInterval) setSlideInterval(config.slideInterval);
        if (config.slideLoop !== undefined) setSlideLoop(config.slideLoop);
        if (config.viewMode) setViewMode(config.viewMode);
        if (config.readingDirection) setReadingDirection(config.readingDirection);
        if (config.firstPageIsCover !== undefined) setFirstPageIsCover(config.firstPageIsCover);
        if (config.thumbnailSize !== undefined) {
          skipNextThumbSaveRef.current = true;
          setThumbnailSize(config.thumbnailSize);
        }
        if (config.autoCalculateColors !== undefined) setAutoCalculateColors(config.autoCalculateColors);
        if (config.language) setLanguage(config.language);
        if (config.theme) setTheme(config.theme);
        if (config.background && typeof config.background === 'object') {
          setBackground({
            path: config.background.path ?? null,
            opacity: typeof config.background.opacity === 'number' ? config.background.opacity : 0.3,
            blur: typeof config.background.blur === 'number' ? config.background.blur : 5,
            style: config.background.style || "cover"
          });
        }
        if (config.everythingEnabled !== undefined) setEverythingEnabled(config.everythingEnabled);
        if (config.everythingMaxResults !== undefined) setEverythingMaxResults(config.everythingMaxResults);
        if (config.everythingCliPath !== undefined) setEverythingCliPath(config.everythingCliPath);
        if (config.sortBy) setSortBy(config.sortBy);
        if (config.sortOrder) setSortOrder(config.sortOrder);
        if (config.isMenuBarPinned !== undefined) setIsMenuBarPinned(config.isMenuBarPinned);
        if (isPageNumberPosition(config.pageNumberPosition)) setPageNumberPosition(config.pageNumberPosition);
        if (config.highPerformanceMode !== undefined) setHighPerformanceMode(Boolean(config.highPerformanceMode));
        if (config.confirmDelete !== undefined) setConfirmDelete(Boolean(config.confirmDelete));

        if (!cancelled) setIsLoaded(true);
      } catch (e) {
        console.error("Failed to load settings:", e);
        if (!cancelled) setIsLoaded(true);
      }
    };
    loadSettings();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveSettings = useCallback((updates: Record<string, unknown>) => {
    const task = saveQueueRef.current.then(async () => {
      try {
        const appDir = await appDataDir();
        if (!(await exists(appDir))) {
          await mkdir(appDir, { recursive: true });
        }
        const configPath = await join(appDir, "config.json");

        let currentConfig: Record<string, unknown> = {};
        if (await exists(configPath)) {
          try {
            const content = await readTextFile(configPath);
            const parsed = JSON.parse(content);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              currentConfig = parsed;
            }
          } catch (parseErr) {
            console.error("Failed to parse existing config.json, overwriting with current settings:", parseErr);
          }
        }

        const newConfig = isLoadedRef.current
          ? {
              ...currentConfig,
              ...latestSettingsRef.current,
              ...updates,
            }
          : {
              ...currentConfig,
              ...updates,
            };

        await writeTextFile(configPath, JSON.stringify(newConfig, null, 2));
      } catch (e) {
        console.error("Failed to save settings:", e);
      }
    });
    saveQueueRef.current = task;
    return task;
  }, []);

  // Thumbnail size sync with debounce (only after initial load and user changes)
  useEffect(() => {
    if (!isLoaded) return;
    if (skipNextThumbSaveRef.current) {
      skipNextThumbSaveRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      saveSettings({ thumbnailSize });
    }, 500);
    return () => clearTimeout(timer);
  }, [thumbnailSize, isLoaded, saveSettings]);

  const updateEverythingCliPath = useCallback(async (path: string) => {
    setEverythingCliPath(path);
    await saveSettings({ everythingCliPath: path });
  }, [saveSettings]);

  const changeStoragePath = useCallback(async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "データ保存先フォルダを選択"
      });
      if (selected && typeof selected === 'string') {
        setDataStoragePath(selected);
        await saveSettings({ dataStoragePath: selected });
      }
    } catch (e) {
      console.error(e);
    }
  }, [saveSettings]);

  const updateHistoryRetention = useCallback(async (days: number) => {
    setHistoryRetentionDays(days);
    await saveSettings({ historyRetentionDays: days });
  }, [saveSettings]);

  const updateStartupFolderType = useCallback(async (type: StartupFolderType) => {
    setStartupFolderType(type);
    await saveSettings({ startupFolderType: type });
  }, [saveSettings]);

  const updateSlideInterval = useCallback(async (seconds: number) => {
    setSlideInterval(seconds);
    await saveSettings({ slideInterval: seconds });
  }, [saveSettings]);

  const toggleSlideLoop = useCallback(async () => {
    const newVal = !latestSettingsRef.current.slideLoop;
    setSlideLoop(newVal);
    await saveSettings({ slideLoop: newVal });
  }, [saveSettings]);

  const updateViewMode = useCallback(async (mode: "single" | "spread") => {
    setViewMode(mode);
    await saveSettings({ viewMode: mode });
  }, [saveSettings]);

  const updateReadingDirection = useCallback(async (direction: "rtl" | "ltr") => {
    setReadingDirection(direction);
    await saveSettings({ readingDirection: direction });
  }, [saveSettings]);

  const toggleFirstPageIsCover = useCallback(async () => {
    const newVal = !latestSettingsRef.current.firstPageIsCover;
    setFirstPageIsCover(newVal);
    await saveSettings({ firstPageIsCover: newVal });
  }, [saveSettings]);

  const updateThumbnailSize = useCallback((delta: number) => {
    skipNextThumbSaveRef.current = false;
    setThumbnailSize(prev => Math.max(THUMBNAIL_SIZE_MIN, Math.min(THUMBNAIL_SIZE_MAX, prev + delta)));
  }, []);

  const resetThumbnailSize = useCallback(() => {
    skipNextThumbSaveRef.current = false;
    setThumbnailSize(THUMBNAIL_SIZE_DEFAULT);
  }, []);

  const updateAutoCalculateColors = useCallback(async (val: boolean) => {
    setAutoCalculateColors(val);
    await saveSettings({ autoCalculateColors: val });
  }, [saveSettings]);

  const updateLanguage = useCallback(async (lang: string) => {
    setLanguage(lang);
    await saveSettings({ language: lang });
  }, [saveSettings]);

  const updateTheme = useCallback(async (newTheme: ThemeMode) => {
    setTheme(newTheme);
    await saveSettings({ theme: newTheme });
  }, [saveSettings]);

  const updateBackground = useCallback(async (updates: Partial<BackgroundSettings>) => {
    const newBg = { ...latestSettingsRef.current.background, ...updates };
    setBackground(newBg);
    await saveSettings({ background: newBg });
  }, [saveSettings]);

  const updateSortBy = useCallback(async (by: SortBy) => {
    setSortBy(by);
    await saveSettings({ sortBy: by });
  }, [saveSettings]);

  const updateSortOrder = useCallback(async (order: SortOrder) => {
    setSortOrder(order);
    await saveSettings({ sortOrder: order });
  }, [saveSettings]);

  const updateEverythingEnabled = useCallback(async (enabled: boolean) => {
    setEverythingEnabled(enabled);
    await saveSettings({ everythingEnabled: enabled });
  }, [saveSettings]);

  const updateEverythingMaxResults = useCallback(async (count: number) => {
    const val = Math.max(1, Math.min(1000, count));
    setEverythingMaxResults(val);
    await saveSettings({ everythingMaxResults: val });
  }, [saveSettings]);

  const pickBackgroundImage = useCallback(async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "webp"] }]
      });
      if (selected && typeof selected === 'string') {
        updateBackground({ path: selected });
      }
    } catch (e) {
      console.error(e);
    }
  }, [updateBackground]);

  const toggleMenuBarPinned = useCallback(() => {
    const next = !latestSettingsRef.current.isMenuBarPinned;
    setIsMenuBarPinned(next);
    saveSettings({ isMenuBarPinned: next });
  }, [saveSettings]);

  const updateMenuBarPinned = useCallback((pinned: boolean) => {
    setIsMenuBarPinned(pinned);
    saveSettings({ isMenuBarPinned: pinned });
  }, [saveSettings]);

  const updatePageNumberPosition = useCallback(async (pos: PageNumberPosition) => {
    setPageNumberPosition(pos);
    await saveSettings({ pageNumberPosition: pos });
  }, [saveSettings]);

  const updateHighPerformanceMode = useCallback(async (enabled: boolean) => {
    setHighPerformanceMode(enabled);
    await saveSettings({ highPerformanceMode: enabled });
  }, [saveSettings]);

  const updateConfirmDelete = useCallback(async (enabled: boolean) => {
    setConfirmDelete(enabled);
    await saveSettings({ confirmDelete: enabled });
  }, [saveSettings]);

  return useMemo(() => ({
    isLoaded,
    dataStoragePath,
    changeStoragePath,
    historyRetentionDays,
    updateHistoryRetention,
    startupFolderType,
    updateStartupFolderType,
    slideInterval,
    updateSlideInterval,
    slideLoop,
    toggleSlideLoop,
    viewMode,
    updateViewMode,
    readingDirection,
    updateReadingDirection,
    firstPageIsCover,
    toggleFirstPageIsCover,
    thumbnailSize,
    updateThumbnailSize,
    resetThumbnailSize,
    thumbnailSizeDefault: THUMBNAIL_SIZE_DEFAULT,
    autoCalculateColors,
    updateAutoCalculateColors,
    language,
    updateLanguage,
    theme,
    updateTheme,
    sortBy,
    updateSortBy,
    sortOrder,
    updateSortOrder,
    background,
    updateBackground,
    everythingEnabled,
    updateEverythingEnabled,
    everythingMaxResults,
    updateEverythingMaxResults,
    everythingCliPath,
    updateEverythingCliPath,
    isMenuBarPinned,
    toggleMenuBarPinned,
    updateMenuBarPinned,
    pageNumberPosition,
    updatePageNumberPosition,
    highPerformanceMode,
    updateHighPerformanceMode,
    confirmDelete,
    updateConfirmDelete,
    pickBackgroundImage
  }), [
    isLoaded,
    dataStoragePath,
    changeStoragePath,
    historyRetentionDays,
    updateHistoryRetention,
    startupFolderType,
    updateStartupFolderType,
    slideInterval,
    updateSlideInterval,
    slideLoop,
    toggleSlideLoop,
    viewMode,
    updateViewMode,
    readingDirection,
    updateReadingDirection,
    firstPageIsCover,
    toggleFirstPageIsCover,
    thumbnailSize,
    updateThumbnailSize,
    resetThumbnailSize,
    autoCalculateColors,
    updateAutoCalculateColors,
    language,
    updateLanguage,
    theme,
    updateTheme,
    sortBy,
    updateSortBy,
    sortOrder,
    updateSortOrder,
    background,
    updateBackground,
    everythingEnabled,
    updateEverythingEnabled,
    everythingMaxResults,
    updateEverythingMaxResults,
    everythingCliPath,
    updateEverythingCliPath,
    isMenuBarPinned,
    toggleMenuBarPinned,
    updateMenuBarPinned,
    pageNumberPosition,
    updatePageNumberPosition,
    highPerformanceMode,
    updateHighPerformanceMode,
    confirmDelete,
    updateConfirmDelete,
    pickBackgroundImage
  ]);
}

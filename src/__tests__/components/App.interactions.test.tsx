import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { invoke } from "@tauri-apps/api/core";
import App from "../../App";

const mockLoadDirectory = vi.fn();
const mockExecuteSearch = vi.fn();
const mockGoBack = vi.fn();
const mockGoForward = vi.fn();
const mockGoUp = vi.fn();
const mockOpenFolderDialog = vi.fn();
const mockSetViewerState = vi.fn();
const mockSetPersistentError = vi.fn();
const mockSetPendingImagePath = vi.fn();

let mockPersistentError: string | null = null;
let mockPendingImagePath: string | null = null;
let mockImages: any[] = [];
let mockDisplayEntries: any[] = [];
let mockHistory: any[] = [];

vi.mock("../../hooks/useWindow", () => ({
  useWindow: () => ({
    os: "windows",
    isMaximized: false,
    isFullscreen: false,
    handleDrag: vi.fn(),
    toggleMaximize: vi.fn(),
    toggleFullscreen: vi.fn(),
    setFullscreen: vi.fn(),
    startResizing: vi.fn(),
    minimize: vi.fn(),
    close: vi.fn(),
  }),
}));

vi.mock("react-i18next", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-i18next")>();
  return {
    ...actual,
    useTranslation: () => ({
      t: (key: string) => key,
    }),
  };
});

vi.mock("../../context/SettingsContext", () => ({
  useSettingsContext: () => ({
    isLoaded: true,
    startupFolderType: "last",
    everythingEnabled: false,
    everythingMaxResults: 100,
    everythingCliPath: "",
    background: null,
    slideInterval: 3,
    slideLoop: true,
    viewMode: "single",
    readingDirection: "ltr",
    firstPageIsCover: false,
    thumbnailSize: 150,
    thumbnailSizeDefault: 150,
    sortBy: "name",
    sortOrder: "asc",
    isMenuBarPinned: true,
    pageNumberPosition: "bottom-center",
    highPerformanceMode: false,
    confirmDelete: true,
    updateThumbnailSize: vi.fn(),
    updateBackground: vi.fn(),
    updateViewMode: vi.fn(),
    resetThumbnailSize: vi.fn(),
    updateSlideInterval: vi.fn(),
    toggleSlideLoop: vi.fn(),
    updateReadingDirection: vi.fn(),
    toggleFirstPageIsCover: vi.fn(),
    updateSortBy: vi.fn(),
    updateSortOrder: vi.fn(),
  }),
}));

vi.mock("../../context/FileSystemContext", () => ({
  useFileSystemContext: () => ({
    currentPath: "C:\\test\\folder",
    images: mockImages,
    loading: false,
    error: null,
    loadDirectory: mockLoadDirectory,
    everythingSearch: vi.fn(),
    searchFolders: vi.fn(),
    history: mockHistory,
    recordHistory: vi.fn(),
    isHistoryLoaded: true,
    displayEntries: mockDisplayEntries,
    isFavorite: vi.fn(() => false),
    toggleFavorite: vi.fn(),
    favoriteFilter: "all",
    setFavoriteFilter: vi.fn(),
    canGoBack: true,
    canGoForward: true,
    goBack: mockGoBack,
    goForward: mockGoForward,
    goUp: mockGoUp,
    openFolderDialog: mockOpenFolderDialog,
    scrollTarget: undefined,
    saveScrollPosition: vi.fn(),
    renameEntry: vi.fn(),
    trashEntry: vi.fn(),
    searchScope: "folder",
    toggleSearchScope: vi.fn(),
    executeSearch: mockExecuteSearch,
  }),
}));

vi.mock("../../context/UIContext", () => {
  const getUI = () => ({
    viewerState: { isOpen: false, currentIndex: -1 },
    setViewerState: mockSetViewerState,
    persistentError: mockPersistentError,
    setPersistentError: mockSetPersistentError,
    selectedInfoPath: null,
    setSelectedInfoPath: vi.fn(),
    pendingImagePath: mockPendingImagePath,
    setPendingImagePath: mockSetPendingImagePath,
    isSettingsOpen: false,
    setIsSettingsOpen: vi.fn(),
    isFavoritesOpen: false,
    setIsFavoritesOpen: vi.fn(),
    isIntervalDialogOpen: false,
    setIsIntervalDialogOpen: vi.fn(),
    imageTransform: { rotation: 0, flipH: false, flipV: false },
    isTransformed: false,
    rotateClockwise: vi.fn(),
    rotateCounterClockwise: vi.fn(),
    toggleFlipH: vi.fn(),
    toggleFlipV: vi.fn(),
    resetTransform: vi.fn(),
    zoomActualSize: vi.fn(),
    zoomFit: vi.fn(),
    zoomControls: null,
  });
  return {
    useUIContext: getUI,
    useOptionalUIContext: getUI,
  };
});

describe("App interactions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (invoke as any).mockResolvedValue(1);
    mockPersistentError = null;
    mockPendingImagePath = null;
    mockImages = [];
    mockDisplayEntries = [];
    mockHistory = [];
  });

  it("起動時に前回の履歴フォルダが存在すれば自動的に読み込むこと", async () => {
    mockHistory = [{ path: "C:\\last\\folder", lastVisited: 1000 }];
    render(<App />);

    await waitFor(() => {
      expect(mockLoadDirectory).toHaveBeenCalledWith("C:\\last\\folder");
    });
  });

  it("エラーバナー表示時にコピーおよび閉じるボタンが動作すること", () => {
    mockPersistentError = "Something went wrong";
    render(<App />);

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    fireEvent.click(screen.getByText("common.error_copy_info"));
    expect(writeText).toHaveBeenCalledWith("Something went wrong");

    fireEvent.click(screen.getByText("×"));
    expect(mockSetPersistentError).toHaveBeenCalledWith(null);
  });

  it("pendingImagePath が設定されたとき該当画像をビューワーで開きクリアすること", async () => {
    mockImages = [
      { name: "a.jpg", path: "C:\\photos\\a.jpg", is_dir: false, thumbnail_path: null },
      { name: "b.jpg", path: "C:\\photos\\b.jpg", is_dir: false, thumbnail_path: null },
    ];
    mockPendingImagePath = "C:\\photos\\b.jpg";

    render(<App />);

    await waitFor(() => {
      expect(mockSetViewerState).toHaveBeenCalledWith({ isOpen: true, currentIndex: 1 });
      expect(mockSetPendingImagePath).toHaveBeenCalledWith(null);
    });
  });

  it("ギャラリー上のフォルダ・画像クリックで適切に遷移すること", () => {
    const folderEntry = {
      name: "sub.lnk",
      path: "C:\\photos\\sub.lnk",
      target_path: "C:\\targets\\sub",
      is_dir: true,
      is_shortcut: true,
      thumbnail_path: null,
    };
    const imageEntry = {
      name: "pic.jpg",
      path: "C:\\photos\\pic.jpg",
      is_dir: false,
      thumbnail_path: null,
    };
    mockDisplayEntries = [folderEntry, imageEntry];
    mockImages = [imageEntry];

    render(<App />);

    fireEvent.click(screen.getByText("sub.lnk"));
    expect(mockLoadDirectory).toHaveBeenCalledWith("C:\\targets\\sub");

    fireEvent.click(screen.getByText("pic.jpg"));
    expect(mockSetViewerState).toHaveBeenCalledWith({ isOpen: true, currentIndex: 0 });
  });

  it("TopBarの戻る・進む・上へボタンおよび検索入力が正しく連携すること", () => {
    render(<App />);

    fireEvent.click(screen.getByTitle("common.nav_back"));
    expect(mockGoBack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTitle("common.nav_forward"));
    expect(mockGoForward).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTitle("common.nav_up"));
    expect(mockGoUp).toHaveBeenCalledTimes(1);

    const searchInput = screen.getByPlaceholderText("common.search_placeholder");
    fireEvent.change(searchInput, { target: { value: "vacation" } });
    fireEvent.keyDown(searchInput, { key: "Enter" });
    expect(mockExecuteSearch).toHaveBeenCalled();
  });
});

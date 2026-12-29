import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MenuBar } from "../../components/MenuBar";
import { menuTranslations, createDefaultMenuBarProps } from "../helpers/menuBarTestHelper";

const mockUpdateSortBy = vi.fn();
const mockUpdateSortOrder = vi.fn();
const mockToggleSlideLoop = vi.fn();
const mockUpdateSlideInterval = vi.fn();
const mockSetIsSettingsOpen = vi.fn();
const mockSetIsFavoritesOpen = vi.fn();
const mockSetActiveSettingsTab = vi.fn();
const mockSetIsIntervalDialogOpen = vi.fn();
const mockToggleMenuBarPinned = vi.fn();
const mockUpdateThumbnailSize = vi.fn();
const mockResetThumbnailSize = vi.fn();
const mockZoomActualSize = vi.fn();
const mockZoomFit = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: any) => menuTranslations[key] || opts?.defaultValue || key,
  }),
}));

vi.mock("../../hooks/useWindow", () => ({
  useWindow: () => ({
    os: "windows",
    toggleMaximize: vi.fn(),
    minimize: vi.fn(),
    close: vi.fn(),
    handleDrag: vi.fn(),
  }),
}));

vi.mock("../../context/SettingsContext", () => ({
  useSettingsContext: () => ({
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
    toggleMenuBarPinned: mockToggleMenuBarPinned,
    updateThumbnailSize: mockUpdateThumbnailSize,
    resetThumbnailSize: mockResetThumbnailSize,
    updateSlideInterval: mockUpdateSlideInterval,
    toggleSlideLoop: mockToggleSlideLoop,
    updateViewMode: vi.fn(),
    updateReadingDirection: vi.fn(),
    toggleFirstPageIsCover: vi.fn(),
    updateSortBy: mockUpdateSortBy,
    updateSortOrder: mockUpdateSortOrder,
  }),
}));

vi.mock("../../context/FileSystemContext", () => ({
  useFileSystemContext: () => ({
    history: [{ path: "C:/recent/album", lastVisited: 1000 }],
    loadDirectory: vi.fn(),
    openFolderDialog: vi.fn(),
    setFavoriteFilter: vi.fn(),
  }),
}));

vi.mock("../../context/UIContext", () => {
  const getUI = () => ({
    setIsFavoritesOpen: mockSetIsFavoritesOpen,
    setIsIntervalDialogOpen: mockSetIsIntervalDialogOpen,
    setIsSettingsOpen: mockSetIsSettingsOpen,
    setActiveSettingsTab: mockSetActiveSettingsTab,
    viewerState: { isOpen: true, currentIndex: 0 },
    imageTransform: { rotation: 0, flipH: false, flipV: false },
    isTransformed: false,
    rotateClockwise: vi.fn(),
    rotateCounterClockwise: vi.fn(),
    toggleFlipH: vi.fn(),
    toggleFlipV: vi.fn(),
    resetTransform: vi.fn(),
    zoomActualSize: mockZoomActualSize,
    zoomFit: mockZoomFit,
    zoomControls: { zoomActualSize: mockZoomActualSize, zoomFit: mockZoomFit, isZoomed: true },
  });
  return {
    useUIContext: getUI,
    useOptionalUIContext: getUI,
  };
});

describe("MenuBar additional menus", () => {
  const defaultProps = createDefaultMenuBarProps();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("スライドメニューのループ・間隔変更が動作すること", () => {
    render(<MenuBar {...defaultProps} />);

    fireEvent.click(screen.getByText("スライド"));
    fireEvent.click(screen.getByText("開始"));
    expect(defaultProps.onStartSlideshow).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("スライド"));
    fireEvent.click(screen.getByText(/slide_menu\.loop/));
    expect(mockToggleSlideLoop).toHaveBeenCalledTimes(1);

    // toggleSlideLoop クリック後もメニューは開いたままなのでそのままカスタム間隔をクリックできる
    fireEvent.click(screen.getByText(/slide_menu\.interval_custom/));
    expect(mockSetIsIntervalDialogOpen).toHaveBeenCalledWith(true);
  });

  it("履歴メニューと設定・ヘルプボタンが動作すること", () => {
    const onLoadDirectory = vi.fn();
    render(<MenuBar {...defaultProps} onLoadDirectory={onLoadDirectory} />);

    fireEvent.click(screen.getByText("履歴"));
    fireEvent.click(screen.getByText("C:/recent/album"));
    expect(onLoadDirectory).toHaveBeenCalledWith("C:/recent/album");

    fireEvent.click(screen.getByText("設定"));
    expect(mockSetIsSettingsOpen).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByText("ヘルプ"));
  });

  it("表示メニューの表示順サブメニューが動作すること", () => {
    render(<MenuBar {...defaultProps} />);

    fireEvent.click(screen.getByText("表示"));
    fireEvent.mouseEnter(screen.getByText("表示順").closest("li")!);

    fireEvent.click(screen.getByText("更新日付順"));
    expect(mockUpdateSortBy).toHaveBeenCalledWith("modified");

    fireEvent.click(screen.getByText("降順"));
    expect(mockUpdateSortOrder).toHaveBeenCalledWith("desc");
  });

  it("ピン留めボタンおよび表示メニューのサムネイルサイズ変更・リセットが動作すること", () => {
    render(<MenuBar {...defaultProps} />);

    fireEvent.click(screen.getByLabelText("上部バーを自動的に隠す"));
    expect(mockToggleMenuBarPinned).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("表示"));
    fireEvent.click(screen.getByText(/view_menu\.zoom_in_thumb/));
    expect(mockUpdateThumbnailSize).toHaveBeenCalledWith(20);

    fireEvent.click(screen.getByText(/view_menu\.zoom_out_thumb/));
    expect(mockUpdateThumbnailSize).toHaveBeenCalledWith(-20);

    fireEvent.click(screen.getByText(/view_menu\.reset_thumb/));
    expect(mockResetThumbnailSize).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText(/上部バーを固定/));
    expect(mockToggleMenuBarPinned).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByText("実際のサイズ（100%）"));
    expect(mockZoomActualSize).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("表示"));
    fireEvent.click(screen.getByText("ウィンドウに合わせる"));
    expect(mockZoomFit).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("お気に入り"));
    fireEvent.click(screen.getByText("リストで表示 (サブウィンドウ)"));
    expect(mockSetIsFavoritesOpen).toHaveBeenCalledWith(true);
  });
});

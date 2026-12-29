import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { Gallery } from "../../components/Gallery";
import { EntryItem } from "../../types";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "common.loading": "読み込み中...",
        "common.empty_gallery": "表示する画像がありません",
        "context_menu.reveal": "ファイルの場所を開く",
        "context_menu.copy_path": "パスをコピー",
        "context_menu.fav_add": "お気に入りに追加",
        "context_menu.fav_remove": "お気に入りから削除",
        "context_menu.rename": "名前の変更",
        "context_menu.trash": "ごみ箱へ移動",
        "context_menu.set_bg": "背景に設定する",
        "context_menu.show_info": "情報の表示...",
        "favorites.filter_all": "すべて",
        "favorites.filter_folder": "フォルダ",
        "favorites.filter_image": "画像",
      };
      return translations[key] || key;
    },
  }),
  initReactI18next: {
    type: "3rdParty",
    init: () => {},
  },
}));

// Mock Tauri invoke for thumbnails
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockResolvedValue(""),
  convertFileSrc: (path: string) => `asset://${path}`,
}));

describe("Gallery component with virtual grid", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const createMockEntries = (count: number): EntryItem[] => {
    return Array.from({ length: count }, (_, i) => ({
      name: `image_${i}.jpg`,
      path: `C:/photos/image_${i}.jpg`,
      is_dir: false,
      size: 1024 * (i + 1),
      modified: 1700000000 + i,
      thumbnail_path: `/cache/thumb_${i}.jpg`,
    }));
  };

  const defaultProps = {
    currentPath: "C:/photos",
    displayEntries: [] as EntryItem[],
    loading: false,
    thumbnailSize: 160,
    isFavorite: vi.fn().mockReturnValue(false),
    onEntryClick: vi.fn(),
    onRenameEntry: vi.fn(),
    onToggleFavorite: vi.fn(),
    onUpdateBackground: vi.fn(),
    onShowInfo: vi.fn(),
    onUpdateThumbnailSize: vi.fn(),
  };

  it("renders empty message when displayEntries is empty", () => {
    render(<Gallery {...defaultProps} displayEntries={[]} />);
    expect(screen.getByText("表示する画像がありません")).toBeInTheDocument();
  });

  it("renders loading overlay when loading is true", () => {
    render(<Gallery {...defaultProps} loading={true} />);
    expect(screen.getByText("読み込み中...")).toBeInTheDocument();
  });

  it("renders visible entry cards and handles click", () => {
    const entries = createMockEntries(20);
    const onEntryClick = vi.fn();

    render(
      <Gallery
        {...defaultProps}
        displayEntries={entries}
        onEntryClick={onEntryClick}
      />
    );

    // Initial items should be rendered
    const firstCard = screen.getByText("image_0.jpg");
    expect(firstCard).toBeInTheDocument();

    act(() => {
      fireEvent.click(firstCard);
    });
    expect(onEntryClick).toHaveBeenCalledWith(entries[0]);
  });

  it("renders correctly with highPerformanceMode enabled", () => {
    const entries = createMockEntries(30);
    render(
      <Gallery
        {...defaultProps}
        displayEntries={entries}
        highPerformanceMode={true}
      />
    );

    const firstCard = screen.getByText("image_0.jpg");
    expect(firstCard).toBeInTheDocument();
  });

  it("右クリックメニューからごみ箱へ移動を選択すると onDeleteEntry が呼ばれること", async () => {
    const entries = createMockEntries(5);
    const onDeleteEntry = vi.fn();

    render(
      <Gallery
        {...defaultProps}
        displayEntries={entries}
        onDeleteEntry={onDeleteEntry}
      />
    );

    const firstCard = screen.getByText("image_0.jpg");
    fireEvent.contextMenu(firstCard);

    const trashMenuItem = screen.getByText("ごみ箱へ移動");
    expect(trashMenuItem).toBeInTheDocument();

    fireEvent.click(trashMenuItem);
    expect(onDeleteEntry).toHaveBeenCalledWith("C:/photos/image_0.jpg");
  });

  it("エントリ選択中にDeleteキーを押すと onDeleteEntry が呼ばれること", async () => {
    const entries = createMockEntries(5);
    const onDeleteEntry = vi.fn();

    render(
      <Gallery
        {...defaultProps}
        displayEntries={entries}
        onDeleteEntry={onDeleteEntry}
      />
    );

    // ArrowRightで先頭アイテムを選択
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    });

    // Deleteキーを押下
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    });

    expect(onDeleteEntry).toHaveBeenCalledWith("C:/photos/image_0.jpg");
  });

  it("1階層上に遷移した場合（scrollTarget.targetEntryPath 指定時）、該当フォルダが選択状態になること", async () => {
    const entries: EntryItem[] = [
      { name: "folderA", path: "C:/photos/folderA", is_dir: true, thumbnail_path: null },
      { name: "folderB", path: "C:/photos/folderB", is_dir: true, thumbnail_path: null },
      { name: "folderC", path: "C:/photos/folderC", is_dir: true, thumbnail_path: null },
    ];

    // folderB から親へ戻った想定
    const scrollTarget = {
      path: "C:/photos",
      scrollTop: 0,
      id: 1,
      targetEntryPath: "C:/photos/folderB",
    };

    const { container } = render(
      <Gallery
        {...defaultProps}
        displayEntries={entries}
        scrollTarget={scrollTarget}
      />
    );

    // requestAnimationFrame の実行を待つ
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await new Promise((resolve) => requestAnimationFrame(resolve));
    });

    const cards = container.querySelectorAll(".entry-card");
    expect(cards[0].classList.contains("selected")).toBe(false);
    expect(cards[1].classList.contains("selected")).toBe(true);
    expect(cards[2].classList.contains("selected")).toBe(false);
  });

  it("コンテキストメニューからお気に入り・背景設定・情報表示とCtrl+ホイールでサイズ変更できること", () => {
    const entries = createMockEntries(2);
    const onToggleFavorite = vi.fn();
    const onUpdateBackground = vi.fn();
    const onShowInfo = vi.fn();
    const onUpdateThumbnailSize = vi.fn();

    const { container } = render(
      <Gallery
        {...defaultProps}
        displayEntries={entries}
        onToggleFavorite={onToggleFavorite}
        onUpdateBackground={onUpdateBackground}
        onShowInfo={onShowInfo}
        onUpdateThumbnailSize={onUpdateThumbnailSize}
      />
    );

    fireEvent.contextMenu(screen.getByText("image_0.jpg"));
    fireEvent.click(screen.getByText("お気に入りに追加"));
    expect(onToggleFavorite).toHaveBeenCalledWith("C:/photos/image_0.jpg", "image");

    fireEvent.contextMenu(screen.getByText("image_0.jpg"));
    fireEvent.click(screen.getByText("背景に設定する"));
    expect(onUpdateBackground).toHaveBeenCalledWith({ path: "C:/photos/image_0.jpg" });

    fireEvent.contextMenu(screen.getByText("image_0.jpg"));
    fireEvent.click(screen.getByText("情報の表示..."));
    expect(onShowInfo).toHaveBeenCalledWith("C:/photos/image_0.jpg");

    const mainContent = container.querySelector(".main-content")!;
    fireEvent.wheel(mainContent, { ctrlKey: true, deltaY: -100 });
    expect(onUpdateThumbnailSize).toHaveBeenCalledWith(20);
  });

  it("お気に入りギャラリー表示時はフィルタバーが表示され、フィルタ変更が呼ばれること", () => {
    const onChangeFavoriteFilter = vi.fn();
    render(
      <Gallery
        {...defaultProps}
        currentPath="virtual:favorites"
        favoriteFilter="all"
        onChangeFavoriteFilter={onChangeFavoriteFilter}
      />
    );

    fireEvent.click(screen.getByText("画像"));
    expect(onChangeFavoriteFilter).toHaveBeenCalledWith("image");
  });

  it("コンテキストメニューからパスコピーとファイルの場所を開くが動作すること", () => {
    const entries = createMockEntries(1);
    render(<Gallery {...defaultProps} displayEntries={entries} />);

    fireEvent.contextMenu(screen.getByText("image_0.jpg"));
    fireEvent.click(screen.getByText("パスをコピー"));
    expect(writeText).toHaveBeenCalledWith("C:/photos/image_0.jpg");

    fireEvent.contextMenu(screen.getByText("image_0.jpg"));
    fireEvent.click(screen.getByText("ファイルの場所を開く"));
    expect(revealItemInDir).toHaveBeenCalledWith("C:/photos/image_0.jpg");
  });
});


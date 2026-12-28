import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ImageViewer } from "../../components/ImageViewer";
import { EntryItem } from "../../types";

vi.mock("@tauri-apps/api/core", () => ({
  convertFileSrc: vi.fn((path: string) => `asset://localhost/${encodeURIComponent(path)}`),
  invoke: vi.fn(() => Promise.resolve(new ArrayBuffer(0))),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: any) => params?.defaultValue || key,
  }),
}));

describe("ImageViewer favorite button", () => {
  const images: EntryItem[] = [
    { name: "pic1.jpg", path: "C:/photos/pic1.jpg", is_dir: false, thumbnail_path: null },
    { name: "zip.jpg", path: "C:/photos/archive.zip::pic2.jpg", is_dir: false, thumbnail_path: null },
  ];

  const baseProps = {
    isOpen: true,
    images,
    viewMode: "single" as const,
    readingDirection: "rtl" as const,
    firstPageIsCover: false,
    onClose: vi.fn(),
    onNavigate: vi.fn(),
    onShowInfo: vi.fn(),
    onManualInteraction: vi.fn(),
  };

  it("物理画像表示中はお気に入りボタンが表示され、クリックでonToggleFavoriteが呼ばれること", () => {
    const onToggleFavorite = vi.fn();
    render(
      <ImageViewer
        {...baseProps}
        currentIndex={0}
        isFavorite={() => false}
        onToggleFavorite={onToggleFavorite}
      />
    );

    const btn = screen.getByTestId("viewer-favorite-btn");
    expect(btn).toHaveTextContent("☆");
    fireEvent.click(btn);
    expect(onToggleFavorite).toHaveBeenCalledWith("C:/photos/pic1.jpg", "image");
  });

  it("お気に入り済みの画像では⭐が表示されること", () => {
    render(
      <ImageViewer
        {...baseProps}
        currentIndex={0}
        isFavorite={(path) => path === "C:/photos/pic1.jpg"}
        onToggleFavorite={vi.fn()}
      />
    );

    const btn = screen.getByTestId("viewer-favorite-btn");
    expect(btn).toHaveTextContent("⭐");
    expect(btn.className).toContain("is-active");
  });

  it("ZIP内仮想画像表示中はお気に入りボタンが表示されないこと", () => {
    render(
      <ImageViewer
        {...baseProps}
        currentIndex={1}
        isFavorite={() => false}
        onToggleFavorite={vi.fn()}
      />
    );

    expect(screen.queryByTestId("viewer-favorite-btn")).not.toBeInTheDocument();
  });
});

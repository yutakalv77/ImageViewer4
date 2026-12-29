import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SlideIntervalModal } from "../../components/SlideIntervalModal";

const mockUpdateSlideInterval = vi.fn();
const mockSetIsIntervalDialogOpen = vi.fn();
let mockIsOpen = true;
let mockSlideInterval = 3;

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock("../../context/SettingsContext", () => ({
  useSettingsContext: () => ({
    slideInterval: mockSlideInterval,
    updateSlideInterval: mockUpdateSlideInterval,
  }),
}));

vi.mock("../../context/UIContext", () => ({
  useUIContext: () => ({
    isIntervalDialogOpen: mockIsOpen,
    setIsIntervalDialogOpen: mockSetIsIntervalDialogOpen,
  }),
}));

describe("SlideIntervalModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsOpen = true;
    mockSlideInterval = 3;
  });

  it("isIntervalDialogOpen が false のときは描画されないこと", () => {
    mockIsOpen = false;
    const { container } = render(<SlideIntervalModal />);
    expect(container.firstChild).toBeNull();
  });

  it("数値を入力して OK を押すと範囲クランプされて updateSlideInterval が呼ばれ閉じること", () => {
    render(<SlideIntervalModal />);

    const input = screen.getByRole("spinbutton") as HTMLInputElement;
    expect(input.value).toBe("3");

    fireEvent.change(input, { target: { value: "150" } });
    fireEvent.click(screen.getByText("common.ok"));

    expect(mockUpdateSlideInterval).toHaveBeenCalledWith(99.9);
    expect(mockSetIsIntervalDialogOpen).toHaveBeenCalledWith(false);
  });

  it("Enterキーで保存、Escapeキーやキャンセル・オーバーレイクリックで閉じること", () => {
    const { container } = render(<SlideIntervalModal />);

    const input = screen.getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "0.01" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(mockUpdateSlideInterval).toHaveBeenCalledWith(0.1);
    expect(mockSetIsIntervalDialogOpen).toHaveBeenCalledWith(false);

    vi.clearAllMocks();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(mockSetIsIntervalDialogOpen).toHaveBeenCalledWith(false);

    vi.clearAllMocks();
    const overlay = container.querySelector(".settings-overlay")!;
    fireEvent.mouseDown(overlay);
    fireEvent.click(overlay);
    expect(mockSetIsIntervalDialogOpen).toHaveBeenCalledWith(false);
  });
});

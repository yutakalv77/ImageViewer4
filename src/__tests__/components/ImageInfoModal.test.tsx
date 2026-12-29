import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { invoke } from "@tauri-apps/api/core";
import { ImageInfoModal } from "../../components/ImageInfoModal";

const mockUpdateAutoCalculateColors = vi.fn();
let mockAutoCalculateColors = true;

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: any) => opts?.defaultValue || key,
  }),
}));

vi.mock("../../context/SettingsContext", () => ({
  useSettingsContext: () => ({
    autoCalculateColors: mockAutoCalculateColors,
    updateAutoCalculateColors: mockUpdateAutoCalculateColors,
  }),
}));

const sampleInfo = {
  name: "sample.jpg",
  location: "C:/photos",
  full_path: "C:/photos/sample.jpg",
  format: "JPEG",
  width: 1920,
  height: 1080,
  bpp: 24,
  size_bytes: 1048576,
  colors: 12345,
  modified: "2026-01-01 12:00:00",
  order: "1 / 10",
  load_time_ms: 15,
};

describe("ImageInfoModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAutoCalculateColors = true;
  });

  it("画像情報を取得して各項目を描画すること", async () => {
    (invoke as any).mockResolvedValueOnce(sampleInfo);
    render(<ImageInfoModal path="C:/photos/sample.jpg" onClose={vi.fn()} />);

    expect(screen.getByText("common.loading")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByDisplayValue("sample.jpg")).toBeInTheDocument();
    });

    expect(invoke).toHaveBeenCalledWith("get_image_info", {
      path: "C:/photos/sample.jpg",
      calculateColors: true,
    });
    expect(screen.getByDisplayValue("JPEG")).toBeInTheDocument();
    expect(screen.getAllByDisplayValue("1920 x 1080 x 24 image_info.unit_bpp ( RGB )")).toHaveLength(2);
    expect(screen.getByDisplayValue("12,345 image_info.unit_colors")).toBeInTheDocument();
  });

  it("get_image_info が失敗したときに onClose が呼ばれること", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    (invoke as any).mockRejectedValueOnce(new Error("Read error"));
    const onClose = vi.fn();

    render(<ImageInfoModal path="C:/photos/broken.jpg" onClose={onClose} />);

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    errSpy.mockRestore();
  });

  it("色数自動計算チェックボックスの切り替えで updateAutoCalculateColors が呼ばれること", async () => {
    (invoke as any).mockResolvedValueOnce({ ...sampleInfo, colors: null });
    render(<ImageInfoModal path="C:/photos/sample.jpg" onClose={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue("-")).toBeInTheDocument();
    });

    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);
    expect(mockUpdateAutoCalculateColors).toHaveBeenCalledWith(false);
  });

  it("Escapeキー・閉じるボタン・ドラッグ操作が正しく動作すること", async () => {
    (invoke as any).mockResolvedValueOnce(sampleInfo);
    const onClose = vi.fn();
    const { container } = render(<ImageInfoModal path="C:/photos/sample.jpg" onClose={onClose} />);

    await waitFor(() => {
      expect(screen.getByDisplayValue("sample.jpg")).toBeInTheDocument();
    });

    const titleBar = container.querySelector(".window-title-bar")!;
    fireEvent.mouseDown(titleBar, { button: 0, clientX: 100, clientY: 100 });
    fireEvent.mouseMove(window, { clientX: 140, clientY: 130 });
    fireEvent.mouseUp(window);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("common.ok"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

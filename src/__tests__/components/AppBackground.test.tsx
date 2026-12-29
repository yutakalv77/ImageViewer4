import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { AppBackground } from "../../components/AppBackground";

let mockBackground: any = null;

vi.mock("../../context/SettingsContext", () => ({
  useSettingsContext: () => ({
    background: mockBackground,
  }),
}));

describe("AppBackground", () => {
  beforeEach(() => {
    mockBackground = null;
  });

  it("background.path が未設定のときは何も描画しないこと", () => {
    const { container } = render(<AppBackground />);
    expect(container.firstChild).toBeNull();
  });

  it("cover / contain / tile の各スタイルと opacity / blur が適用されること", () => {
    mockBackground = { path: "C:/bg.jpg", opacity: 0.4, blur: 8, style: "cover" };
    const { container, rerender } = render(<AppBackground />);
    const layer = container.querySelector(".app-background-layer") as HTMLElement;
    expect(layer.style.backgroundSize).toBe("cover");
    expect(layer.style.opacity).toBe("0.4");
    expect(layer.style.filter).toBe("blur(8px)");

    mockBackground = { path: "C:/bg.jpg", opacity: 0.5, blur: 2, style: "contain" };
    rerender(<AppBackground />);
    expect(layer.style.backgroundSize).toBe("contain");

    mockBackground = { path: "C:/bg.jpg", opacity: 0.6, blur: 0, style: "tile" };
    rerender(<AppBackground />);
    expect(layer.style.backgroundSize).toBe("auto");
    expect(layer.style.backgroundRepeat).toBe("repeat");
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSlideshow } from "../../hooks/useSlideshow";

describe("useSlideshow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const baseOptions = {
    viewMode: "single" as const,
    firstPageIsCover: false,
    totalImages: 3,
    readingDirection: "ltr" as const,
  };

  it("startでタイマーが開始され、loop:false で末尾に到達すると停止すること", async () => {
    let index = 0;
    const onNavigate = vi.fn((updater) => {
      index = typeof updater === "function" ? updater(index) : updater;
    });

    const { result } = renderHook(() => useSlideshow(baseOptions, 2, false, onNavigate));

    act(() => {
      result.current.start();
    });
    expect(result.current.isActive).toBe(true);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(index).toBe(1);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(index).toBe(2);

    // 末尾から次へ進むタイミングで loop: false のため停止する
    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    expect(index).toBe(2);
    expect(result.current.isActive).toBe(false);
  });

  it("loop:true の場合は末尾から先頭へループし、totalImagesが0になると停止すること", () => {
    let index = 2;
    const onNavigate = vi.fn((updater) => {
      index = typeof updater === "function" ? updater(index) : updater;
    });

    const { result, rerender } = renderHook(
      ({ total }) =>
        useSlideshow({ ...baseOptions, totalImages: total }, 1, true, onNavigate),
      { initialProps: { total: 3 } }
    );

    act(() => {
      result.current.start();
    });

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(index).toBe(0);
    expect(result.current.isActive).toBe(true);

    rerender({ total: 0 });
    expect(result.current.isActive).toBe(false);

    act(() => {
      result.current.start();
      result.current.stop();
    });
    expect(result.current.isActive).toBe(false);
  });
});

import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import React from "react";
import { UIProvider, useUIContext, useOptionalUIContext } from "../../context/UIContext";

describe("UIContext", () => {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <UIProvider>{children}</UIProvider>
  );

  it("UIProvider 外で useUIContext を呼ぶとエラーになり、useOptionalUIContext は undefined を返すこと", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useUIContext())).toThrow(
      "useUIContext must be used within a UIProvider"
    );
    const { result } = renderHook(() => useOptionalUIContext());
    expect(result.current).toBeUndefined();
    errSpy.mockRestore();
  });

  it("状態更新やズームコントロールの登録・呼び出しができること", () => {
    const { result } = renderHook(() => useUIContext(), { wrapper });

    act(() => {
      result.current.setViewerState({ isOpen: true, currentIndex: 2 });
      result.current.setIsFavoritesOpen(true);
      result.current.setIsSettingsOpen(true);
      result.current.setActiveSettingsTab("storage");
      result.current.setPersistentError("error");
      result.current.setSelectedInfoPath("C:/a.jpg");
      result.current.setPendingImagePath("C:/b.jpg");
    });

    expect(result.current.viewerState).toEqual({ isOpen: true, currentIndex: 2 });
    expect(result.current.isFavoritesOpen).toBe(true);
    expect(result.current.isSettingsOpen).toBe(true);
    expect(result.current.activeSettingsTab).toBe("storage");
    expect(result.current.persistentError).toBe("error");
    expect(result.current.selectedInfoPath).toBe("C:/a.jpg");
    expect(result.current.pendingImagePath).toBe("C:/b.jpg");

    const zoomActualSize = vi.fn();
    const zoomFit = vi.fn();
    act(() => {
      result.current.registerZoomControls({ zoomActualSize, zoomFit, isZoomed: true });
    });

    result.current.zoomActualSize();
    result.current.zoomFit();
    expect(zoomActualSize).toHaveBeenCalledTimes(1);
    expect(zoomFit).toHaveBeenCalledTimes(1);
  });
});

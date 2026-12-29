import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";
import * as fsPlugin from "@tauri-apps/plugin-fs";
import { SettingsProvider, useSettingsContext } from "../../context/SettingsContext";

describe("SettingsContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fsPlugin.exists as any).mockResolvedValue(false);
  });

  it("SettingsProvider 外で useSettingsContext を呼ぶとエラーになること", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useSettingsContext())).toThrow(
      "useSettingsContext must be used within a SettingsProvider"
    );
    errSpy.mockRestore();
  });

  it("SettingsProvider 内で設定値が提供されること", async () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <SettingsProvider>{children}</SettingsProvider>
    );
    const { result } = renderHook(() => useSettingsContext(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    expect(result.current.viewMode).toBe("single");
  });
});

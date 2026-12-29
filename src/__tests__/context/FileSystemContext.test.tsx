import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import React from "react";
import * as fsPlugin from "@tauri-apps/plugin-fs";
import { invoke } from "@tauri-apps/api/core";
import { SettingsProvider } from "../../context/SettingsContext";
import { FileSystemProvider, useFileSystemContext } from "../../context/FileSystemContext";
import { VIRTUAL_PATH_FAVORITES } from "../../utils/pathUtils";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
  initReactI18next: {
    type: "3rdParty",
    init: () => {},
  },
}));

describe("FileSystemContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fsPlugin.exists as any).mockResolvedValue(false);
  });

  it("FileSystemProvider 外で useFileSystemContext を呼ぶとエラーになること", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useFileSystemContext())).toThrow(
      "useFileSystemContext must be used within a FileSystemProvider"
    );
    errSpy.mockRestore();
  });

  it("お気に入りギャラリー表示時にフィルタリングとエントリ変換が行われること", async () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <SettingsProvider>
        <FileSystemProvider>{children}</FileSystemProvider>
      </SettingsProvider>
    );
    const { result } = renderHook(() => useFileSystemContext(), { wrapper });

    await waitFor(() => {
      expect(result.current.isHistoryLoaded).toBe(true);
    });

    act(() => {
      result.current.toggleFavorite("C:/photos/album", "folder");
      result.current.toggleFavorite("C:/photos/pic1.jpg", "image");
    });

    await act(async () => {
      await result.current.loadDirectory(VIRTUAL_PATH_FAVORITES);
    });

    expect(result.current.displayEntries).toHaveLength(2);
    expect(result.current.images.map((i) => i.path)).toEqual(["C:/photos/pic1.jpg"]);

    act(() => {
      result.current.setFavoriteFilter("image");
    });
    expect(result.current.displayEntries).toHaveLength(1);
    expect(result.current.displayEntries[0].is_dir).toBe(false);

    act(() => {
      result.current.setFavoriteFilter("folder");
    });
    expect(result.current.displayEntries).toHaveLength(1);
    expect(result.current.displayEntries[0].is_dir).toBe(true);
  });

  it("リネーム時にお気に入りのパスも追従更新されること", async () => {
    (invoke as any).mockResolvedValue({ path: "C:/photos", entries: [] });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <SettingsProvider>
        <FileSystemProvider>{children}</FileSystemProvider>
      </SettingsProvider>
    );
    const { result } = renderHook(() => useFileSystemContext(), { wrapper });

    await waitFor(() => {
      expect(result.current.isHistoryLoaded).toBe(true);
    });

    act(() => {
      result.current.toggleFavorite("C:/photos/old.jpg", "image");
    });

    await act(async () => {
      await result.current.renameEntry("C:/photos/old.jpg", "new.jpg", "C:/photos");
    });

    expect(result.current.isFavorite("C:/photos/new.jpg")).toBe(true);
    expect(result.current.isFavorite("C:/photos/old.jpg")).toBe(false);
  });
});

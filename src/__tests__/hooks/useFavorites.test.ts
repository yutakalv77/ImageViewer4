import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import * as fsPlugin from "@tauri-apps/plugin-fs";
import { useFavorites } from "../../hooks/useFavorites";

describe("useFavorites", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fsPlugin.exists as any).mockResolvedValue(true);
    (fsPlugin.readTextFile as any).mockResolvedValue("[]");
  });

  it("保存先が空の場合は未ロード状態になり、有効な場合はfavorites.jsonを読み込むこと", async () => {
    const { result, rerender } = renderHook(({ path }) => useFavorites(path), {
      initialProps: { path: "" },
    });
    expect(result.current.isLoaded).toBe(false);

    (fsPlugin.readTextFile as any).mockResolvedValueOnce(
      JSON.stringify([{ path: "C:/album", addedAt: 1000, type: "folder" }])
    );
    rerender({ path: "C:/data" });

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    expect(result.current.favorites).toEqual([
      { path: "C:/album", addedAt: 1000, type: "folder" },
    ]);
    expect(result.current.isFavorite("C:/album")).toBe(true);
  });

  it("toggleFavorite でフォルダ・画像の追加と解除ができ、永続化されること", async () => {
    (fsPlugin.exists as any).mockResolvedValue(false);
    const { result } = renderHook(() => useFavorites("C:/data"));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    act(() => {
      result.current.toggleFavorite("C:/photos/pic1.jpg", "image");
    });

    expect(result.current.isFavorite("C:/photos/pic1.jpg")).toBe(true);
    expect(result.current.favorites[0].type).toBe("image");

    await waitFor(() => {
      expect(fsPlugin.writeTextFile).toHaveBeenCalledWith(
        expect.stringContaining("favorites.json"),
        expect.stringContaining('"type": "image"')
      );
    });

    act(() => {
      result.current.toggleFavorite("C:/photos/pic1.jpg");
    });
    expect(result.current.isFavorite("C:/photos/pic1.jpg")).toBe(false);
  });

  it("updateFavoritePath と updateAllFavorites がお気に入り一覧を更新すること", async () => {
    (fsPlugin.readTextFile as any).mockResolvedValueOnce(
      JSON.stringify([{ path: "C:/old.jpg", addedAt: 100, type: "image" }])
    );
    const { result } = renderHook(() => useFavorites("C:/data"));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    act(() => {
      result.current.updateFavoritePath("C:/old.jpg", "C:/new.jpg");
    });
    expect(result.current.isFavorite("C:/new.jpg")).toBe(true);
    expect(result.current.isFavorite("C:/old.jpg")).toBe(false);

    act(() => {
      result.current.updateAllFavorites([{ path: "C:/another", addedAt: 200, type: "folder" }]);
    });
    expect(result.current.favorites).toEqual([
      { path: "C:/another", addedAt: 200, type: "folder" },
    ]);
  });

  it("読み込み失敗時もクラッシュせず isLoaded が true になること", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    (fsPlugin.readTextFile as any).mockRejectedValueOnce(new Error("Read failed"));

    const { result } = renderHook(() => useFavorites("C:/data"));
    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    errSpy.mockRestore();
  });
});

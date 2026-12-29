import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import * as fsPlugin from "@tauri-apps/plugin-fs";
import { useHistory } from "../../hooks/useHistory";

describe("useHistory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fsPlugin.exists as any).mockResolvedValue(true);
    (fsPlugin.readTextFile as any).mockResolvedValue("[]");
  });

  it("history.jsonを読み込み、保持期限切れのエントリを除外すること", async () => {
    const now = Date.now();
    const recent = { path: "C:/recent", lastVisited: now - 1000 * 60 * 60 };
    const expired = { path: "C:/old", lastVisited: now - 1000 * 60 * 60 * 24 * 10 };
    (fsPlugin.readTextFile as any).mockResolvedValueOnce(JSON.stringify([recent, expired]));

    const { result } = renderHook(() => useHistory("C:/data", 7));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });
    expect(result.current.history).toEqual([recent]);
  });

  it("recordHistory で履歴が先頭に追加・重複排除され、永続化されること", async () => {
    (fsPlugin.exists as any).mockResolvedValue(false);
    const { result } = renderHook(() => useHistory("C:/data", 7));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    act(() => {
      result.current.recordHistory("C:/a");
      result.current.recordHistory("C:/b");
      result.current.recordHistory("C:/a");
    });

    expect(result.current.history.map((h) => h.path)).toEqual(["C:/a", "C:/b"]);

    await waitFor(() => {
      expect(fsPlugin.writeTextFile).toHaveBeenCalledWith(
        expect.stringContaining("history.json"),
        expect.stringContaining("C:/a")
      );
    });
  });

  it("保持日数が0のときは履歴を記録しないこと", async () => {
    const { result } = renderHook(() => useHistory("C:/data", 0));

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    act(() => {
      result.current.recordHistory("C:/ignored");
    });

    expect(result.current.history).toEqual([]);
  });
});

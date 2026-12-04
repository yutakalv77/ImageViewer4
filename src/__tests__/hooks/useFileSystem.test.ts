import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useFileSystem } from "../../hooks/useFileSystem";
import { invoke } from "@tauri-apps/api/core";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

describe("useFileSystem hook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("goBack 実行中に別ディレクトリへ遷移しても pendingNavPathRef が残留しないこと", async () => {
    let holdBack = false;
    let resolveBack: ((value: unknown) => void) | undefined;

    (invoke as any).mockImplementation((_cmd: string, args: { path: string }) => {
      if (holdBack && args.path === "C:\\b") {
        return new Promise((resolve) => {
          resolveBack = resolve;
        });
      }
      return Promise.resolve({ path: args.path, entries: [] });
    });

    const { result } = renderHook(() => useFileSystem());

    await act(async () => {
      await result.current.loadDirectory("C:\\a");
      await result.current.loadDirectory("C:\\b");
      await result.current.loadDirectory("C:\\c");
    });

    holdBack = true;

    // Start goBack to C:\b (in-flight), then interrupt with loadDirectory("C:\d")
    let backPromise: Promise<void>;
    act(() => {
      backPromise = result.current.goBack();
    });

    await act(async () => {
      await result.current.loadDirectory("C:\\d");
    });

    expect(result.current.currentPath).toBe("C:\\d");

    // Resolve the stale goBack request
    await act(async () => {
      resolveBack?.({ path: "C:\\b", entries: [] });
      await backPromise!;
    });

    // currentPath should remain C:\d
    expect(result.current.currentPath).toBe("C:\\d");

    // Next goBack should push C:\d (not stale C:\b) to forward stack and navigate to C:\c
    await act(async () => {
      await result.current.goBack();
    });
    expect(result.current.currentPath).toBe("C:\\c");

    await act(async () => {
      await result.current.goForward();
    });
    expect(result.current.currentPath).toBe("C:\\d");
  });
});

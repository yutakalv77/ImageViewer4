import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { type } from "@tauri-apps/plugin-os";
import { useOs } from "../../hooks/useOs";

vi.mock("@tauri-apps/plugin-os", () => ({
  type: vi.fn(),
}));

describe("useOs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("windows / macos / linux / other を正しく判定すること", () => {
    (type as any).mockReturnValueOnce("windows");
    expect(renderHook(() => useOs()).result.current).toBe("windows");

    (type as any).mockReturnValueOnce("macos");
    expect(renderHook(() => useOs()).result.current).toBe("macos");

    (type as any).mockReturnValueOnce("linux");
    expect(renderHook(() => useOs()).result.current).toBe("linux");

    (type as any).mockReturnValueOnce("freebsd");
    expect(renderHook(() => useOs()).result.current).toBe("other");

    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    (type as any).mockImplementationOnce(() => {
      throw new Error("OS error");
    });
    expect(renderHook(() => useOs()).result.current).toBe("windows");
    errSpy.mockRestore();
  });
});

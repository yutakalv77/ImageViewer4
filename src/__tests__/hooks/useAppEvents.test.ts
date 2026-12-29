import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useAppEvents } from "../../hooks/useAppEvents";

describe("useAppEvents hook", () => {
  const createMockHandlers = () => ({
    closeViewer: vi.fn(),
    onLoadDirectory: vi.fn(),
    onGoUp: vi.fn(),
    onGoBack: vi.fn(),
    onGoForward: vi.fn(),
    onUpdateViewMode: vi.fn(),
    onSetIsSettingsOpen: vi.fn(),
    onSetIsFavoritesOpen: vi.fn(),
    onSetIsIntervalDialogOpen: vi.fn(),
    onCloseInfoModal: vi.fn(),
  });

  const defaultState = {
    isViewerOpen: false,
    viewMode: "single" as const,
    isSettingsOpen: false,
    isFavoritesOpen: false,
    isIntervalDialogOpen: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ギャラリー表示時、Backspaceキーで onGoUp が呼ばれること", () => {
    const handlers = createMockHandlers();
    renderHook(() => useAppEvents(handlers, defaultState));

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace" }));
    });

    expect(handlers.onGoUp).toHaveBeenCalledTimes(1);
  });

  it("ギャラリー表示時、input要素フォーカス中（リネーム中等）はBackspaceキーで onGoUp が呼ばれないこと", () => {
    const handlers = createMockHandlers();
    renderHook(() => useAppEvents(handlers, defaultState));

    const input = document.createElement("input");
    document.body.appendChild(input);

    act(() => {
      const event = new KeyboardEvent("keydown", { key: "Backspace", bubbles: true });
      input.dispatchEvent(event);
    });

    expect(handlers.onGoUp).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it("ビューワー表示時、Backspaceキーで closeViewer が呼ばれること", () => {
    const handlers = createMockHandlers();
    renderHook(() =>
      useAppEvents(handlers, { ...defaultState, isViewerOpen: true })
    );

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace" }));
    });

    expect(handlers.closeViewer).toHaveBeenCalledTimes(1);
  });

  it("ビューワー表示時、input要素フォーカス中（リネームダイアログ等）はBackspaceキーで closeViewer が呼ばれないこと", () => {
    const handlers = createMockHandlers();
    renderHook(() =>
      useAppEvents(handlers, { ...defaultState, isViewerOpen: true })
    );

    const input = document.createElement("input");
    document.body.appendChild(input);

    act(() => {
      const event = new KeyboardEvent("keydown", { key: "Backspace", bubbles: true });
      input.dispatchEvent(event);
    });

    expect(handlers.closeViewer).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it("input要素フォーカス中はEscapeキーでも onGoUp や closeViewer が呼ばれないこと", () => {
    const handlers = createMockHandlers();
    renderHook(() => useAppEvents(handlers, defaultState));

    const input = document.createElement("input");
    document.body.appendChild(input);

    act(() => {
      const event = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
      input.dispatchEvent(event);
    });

    expect(handlers.onGoUp).not.toHaveBeenCalled();
    expect(handlers.closeViewer).not.toHaveBeenCalled();
    document.body.removeChild(input);
  });

  it("ImageInfoModal表示中、Escapeキーで onCloseInfoModal が呼ばれ onGoUp が呼ばれないこと", () => {
    const handlers = createMockHandlers();
    renderHook(() =>
      useAppEvents(handlers, { ...defaultState, selectedInfoPath: "C:/photos/test.jpg" })
    );

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(handlers.onCloseInfoModal).toHaveBeenCalledTimes(1);
    expect(handlers.onGoUp).not.toHaveBeenCalled();
  });

  it("ビューワー表示時、EscapeキーはuseViewerShortcutsへ委譲しuseAppEventsではcloseViewerを呼ばないこと", () => {
    const handlers = createMockHandlers();
    renderHook(() =>
      useAppEvents(handlers, { ...defaultState, isViewerOpen: true })
    );

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(handlers.closeViewer).not.toHaveBeenCalled();
  });

  it("ドラッグアンドドロップ時に onLoadDirectory が呼ばれること", () => {
    let dropHandler: ((event: any) => void) | null = null;
    const mockWin = getCurrentWindow() as any;
    mockWin.onDragDropEvent.mockImplementationOnce((cb: any) => {
      dropHandler = cb;
      return Promise.resolve(() => {});
    });

    const handlers = createMockHandlers();
    renderHook(() => useAppEvents(handlers, defaultState));

    act(() => {
      dropHandler?.({ payload: { type: "drop", paths: ["C:/dropped/folder.lnk"] } });
    });

    expect(handlers.onLoadDirectory).toHaveBeenCalledWith("C:/dropped/folder.lnk");
  });

  it("マウスサイドボタン（戻る/進む）と Alt+矢印キーが画面状態に応じて動作すること", () => {
    const handlers = createMockHandlers();
    const { rerender } = renderHook(
      ({ isViewerOpen }) => useAppEvents(handlers, { ...defaultState, isViewerOpen }),
      { initialProps: { isViewerOpen: false } }
    );

    act(() => {
      window.dispatchEvent(new MouseEvent("mouseup", { button: 3 }));
      window.dispatchEvent(new MouseEvent("mouseup", { button: 4 }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true }));
    });

    expect(handlers.onGoBack).toHaveBeenCalledTimes(2);
    expect(handlers.onGoForward).toHaveBeenCalledTimes(2);

    rerender({ isViewerOpen: true });

    act(() => {
      window.dispatchEvent(new MouseEvent("mouseup", { button: 3 }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "m" }));
    });

    expect(handlers.closeViewer).toHaveBeenCalledTimes(1);
    expect(handlers.onUpdateViewMode).toHaveBeenCalledWith("spread");
  });
});

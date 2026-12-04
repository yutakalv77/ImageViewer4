import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { getCurrentWindow, currentMonitor, primaryMonitor } from "@tauri-apps/api/window";
import { PhysicalPosition, PhysicalSize } from "@tauri-apps/api/dpi";
import { useOs } from "./useOs";
import {
  calculateVerticalFitBounds,
  PrevVerticalBounds,
  WindowBounds,
  WorkArea,
} from "../utils/windowBoundsUtils";

interface SharedWindowState {
  isMaximized: boolean;
  isFullscreen: boolean;
}

let sharedWindowState: SharedWindowState = {
  isMaximized: false,
  isFullscreen: false,
};
const stateSubscribers = new Set<(state: SharedWindowState) => void>();
let activeSubscriberCount = 0;
let storeEpoch = 0;
let teardownSharedListeners: (() => void) | null = null;

function notifyWindowStateSubscribers() {
  for (const listener of stateSubscribers) {
    listener(sharedWindowState);
  }
}

function setSharedMaximized(isMaximized: boolean) {
  if (sharedWindowState.isMaximized === isMaximized) return;
  sharedWindowState = { ...sharedWindowState, isMaximized };
  notifyWindowStateSubscribers();
}

function setSharedFullscreen(isFullscreen: boolean) {
  if (sharedWindowState.isFullscreen === isFullscreen) return;
  sharedWindowState = { ...sharedWindowState, isFullscreen };
  notifyWindowStateSubscribers();
}

async function syncSharedWindowState() {
  const epochAtStart = storeEpoch;
  const appWindow = getCurrentWindow();
  try {
    const [maximized, fullscreen] = await Promise.all([
      appWindow?.isMaximized ? appWindow.isMaximized() : Promise.resolve(false),
      appWindow?.isFullscreen ? appWindow.isFullscreen() : Promise.resolve(false),
    ]);
    if (epochAtStart !== storeEpoch || activeSubscriberCount === 0) {
      return;
    }
    if (
      sharedWindowState.isMaximized !== maximized ||
      sharedWindowState.isFullscreen !== fullscreen
    ) {
      sharedWindowState = { isMaximized: maximized, isFullscreen: fullscreen };
      notifyWindowStateSubscribers();
    }
  } catch {
    if (epochAtStart !== storeEpoch || activeSubscriberCount === 0) {
      return;
    }
    if (typeof document !== "undefined") {
      setSharedFullscreen(!!document.fullscreenElement);
    }
  }
}

function ensureSharedListeners() {
  if (teardownSharedListeners) return;

  const appWindow = getCurrentWindow();
  let cancelled = false;
  let unlistenFn: (() => void) | undefined;

  syncSharedWindowState();

  if (appWindow?.onResized) {
    appWindow
      .onResized(() => {
        syncSharedWindowState();
      })
      .then((fn) => {
        if (cancelled) {
          fn();
        } else {
          unlistenFn = fn;
        }
      })
      .catch(() => {});
  }

  const handleFullscreenChange = () => {
    if (typeof document !== "undefined") {
      setSharedFullscreen(!!document.fullscreenElement);
    }
  };
  document.addEventListener("fullscreenchange", handleFullscreenChange);

  teardownSharedListeners = () => {
    cancelled = true;
    storeEpoch += 1;
    if (unlistenFn) {
      unlistenFn();
      unlistenFn = undefined;
    }
    document.removeEventListener("fullscreenchange", handleFullscreenChange);
    sharedWindowState = { isMaximized: false, isFullscreen: false };
    teardownSharedListeners = null;
  };
}

export function useWindow() {
  const [windowState, setWindowState] = useState<SharedWindowState>(sharedWindowState);
  const prevVerticalBoundsRef = useRef<PrevVerticalBounds | null>(null);
  const os = useOs();
  const appWindow = useMemo(() => getCurrentWindow(), []);

  useEffect(() => {
    stateSubscribers.add(setWindowState);
    activeSubscriberCount += 1;
    ensureSharedListeners();
    setWindowState(sharedWindowState);

    return () => {
      stateSubscribers.delete(setWindowState);
      activeSubscriberCount = Math.max(0, activeSubscriberCount - 1);
      if (activeSubscriberCount === 0 && teardownSharedListeners) {
        teardownSharedListeners();
      }
    };
  }, []);

  const { isMaximized, isFullscreen } = windowState;

  const handleDrag = useCallback(async (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    // ダブルクリック（e.detail > 1）時はドラッグ処理を実行せず、onDoubleClick に委譲する
    if (e.detail > 1) return;
    
    try {
      if (typeof appWindow?.startDragging === "function") {
        await appWindow.startDragging();
      }
    } catch (err) {
      console.error("Failed to start dragging:", err);
    }
  }, [appWindow]);

  const toggleMaximize = useCallback(async () => {
    try {
      if (typeof appWindow?.isMaximized === "function") {
        const maximized = await appWindow.isMaximized();
        if (maximized) {
          if (typeof appWindow.unmaximize === "function") {
            await appWindow.unmaximize();
          }
          setSharedMaximized(false);
        } else {
          if (typeof appWindow.maximize === "function") {
            await appWindow.maximize();
          }
          setSharedMaximized(true);
        }
      } else {
        setSharedMaximized(!sharedWindowState.isMaximized);
      }
    } catch (err) {
      console.error("Failed to toggle maximize:", err);
    }
  }, [appWindow]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (appWindow.isFullscreen && appWindow.setFullscreen) {
        const isFull = await appWindow.isFullscreen();
        await appWindow.setFullscreen(!isFull);
        setSharedFullscreen(!isFull);
      } else if (typeof document !== "undefined") {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          setSharedFullscreen(true);
        } else {
          await document.exitFullscreen();
          setSharedFullscreen(false);
        }
      }
    } catch (e) {
      console.error("Failed to toggle fullscreen:", e);
    }
  }, [appWindow]);

  const setFullscreen = useCallback(async (enable: boolean) => {
    try {
      if (appWindow.setFullscreen) {
        await appWindow.setFullscreen(enable);
        setSharedFullscreen(enable);
      } else if (typeof document !== "undefined") {
        if (enable && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          setSharedFullscreen(true);
        } else if (!enable && document.fullscreenElement) {
          await document.exitFullscreen();
          setSharedFullscreen(false);
        }
      }
    } catch (e) {
      console.error("Failed to set fullscreen:", e);
    }
  }, [appWindow]);

  const toggleVerticalMaximize = useCallback(async () => {
    try {
      if (isMaximized || isFullscreen) return;

      let workArea: WorkArea | null = null;
      let monitor = typeof currentMonitor === "function" ? await currentMonitor() : null;
      if (!monitor && typeof primaryMonitor === "function") {
        monitor = await primaryMonitor();
      }

      if (monitor?.workArea) {
        workArea = {
          x: monitor.workArea.position.x,
          y: monitor.workArea.position.y,
          width: monitor.workArea.size.width,
          height: monitor.workArea.size.height,
        };
      }

      if (!workArea) {
        return;
      }

      const [pos, size] = await Promise.all([
        typeof appWindow?.outerPosition === "function" ? appWindow.outerPosition() : Promise.resolve(null),
        typeof appWindow?.outerSize === "function" ? appWindow.outerSize() : Promise.resolve(null),
      ]);

      if (!pos || !size) return;

      const currentBounds: WindowBounds = {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
      };

      const result = calculateVerticalFitBounds(
        currentBounds,
        workArea,
        prevVerticalBoundsRef.current
      );

      prevVerticalBoundsRef.current = result.nextPrevBounds;

      if (result.action === "restore") {
        // 復元（縮小）時は先にサイズを小さくしてから位置を移動し、画面下端へのはみ出しを防止
        if (typeof appWindow?.setSize === "function") {
          await appWindow.setSize(new PhysicalSize(result.nextBounds.width, result.nextBounds.height));
        }
        if (typeof appWindow?.setPosition === "function") {
          await appWindow.setPosition(new PhysicalPosition(result.nextBounds.x, result.nextBounds.y));
        }
      } else {
        // 垂直フィット（拡大）時は先に上端へ移動してから高さを広げ、画面下端へのはみ出しを防止
        if (typeof appWindow?.setPosition === "function") {
          await appWindow.setPosition(new PhysicalPosition(result.nextBounds.x, result.nextBounds.y));
        }
        if (typeof appWindow?.setSize === "function") {
          await appWindow.setSize(new PhysicalSize(result.nextBounds.width, result.nextBounds.height));
        }
      }
    } catch (err) {
      console.error("Failed to toggle vertical maximize:", err);
    }
  }, [appWindow, isMaximized, isFullscreen]);

  const startResizing = useCallback(async (direction: string) => {
    try {
      if (typeof appWindow?.startResizeDragging === "function") {
        // @ts-ignore
        await appWindow.startResizeDragging(direction);
      }
    } catch (err) {
      console.error("Failed to start resizing:", err);
    }
  }, [appWindow]);

  const minimize = useCallback(async () => {
    try {
      if (typeof appWindow?.minimize === "function") {
        await appWindow.minimize();
      }
    } catch (err) {
      console.error("Failed to minimize window:", err);
    }
  }, [appWindow]);

  const close = useCallback(async () => {
    try {
      if (typeof appWindow?.close === "function") {
        await appWindow.close();
      }
    } catch (err) {
      console.error("Failed to close window:", err);
    }
  }, [appWindow]);

  return {
    os,
    isMaximized,
    isFullscreen,
    handleDrag,
    toggleMaximize,
    toggleVerticalMaximize,
    toggleFullscreen,
    setFullscreen,
    startResizing,
    minimize,
    close,
    appWindow
  };
}

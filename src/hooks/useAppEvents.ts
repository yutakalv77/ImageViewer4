import { useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTargetEditable } from "../utils/domUtils";

interface AppEventHandlers {
  closeViewer: () => void;
  onLoadDirectory: (path: string) => void;
  onGoUp: () => void;
  onGoBack: () => void;
  onGoForward: () => void;
  onUpdateViewMode: (mode: "single" | "spread") => void;
  onSetIsSettingsOpen: (open: boolean) => void;
  onSetIsFavoritesOpen: (open: boolean) => void;
  onSetIsIntervalDialogOpen: (open: boolean) => void;
  onCloseInfoModal?: () => void;
}

interface AppState {
  isViewerOpen: boolean;
  viewMode: "single" | "spread";
  isSettingsOpen: boolean;
  isFavoritesOpen: boolean;
  isIntervalDialogOpen: boolean;
  selectedInfoPath?: string | null;
}

export function useAppEvents(handlers: AppEventHandlers, state: AppState) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const stateRef = useRef(state);
  stateRef.current = state;

  // Drag and Drop
  useEffect(() => {
    let active = true;
    const unlisten = getCurrentWindow().onDragDropEvent((event) => {
      if (!active) return;
      if (event.payload.type === 'drop' && event.payload.paths.length > 0) {
        handlersRef.current.onLoadDirectory(event.payload.paths[0]);
      }
    });
    return () => {
      active = false;
      unlisten.then(fn => fn()).catch(() => {});
    };
  }, []);

  // Mouse Side Buttons
  useEffect(() => {
    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 3) {
        if (stateRef.current.isViewerOpen) {
          e.preventDefault();
          e.stopPropagation();
          handlersRef.current.closeViewer();
        } else {
          handlersRef.current.onGoBack();
        }
      }
      else if (e.button === 4) {
        if (!stateRef.current.isViewerOpen) {
          handlersRef.current.onGoForward();
        }
      }
    };
    window.addEventListener("mouseup", handleMouseUp);
    return () => window.removeEventListener("mouseup", handleMouseUp);
  }, []);

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = async (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        try {
          const win = getCurrentWindow();
          if (win.isFullscreen && win.setFullscreen) {
            const isFull = await win.isFullscreen();
            await win.setFullscreen(!isFull);
          }
        } catch (err) {
          console.error("Failed to toggle fullscreen on F11:", err);
        }
        return;
      }

      // 入力フォーム操作中（リネーム・検索・モーダル等）はグローバルショートカット（Backspaceでの戻る・移動等）を抑止
      if (isTargetEditable(e.target)) {
        return;
      }

      const currentState = stateRef.current;
      const currentHandlers = handlersRef.current;

      if (currentState.selectedInfoPath || currentState.isSettingsOpen || currentState.isFavoritesOpen || currentState.isIntervalDialogOpen) {
        if (e.key === "Escape") {
          currentHandlers.onSetIsSettingsOpen(false);
          currentHandlers.onSetIsFavoritesOpen(false);
          currentHandlers.onSetIsIntervalDialogOpen(false);
          currentHandlers.onCloseInfoModal?.();
        }
        return;
      }

      if (currentState.isViewerOpen) {
        if (document.querySelector(".settings-overlay, .settings-window-overlay, .image-info-overlay, .rename-modal-overlay, .modal-overlay, .menu-dropdown, .context-menu")) {
          return;
        }
        const hasModifier = e.ctrlKey || e.altKey || e.metaKey;
        if (!hasModifier && e.key.toLowerCase() === "f") {
          try {
            const win = getCurrentWindow();
            if (win.isFullscreen && win.setFullscreen) {
              const isFull = await win.isFullscreen();
              await win.setFullscreen(!isFull);
            }
          } catch {}
        } else if (e.key === "Backspace") {
          currentHandlers.closeViewer();
        } else if (!hasModifier && e.key.toLowerCase() === "m") {
          currentHandlers.onUpdateViewMode(currentState.viewMode === "single" ? "spread" : "single");
        }
      } else {
        if (e.key === "Escape") {
          // メニューバーのドロップダウンやコンテキストメニューが開いている場合は onGoUp を抑止
          if (document.querySelector(".menu-dropdown, .context-menu")) {
            return;
          }
          try {
            const win = getCurrentWindow();
            if (win.isFullscreen && win.setFullscreen) {
              const isFull = await win.isFullscreen();
              if (isFull) {
                await win.setFullscreen(false);
                return;
              }
            }
          } catch {}
          currentHandlers.onGoUp();
        } else if (e.key === "Backspace") {
          currentHandlers.onGoUp();
        } else if (e.altKey && e.key === "ArrowLeft") {
          currentHandlers.onGoBack();
        } else if (e.altKey && e.key === "ArrowRight") {
          currentHandlers.onGoForward();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}

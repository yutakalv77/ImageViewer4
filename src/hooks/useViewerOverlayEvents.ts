import { useCallback, useEffect, useRef } from "react";
import { DOUBLE_CLICK_DELAY_MS } from "../utils/zoomPanUtils";
import {
  evaluateWheelNavigation,
  normalizeWheelDeltaY,
  WheelNavigationState,
} from "../utils/viewerUtils";

export interface UseViewerOverlayEventsOptions {
  isMagnifierActive: boolean;
  isZoomed: boolean;
  hasDragged: boolean;
  clearHasDragged: () => void;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
  sharedClickTimerRef?: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  magnifier: {
    handleWheel: (e: React.WheelEvent<HTMLDivElement>) => boolean;
    handleMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
  };
  zoomPan: {
    handleWheel: (e: React.WheelEvent<HTMLDivElement>) => boolean;
    handleMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
    handleDoubleClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  };
}

export interface UseViewerOverlayEventsReturn {
  handleOverlayClick: () => void;
  handleOverlayDoubleClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleWheel: (e: React.WheelEvent<HTMLDivElement>) => void;
}

/**
 * Custom hook to handle overlay mouse and wheel events in ImageViewer
 */
export function useViewerOverlayEvents({
  isMagnifierActive,
  isZoomed,
  hasDragged,
  clearHasDragged,
  onClose,
  onNext,
  onPrev,
  sharedClickTimerRef,
  magnifier,
  zoomPan,
}: UseViewerOverlayEventsOptions): UseViewerOverlayEventsReturn {
  const wheelStateRef = useRef<WheelNavigationState>({
    lastWheelTime: 0,
    accumulatedDelta: 0,
    lastInputTime: 0,
  });
  const localClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickTimerRef = sharedClickTimerRef ?? localClickTimerRef;

  // Cleanup pending overlay click timer on unmount
  useEffect(() => {
    return () => {
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
    };
  }, [clickTimerRef]);

  const handleBaseWheel = useCallback(
    (e: React.WheelEvent) => {
      const now = Date.now();
      const deltaY = normalizeWheelDeltaY(e);
      const { direction, nextState } = evaluateWheelNavigation(
        deltaY,
        now,
        wheelStateRef.current
      );
      wheelStateRef.current = nextState;

      if (direction === "next") {
        onNext();
      } else if (direction === "prev") {
        onPrev();
      }
    },
    [onNext, onPrev]
  );

  const magnifierHandleWheel = magnifier.handleWheel;
  const magnifierHandleMouseMove = magnifier.handleMouseMove;
  const zoomPanHandleWheel = zoomPan.handleWheel;
  const zoomPanHandleDoubleClick = zoomPan.handleDoubleClick;

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (magnifierHandleWheel(e)) return;
      if (zoomPanHandleWheel(e)) return;
      handleBaseWheel(e);
    },
    [magnifierHandleWheel, zoomPanHandleWheel, handleBaseWheel]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      magnifierHandleMouseMove(e);
    },
    [magnifierHandleMouseMove]
  );

  const handleOverlayClick = useCallback(() => {
    if (isMagnifierActive) return;
    if (hasDragged) {
      clearHasDragged();
      return;
    }
    if (isZoomed) {
      return;
    }

    if (clickTimerRef.current) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }

    clickTimerRef.current = setTimeout(() => {
      clickTimerRef.current = null;
      onClose();
    }, DOUBLE_CLICK_DELAY_MS);
  }, [isMagnifierActive, hasDragged, isZoomed, clearHasDragged, onClose]);

  const handleOverlayDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      zoomPanHandleDoubleClick(e);
    },
    [zoomPanHandleDoubleClick]
  );

  return {
    handleOverlayClick,
    handleOverlayDoubleClick,
    handleMouseMove,
    handleWheel,
  };
}

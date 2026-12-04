import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import {
  DEFAULT_ZOOM,
  DEFAULT_LENS_SIZE,
  stepZoom,
  stepLensSize,
  findViewerImageElement,
  getContainedImageRect,
  RectLike,
} from "../utils/magnifierUtils";
import { ImageTransform } from "../utils/transformUtils";

export interface UseMagnifierReturn {
  isMagnifierActive: boolean;
  zoom: number;
  lensSize: number;
  cursorPos: { x: number; y: number };
  activeImageSrc: string | null;
  activeImageRect: RectLike | null;
  containerRect: { width: number; height: number } | null;
  toggleMagnifier: () => void;
  setMagnifierActive: (active: boolean) => void;
  resetActiveImage: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  increaseLensSize: () => void;
  decreaseLensSize: () => void;
  handleMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleWheel: (e: React.WheelEvent<HTMLDivElement>) => boolean;
}

interface MagnifierPointerState {
  cursorPos: { x: number; y: number };
  activeImageSrc: string | null;
  activeImageRect: RectLike | null;
  containerRect: { width: number; height: number } | null;
}

function resolveContainedRect(
  imgEl: HTMLImageElement,
  cRect: DOMRect,
  isQuarterRotated: boolean
): RectLike {
  const rawRect = imgEl.getBoundingClientRect();
  const natW = isQuarterRotated
    ? (imgEl.naturalHeight || rawRect.height)
    : (imgEl.naturalWidth || rawRect.width);
  const natH = isQuarterRotated
    ? (imgEl.naturalWidth || rawRect.width)
    : (imgEl.naturalHeight || rawRect.height);

  return getContainedImageRect(
    {
      left: rawRect.left - cRect.left,
      top: rawRect.top - cRect.top,
      width: rawRect.width,
      height: rawRect.height,
    },
    natW,
    natH
  );
}

/**
 * Custom hook to manage state and interactions for the magnifier loupe.
 */
export function useMagnifier(
  containerRef: React.RefObject<HTMLDivElement | null>,
  activeKey?: any,
  transform?: ImageTransform
): UseMagnifierReturn {
  const [isMagnifierActive, setMagnifierActive] = useState(false);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);
  const [lensSize, setLensSize] = useState(DEFAULT_LENS_SIZE);
  const [pointerState, setPointerState] = useState<MagnifierPointerState>({
    cursorPos: { x: 0, y: 0 },
    activeImageSrc: null,
    activeImageRect: null,
    containerRect: null,
  });

  const isQuarterRotated = transform ? transform.rotation % 180 !== 0 : false;
  const isQuarterRotatedRef = useRef(isQuarterRotated);
  isQuarterRotatedRef.current = isQuarterRotated;

  // Sync active image & container rect (used on activation, page change, image load, and transform transition end)
  const syncActiveImage = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const cRect = container.getBoundingClientRect();
    const imgEl =
      findViewerImageElement(
        cRect.left + pointerStateRef.current.cursorPos.x,
        cRect.top + pointerStateRef.current.cursorPos.y,
        container
      ) || container.querySelector<HTMLImageElement>("img.viewer-image");
    const src = imgEl ? (imgEl.currentSrc || imgEl.src) : null;
    const containedRect = imgEl && src
      ? resolveContainedRect(imgEl, cRect, isQuarterRotatedRef.current)
      : null;

    setPointerState((prev) => ({
      cursorPos:
        prev.cursorPos.x === 0 && prev.cursorPos.y === 0
          ? { x: cRect.width / 2, y: cRect.height / 2 }
          : prev.cursorPos,
      containerRect: { width: cRect.width, height: cRect.height },
      activeImageSrc: src,
      activeImageRect: containedRect,
    }));
  }, [containerRef]);

  const pointerStateRef = useRef(pointerState);
  pointerStateRef.current = pointerState;

  // Keep active image synchronized when magnifier is active, page changes, rotation changes, or image finishes loading/transitioning
  useEffect(() => {
    if (!isMagnifierActive) return;

    syncActiveImage();
    const rafId = typeof requestAnimationFrame !== "undefined"
      ? requestAnimationFrame(() => syncActiveImage())
      : null;

    const container = containerRef.current;
    if (!container) {
      return () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
      };
    }

    const handleImageLoad = (e: Event) => {
      if ((e.target as HTMLElement | null)?.classList?.contains("viewer-image")) {
        syncActiveImage();
      }
    };
    const handleTransitionEnd = (e: TransitionEvent) => {
      if (e.propertyName === "transform") {
        syncActiveImage();
      }
    };

    container.addEventListener("load", handleImageLoad, true);
    container.addEventListener("transitionend", handleTransitionEnd);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      container.removeEventListener("load", handleImageLoad, true);
      container.removeEventListener("transitionend", handleTransitionEnd);
    };
  }, [isMagnifierActive, activeKey, isQuarterRotated, containerRef, syncActiveImage]);

  const toggleMagnifier = useCallback(() => {
    setMagnifierActive((prev) => !prev);
  }, []);

  const resetActiveImage = useCallback(() => {
    setPointerState((prev) => ({
      ...prev,
      activeImageSrc: null,
      activeImageRect: null,
    }));
  }, []);

  const zoomIn = useCallback(() => {
    setZoom((prev) => stepZoom(prev, 1));
  }, []);

  const zoomOut = useCallback(() => {
    setZoom((prev) => stepZoom(prev, -1));
  }, []);

  const increaseLensSize = useCallback(() => {
    setLensSize((prev) => stepLensSize(prev, 1));
  }, []);

  const decreaseLensSize = useCallback(() => {
    setLensSize((prev) => stepLensSize(prev, -1));
  }, []);

  const moveRafRef = useRef<number | null>(null);
  const lastMoveCoordsRef = useRef<{ clientX: number; clientY: number } | null>(null);

  useEffect(() => {
    if (!isMagnifierActive && moveRafRef.current !== null) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
  }, [isMagnifierActive]);

  useEffect(() => {
    return () => {
      if (moveRafRef.current !== null) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
    };
  }, []);

  // Update image under cursor in a single rAF-throttled batched state update
  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isMagnifierActive) return;

      lastMoveCoordsRef.current = { clientX: e.clientX, clientY: e.clientY };

      const applyMove = () => {
        moveRafRef.current = null;
        const coords = lastMoveCoordsRef.current;
        const container = containerRef.current;
        if (!coords || !container) return;

        const cRect = container.getBoundingClientRect();
        const { clientX, clientY } = coords;

        const imgEl = findViewerImageElement(clientX, clientY, container);
        const src = imgEl ? (imgEl.currentSrc || imgEl.src) : null;
        const containedRect = imgEl && src
          ? resolveContainedRect(imgEl, cRect, isQuarterRotatedRef.current)
          : null;

        setPointerState((prev) => ({
          cursorPos: {
            x: clientX - cRect.left,
            y: clientY - cRect.top,
          },
          containerRect: { width: cRect.width, height: cRect.height },
          activeImageSrc: src ?? prev.activeImageSrc,
          activeImageRect: containedRect ?? prev.activeImageRect,
        }));
      };

      if (typeof requestAnimationFrame === "undefined") {
        applyMove();
        return;
      }
      if (moveRafRef.current === null) {
        moveRafRef.current = requestAnimationFrame(applyMove);
      }
    },
    [isMagnifierActive, containerRef]
  );

  // Wheel handling: Ctrl+Wheel for zoom, Shift+Wheel for lens size
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>): boolean => {
      if (!isMagnifierActive) return false;

      if (e.ctrlKey) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? 1 : -1;
        setZoom((prev) => stepZoom(prev, delta));
        return true;
      }

      if (e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? 1 : -1;
        setLensSize((prev) => stepLensSize(prev, delta));
        return true;
      }

      return false;
    },
    [isMagnifierActive]
  );

  return useMemo(
    () => ({
      isMagnifierActive,
      zoom,
      lensSize,
      cursorPos: pointerState.cursorPos,
      activeImageSrc: pointerState.activeImageSrc,
      activeImageRect: pointerState.activeImageRect,
      containerRect: pointerState.containerRect,
      toggleMagnifier,
      setMagnifierActive,
      resetActiveImage,
      zoomIn,
      zoomOut,
      increaseLensSize,
      decreaseLensSize,
      handleMouseMove,
      handleWheel,
    }),
    [
      isMagnifierActive,
      zoom,
      lensSize,
      pointerState,
      toggleMagnifier,
      setMagnifierActive,
      resetActiveImage,
      zoomIn,
      zoomOut,
      increaseLensSize,
      decreaseLensSize,
      handleMouseMove,
      handleWheel,
    ]
  );
}

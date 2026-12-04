import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import {
  Point,
  Size,
  FIT_ZOOM_SCALE,
  calculateWheelZoom,
  calculateStepZoom,
  calculateZoomOffset,
  clampOffset,
  calculateActualSizeScale,
  isDragThresholdExceeded,
} from "../utils/zoomPanUtils";

export interface UseZoomPanOptions {
  containerRef: React.RefObject<HTMLDivElement | null>;
  activeKey?: any;
  enabled?: boolean;
}

export interface UseZoomPanReturn {
  scale: number;
  offset: Point;
  isZoomed: boolean;
  isDragging: boolean;
  hasDragged: boolean;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  setActualSize: (centerPos?: Point, targetImgEl?: HTMLImageElement | null) => void;
  toggleActualSize: (centerPos?: Point, targetImgEl?: HTMLImageElement | null) => void;
  handleWheel: (e: React.WheelEvent<HTMLDivElement>) => boolean;
  handleMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleMouseUp: (e: React.MouseEvent<HTMLDivElement>) => void;
  handleDoubleClick: (e: React.MouseEvent<HTMLDivElement>) => void;
  clearHasDragged: () => void;
}

/**
 * Custom hook to manage full-image zooming and panning (mouse drag, wheel zoom, double-click)
 */
export function useZoomPan({
  containerRef,
  activeKey,
  enabled = true,
}: UseZoomPanOptions): UseZoomPanReturn {
  const [scale, setScale] = useState<number>(FIT_ZOOM_SCALE);
  const [offset, setOffset] = useState<Point>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [hasDragged, setHasDragged] = useState<boolean>(false);

  // References for drag interaction to avoid re-renders during drag tracking
  const dragStartRef = useRef<Point>({ x: 0, y: 0 });
  const initialOffsetRef = useRef<Point>({ x: 0, y: 0 });
  const hasDraggedRef = useRef<boolean>(false);

  // Reset zoom & pan when image changes (e.g. index/path)
  useEffect(() => {
    setScale(FIT_ZOOM_SCALE);
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setHasDragged(false);
    hasDraggedRef.current = false;
  }, [activeKey]);

  const getContainerSize = useCallback((): Size => {
    const container = containerRef.current;
    if (!container) {
      return { width: window.innerWidth, height: window.innerHeight };
    }
    const rect = container.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  }, [containerRef]);

  const isZoomed = useMemo(() => scale > 1.01, [scale]);

  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const isDraggingRef = useRef(isDragging);
  isDraggingRef.current = isDragging;
  const getContainerSizeRef = useRef(getContainerSize);
  getContainerSizeRef.current = getContainerSize;

  const resetZoom = useCallback(() => {
    setScale(FIT_ZOOM_SCALE);
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setHasDragged(false);
    hasDraggedRef.current = false;
  }, []);

  const zoomIn = useCallback(() => {
    if (!enabled) return;
    const containerSize = getContainerSize();
    const result = calculateStepZoom(scaleRef.current, offsetRef.current, containerSize, "in");
    setScale(result.scale);
    setOffset(result.offset);
  }, [enabled, getContainerSize]);

  const zoomOut = useCallback(() => {
    if (!enabled) return;
    const containerSize = getContainerSize();
    const result = calculateStepZoom(scaleRef.current, offsetRef.current, containerSize, "out");
    setScale(result.scale);
    setOffset(result.offset);
    if (result.scale <= 1.01) {
      hasDraggedRef.current = false;
      setHasDragged(false);
    }
  }, [enabled, getContainerSize]);

  const getActualScale = useCallback(
    (targetImgEl?: HTMLImageElement | null): number => {
      const resolveFromImg = (imgEl: HTMLImageElement): number => {
        // getBoundingClientRect().width reflects CSS rotation & fitScale, plus current zoomPan scale
        const rect = imgEl.getBoundingClientRect();
        const currentScale = scaleRef.current > 0 ? scaleRef.current : 1;
        const unzoomedRenderedWidth = rect.width / currentScale;
        // If rotated 90/270 deg, naturalHeight corresponds to rendered width
        const isRotatedQuarter =
          imgEl.style.transform.includes("90deg") || imgEl.style.transform.includes("270deg");
        const naturalDisplayWidth = isRotatedQuarter ? imgEl.naturalHeight : imgEl.naturalWidth;
        if (naturalDisplayWidth > 0 && unzoomedRenderedWidth > 0) {
          return calculateActualSizeScale(naturalDisplayWidth, unzoomedRenderedWidth, 2.0);
        }
        return calculateActualSizeScale(imgEl.naturalWidth, imgEl.clientWidth, 2.0);
      };

      if (targetImgEl && targetImgEl.naturalWidth > 0 && targetImgEl.clientWidth > 0) {
        return resolveFromImg(targetImgEl);
      }
      const container = containerRef.current;
      if (!container) return 2.0;
      const imgEl = container.querySelector<HTMLImageElement>("img.viewer-image");
      if (imgEl) {
        return resolveFromImg(imgEl);
      }
      return 2.0;
    },
    [containerRef]
  );

  const setActualSize = useCallback(
    (centerPos?: Point, targetImgEl?: HTMLImageElement | null) => {
      if (!enabled) return;
      const container = containerRef.current;
      if (!container) return;

      const targetScale = getActualScale(targetImgEl);
      const containerSize = getContainerSize();

      if (centerPos) {
        const newOffset = clampOffset(
          calculateZoomOffset(scaleRef.current, targetScale, offsetRef.current, centerPos),
          targetScale,
          containerSize
        );
        setScale(targetScale);
        setOffset(newOffset);
      } else {
        setScale(targetScale);
        setOffset({ x: 0, y: 0 });
      }
    },
    [enabled, containerRef, getActualScale, getContainerSize]
  );

  const toggleActualSize = useCallback(
    (centerPos?: Point, targetImgEl?: HTMLImageElement | null) => {
      if (!enabled) return;
      if (scaleRef.current > 1.05) {
        resetZoom();
      } else {
        setActualSize(centerPos, targetImgEl);
      }
    },
    [enabled, resetZoom, setActualSize]
  );

  // Wheel zoom with Ctrl key
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>): boolean => {
      if (!enabled || !e.ctrlKey) {
        return false;
      }

      e.preventDefault();
      e.stopPropagation();

      const container = containerRef.current;
      const containerSize = getContainerSize();
      const rect = container
        ? container.getBoundingClientRect()
        : { left: 0, top: 0, width: containerSize.width, height: containerSize.height };

      const cursorPos: Point = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };

      const result = calculateWheelZoom(scaleRef.current, offsetRef.current, cursorPos, containerSize, e.deltaY);
      setScale(result.scale);
      setOffset(result.offset);
      if (result.scale <= 1.01) {
        hasDraggedRef.current = false;
        setHasDragged(false);
      }
      return true;
    },
    [enabled, containerRef, getContainerSize]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!enabled || scaleRef.current <= 1.01 || e.button !== 0) {
        return;
      }

      e.preventDefault();
      dragStartRef.current = { x: e.clientX, y: e.clientY };
      initialOffsetRef.current = { ...offsetRef.current };
      hasDraggedRef.current = false;
      setHasDragged(false);
      setIsDragging(true);
    },
    [enabled]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isDraggingRef.current) return;

      const currentPos = { x: e.clientX, y: e.clientY };
      if (!hasDraggedRef.current && isDragThresholdExceeded(dragStartRef.current, currentPos)) {
        hasDraggedRef.current = true;
        setHasDragged(true);
      }

      const dx = currentPos.x - dragStartRef.current.x;
      const dy = currentPos.y - dragStartRef.current.y;

      const rawOffset: Point = {
        x: initialOffsetRef.current.x + dx,
        y: initialOffsetRef.current.y + dy,
      };

      const containerSize = getContainerSizeRef.current();
      const clamped = clampOffset(rawOffset, scaleRef.current, containerSize);
      setOffset(clamped);
    },
    []
  );

  const handleMouseUp = useCallback(
    (_e?: React.MouseEvent<HTMLDivElement> | MouseEvent) => {
      if (isDraggingRef.current) {
        setIsDragging(false);
      }
    },
    []
  );

  // Track pointer movement and release on window while dragging so leaving the window/header doesn't stick
  useEffect(() => {
    if (!enabled) {
      setIsDragging(false);
      return;
    }
    if (!isDragging) return;

    let dragRafId: number | null = null;
    let latestPos: Point | null = null;

    const applyDragMove = () => {
      dragRafId = null;
      if (!latestPos) return;
      const currentPos = latestPos;
      if (!hasDraggedRef.current && isDragThresholdExceeded(dragStartRef.current, currentPos)) {
        hasDraggedRef.current = true;
        setHasDragged(true);
      }

      const dx = currentPos.x - dragStartRef.current.x;
      const dy = currentPos.y - dragStartRef.current.y;

      const rawOffset: Point = {
        x: initialOffsetRef.current.x + dx,
        y: initialOffsetRef.current.y + dy,
      };

      const containerSize = getContainerSize();
      const clamped = clampOffset(rawOffset, scaleRef.current, containerSize);
      setOffset(clamped);
    };

    const handleWindowMouseMove = (e: MouseEvent) => {
      latestPos = { x: e.clientX, y: e.clientY };
      if (typeof requestAnimationFrame === "undefined") {
        applyDragMove();
        return;
      }
      if (dragRafId === null) {
        dragRafId = requestAnimationFrame(applyDragMove);
      }
    };

    const handleWindowMouseUp = () => {
      if (dragRafId !== null) {
        cancelAnimationFrame(dragRafId);
        dragRafId = null;
      }
      setIsDragging(false);
    };

    window.addEventListener("mousemove", handleWindowMouseMove);
    window.addEventListener("mouseup", handleWindowMouseUp);
    window.addEventListener("blur", handleWindowMouseUp);
    return () => {
      if (dragRafId !== null) {
        cancelAnimationFrame(dragRafId);
      }
      window.removeEventListener("mousemove", handleWindowMouseMove);
      window.removeEventListener("mouseup", handleWindowMouseUp);
      window.removeEventListener("blur", handleWindowMouseUp);
    };
  }, [enabled, isDragging, getContainerSize]);

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!enabled || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();

      if (scaleRef.current > 1.05) {
        // Reset to fit
        resetZoom();
      } else {
        // Zoom in to actual size (100% natural pixels) centered on click position
        const container = containerRef.current;
        const containerSize = getContainerSize();
        const rect = container
          ? container.getBoundingClientRect()
          : { left: 0, top: 0, width: containerSize.width, height: containerSize.height };

        const cursorRelCenter: Point = {
          x: e.clientX - rect.left - containerSize.width / 2,
          y: e.clientY - rect.top - containerSize.height / 2,
        };

        const targetImg = (e.target as HTMLElement | null)?.closest?.("img.viewer-image") as HTMLImageElement | null;
        setActualSize(cursorRelCenter, targetImg);
      }
    },
    [enabled, containerRef, getContainerSize, resetZoom, setActualSize]
  );

  const clearHasDragged = useCallback(() => {
    setHasDragged(false);
    hasDraggedRef.current = false;
  }, []);

  return useMemo(() => ({
    scale,
    offset,
    isZoomed,
    isDragging,
    hasDragged,
    zoomIn,
    zoomOut,
    resetZoom,
    setActualSize,
    toggleActualSize,
    handleWheel,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleDoubleClick,
    clearHasDragged,
  }), [
    scale,
    offset,
    isZoomed,
    isDragging,
    hasDragged,
    zoomIn,
    zoomOut,
    resetZoom,
    setActualSize,
    toggleActualSize,
    handleWheel,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleDoubleClick,
    clearHasDragged,
  ]);
}

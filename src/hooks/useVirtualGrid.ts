import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  calculateGridColumns,
  calculateTotalRows,
  calculateRowHeight,
  calculateTotalHeight,
  calculateVisibleRowRange,
  calculateVisibleItemIndices,
  calculateVirtualPadding,
  calculateItemScrollPosition,
} from "../utils/virtualGridUtils";

export interface UseVirtualGridOptions {
  containerRef: React.RefObject<HTMLElement | null>;
  totalItems: number;
  itemWidth: number;
  estimatedItemHeight?: number;
  gap?: number;
  padding?: number;
  overscanRows?: number;
}

export interface UseVirtualGridResult {
  startIndex: number;
  endIndex: number;
  columns: number;
  totalRows: number;
  totalHeight: number;
  paddingTop: number;
  paddingBottom: number;
  rowHeight: number;
  scrollToIndex: (index: number) => void;
  measureElement: (el: HTMLElement | null) => void;
}

/**
 * Custom hook providing virtual grid calculations and scroll synchronization.
 */
export function useVirtualGrid({
  containerRef,
  totalItems,
  itemWidth,
  estimatedItemHeight,
  gap = 20,
  padding = 20,
  overscanRows = 2,
}: UseVirtualGridOptions): UseVirtualGridResult {
  const [rowRange, setRowRange] = useState({ startRow: 0, endRow: -1 });
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [measuredHeight, setMeasuredHeight] = useState<number | null>(null);

  useEffect(() => {
    setMeasuredHeight(null);
  }, [itemWidth, estimatedItemHeight]);

  const rafIdRef = useRef<number | null>(null);
  const scrollTopRef = useRef(0);

  // Calculate layout metrics
  const columns = useMemo(() => {
    return calculateGridColumns(containerSize.width, itemWidth, gap, padding);
  }, [containerSize.width, itemWidth, gap, padding]);

  const rowHeight = useMemo(() => {
    return calculateRowHeight(itemWidth, measuredHeight ?? estimatedItemHeight);
  }, [itemWidth, measuredHeight, estimatedItemHeight]);

  const totalRows = useMemo(() => {
    return calculateTotalRows(totalItems, columns);
  }, [totalItems, columns]);

  const totalHeight = useMemo(() => {
    return calculateTotalHeight(totalRows, rowHeight, gap, padding);
  }, [totalRows, rowHeight, gap, padding]);

  const layoutParamsRef = useRef({
    effectiveHeight: containerSize.height || 600,
    totalRows,
    rowHeight,
    gap,
    padding,
    overscanRows,
  });
  layoutParamsRef.current = {
    effectiveHeight: containerSize.height || 600,
    totalRows,
    rowHeight,
    gap,
    padding,
    overscanRows,
  };

  const syncRowRange = useCallback((scrollY: number) => {
    scrollTopRef.current = scrollY;
    const p = layoutParamsRef.current;
    const next = calculateVisibleRowRange(
      scrollY,
      p.effectiveHeight,
      p.totalRows,
      p.rowHeight,
      p.gap,
      p.padding,
      p.overscanRows
    );
    setRowRange((prev) =>
      prev.startRow === next.startRow && prev.endRow === next.endRow ? prev : next
    );
  }, []);

  // Recalculate visible row range when layout parameters change
  useEffect(() => {
    const currentScroll = containerRef.current ? containerRef.current.scrollTop : scrollTopRef.current;
    syncRowRange(currentScroll);
  }, [containerRef, containerSize.height, totalRows, rowHeight, gap, padding, overscanRows, syncRowRange]);

  // Synchronize container scroll (only triggers re-render when visible row range actually changes)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onScroll = () => {
      if (rafIdRef.current !== null) return;
      rafIdRef.current = requestAnimationFrame(() => {
        if (containerRef.current) {
          syncRowRange(containerRef.current.scrollTop);
        }
        rafIdRef.current = null;
      });
    };

    syncRowRange(container.scrollTop);
    container.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      container.removeEventListener("scroll", onScroll);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [containerRef, syncRowRange]);

  // Observe container dimensions
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      if (container) {
        const w = container.clientWidth;
        const h = container.clientHeight;
        setContainerSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    };

    updateSize();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => {
        updateSize();
      });
      observer.observe(container);
      return () => observer.disconnect();
    } else {
      window.addEventListener("resize", updateSize);
      return () => window.removeEventListener("resize", updateSize);
    }
  }, [containerRef]);

  const { startRow, endRow } = rowRange;

  const { startIndex, endIndex } = useMemo(() => {
    return calculateVisibleItemIndices(startRow, endRow, columns, totalItems);
  }, [startRow, endRow, columns, totalItems]);

  const { paddingTop, paddingBottom } = useMemo(() => {
    return calculateVirtualPadding(startRow, endRow, totalRows, rowHeight, gap, padding);
  }, [startRow, endRow, totalRows, rowHeight, gap, padding]);

  const scrollToIndex = useCallback(
    (index: number) => {
      const container = containerRef.current;
      if (!container || index < 0 || index >= totalItems) return;

      const newScroll = calculateItemScrollPosition(
        index,
        columns,
        rowHeight,
        container.scrollTop,
        container.clientHeight,
        gap,
        padding
      );

      if (newScroll !== container.scrollTop) {
        container.scrollTop = newScroll;
        syncRowRange(newScroll);
      }
    },
    [containerRef, totalItems, columns, rowHeight, gap, padding, syncRowRange]
  );

  const measureElement = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const h = el.offsetHeight;
    if (h > 0) {
      setMeasuredHeight((prev) => (prev === h ? prev : h));
    }
  }, []);

  return useMemo(() => ({
    startIndex,
    endIndex,
    columns,
    totalRows,
    totalHeight,
    paddingTop,
    paddingBottom,
    rowHeight,
    scrollToIndex,
    measureElement,
  }), [
    startIndex,
    endIndex,
    columns,
    totalRows,
    totalHeight,
    paddingTop,
    paddingBottom,
    rowHeight,
    scrollToIndex,
    measureElement,
  ]);
}

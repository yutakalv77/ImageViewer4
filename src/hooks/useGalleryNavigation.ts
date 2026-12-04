import { useState, useEffect, useRef, useCallback } from "react";
import { EntryItem } from "../types";
import { isTargetEditable } from "../utils/domUtils";

export interface UseGalleryNavigationOptions {
  columns?: number;
  scrollToIndex?: (index: number) => void;
  onDelete?: (entry: EntryItem) => void;
}

export function useGalleryNavigation(
  entries: EntryItem[],
  onEntryClick: (entry: EntryItem) => void,
  options?: UseGalleryNavigationOptions
) {
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [editingIndex, setEditingIndex] = useState(-1);
  const galleryRef = useRef<HTMLDivElement>(null);

  const reset = useCallback(() => {
    setSelectedIndex(-1);
    setEditingIndex(-1);
  }, []);

  // Ensure selectedIndex is within bounds if entries change
  useEffect(() => {
    if (selectedIndex >= entries.length) {
      setSelectedIndex(entries.length > 0 ? entries.length - 1 : -1);
    }
  }, [entries.length, selectedIndex]);

  const latestRef = useRef({
    entries,
    selectedIndex,
    editingIndex,
    onEntryClick,
    options,
  });
  latestRef.current = {
    entries,
    selectedIndex,
    editingIndex,
    onEntryClick,
    options,
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const {
        entries: currentEntries,
        selectedIndex: currentSelected,
        editingIndex: currentEditing,
        onEntryClick: currentOnEntryClick,
        options: currentOptions,
      } = latestRef.current;

      if (currentEditing !== -1) return;
      if (isTargetEditable(e.target)) return;
      if (document.querySelector('.viewer-overlay, .settings-overlay, .settings-window-overlay, .image-info-overlay, .menu-dropdown, .context-menu')) return;
      if (!currentEntries || currentEntries.length === 0) return;

      let nextIndex = currentSelected;

      const getColumnCount = () => {
        if (currentOptions?.columns && currentOptions.columns > 0) return currentOptions.columns;
        if (!galleryRef.current) return 1;
        const style = window.getComputedStyle(galleryRef.current);
        const gridTemplateColumns = style.getPropertyValue('grid-template-columns');
        const cols = gridTemplateColumns.split(/\s+/).filter(c => c !== '').length;
        return Math.max(1, cols);
      };

      if (e.key === "ArrowRight") {
        nextIndex = currentSelected === -1 ? 0 : Math.min(currentSelected + 1, currentEntries.length - 1);
      } else if (e.key === "ArrowLeft") {
        nextIndex = currentSelected === -1 ? 0 : Math.max(currentSelected - 1, 0);
      } else if (e.key === "ArrowDown") {
        const cols = getColumnCount();
        nextIndex = currentSelected === -1 ? 0 : Math.min(currentSelected + cols, currentEntries.length - 1);
      } else if (e.key === "ArrowUp") {
        const cols = getColumnCount();
        nextIndex = currentSelected === -1 ? 0 : Math.max(currentSelected - cols, 0);
      } else if (e.key === "Enter") {
        if (currentSelected >= 0 && currentSelected < currentEntries.length && currentEntries[currentSelected]) {
          currentOnEntryClick(currentEntries[currentSelected]);
        }
        return;
      } else if (e.key === "F2") {
        e.preventDefault();
        const targetIdx = currentSelected >= 0 && currentSelected < currentEntries.length ? currentSelected : (currentEntries.length > 0 ? 0 : -1);
        if (targetIdx !== -1) {
          setSelectedIndex(targetIdx);
          setEditingIndex(targetIdx);
          scrollToIndexRef.current?.(targetIdx);
        }
        return;
      } else if (e.key === "Delete") {
        e.preventDefault();
        if (currentSelected >= 0 && currentSelected < currentEntries.length && currentEntries[currentSelected]) {
          currentOptions?.onDelete?.(currentEntries[currentSelected]);
        }
        return;
      } else {
        return;
      }

      if (nextIndex !== currentSelected) {
        e.preventDefault();
        setSelectedIndex(nextIndex);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const scrollToIndexRef = useRef(options?.scrollToIndex);
  scrollToIndexRef.current = options?.scrollToIndex;

  useEffect(() => {
    if (selectedIndex >= 0) {
      if (scrollToIndexRef.current) {
        scrollToIndexRef.current(selectedIndex);
      } else if (galleryRef.current && galleryRef.current.children[selectedIndex]) {
        const selectedEl = galleryRef.current.children[selectedIndex] as HTMLElement;
        if (selectedEl && typeof selectedEl.scrollIntoView === 'function') {
          selectedEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
    }
  }, [selectedIndex]);

  return {
    selectedIndex,
    setSelectedIndex,
    editingIndex,
    setEditingIndex,
    galleryRef,
    reset
  };
}

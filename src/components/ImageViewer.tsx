import { useEffect, useMemo, useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getNextIndex,
  getPrevIndex,
  getVisibleImages,
  formatViewerInfo,
  getPostDeleteNavigation,
  DEFAULT_PAGE_NUMBER_POSITION,
} from "../utils/viewerUtils";
import { EntryItem, FavoriteType, PageNumberPosition } from "../types";
import { ContextMenu } from "./ContextMenu";
import { ViewerImageItem } from "./ViewerImageItem";
import { RenameModal } from "./RenameModal";
import { MagnifierLens } from "./MagnifierLens";
import { useMagnifier } from "../hooks/useMagnifier";
import { useZoomPan } from "../hooks/useZoomPan";
import { useBadgeFade } from "../hooks/useBadgeFade";
import { formatZoomPercent } from "../utils/zoomPanUtils";
import { getTransformBadgeText } from "../utils/transformUtils";
import { useOptionalUIContext } from "../context/UIContext";
import { useImageTransform } from "../hooks/useImageTransform";
import { getEntryDisplayPath, isZipVirtualPath } from "../utils/pathUtils";
import { createViewerContextMenuItems } from "../utils/viewerContextMenu";
import { useViewerShortcuts } from "../hooks/useViewerShortcuts";
import { useViewerOverlayEvents } from "../hooks/useViewerOverlayEvents";
import { useImagePreload } from "../hooks/useImagePreload";
import "./ImageViewer.css";

interface ImageViewerProps {
  isOpen: boolean;
  currentIndex: number;
  images: EntryItem[];
  viewMode: "single" | "spread";
  readingDirection: "rtl" | "ltr";
  firstPageIsCover: boolean;
  pageNumberPosition?: PageNumberPosition;
  onClose: () => void;
  onNavigate: (index: number) => void;
  onShowInfo: (path: string) => void;
  onManualInteraction: () => void;
  onRenameImage?: (oldPath: string, newName: string) => Promise<void>;
  onDeleteImage?: (path: string) => Promise<boolean>;
  isFavorite?: (path: string) => boolean;
  onToggleFavorite?: (path: string, type?: FavoriteType) => void;
}

export function ImageViewer({
  isOpen,
  currentIndex,
  images,
  viewMode,
  readingDirection,
  firstPageIsCover,
  pageNumberPosition = DEFAULT_PAGE_NUMBER_POSITION,
  onClose,
  onNavigate,
  onShowInfo,
  onManualInteraction,
  onRenameImage,
  onDeleteImage,
  isFavorite,
  onToggleFavorite,
}: ImageViewerProps) {
  const { t } = useTranslation();
  const overlayRef = useRef<HTMLDivElement>(null);
  const sharedClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [isRenameOpen, setIsRenameOpen] = useState(false);

  const context = useOptionalUIContext();
  const localTransform = useImageTransform();

  const {
    imageTransform,
    isTransformed,
    transformCount,
    rotateClockwise,
    rotateCounterClockwise,
    toggleFlipH,
    toggleFlipV,
    resetTransform,
  } = context ?? {
    imageTransform: localTransform.transform,
    isTransformed: localTransform.isTransformed,
    transformCount: localTransform.transformCount,
    rotateClockwise: localTransform.rotateClockwise,
    rotateCounterClockwise: localTransform.rotateCounterClockwise,
    toggleFlipH: localTransform.toggleFlipH,
    toggleFlipV: localTransform.toggleFlipV,
    resetTransform: localTransform.resetTransform,
  };

  const magnifier = useMagnifier(overlayRef, currentIndex, imageTransform);
  const zoomPan = useZoomPan({
    containerRef: overlayRef,
    activeKey: currentIndex,
    enabled: !magnifier.isMagnifierActive,
  });

  const badgeFade = useBadgeFade({
    triggerKey: zoomPan.scale,
    enabled: zoomPan.isZoomed && !magnifier.isMagnifierActive,
    activeDurationMs: 2000,
    fadeDurationMs: 2000,
  });

  const transformBadgeFade = useBadgeFade({
    triggerKey: transformCount,
    enabled: isTransformed && !magnifier.isMagnifierActive,
    activeDurationMs: 2000,
    fadeDurationMs: 2000,
  });

  // Preload adjacent images in background to maximize wheel/keyboard flip rendering speed
  const preloadCount = viewMode === "spread" ? 3 : 2;
  useImagePreload(images, currentIndex, isOpen, preloadCount);

  // Reset transform on image page change or when viewer closes
  useEffect(() => {
    resetTransform();
  }, [currentIndex, resetTransform]);

  useEffect(() => {
    if (!isOpen) {
      resetTransform();
    }
  }, [isOpen, resetTransform]);

  // Register zoom controls to UIContext
  const registerZoomControls = context?.registerZoomControls;
  useEffect(() => {
    if (registerZoomControls && isOpen) {
      registerZoomControls({
        zoomActualSize: zoomPan.toggleActualSize,
        zoomFit: zoomPan.resetZoom,
        isZoomed: zoomPan.isZoomed,
      });
      return () => {
        registerZoomControls(null);
      };
    }
  }, [registerZoomControls, isOpen, zoomPan.toggleActualSize, zoomPan.resetZoom, zoomPan.isZoomed]);

  // Auto-close magnifier when viewer closes
  const { setMagnifierActive } = magnifier;
  useEffect(() => {
    if (!isOpen) {
      setMagnifierActive(false);
    }
  }, [isOpen, setMagnifierActive]);

  // Auto-close viewer if images array becomes empty while open
  useEffect(() => {
    if (isOpen && (!images || images.length === 0)) {
      onClose();
    }
  }, [isOpen, images, onClose]);

  // Clamp currentIndex if out of bounds
  useEffect(() => {
    if (isOpen && images && images.length > 0) {
      if (currentIndex >= images.length) {
        onNavigate(images.length - 1);
      } else if (currentIndex < 0) {
        onNavigate(0);
      }
    }
  }, [isOpen, images, currentIndex, onNavigate]);

  const handleNext = useCallback(() => {
    if (!images || images.length === 0) return;
    onManualInteraction();
    onNavigate(getNextIndex(currentIndex, { viewMode, firstPageIsCover, totalImages: images.length }));
  }, [currentIndex, images, viewMode, firstPageIsCover, onNavigate, onManualInteraction]);

  const handlePrev = useCallback(() => {
    if (!images || images.length === 0) return;
    onManualInteraction();
    onNavigate(getPrevIndex(currentIndex, { viewMode, firstPageIsCover, totalImages: images.length }));
  }, [currentIndex, images, viewMode, firstPageIsCover, onNavigate, onManualInteraction]);

  const currentItem = images && images.length > 0 && currentIndex >= 0
    ? images[Math.max(0, Math.min(currentIndex, images.length - 1))]
    : null;

  const canRename = !!onRenameImage && !!currentItem && !isZipVirtualPath(currentItem.path);
  const canDelete = !!onDeleteImage && !!currentItem && !isZipVirtualPath(currentItem.path);

  const { resetZoom } = zoomPan;
  const handleDelete = useCallback(async () => {
    if (!canDelete || !currentItem || !onDeleteImage) return;
    setContextMenu(null);
    const pathToDelete = currentItem.path;
    const currentTotal = images.length;
    const currentIdx = currentIndex;

    const success = await onDeleteImage(pathToDelete);
    if (!success) return;

    resetTransform();
    resetZoom();

    const navResult = getPostDeleteNavigation(currentIdx, currentTotal);
    if (navResult.shouldClose) {
      onClose();
    } else {
      onNavigate(navResult.nextIndex);
    }
  }, [canDelete, currentItem, onDeleteImage, images.length, currentIndex, onClose, onNavigate, resetTransform, resetZoom]);

  const handleOpenRename = useCallback(() => setIsRenameOpen(true), []);

  const magnifierShortcutActions = useMemo(() => ({
    isMagnifierActive: magnifier.isMagnifierActive,
    toggleMagnifier: magnifier.toggleMagnifier,
    setMagnifierActive: magnifier.setMagnifierActive,
    zoomIn: magnifier.zoomIn,
    zoomOut: magnifier.zoomOut,
    increaseLensSize: magnifier.increaseLensSize,
    decreaseLensSize: magnifier.decreaseLensSize,
  }), [
    magnifier.isMagnifierActive,
    magnifier.toggleMagnifier,
    magnifier.setMagnifierActive,
    magnifier.zoomIn,
    magnifier.zoomOut,
    magnifier.increaseLensSize,
    magnifier.decreaseLensSize,
  ]);

  const zoomPanShortcutActions = useMemo(() => ({
    isZoomed: zoomPan.isZoomed,
    resetZoom: zoomPan.resetZoom,
    toggleActualSize: zoomPan.toggleActualSize,
    zoomIn: zoomPan.zoomIn,
    zoomOut: zoomPan.zoomOut,
  }), [
    zoomPan.isZoomed,
    zoomPan.resetZoom,
    zoomPan.toggleActualSize,
    zoomPan.zoomIn,
    zoomPan.zoomOut,
  ]);

  const shortcutActions = useMemo(() => ({
    handleNext,
    handlePrev,
    onOpenRename: handleOpenRename,
    onDelete: handleDelete,
    onClose,
    magnifier: magnifierShortcutActions,
    zoomPan: zoomPanShortcutActions,
    transform: {
      isTransformed,
      resetTransform,
      rotateClockwise,
      rotateCounterClockwise,
      toggleFlipH,
      toggleFlipV,
    },
  }), [
    handleNext,
    handlePrev,
    handleOpenRename,
    handleDelete,
    onClose,
    magnifierShortcutActions,
    zoomPanShortcutActions,
    isTransformed,
    resetTransform,
    rotateClockwise,
    rotateCounterClockwise,
    toggleFlipH,
    toggleFlipV,
  ]);

  // Register keyboard shortcuts
  useViewerShortcuts({
    isOpen,
    isRenameOpen,
    readingDirection,
    canRename,
    canDelete,
    actions: shortcutActions,
  });

  // Manage overlay mouse and wheel events
  const overlayEvents = useViewerOverlayEvents({
    isMagnifierActive: magnifier.isMagnifierActive,
    isZoomed: zoomPan.isZoomed,
    hasDragged: zoomPan.hasDragged,
    clearHasDragged: zoomPan.clearHasDragged,
    onClose,
    onNext: handleNext,
    onPrev: handlePrev,
    sharedClickTimerRef,
    magnifier,
    zoomPan,
  });

  const spreadImages = useMemo(() => {
    return getVisibleImages(images, currentIndex, {
      viewMode,
      firstPageIsCover,
      readingDirection,
    });
  }, [images, currentIndex, viewMode, firstPageIsCover, readingDirection]);

  if (!isOpen || !images || images.length === 0 || currentIndex < 0) return null;

  const currentDisplayPath = currentItem ? getEntryDisplayPath(currentItem) : "";
  const isCurrentFavorite =
    currentItem && isFavorite ? isFavorite(currentDisplayPath) : false;
  const canToggleFavorite =
    Boolean(onToggleFavorite && currentItem && !isZipVirtualPath(currentDisplayPath));

  const menuItems = contextMenu
    ? createViewerContextMenuItems({
        currentItem,
        t,
        canRename,
        canDelete,
        isFavorite: isCurrentFavorite,
        onToggleFavorite:
          canToggleFavorite && currentItem && onToggleFavorite
            ? () => onToggleFavorite(currentDisplayPath, "image")
            : undefined,
        isZoomed: zoomPan.isZoomed,
        isTransformed,
        onShowInfo,
        onToggleMagnifier: () => magnifier.toggleMagnifier(),
        onOpenRename: () => setIsRenameOpen(true),
        onDelete: handleDelete,
        onActualSize: () => zoomPan.toggleActualSize(),
        onResetZoom: () => zoomPan.resetZoom(),
        onRotateCw: rotateClockwise,
        onRotateCcw: rotateCounterClockwise,
        onFlipH: toggleFlipH,
        onFlipV: toggleFlipV,
        onResetTransform: resetTransform,
        onClose,
      })
    : [];

  return (
    <div
      ref={overlayRef}
      className={`viewer-overlay page-pos-${pageNumberPosition} ${magnifier.isMagnifierActive ? "magnifier-mode" : ""} ${zoomPan.isZoomed ? "is-zoomed" : ""} ${zoomPan.isDragging ? "is-dragging" : ""}`}
      onClick={overlayEvents.handleOverlayClick}
      onMouseDown={zoomPan.handleMouseDown}
      onMouseMove={overlayEvents.handleMouseMove}
      onMouseUp={zoomPan.handleMouseUp}
      onDoubleClick={overlayEvents.handleOverlayDoubleClick}
      onWheel={overlayEvents.handleWheel}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({ x: e.clientX, y: e.clientY });
      }}
    >
      <div className="direction-indicator" title={t("common.reading_direction")}>
        {readingDirection === "rtl" ? "⇦" : "⇨"}
      </div>

      {canToggleFavorite && currentItem && onToggleFavorite && (
        <button
          type="button"
          className={`viewer-favorite-btn ${isCurrentFavorite ? "is-active" : ""}`}
          data-testid="viewer-favorite-btn"
          aria-label={
            isCurrentFavorite
              ? t("context_menu.fav_remove", { defaultValue: "お気に入りから削除" })
              : t("context_menu.fav_add", { defaultValue: "お気に入りに追加" })
          }
          title={
            isCurrentFavorite
              ? t("context_menu.fav_remove", { defaultValue: "お気に入りから削除" })
              : t("context_menu.fav_add", { defaultValue: "お気に入りに追加" })
          }
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(currentDisplayPath, "image");
          }}
        >
          {isCurrentFavorite ? "⭐" : "☆"}
        </button>
      )}

      <div className="viewer-badges-container">
        {badgeFade.isVisible && (
          <div
            className={`viewer-zoom-badge fade-${badgeFade.fadeState}`}
            data-testid="viewer-zoom-badge"
            onMouseEnter={badgeFade.handleMouseEnter}
            onMouseLeave={badgeFade.handleMouseLeave}
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              zoomPan.resetZoom();
            }}
            title={t("viewer.zoom_reset", { defaultValue: "クリックでリセット" })}
          >
            <span className="viewer-zoom-badge-text">{formatZoomPercent(zoomPan.scale)}</span>
            <span className="viewer-zoom-badge-reset">✕</span>
          </div>
        )}

        {transformBadgeFade.isVisible && (
          <div
            className={`viewer-zoom-badge viewer-transform-badge fade-${transformBadgeFade.fadeState}`}
            data-testid="viewer-transform-badge"
            onMouseEnter={transformBadgeFade.handleMouseEnter}
            onMouseLeave={transformBadgeFade.handleMouseLeave}
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              resetTransform();
            }}
            title={t("view_menu.reset_transform", { defaultValue: "回転・反転をリセット" })}
          >
            <span className="viewer-zoom-badge-text">
              {getTransformBadgeText(imageTransform, t)}
            </span>
            <span className="viewer-zoom-badge-reset">✕</span>
          </div>
        )}
      </div>

      <div className={`viewer-container ${viewMode === "spread" ? "spread-view" : ""}`}>
        <div
          className={`viewer-zoom-layer ${zoomPan.isDragging ? "is-dragging" : ""}`}
          style={{
            transform: magnifier.isMagnifierActive
              ? "none"
              : `translate(${zoomPan.offset.x}px, ${zoomPan.offset.y}px) scale(${zoomPan.scale})`,
          }}
        >
          {spreadImages.length > 0 ? (
            spreadImages.map((img) => {
              if (!img) return null;
              return (
                <ViewerImageItem
                  key={img.path}
                  image={img}
                  readingDirection={readingDirection}
                  isMagnifierActive={magnifier.isMagnifierActive}
                  isZoomed={zoomPan.isZoomed}
                  transform={imageTransform}
                  sharedClickTimerRef={sharedClickTimerRef}
                  onNext={handleNext}
                  onPrev={handlePrev}
                  onDoubleClick={zoomPan.handleDoubleClick}
                />
              );
            })
          ) : (
            <div
              className="viewer-image-error"
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="error-icon">🖼️</div>
              <div className="error-text">表示できる画像がありません</div>
              <button className="error-retry-btn" onClick={onClose}>
                {t("common.close")}
              </button>
            </div>
          )}
        </div>
      </div>

      {currentItem && pageNumberPosition !== "hidden" && (
        <div
          className={`viewer-info pos-${pageNumberPosition}`}
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {formatViewerInfo(t, {
            viewMode,
            currentIndex,
            totalImages: images.length,
            currentImageName: currentItem.name,
          })}
        </div>
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={menuItems}
          onClose={() => setContextMenu(null)}
        />
      )}

      {currentItem && canRename && (
        <RenameModal
          isOpen={isRenameOpen}
          currentName={currentItem.name}
          onRename={async (newName) => {
            await onRenameImage(currentItem.path, newName);
          }}
          onClose={() => setIsRenameOpen(false)}
        />
      )}

      <MagnifierLens
        isActive={magnifier.isMagnifierActive}
        zoom={magnifier.zoom}
        lensSize={magnifier.lensSize}
        cursorPos={magnifier.cursorPos}
        imageSrc={magnifier.activeImageSrc}
        imageRect={magnifier.activeImageRect}
        containerRect={magnifier.containerRect}
        transform={imageTransform}
      />
    </div>
  );
}

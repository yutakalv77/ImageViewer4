import { useState, useEffect, useCallback, useRef } from "react";
import { EntryItem } from "../types";
import { useImageSource } from "../hooks/useImageSource";
import { getEntryDisplayPath } from "../utils/pathUtils";
import {
  ImageTransform,
  buildTransformStyle,
  calculateRotatedFitScale,
} from "../utils/transformUtils";
import { DOUBLE_CLICK_DELAY_MS } from "../utils/zoomPanUtils";

interface ViewerImageItemProps {
  image: EntryItem;
  readingDirection: "rtl" | "ltr";
  isMagnifierActive?: boolean;
  isZoomed?: boolean;
  transform?: ImageTransform;
  sharedClickTimerRef?: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  onNext: () => void;
  onPrev: () => void;
  onDoubleClick?: (e: React.MouseEvent<HTMLImageElement>) => void;
}

/**
 * ビューワー内の1枚の画像を表示するコンポーネント
 * 通常パスおよびZIP内画像（Blob URL）の表示・クリック送り・エラーハンドリングを担当
 */
export function ViewerImageItem({
  image,
  readingDirection,
  isMagnifierActive = false,
  isZoomed = false,
  transform,
  sharedClickTimerRef,
  onNext,
  onPrev,
  onDoubleClick,
}: ViewerImageItemProps) {
  const [loadFailed, setLoadFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const displayPath = getEntryDisplayPath(image);
  const { src, isLoading, error } = useImageSource(displayPath, retryCount);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [fitScale, setFitScale] = useState(1);
  const localClickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickTimerRef = sharedClickTimerRef ?? localClickTimerRef;
  const ownedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 画像パスが変わったら失敗フラグと自身が開始したクリックタイマーのみをリセット
  useEffect(() => {
    setLoadFailed(false);
    if (ownedTimerRef.current) {
      clearTimeout(ownedTimerRef.current);
      if (clickTimerRef.current === ownedTimerRef.current) {
        clickTimerRef.current = null;
      }
      ownedTimerRef.current = null;
    }
  }, [image.path]);

  // コンポーネント破棄時に自身が開始したタイマーのみをクリーンアップ
  useEffect(() => {
    return () => {
      if (ownedTimerRef.current) {
        clearTimeout(ownedTimerRef.current);
        if (clickTimerRef.current === ownedTimerRef.current) {
          clickTimerRef.current = null;
        }
        ownedTimerRef.current = null;
      }
    };
  }, []);

  const updateFitScale = useCallback(() => {
    if (!transform || (transform.rotation !== 90 && transform.rotation !== 270)) {
      setFitScale(1);
      return;
    }
    const wrapper = wrapperRef.current;
    const img = imgRef.current;
    if (!wrapper || !img) return;

    const natW = img.naturalWidth || img.clientWidth;
    const natH = img.naturalHeight || img.clientHeight;
    const scale = calculateRotatedFitScale(
      wrapper.clientWidth,
      wrapper.clientHeight,
      natW,
      natH,
      transform.rotation
    );
    setFitScale(scale);
  }, [transform]);

  useEffect(() => {
    updateFitScale();
  }, [updateFitScale, src]);

  useEffect(() => {
    window.addEventListener("resize", updateFitScale);
    return () => window.removeEventListener("resize", updateFitScale);
  }, [updateFitScale]);

  const hasError = !!error || loadFailed;

  const handleRetry = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setLoadFailed(false);
    setRetryCount((c) => c + 1);
  }, []);

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLImageElement>) => {
      e.stopPropagation();
      if (isMagnifierActive || isZoomed) return;

      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const isRtl = readingDirection === "rtl";
      const isRight = x > rect.width / 2;

      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      ownedTimerRef.current = null;

      const timer = setTimeout(() => {
        if (clickTimerRef.current === timer) {
          clickTimerRef.current = null;
        }
        if (ownedTimerRef.current === timer) {
          ownedTimerRef.current = null;
        }
        if (isRight) {
          isRtl ? onPrev() : onNext();
        } else {
          isRtl ? onNext() : onPrev();
        }
      }, DOUBLE_CLICK_DELAY_MS);
      ownedTimerRef.current = timer;
      clickTimerRef.current = timer;
    },
    [isMagnifierActive, isZoomed, readingDirection, onNext, onPrev, clickTimerRef]
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLImageElement>) => {
      e.stopPropagation();
      if (clickTimerRef.current) {
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      ownedTimerRef.current = null;
      onDoubleClick?.(e);
    },
    [onDoubleClick, clickTimerRef]
  );

  const transformStyle = transform
    ? buildTransformStyle(transform, fitScale)
    : "none";

  return (
    <div ref={wrapperRef} className="viewer-image-wrapper">
      {hasError ? (
        <div
          className="viewer-image-error"
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="error-icon">⚠️</div>
          <div className="error-filename">{image.name}</div>
          <div className="error-text">画像を読み込めませんでした</div>
          <button className="error-retry-btn" onClick={handleRetry}>
            再試行
          </button>
        </div>
      ) : src ? (
        <img
          ref={imgRef}
          key={`${image.path}-${retryCount}`}
          src={src}
          alt={image.name}
          className={`viewer-image ${isLoading ? "is-loading" : ""}`}
          style={{ transform: transformStyle }}
          onLoad={updateFitScale}
          onError={() => setLoadFailed(true)}
          onClick={handleClick}
          onDoubleClick={handleDoubleClick}
        />
      ) : null}
    </div>
  );
}

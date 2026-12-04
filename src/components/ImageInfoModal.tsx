import { useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { ImageInfo } from "../types";
import { useSettingsContext } from "../context/SettingsContext";
import "./ImageInfoModal.css";

interface ImageInfoModalProps {
  path: string;
  onClose: () => void;
}

// Sub-component for rendering each info row
const InfoRow = ({ label, value, children }: { label: string, value?: string, children?: React.ReactNode }) => (
  <div className="info-row">
    <label>{label}</label>
    {children || <input readOnly value={value || ""} />}
  </div>
);

export function ImageInfoModal({ path, onClose }: ImageInfoModalProps) {
  const { t } = useTranslation();
  const { autoCalculateColors, updateAutoCalculateColors } = useSettingsContext();
  const [info, setInfo] = useState<ImageInfo | null>(null);
  const [loading, setLoading] = useState(true);

  // Position State for dragging
  const [pos, setPos] = useState(() => ({
    x: Math.max(0, (window.innerWidth - 550) / 2),
    y: Math.max(20, (window.innerHeight - 500) / 2),
  }));
  const [isInitialized, setIsInitialized] = useState(false);
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const fetchInfo = useCallback(async (isCancelled?: () => boolean) => {
    try {
      setLoading(true);
      const data = await invoke<ImageInfo>("get_image_info", { 
        path, 
        calculateColors: autoCalculateColors 
      });
      if (!isCancelled?.()) {
        setInfo(data);
      }
    } catch (err) {
      if (!isCancelled?.()) {
        console.error("Failed to get image info:", err);
        onCloseRef.current();
      }
    } finally {
      if (!isCancelled?.()) {
        setLoading(false);
      }
    }
  }, [path, autoCalculateColors]);

  useEffect(() => {
    let cancelled = false;
    fetchInfo(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchInfo]);

  // Initial centering
  useEffect(() => {
    if (!loading && info && !isInitialized) {
      const x = Math.max(0, (window.innerWidth - 550) / 2);
      const y = (window.innerHeight - 500) / 2;
      setPos({ x, y: Math.max(20, y) });
      setIsInitialized(true);
    }
  }, [loading, info, isInitialized]);

  const [isDraggingState, setIsDraggingState] = useState(false);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (typeof e.button === "number" && e.button !== 0) return;
    isDragging.current = true;
    setIsDraggingState(true);
    dragStart.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (isDragging.current) {
      const maxX = Math.max(0, window.innerWidth - 100);
      const maxY = Math.max(0, window.innerHeight - 60);
      setPos({
        x: Math.min(maxX, Math.max(0, e.clientX - dragStart.current.x)),
        y: Math.min(maxY, Math.max(0, e.clientY - dragStart.current.y)),
      });
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    isDragging.current = false;
    setIsDraggingState(false);
  }, []);

  useEffect(() => {
    if (!isDraggingState) return;
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("blur", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("blur", handleMouseUp);
    };
  }, [isDraggingState, handleMouseMove, handleMouseUp]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.isComposing && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (!loading && !info) return null;

  if (!info) {
    return (
      <div className="settings-window-overlay image-info-overlay">
        <div
          className="settings-modal draggable-window image-info-modal"
          style={{
            left: `${pos.x}px`,
            top: `${pos.y}px`,
            position: 'fixed',
            margin: 0
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="settings-header window-title-bar" onMouseDown={handleMouseDown}>
            <h2>{t('image_info.title')}</h2>
            <button
              className="close-button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={onClose}
            >&times;</button>
          </div>
          <div className="image-info-body">
            <p>{t('common.loading')}</p>
          </div>
        </div>
      </div>
    );
  }

  const formatSize = (bytes: number) => {
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(2)} MB (${bytes.toLocaleString()} ${t('image_info.unit_bytes')})`;
  };

  const memSize = info.width * info.height * (info.bpp / 8);

  // Derived formatting
  const resolutionText = t('image_info.resolution_default');
  const printSizeText = t('image_info.print_size_format', {
    cmW: (info.width / 72 * 2.54).toFixed(2),
    cmH: (info.height / 72 * 2.54).toFixed(2),
    inW: (info.width / 72).toFixed(2),
    inH: (info.height / 72).toFixed(2)
  });

  return (
    <div className="settings-window-overlay image-info-overlay">
      <div 
        className="settings-modal draggable-window image-info-modal" 
        style={{ 
          left: `${pos.x}px`, 
          top: `${pos.y}px`, 
          position: 'fixed',
          margin: 0
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="settings-header window-title-bar" onMouseDown={handleMouseDown}>
          <h2>{t('image_info.title')}</h2>
          <button
            className="close-button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onClose}
          >&times;</button>
        </div>
        
        <div className="image-info-body">
          <InfoRow label={t('image_info.file_name')} value={info.name} />
          <InfoRow label={t('image_info.location')} value={info.location} />
          <InfoRow label={t('image_info.full_path')} value={info.full_path} />
          <InfoRow label={t('image_info.format')} value={info.format} />
          
          <InfoRow 
            label={t('image_info.size_orig')} 
            value={`${info.width} x ${info.height} x ${info.bpp} ${t('image_info.unit_bpp')} ( RGB )`} 
          />
          <InfoRow 
            label={t('image_info.size_curr')} 
            value={`${info.width} x ${info.height} x ${info.bpp} ${t('image_info.unit_bpp')} ( RGB )`} 
          />
          
          <InfoRow label={t('image_info.resolution')} value={resolutionText} />
          <InfoRow label={t('image_info.print_size')} value={printSizeText} />

          <InfoRow label={t('image_info.colors')}>
            <div className="color-input-group">
                <input readOnly value={info.colors !== null ? `${info.colors.toLocaleString()} ${t('image_info.unit_colors')}` : "-"} />
                <label className="checkbox-label">
                    <input 
                      type="checkbox" 
                      checked={autoCalculateColors} 
                      onChange={(e) => updateAutoCalculateColors(e.target.checked)} 
                    /> {t('common.auto_calc', { defaultValue: '自動的に計算(A)' })}
                </label>
            </div>
          </InfoRow>

          <InfoRow label={t('image_info.size_on_disk')} value={formatSize(info.size_bytes)} />
          <InfoRow label={t('image_info.size_in_mem')} value={formatSize(memSize)} />
          <InfoRow label={t('image_info.order')} value={info.order} />
          <InfoRow label={t('image_info.modified')} value={info.modified} />
          <InfoRow label={t('image_info.load_time')} value={`${info.load_time_ms} ${t('image_info.unit_ms')}`} />
        </div>

        <div className="settings-footer">
          <button className="settings-button primary" onClick={onClose}>{t('common.ok')}</button>
        </div>
      </div>
    </div>
  );
}

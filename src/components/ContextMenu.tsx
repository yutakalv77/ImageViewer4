import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ContextMenuItem } from "../utils/windowMenuUtils";
import "./ContextMenu.css";

export type { ContextMenuItem };

let clearPendingClickSuppression: (() => void) | null = null;

interface ContextMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  items: ContextMenuItem[];
}

export function ContextMenu({ x, y, onClose, items }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [adjustedPos, setAdjustedPos] = useState<{ x: number; y: number }>(() => {
    const estWidth = 200;
    const estHeight = items.length * 30 + 10;
    return {
      x: x + estWidth > window.innerWidth ? Math.max(0, x - estWidth) : x,
      y: y + estHeight > window.innerHeight ? Math.max(0, y - estHeight) : y,
    };
  });

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        if (e.button === 0) {
          clearPendingClickSuppression?.();
          const suppressNextClick = (clickEvent: MouseEvent) => {
            clickEvent.preventDefault();
            clickEvent.stopPropagation();
            clickEvent.stopImmediatePropagation?.();
            cleanup();
          };
          const timerId = setTimeout(() => {
            cleanup();
          }, 400);
          const cleanup = () => {
            clearTimeout(timerId);
            window.removeEventListener("click", suppressNextClick, true);
            if (clearPendingClickSuppression === cleanup) {
              clearPendingClickSuppression = null;
            }
          };
          clearPendingClickSuppression = cleanup;
          window.addEventListener("click", suppressNextClick, { capture: true, once: true });
        }
        onCloseRef.current();
      }
    };
    const handleScroll = () => onCloseRef.current();
    const handleWheel = () => onCloseRef.current();
    const handleBlur = () => onCloseRef.current();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        onCloseRef.current();
      }
    };

    window.addEventListener("mousedown", handleClickOutside, true);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("wheel", handleWheel, true);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      window.removeEventListener("mousedown", handleClickOutside, true);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("wheel", handleWheel, true);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, []);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuWidth = rect.width || 200;
    const menuHeight = rect.height || items.length * 30 + 10;

    let nextX = x;
    let nextY = y;
    if (x + menuWidth > window.innerWidth) {
      nextX = Math.max(0, x - menuWidth);
    }
    if (y + menuHeight > window.innerHeight) {
      nextY = Math.max(0, y - menuHeight);
    }
    setAdjustedPos((prev) =>
      prev.x === nextX && prev.y === nextY ? prev : { x: nextX, y: nextY }
    );
  }, [x, y, items.length]);

  return (
    <div 
      ref={menuRef}
      role="menu"
      className="context-menu"
      style={{ top: adjustedPos.y, left: adjustedPos.x }}
      onContextMenu={(e) => e.preventDefault()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {items.map((item, idx) => (
        <div key={idx}>
          {item.separator && <div className="context-menu-separator" role="separator"></div>}
          {item.label && (
            <div 
              role="menuitem"
              aria-disabled={!!item.disabled}
              className={`context-menu-item ${item.disabled ? 'disabled' : ''}`} 
              onClick={(e) => { 
                e.stopPropagation(); 
                if (item.disabled) return;
                item.onClick?.(); 
                onClose(); 
              }}
            >
              <span className="context-menu-label">
                {item.icon && <span className="context-menu-icon">{item.icon}</span>}
                {item.label}
              </span>
              {item.shortcut && <span className="context-menu-shortcut">{item.shortcut}</span>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

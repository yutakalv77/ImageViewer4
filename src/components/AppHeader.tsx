import React, { useState } from 'react';
import { useAutoHide } from '../hooks/useAutoHide';
import './AppHeader.css';

export interface AppHeaderProps {
  isPinned: boolean;
  isLocked?: boolean;
  onContextMenu?: (e: React.MouseEvent) => void;
  onDoubleClick?: (e: React.MouseEvent) => void;
  children: React.ReactNode;
}

/**
 * MenuBar と TopBar を内包し、ピン留め解除時にヘッダー全体をまとめてオートハイドするコンテナコンポーネント
 */
export function AppHeader({
  isPinned,
  isLocked = false,
  onContextMenu,
  onDoubleClick,
  children
}: AppHeaderProps) {
  const [isInputFocused, setIsInputFocused] = useState(false);

  const { isVisible, show, scheduleHide } = useAutoHide({
    isPinned,
    isLocked: isLocked || isInputFocused,
  });

  const handleFocusCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      setIsInputFocused(true);
    }
  };

  const handleBlurCapture = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextTarget = e.relatedTarget as Node | null;
    if (!nextTarget || !e.currentTarget.contains(nextTarget)) {
      setIsInputFocused(false);
    } else if (!(nextTarget instanceof HTMLInputElement || nextTarget instanceof HTMLTextAreaElement)) {
      setIsInputFocused(false);
    }
  };

  return (
    <>
      {!isPinned && (
        <div 
          className="header-trigger-zone"
          onMouseEnter={show}
          data-testid="header-trigger-zone"
        />
      )}
      <div 
        className={`app-header ${!isPinned ? 'unpinned' : ''} ${isVisible ? 'visible' : 'hidden'}`}
        onMouseEnter={show}
        onMouseLeave={scheduleHide}
        onFocusCapture={handleFocusCapture}
        onBlurCapture={handleBlurCapture}
        onContextMenu={onContextMenu}
        onDoubleClick={onDoubleClick}
        data-testid="app-header"
      >
        {children}
      </div>
    </>
  );
}

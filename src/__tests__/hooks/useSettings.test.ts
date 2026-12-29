import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useSettings } from '../../hooks/useSettings';
import * as fsPlugin from '@tauri-apps/plugin-fs';

describe('useSettings hook - pageNumberPosition', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fsPlugin.exists as any).mockResolvedValue(false);
  });

  it('initializes with default bottom-center when no config exists', async () => {
    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    expect(result.current.pageNumberPosition).toBe('bottom-center');
  });

  it('loads pageNumberPosition from existing config file', async () => {
    (fsPlugin.exists as any).mockResolvedValue(true);
    (fsPlugin.readTextFile as any).mockResolvedValue(
      JSON.stringify({ pageNumberPosition: 'top-left' })
    );

    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    expect(result.current.pageNumberPosition).toBe('top-left');
  });

  it('falls back to bottom-center if config has invalid pageNumberPosition', async () => {
    (fsPlugin.exists as any).mockResolvedValue(true);
    (fsPlugin.readTextFile as any).mockResolvedValue(
      JSON.stringify({ pageNumberPosition: 'invalid-position' })
    );

    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    expect(result.current.pageNumberPosition).toBe('bottom-center');
  });

  it('updates pageNumberPosition and persists to config', async () => {
    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    await act(async () => {
      await result.current.updatePageNumberPosition('top-right');
    });

    expect(result.current.pageNumberPosition).toBe('top-right');
    expect(fsPlugin.writeTextFile).toHaveBeenCalledWith(
      expect.stringContaining('config.json'),
      expect.stringContaining('"pageNumberPosition": "top-right"')
    );
  });
});

import { DEFAULT_HIGH_PERFORMANCE_MODE } from '../../constants';

describe('useSettings hook - highPerformanceMode', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fsPlugin.exists as any).mockResolvedValue(false);
  });

  it('initializes with default false when no config exists', async () => {
    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    expect(result.current.highPerformanceMode).toBe(DEFAULT_HIGH_PERFORMANCE_MODE);
  });

  it('loads highPerformanceMode from existing config file', async () => {
    (fsPlugin.exists as any).mockResolvedValue(true);
    (fsPlugin.readTextFile as any).mockResolvedValue(
      JSON.stringify({ highPerformanceMode: true })
    );

    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    expect(result.current.highPerformanceMode).toBe(true);
  });

  it('updates highPerformanceMode and persists to config', async () => {
    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    await act(async () => {
      await result.current.updateHighPerformanceMode(true);
    });

    expect(result.current.highPerformanceMode).toBe(true);
    expect(fsPlugin.writeTextFile).toHaveBeenCalledWith(
      expect.stringContaining('config.json'),
      expect.stringContaining('"highPerformanceMode": true')
    );
  });
});

import { DEFAULT_CONFIRM_DELETE } from '../../constants';

describe('useSettings hook - confirmDelete', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fsPlugin.exists as any).mockResolvedValue(false);
  });

  it('initializes with default true when no config exists', async () => {
    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    expect(result.current.confirmDelete).toBe(DEFAULT_CONFIRM_DELETE);
    expect(result.current.confirmDelete).toBe(true);
  });

  it('loads confirmDelete from existing config file', async () => {
    (fsPlugin.exists as any).mockResolvedValue(true);
    (fsPlugin.readTextFile as any).mockResolvedValue(
      JSON.stringify({ confirmDelete: false })
    );

    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    expect(result.current.confirmDelete).toBe(false);
  });

  it('updates confirmDelete and persists to config', async () => {
    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    await act(async () => {
      await result.current.updateConfirmDelete(false);
    });

    expect(result.current.confirmDelete).toBe(false);
    expect(fsPlugin.writeTextFile).toHaveBeenCalledWith(
      expect.stringContaining('config.json'),
      expect.stringContaining('"confirmDelete": false')
    );
  });
});

describe('useSettings hook - general & viewer settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (fsPlugin.exists as any).mockResolvedValue(false);
  });

  it('表示設定・ソート設定・テーマ・スライドショー・サムネイルサイズを更新して保存できること', async () => {
    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    await act(async () => {
      await result.current.updateViewMode('spread');
      await result.current.updateReadingDirection('ltr');
      await result.current.toggleFirstPageIsCover();
      await result.current.updateSortBy('modified');
      await result.current.updateSortOrder('desc');
      await result.current.updateTheme('light');
      await result.current.updateSlideInterval(5.5);
      await result.current.toggleSlideLoop();
      await result.current.updateThumbnailSize(40);
      await result.current.updateHistoryRetention(30);
      await result.current.updateEverythingEnabled(true);
      await result.current.updateEverythingMaxResults(100);
    });

    expect(result.current.viewMode).toBe('spread');
    expect(result.current.readingDirection).toBe('ltr');
    expect(result.current.firstPageIsCover).toBe(false);
    expect(result.current.sortBy).toBe('modified');
    expect(result.current.sortOrder).toBe('desc');
    expect(result.current.theme).toBe('light');
    expect(result.current.slideInterval).toBe(5.5);
    expect(result.current.slideLoop).toBe(false);
    expect(result.current.thumbnailSize).toBe(200);
    expect(result.current.historyRetentionDays).toBe(30);
    expect(result.current.everythingEnabled).toBe(true);
    expect(result.current.everythingMaxResults).toBe(100);

    await act(async () => {
      await result.current.resetThumbnailSize();
    });
    expect(result.current.thumbnailSize).toBe(160);
  });

  it('config.json から全設定を読み込み、不正な値はデフォルトにフォールバックすること', async () => {
    (fsPlugin.exists as any).mockResolvedValue(true);
    (fsPlugin.readTextFile as any).mockResolvedValue(
      JSON.stringify({
        dataStoragePath: 'D:/CustomData',
        historyRetentionDays: 9999,
        startupFolderType: 'last',
        slideInterval: 200,
        slideLoop: false,
        viewMode: 'spread',
        readingDirection: 'ltr',
        firstPageIsCover: false,
        thumbnailSize: 999,
        sortBy: 'size',
        sortOrder: 'desc',
        theme: 'light',
        background: { path: 'D:/bg.png', opacity: 0.6, blur: 10, style: 'tile' },
        everythingEnabled: true,
        everythingMaxResults: 9999,
        everythingCliPath: 'C:/es.exe',
        autoCalculateColors: false,
        isMenuBarPinned: false,
      })
    );

    const { result } = renderHook(() => useSettings());

    await waitFor(() => {
      expect(result.current.isLoaded).toBe(true);
    });

    expect(result.current.dataStoragePath).toBe('D:/CustomData');
    expect(result.current.historyRetentionDays).toBe(9999);
    expect(result.current.startupFolderType).toBe('last');
    expect(result.current.slideInterval).toBe(200);
    expect(result.current.slideLoop).toBe(false);
    expect(result.current.viewMode).toBe('spread');
    expect(result.current.readingDirection).toBe('ltr');
    expect(result.current.firstPageIsCover).toBe(false);
    expect(result.current.thumbnailSize).toBe(999);
    expect(result.current.sortBy).toBe('size');
    expect(result.current.sortOrder).toBe('desc');
    expect(result.current.theme).toBe('light');
    expect(result.current.background?.style).toBe('tile');
    expect(result.current.everythingEnabled).toBe(true);
    expect(result.current.everythingMaxResults).toBe(9999);
    expect(result.current.everythingCliPath).toBe('C:/es.exe');
    expect(result.current.autoCalculateColors).toBe(false);
    expect(result.current.isMenuBarPinned).toBe(false);
  });
});


import { useState, useEffect } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { isZipVirtualPath } from "../utils/pathUtils";

export interface UseImageSourceResult {
  src: string | null;
  isLoading: boolean;
  error: Error | null;
}

function guessImageMime(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  switch (ext) {
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "gif":
      return "image/gif";
    case "webp":
      return "image/webp";
    case "bmp":
      return "image/bmp";
    case "svg":
      return "image/svg+xml";
    case "avif":
      return "image/avif";
    case "ico":
      return "image/x-icon";
    case "tif":
    case "tiff":
      return "image/tiff";
    default:
      return "application/octet-stream";
  }
}

/**
 * 画像のファイルパスまたはZIP仮想パスから表示用URLを解決するカスタムフック
 * - 通常パス: convertFileSrc を使用
 * - ZIP仮想パス: バックエンドから画像バイナリを取得して Blob URL を生成し、破棄時に revokeObjectURL で解放
 */
export function useImageSource(path: string | null | undefined, retryKey = 0): UseImageSourceResult {
  const [src, setSrc] = useState<string | null>(() => {
    if (!path) return null;
    if (!isZipVirtualPath(path)) {
      return convertFileSrc(path);
    }
    return null;
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return !!path && isZipVirtualPath(path);
  });
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!path) {
      setSrc(null);
      setIsLoading(false);
      setError(null);
      return;
    }

    if (!isZipVirtualPath(path)) {
      setSrc(convertFileSrc(path));
      setIsLoading(false);
      setError(null);
      return;
    }

    let isCancelled = false;
    let createdUrl: string | null = null;

    setSrc(null);
    setIsLoading(true);
    setError(null);

    invoke<ArrayBuffer>("get_zip_image_data", { path })
      .then((buffer) => {
        if (isCancelled) return;
        const blob = new Blob([buffer], { type: guessImageMime(path) });
        createdUrl = URL.createObjectURL(blob);
        setSrc(createdUrl);
        setIsLoading(false);
      })
      .catch((err) => {
        if (isCancelled) return;
        const errorObj = err instanceof Error ? err : new Error(String(err));
        setError(errorObj);
        setIsLoading(false);
      });

    return () => {
      isCancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [path, retryKey]);

  return { src, isLoading, error };
}

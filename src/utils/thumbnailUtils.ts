/**
 * サムネイル取得エラーがリンク切れ（対象ファイル・フォルダが存在しない）に起因するかを判定する
 */
export function isBrokenLinkError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return (
    msg.includes("File or directory does not exist") ||
    msg.includes("ZIP file does not exist") ||
    msg.includes("No such file or directory") ||
    msg.includes("Shortcut target does not exist") ||
    msg.includes("Shortcut resolution exceeded maximum depth")
  );
}

export function buildLiveMeetingTitle(documentTitle: string, documentCode: string): string {
  const title = documentTitle.trim();
  const code = documentCode.trim();
  if (!title) return code;
  if (!code) return title;
  return `${title} (${code})`;
}
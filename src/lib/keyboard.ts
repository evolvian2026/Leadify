/** A key pressed without modifiers, outside any text field and with no dialog open. */
export function isPlainShortcut(e: KeyboardEvent): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey) return false;
  const t = e.target as HTMLElement | null;
  return !t?.closest?.("input, textarea, select, [contenteditable=true]") && !document.querySelector("[role=dialog]");
}

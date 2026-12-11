/**
 * Turns pack markdown into client-readable plain text (no raw markdown syntax).
 * Safe for display only — does not change assembly.
 */
export function markdownToPlainText(md: string): string {
  let text = md.replace(/\r\n/g, "\n").trim();

  // Drop internal meta lines already mostly stripped, keep a second pass.
  text = text
    .split("\n")
    .filter((line) => {
      const s = line.trim();
      if (!s) return true;
      if (s.startsWith("**Priorité")) return false;
      if (s.startsWith("**Provenance")) return false;
      if (s.startsWith("**Variable produit")) return false;
      if (s.startsWith("**Source")) return false;
      if (s.startsWith("**Note")) return false;
      if (s === "---") return false;
      return true;
    })
    .join("\n");

  // Headings → plain title lines
  text = text.replace(/^#{1,6}\s+/gm, "");

  // Bold / italic / code (order matters: ** before *)
  text = text.replace(/\*\*(.+?)\*\*/g, "$1");
  text = text.replace(/__(.+?)__/g, "$1");
  text = text.replace(/\*(.+?)\*/g, "$1");
  text = text.replace(/_([^_\n]+)_/g, "$1");
  text = text.replace(/`([^`]+)`/g, "$1");

  // Links [label](url) → label
  text = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");

  // List markers → bullet
  text = text.replace(/^\s*[-*+]\s+/gm, "• ");
  text = text.replace(/^\s*\d+\.\s+/gm, (m) => m.replace(/^(\s*)(\d+)\.\s+/, (_, sp, n) => `${sp}${n}. `));

  // Collapse 3+ blank lines
  text = text.replace(/\n{3,}/g, "\n\n").trim();
  return text;
}

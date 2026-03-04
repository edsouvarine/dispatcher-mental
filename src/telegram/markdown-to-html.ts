/**
 * Convertit du Markdown standard (sortie LLM) en HTML Telegram.
 * Telegram HTML supporte : <b>, <i>, <s>, <code>, <pre>, <a href>
 */
export function mdToTelegramHtml(text: string): string {
  // 1. Extraire les blocs ``` pour ne pas toucher leur contenu
  const codeBlocks: string[] = [];
  let out = text.replace(/```[\w]*\n?([\s\S]*?)```/g, (_, code) => {
    codeBlocks.push(`<pre>${esc(code.trimEnd())}</pre>`);
    return `\x00C${codeBlocks.length - 1}\x00`;
  });

  // 2. Extraire les inline `code`
  const inlines: string[] = [];
  out = out.replace(/`([^`\n]+)`/g, (_, code) => {
    inlines.push(`<code>${esc(code)}</code>`);
    return `\x00I${inlines.length - 1}\x00`;
  });

  // 3. Échapper < > & dans le texte restant (les placeholders \x00 sont intacts)
  out = out.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // 4. Titres ## → <b>
  out = out.replace(/^#{1,6} (.+)$/gm, '<b>$1</b>');

  // 5. Gras **...**
  out = out.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

  // 6. Italique *...* (pas **) — sur une seule ligne
  out = out.replace(/\*([^\*\n]+)\*/g, '<i>$1</i>');

  // 7. Barré ~~...~~
  out = out.replace(/~~(.+?)~~/g, '<s>$1</s>');

  // 8. Listes - item ou * item → bullet
  out = out.replace(/^[ \t]*[-\*] (.+)$/gm, '• $1');

  // 9. Lignes --- → tirets lisibles
  out = out.replace(/^-{3,}$/gm, '──────────');

  // 10. Liens [texte](url)
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2">$1</a>');

  // 11. Réinjecter inline code et blocs code
  out = out.replace(/\x00I(\d+)\x00/g, (_, i) => inlines[+i]);
  out = out.replace(/\x00C(\d+)\x00/g, (_, i) => codeBlocks[+i]);

  return out.trim();
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

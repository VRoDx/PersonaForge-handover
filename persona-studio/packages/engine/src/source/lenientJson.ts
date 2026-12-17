/**
 * Lenient JSON reader for Bedrock files: tolerates a BOM, // and block comments and trailing commas.
 * It is a real tokenizer-level cleaner (string-aware), not a regex over the whole document.
 */
export function parseLenientJson(text: string): { value: unknown; repaired: boolean } {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  try {
    return { value: JSON.parse(src), repaired: src !== text };
  } catch {
    /* fall through to the cleaner */
  }
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '"') {
      let j = i + 1;
      while (j < n && src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
    } else if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
    } else if (c === ',') {
      let j = i + 1;
      // skip whitespace and comments to see whether this comma is trailing
      for (;;) {
        while (j < n && /\s/.test(src[j])) j++;
        if (src[j] === '/' && src[j + 1] === '/') { while (j < n && src[j] !== '\n') j++; continue; }
        if (src[j] === '/' && src[j + 1] === '*') { const e = src.indexOf('*/', j + 2); j = e < 0 ? n : e + 2; continue; }
        break;
      }
      if (src[j] !== '}' && src[j] !== ']') out += ',';
      i++;
    } else {
      out += c;
      i++;
    }
  }
  return { value: JSON.parse(out), repaired: true };
}

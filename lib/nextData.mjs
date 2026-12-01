// Next.js ile yapılmış sayfaların içine gömülü veriyi okur.
// Bu sayfalar ekrandaki bilgiyi "self.__next_f.push([1, "..."])" satırlarında metin olarak taşır.
// Burada o metinler sadece OKUNUR ve birleştirilir; sayfadaki hiçbir kod çalıştırılmaz.

const PUSH = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;

/** Sayfadaki bütün gömülü veri parçalarını sırayla birleştirir. */
export function nextFlightText(html) {
  const parts = [];
  for (const match of String(html).matchAll(PUSH)) {
    try {
      parts.push(JSON.parse(match[1]));
    } catch {
      // bozuk parça: atlanır
    }
  }
  return parts.join('');
}

/**
 * Metinde `"anahtar":[ ... ]` biçimindeki ilk diziyi bulup JSON olarak çözer.
 * Köşeli parantezler sayılarak dizinin sonu bulunur (tırnak içindekiler sayılmaz). Bulamazsa null.
 */
export function extractJsonArray(text, key) {
  const keyAt = text.indexOf(`"${key}":[`);
  if (keyAt === -1) return null;
  const begin = text.indexOf('[', keyAt);
  let depth = 0;
  let inString = false;
  for (let i = begin; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(begin, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

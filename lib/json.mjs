// JSON dosyalarını her seferinde aynı düzende yazar: nesne anahtarları sıralı, metin listeleri tek satırda.
// Böylece veri değişmedikçe dosya değişmez ve GitHub'daki farklar (diff) okunaklı olur.

function isPrimitiveArray(value) {
  return Array.isArray(value) && value.every((item) => item === null || typeof item !== 'object');
}

/**
 * @param {unknown} value
 * @param {{ sortKeys?: boolean }} [options] sortKeys: nesne anahtarlarını sırala (varsayılan: evet)
 */
export function stringifyStable(value, { sortKeys = true } = {}) {
  const write = (node, indent) => {
    if (node === null || typeof node !== 'object') return JSON.stringify(node);
    if (isPrimitiveArray(node)) return JSON.stringify(node);
    const pad = ' '.repeat(indent + 1);
    const end = ' '.repeat(indent);
    if (Array.isArray(node)) {
      if (node.length === 0) return '[]';
      return `[\n${node.map((item) => pad + write(item, indent + 1)).join(',\n')}\n${end}]`;
    }
    const keys = Object.keys(node).filter((key) => node[key] !== undefined);
    if (sortKeys) keys.sort();
    if (keys.length === 0) return '{}';
    return `{\n${keys.map((key) => `${pad}${JSON.stringify(key)}: ${write(node[key], indent + 1)}`).join(',\n')}\n${end}}`;
  };
  return `${write(value, 0)}\n`;
}

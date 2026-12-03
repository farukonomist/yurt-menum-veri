// Yemek listesi temizleme, HTML çözme, bozuk/çöp veri süzgeci ve benzerlik ölçümü.
import { foldTurkish, turkishLower, turkishUpper } from './cities.mjs';

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  larr: '←',
  rarr: '→',
  times: '×',
  copy: '©',
};

/** HTML varlıklarını (&#x15F;, &#39;, &amp; vb.) düz metne çevirir. */
export function decodeHtml(text) {
  return String(text ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : _;
    })
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full);
}

/** Etiketleri siler ve boşlukları temizler. */
export function stripTags(html) {
  return cleanText(decodeHtml(String(html ?? '').replace(/<[^>]+>/g, ' ')));
}

export function cleanText(value) {
  return decodeHtml(String(value ?? ''))
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\s\u00A0]+/g, ' ')
    .trim();
}

/** Tamamı büyük ya da tamamı küçük yazılmış yemek adlarını düzgün Türkçe başlık biçimine çevirir. */
export function formatDishCase(item) {
  const cleaned = cleanText(item);
  if (!cleaned) return '';
  const letters = cleaned.replace(/[^\p{L}]/gu, '');
  if (!letters) return cleaned;
  const isAllUpper = letters === turkishUpper(letters);
  const isAllLower = letters === turkishLower(letters);
  if (!isAllUpper && !isAllLower) return cleaned;
  return turkishLower(cleaned)
    .replace(/(^|[\s/+(-])(\p{L})/gu, (_, sep, ch) => `${sep}${turkishUpper(ch)}`)
    .replace(/\bMl\b/g, 'ml')
    .replace(/\bGr\b/g, 'gr')
    .replace(/\bG\b/g, 'g')
    .replace(/\bVe\b/g, 've')
    .replace(/\bİle\b/g, 'ile')
    .replace(/\bYa Da\b/g, 'ya da');
}

/** Gösterim biçimi: "A/B" → "A / B", "A+B" → "A + B" ("1/4 Ekmek" korunur). */
export function displayItem(item) {
  return formatDishCase(item)
    .replace(/\s+/g, ' ')
    .replace(/(\p{L}|\))\s*\/\s*(?=\p{L})/gu, '$1 / ')
    .replace(/(\S)\s*\+\s*(?=\S)/gu, '$1 + ')
    .trim();
}

/** Gerçek yemek olmayan arayüz satırları ("Al Götür Menü" bağlantısı vb.). */
function isNonDishLabel(item) {
  const folded = foldTurkish(item);
  return (
    folded === 'al gotur menu' ||
    folded === 'al gotur' ||
    folded === 'algotur menu' ||
    /^~?\d{2,4}\s*(?:[-–]\s*\d{2,4}\s*)?kcal$/i.test(folded)
  );
}

/**
 * Bozuk / çöp menü süzgeci:
 *  - "menü yok", "henüz yayımlanmadı" gibi boş gün uyarıları
 *  - kykmenu.com.tr'den Kars/Manisa/Sinop'a sızan "←Kars KYK Yemek Listesi", "- Kahvaltı Menüsü", "KahvaltıAkşam"
 *  - Sayfa navigasyon/buton metinleri, URL'ler veya hiç harf içermeyen satırlar
 */
const NO_MENU_PHRASES = [
  'menu bulunamadi',
  'henuz eklenmedi',
  'henuz girilmemis',
  'henuz yayimlanmadi',
  'yayinlanmis menu verisi bulun',
  'listede yer almiyor',
  'guncelleniyor',
  'menu yok',
  'menu yukleniyor',
  'veri yok',
];

const UI_GARBAGE_PATTERNS = [
  /kyk\s+yemek\s+listesi/i,
  /kahvalti\s*menusu/i,
  /aksam\s*yemegi\s*menusu/i,
  /kahvaltiaksam/i,
  /ana\s*sayfa.*sehirler/i,
  /sehirler\s*sss\s*hakkinda/i,
  /(?:ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik)\s*20\d{2}/i,
  /\p{L}{28,}/u,
  /^←/,
  /sehir\s+secin/i,
  /giris\s+yap/i,
  /uygulamada\s+ac/i,
  /https?:\/\//i,
];

export function isGarbageItem(item) {
  const raw = cleanText(item);
  if (!raw || raw.length < 2 || raw.length > 160) return true;
  if (!/\p{L}/u.test(raw)) return true;
  const folded = foldTurkish(raw);
  if (NO_MENU_PHRASES.some((p) => folded.includes(p))) return true;
  if (UI_GARBAGE_PATTERNS.some((re) => re.test(raw) || re.test(folded))) return true;
  return false;
}

export function isGarbageMeal(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 25) return true;
  // Tek bir çöp arayüz/menü-yok satırı bile öğünün sayfa hatası olduğunu gösterir
  if (items.some((item) => isGarbageItem(item))) return true;
  const meaningful = items.filter((item) => !isNonDishLabel(item));
  // Yalnızca su/ekmek/çaydan ibaret bir öğün gerçek menü olamaz
  const realFood = meaningful.filter((item) => {
    const f = foldTurkish(item);
    return !/^(?:500\s*ml\s*)?su$|^(?:ceyrek\s*)?ekmek$|^cay(?:\s*\/\s*bitki\s*cayi)?$/.test(f);
  });
  return realFood.length === 0;
}

const COLOR_WORDS = new Set(['siyah', 'yesil', 'beyaz', 'kirmizi', 'kara', 'sari', 'mor']);

function hasWithSuffix(word) {
  return word.length >= 4 && /(li|lu)$/.test(word);
}

/** Yemek listesini mobil uygulamanın kurallarına göre temizler ve birleştirir. */
export function cleanMealItems(rawItems) {
  if (!Array.isArray(rawItems)) return [];
  let items = rawItems
    .map((x) => displayItem(x))
    .filter((x) => x.length > 0 && !isNonDishLabel(x));

  // "+Yoğurt" gibi ayrı düşmüş ekleri önceki yemeğe bağla
  const mergedSides = [];
  const squashedAll = items.filter((x) => !x.startsWith('+') && !x.startsWith('(')).map((x) => foldTurkish(x).replace(/\s+/g, ''));
  for (const item of items) {
    if (item.startsWith('+') || item.startsWith('(')) {
      const frag = foldTurkish(item).replace(/\s+/g, '');
      if (squashedAll.some((d) => d.length > frag.length && d.endsWith(frag))) continue;
      if (mergedSides.length > 0) {
        mergedSides[mergedSides.length - 1] = displayItem(`${mergedSides[mergedSides.length - 1]} ${item}`);
        continue;
      }
    }
    mergedSides.push(item);
  }
  items = mergedSides;

  // Birebir tekrarları sil
  const seen = new Set();
  items = items.filter((item) => {
    const key = foldTurkish(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Virgülden bölünmüş renk/ek sıfatlarını birleştir ("Siyah" + "Yeşil Zeytin")
  for (let i = items.length - 2; i >= 0; i -= 1) {
    if (items[i].includes(' ') || items[i].includes('/')) continue;
    const w1 = foldTurkish(items[i]).split(' ')[0].replace(/[^a-z]/g, '');
    const w2 = foldTurkish(items[i + 1]).split(' ')[0].replace(/[^a-z]/g, '');
    if ((COLOR_WORDS.has(w1) && COLOR_WORDS.has(w2)) || (hasWithSuffix(w1) && hasWithSuffix(w2))) {
      items.splice(i, 2, `${items[i]} / ${items[i + 1]}`);
    }
  }

  // Su ve ekmek yazımlarını standartlaştır
  items = items.map((item) => {
    const f = foldTurkish(item);
    if (f === 'su' || f === '500 ml su' || f === '500ml su') return '500 ml Su';
    if (f === 'ekmek' || f === 'ceyrek ekmek' || f === '1/4 ekmek') return 'Çeyrek Ekmek';
    return item;
  });

  return items;
}

/** Kalori metninden ya da sayısından geçerli tam sayı (1..4999) çıkarır ("1100-1500 kcal" → 1500). */
export function parseCalories(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 && value < 5000 ? Math.round(value) : null;
  }
  if (typeof value !== 'string') return null;
  const nums = [...value.matchAll(/(\d{3,4})/g)].map((m) => Number(m[1])).filter((n) => n > 0 && n < 5000);
  if (nums.length === 0) return null;
  return Math.round(Math.max(...nums));
}

// --- Kaynaklar arası öğün benzerliği (çoğunluk oylaması için) ---

const IGNORED_WORDS = new Set([
  'su', 'ml', 'cl', 'lt', 'gr', 'adet', 'porsiyon', 'bardak', 'ekmek', 'ceyrek', 'yarim', 'tam', 'cay', 'bitki',
  've', 'ile', 'veya', 'ya', 'da', 'corba', 'corbasi', 'yemek', 'yemegi', 'cesit', 'cesitleri', 'secmeli', 'secenekli',
]);

function stem(word) {
  let w = word;
  if (w.length > 4) w = w.replace(/(lari|leri|si|su)$/, '');
  if (w.length > 4) w = w.replace(/[iu]$/, '');
  return w.slice(0, 6);
}

export function mealTokens(items) {
  const tokens = new Set();
  for (const item of items) {
    for (const word of foldTurkish(item).split(/[^a-z0-9]+/)) {
      if (word.length < 3 || IGNORED_WORDS.has(word) || /^\d+$/.test(word)) continue;
      tokens.add(stem(word));
    }
  }
  return tokens;
}

export const SAME_MENU = 0.7;

export function similarity(aItems, bItems) {
  const a = aItems instanceof Set ? aItems : mealTokens(aItems);
  const b = bItems instanceof Set ? bItems : mealTokens(bItems);
  if (a.size === 0 || b.size === 0) return 0;
  let common = 0;
  for (const t of a) if (b.has(t)) common += 1;
  const smaller = Math.min(a.size, b.size);
  return smaller >= 3 ? common / smaller : common / Math.max(a.size, b.size);
}

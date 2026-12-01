// kyk-yemek-api'nin yemek listelerini temizler (uygulamadaki src/data/menuSource.ts → cleanItems'in aynısı).
// O kaynakta yemekler bazen hem birleşik ("İnegöl Köfte +Piyaz") hem parça parça ("İnegöl Köfte", "+Piyaz")
// yazılıyor, bazen de virgülden bölünüyor ("Siyah", "Yeşil Zeytin").
import { foldTurkish } from './cities.mjs';

function turkishLower(text) {
  return text.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();
}

/** Karşılaştırma için: Türkçe küçük harf, tek boşluk. */
function normalize(text) {
  return turkishLower(text).replace(/\s+/g, ' ').trim();
}

/** Boşluksuz karşılaştırma için: "Halep Dolma +Yoğurt" → "halepdolma+yoğurt". */
function squash(text) {
  return turkishLower(text).replace(/\s+/g, '');
}

/** "+Yoğurt" ya da "(Sos Çeşitleri)" gibi, kendi başına yemek olmayan ek parça mı? */
function isSideFragment(item) {
  return item.startsWith('+') || item.startsWith('(');
}

/** Bir öğenin ilk kelimesi, sadece harfleriyle: "Yeşil Zeytin" → "yeşil". */
function firstWord(item) {
  return normalize(item).split(' ')[0].replace(/[^a-zçğıöşüâîû]/g, '');
}

/** Renk bildiren kelimeler: "Siyah" + "Yeşil Zeytin" aslında "Siyah, Yeşil Zeytin". */
const COLOR_WORDS = new Set(['siyah', 'yeşil', 'beyaz', 'kırmızı', 'kara', 'sarı', 'mor']);

/** "-li/-lı/-lu/-lü" ekli kelime mi? ("Zeytinli", "Peynirli", "Ispanaklı", "Sütlü") */
function hasWithSuffix(word) {
  return word.length >= 4 && /(li|lı|lu|lü)$/.test(word);
}

/**
 * Bir öğünün yemek listesini temizler:
 *  1. Fazla boşlukları ve boş satırları atar.
 *  2. "+Yoğurt" gibi ek parçalar: bir birleşik yemekte zaten varsa silinir, yoksa bir önceki yemeğe eklenir.
 *  3. Birleşik yemeğin ana kısmı ayrıca yazılmışsa silinir ("Halep Dolma +Yoğurt" varken "Halep Dolma").
 *  4. Birebir aynı olanlardan ilki kalır.
 *  5. Virgülden bölünmüş yemekler birleştirilir ("Siyah" + "Yeşil Zeytin" → "Siyah, Yeşil Zeytin").
 */
export function cleanItems(rawItems) {
  let items = rawItems.map((item) => String(item).replace(/\s+/g, ' ').trim()).filter((item) => item.length > 0);

  const wholeDishes = items.filter((item) => !isSideFragment(item)).map(squash);
  const withSides = [];
  for (const item of items) {
    if (isSideFragment(item)) {
      const fragment = squash(item);
      if (wholeDishes.some((dish) => dish.length > fragment.length && dish.endsWith(fragment))) continue;
      if (withSides.length > 0) {
        withSides[withSides.length - 1] = `${withSides[withSides.length - 1]} ${item}`;
        continue;
      }
    }
    withSides.push(item);
  }
  items = withSides;

  items = items.filter((item) => {
    const main = normalize(item);
    return !items.some((other) => {
      const full = normalize(other);
      if (full.length <= main.length || !full.startsWith(main)) return false;
      const rest = full.slice(main.length).trimStart();
      return rest.startsWith('+') || rest.startsWith('(');
    });
  });

  const seen = new Set();
  items = items.filter((item) => {
    const key = foldTurkish(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  for (let i = items.length - 2; i >= 0; i -= 1) {
    if (items[i].includes(' ')) continue;
    const word = firstWord(items[i]);
    const nextWord = firstWord(items[i + 1]);
    const bothColors = COLOR_WORDS.has(word) && COLOR_WORDS.has(nextWord);
    const bothWithSuffix = hasWithSuffix(word) && hasWithSuffix(nextWord);
    if (bothColors || bothWithSuffix) items.splice(i, 2, `${items[i]}, ${items[i + 1]}`);
  }
  return items;
}

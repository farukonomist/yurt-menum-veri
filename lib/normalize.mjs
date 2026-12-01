// Yemek adlarını karşılaştırmak ve göstermek için sadeleştirme.
//
// Kaynaklar aynı yemeği farklı yazıyor: "Mercimek Çorbası", "Mercimek Çorba", "Mercimek", "MERCİMEK ÇORBASI";
// alternatifleri "A / B", "A/B" ya da ayrı satırlar olarak; su ve ekmeği bazen yazıp bazen yazmıyorlar.
// Karşılaştırmada her öğün bir "kelime kökleri kümesi"ne çevrilir ve iki küme ne kadar örtüşüyor diye bakılır.
import { foldTurkish } from './cities.mjs';

/**
 * Karşılaştırmada sayılmayan kelimeler (sadeleştirilmiş yazımla): her öğünde olan su/ekmek/çay,
 * miktarlar ve "çorba", "yemek" gibi bazı sitelerin yazıp bazılarının yazmadığı genel kelimeler.
 */
const IGNORED_WORDS = new Set([
  'su', 'ml', 'cl', 'lt', 'gr', 'adet', 'porsiyon', 'bardak', 'ekmek', 'ceyrek', 'yarim', 'tam', 'cay', 'bitki',
  've', 'ile', 'veya', 'ya', 'da', 'corba', 'corbasi', 'yemek', 'yemegi', 'cesit', 'cesitleri', 'secmeli', 'secenekli',
]);

/** "Mercimek Çorbası" gibi yazımlardaki ekleri kırpar, ilk 6 harfi alır: "corbasi" → "corba", "yumurta" → "yumurt". */
function stem(word) {
  let w = word;
  if (w.length > 4) w = w.replace(/(lari|leri|si|su)$/, '');
  if (w.length > 4) w = w.replace(/[iu]$/, '');
  return w.slice(0, 6);
}

/** Bir yemek satırının kelime kökleri: "Ezogelin Çorba / Brokoli Çorba" → {ezogel, brokol} */
export function dishTokens(item) {
  const tokens = new Set();
  for (const word of foldTurkish(item).split(/[^a-z0-9]+/)) {
    if (word.length < 3 || IGNORED_WORDS.has(word) || /^\d+$/.test(word)) continue;
    tokens.add(stem(word));
  }
  return tokens;
}

/** Bir öğünün bütün yemeklerinin kelime kökleri. */
export function mealTokens(items) {
  const tokens = new Set();
  for (const item of items) for (const token of dishTokens(item)) tokens.add(token);
  return tokens;
}

/**
 * İki öğünün benzerliği (0–1). Küçük kümenin ne kadarının büyükte olduğuna bakılır; böylece bir kaynak
 * alternatifleri ya da su/ekmeği fazladan yazsa da aynı öğün sayılır. Kümeler çok küçükse (3 kökten az)
 * daha sıkı ölçülür, tek bir ortak kelime yüzünden "aynı" denmesin.
 */
export function similarity(itemsA, itemsB) {
  const a = itemsA instanceof Set ? itemsA : mealTokens(itemsA);
  const b = itemsB instanceof Set ? itemsB : mealTokens(itemsB);
  if (a.size === 0 || b.size === 0) return 0;
  let common = 0;
  for (const token of a) if (b.has(token)) common += 1;
  const smaller = Math.min(a.size, b.size);
  return smaller >= 3 ? common / smaller : common / Math.max(a.size, b.size);
}

/**
 * Bu benzerlikten itibaren iki kaynak "aynı menüyü veriyor" sayılır. 1 Aralık 2026 ölçümü (Kasım verisi):
 * aynı gün farklı kaynaklar kahvaltıda %99, akşamda %95 bu eşiğin üstünde; bir gün kaymış menüler %0.
 */
export const SAME_MENU = 0.7;

/**
 * Bir yemek satırını gösterime hazırlar: boşlukları düzeltir, alternatif ve ek işaretlerinin etrafına
 * boşluk koyar. "Mercimek Çorbası/Kremalı Mantar Çorba" → "Mercimek Çorbası / Kremalı Mantar Çorba",
 * "Pirzola+Elma Dilim Patates" → "Pirzola + Elma Dilim Patates". "1/4 Ekmek" ve "+Yoğurt" dokunulmadan kalır.
 */
export function displayItem(item) {
  return String(item)
    .replace(/\s+/g, ' ')
    .replace(/(\p{L}|\))\s*\/\s*(?=\p{L})/gu, '$1 / ')
    .replace(/(\S)\s*\+\s*(?=\S)/gu, '$1 + ')
    .trim();
}

/** Yemek satırı yerine "menü yok" anlamına gelen yazılar (bazı siteler boş günde bunu yazıyor). */
const NO_MENU_PHRASES = ['menu bulunamadi', 'henuz eklenmedi', 'henuz girilmemis', 'listede yer almiyor', 'guncelleniyor', 'menu yok'];

/** Öğün aslında "menü yok" yazısından mı ibaret? */
export function looksLikeNoMenu(items) {
  const text = foldTurkish(items.join(' '));
  return NO_MENU_PHRASES.some((phrase) => text.includes(phrase));
}

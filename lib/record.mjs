// Okuyucuların ürettiği kayıt: bir kaynağın, bir ilin, bir günün, bir öğününün yemek listesi.
// Kaynaklardan gelen veri burada kontrol edilir; bozuk kayıt sessizce yayına girmez.
import { CITY_SLUGS } from './cities.mjs';
import { isIsoDate } from './dates.mjs';
import { isNonDishLine, mealProblem } from './normalize.mjs';

export const MEALS = Object.freeze(['breakfast', 'dinner']);

/** Bir öğünde en fazla kaç yemek olabilir (daha fazlası sayfanın yanlış okunduğunu gösterir). */
const MAX_ITEMS = 25;
const MAX_ITEM_LENGTH = 160;

/**
 * Metni temizler: görünmez karakterleri atar, boşlukları teke indirir.
 * "  Mercimek  Çorbası " → "Mercimek Çorbası"
 */
export function cleanText(value) {
  return String(value ?? '')
    .replace(/[​-‍﻿]/g, '')
    .replace(/[\s ]+/g, ' ')
    .trim();
}

/**
 * Bir kaydı kontrol edip temiz haliyle döndürür; kullanılamazsa `{ error }` döndürür.
 * @param {{ source: string, citySlug: string, date: string, meal: string,
 *           items: unknown[], calories?: unknown, url?: string|null, origin?: string|null }} input
 */
export function makeRecord(input) {
  const { source, citySlug, date, meal, items, calories = null, url = null, origin = null } = input;
  if (!CITY_SLUGS.has(citySlug)) return { error: `tanınmayan il: ${citySlug}` };
  if (!isIsoDate(date)) return { error: `geçersiz tarih: ${date}` };
  if (!MEALS.includes(meal)) return { error: `geçersiz öğün: ${meal}` };
  if (!Array.isArray(items)) return { error: 'yemek listesi yok' };

  // Yemek olmayan satırlar ("Al Götür Menü", "850 kcal", "-") atılır; öğünün kendisi kalır.
  const cleaned = items.map(cleanText).filter((item) => item.length > 0 && !isNonDishLine(item));
  if (cleaned.length === 0) return { error: 'yemek listesi boş' };
  if (cleaned.length > MAX_ITEMS) return { error: `çok fazla yemek (${cleaned.length})` };
  if (cleaned.some((item) => item.length > MAX_ITEM_LENGTH)) return { error: 'çok uzun yemek adı' };
  // "Menü yok" yazısı, sayfadan sızan yazı ya da sadece su/ekmek/çay: bu öğün yanlış okunmuş, hiç alınmaz.
  const problem = mealProblem(cleaned);
  if (problem) return { error: problem };

  const kcal = Number(calories);
  return {
    record: {
      source,
      citySlug,
      date,
      meal,
      items: cleaned,
      calories: Number.isFinite(kcal) && kcal > 0 && kcal < 5000 ? Math.round(kcal) : null,
      url,
      origin, // kaynak verisini başka bir siteden alıyorsa o sitenin kimliği (karşılaştırmada önemli)
    },
  };
}

/** Bir kaynağın aynı il, gün ve öğün için tek kaydı olur; bu, o kaydın anahtarıdır. */
export function recordKey(record) {
  return `${record.citySlug}|${record.date}|${record.meal}`;
}

/**
 * Okuyucuların kayıt toplamasını kolaylaştırır: geçerli kayıtları biriktirir,
 * geçersizleri sayar (ilk birkaç tanesinin nedenini not eder).
 * Aynı il, gün ve öğün ikinci kez gelirse (ör. hem "bugün" hem "aylık" sayfasında) sonuncusu geçerli olur.
 */
export function createRecordSink(source) {
  const records = [];
  const positions = new Map(); // anahtar → records içindeki yeri
  const problems = [];
  let rejected = 0;
  return {
    records,
    problems,
    get rejected() {
      return rejected;
    },
    add(fields) {
      const result = makeRecord({ source, ...fields });
      if (result.record) {
        const key = recordKey(result.record);
        if (positions.has(key)) {
          records[positions.get(key)] = result.record;
        } else {
          positions.set(key, records.length);
          records.push(result.record);
        }
        return true;
      }
      rejected += 1;
      if (problems.length < 5) problems.push(`${fields.citySlug ?? '?'} ${fields.date ?? '?'} ${fields.meal ?? '?'}: ${result.error}`);
      return false;
    },
  };
}

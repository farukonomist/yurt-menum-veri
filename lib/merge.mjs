// Ay dosyaları: her kaynağın her gün için söylediği, hiç silinmeden saklanır.
//
// data/months/YYYY-MM.json
// {
//   "month": "2026-12",
//   "days": { "2026-12-01": { "ankara": { "breakfast": { "kepce": { "items": [...], "kcal": 850,
//              "seen": "2026-12-01", "changed": "2026-12-03" } } } } }
// }
//  - seen: kaydın ilk görüldüğü gün; changed: kaynak listeyi sonradan değiştirdiyse o gün.
//  - Aynı yemekler sadece farklı sırada gelirse değişiklik sayılmaz; arşivdeki sıra korunur.
//  - Kaynak bir günü sonradan sitesinden kaldırsa da (ör. ay değişince) bizdeki kayıt kalır.
//    Tek istisna "tam" kaynaklar (öğrenci gönderimleri): dosyası silinen/düzeltilen menü kalkar (retractMissing).
//  - Her çalışmada değişmeyen alan yok (son görülme zamanı tutulmaz); veri değişmedikçe dosya aynı kalır.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { monthOf } from './dates.mjs';
import { MEALS } from './record.mjs';
import { stringifyStable } from './json.mjs';

/** @typedef {{ items: string[], kcal?: number, origin?: string, seen: string, changed?: string }} Observation */

/** Ay dosyalarını okur (olmayan ay boş başlar). store: Map<"YYYY-MM", { month, days }> */
export async function loadMonths(dir, months, store = new Map()) {
  for (const month of months) {
    if (store.has(month)) continue;
    try {
      const data = JSON.parse(await readFile(path.join(dir, `${month}.json`), 'utf8'));
      if (data?.month !== month || typeof data.days !== 'object') throw new Error(`${month}.json bozuk`);
      store.set(month, data);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      store.set(month, { month, days: {} });
    }
  }
  return store;
}

/**
 * Sıra farkını yok sayan karşılaştırma anahtarı: liste sırası ve bir satırdaki alternatiflerin sırası
 * önemsizdir ("B / A" = "A / B"). Kaynaklar aynı menüyü farklı sırada verebiliyor; bu "değişiklik" değildir.
 */
function canonical(items) {
  return items
    .map((item) => item.split(/\s*\/\s*/).map((part) => part.trim()).sort().join(' / '))
    .sort()
    .join('\n');
}

function sameItems(a, b) {
  return canonical(a) === canonical(b);
}

/**
 * Okuyucuların kayıtlarını arşive ekler. Ayları önceden yüklenmiş olmalı (loadMonths).
 * @returns {{ added: number, changed: number, unchanged: number, touched: Set<string> }}
 */
export function mergeRecords(store, records, today) {
  const result = { added: 0, changed: 0, unchanged: 0, touched: new Set() };
  for (const record of records) {
    const month = monthOf(record.date);
    const data = store.get(month);
    if (!data) throw new Error(`${month} ayı yüklenmeden kayıt eklenemez`);
    const meals = ((data.days[record.date] ??= {})[record.citySlug] ??= {});
    const sources = (meals[record.meal] ??= {});
    const old = sources[record.source];
    const next = { items: record.items };
    if (record.calories) next.kcal = record.calories;
    if (record.origin) next.origin = record.origin;

    if (!old) {
      sources[record.source] = { ...next, seen: today };
      result.added += 1;
      result.touched.add(month);
    } else if (!sameItems(old.items, next.items) || old.origin !== next.origin) {
      sources[record.source] = { ...next, seen: old.seen, changed: today };
      result.changed += 1;
      result.touched.add(month);
    } else {
      if (next.kcal && old.kcal !== next.kcal) {
        old.kcal = next.kcal;
        result.touched.add(month);
      }
      result.unchanged += 1;
    }
  }
  return result;
}

/**
 * "Tam" kaynaklar için (bugün sadece öğrenci gönderimleri): kaynak bu çalışmada [from, to] günlerini eksiksiz
 * okuduysa, o günlerde arşivde olup bu çalışmada gelmeyen öğünleri arşivden kaldırır. Böylece yanlış eklenen
 * bir menü, dosyası silinince ya da düzeltilince yayından da kalkar. Sitelerden gelen kayıtlarda kullanılmaz:
 * sitenin sonradan kaldırdığı günler arşivde kalmalı.
 * @param {Map<string, { month: string, days: object }>} store
 * @param {{ source: string, from: string, to: string, records: Array<{ source: string, date: string, citySlug: string, meal: string }> }} options
 * @returns {{ removed: number, touched: Set<string> }}
 */
export function retractMissing(store, { source, from, to, records }) {
  const reported = new Set(
    records.filter((record) => record.source === source).map((record) => `${record.date}|${record.citySlug}|${record.meal}`)
  );
  const result = { removed: 0, touched: new Set() };
  for (const [month, data] of store) {
    for (const date of Object.keys(data.days)) {
      if (date < from || date > to) continue;
      const cities = data.days[date];
      for (const citySlug of Object.keys(cities)) {
        for (const meal of MEALS) {
          const sources = cities[citySlug][meal];
          if (!sources?.[source] || reported.has(`${date}|${citySlug}|${meal}`)) continue;
          delete sources[source];
          if (Object.keys(sources).length === 0) delete cities[citySlug][meal];
          result.removed += 1;
          result.touched.add(month);
        }
        if (Object.keys(cities[citySlug]).length === 0) delete cities[citySlug];
      }
      if (Object.keys(cities).length === 0) delete data.days[date];
    }
  }
  return result;
}

/** Bir il, gün ve öğün için bütün kaynakların gözlemleri: [{ source, items, kcal, origin }] */
export function observationsAt(store, date, citySlug, meal) {
  const sources = store.get(monthOf(date))?.days?.[date]?.[citySlug]?.[meal];
  if (!sources) return [];
  return Object.entries(sources).map(([source, obs]) => ({ source, items: obs.items, kcal: obs.kcal ?? null, origin: obs.origin ?? null }));
}

/** Arşivdeki bütün (gün, il, öğün) yerlerini gezer. */
export function* eachSlot(store) {
  for (const [, data] of [...store.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    for (const date of Object.keys(data.days).sort()) {
      for (const citySlug of Object.keys(data.days[date]).sort()) {
        for (const meal of MEALS) {
          if (data.days[date][citySlug][meal]) yield { date, citySlug, meal };
        }
      }
    }
  }
}

/** Değişen ayları yazar. Önce geçici dosyaya yazıp sonra adını değiştirir (yarım dosya kalmasın). */
export async function saveMonths(dir, store, months) {
  await mkdir(dir, { recursive: true });
  for (const month of months) {
    const data = store.get(month);
    if (!data) continue;
    const file = path.join(dir, `${month}.json`);
    await writeFile(`${file}.tmp`, stringifyStable(data), 'utf8');
    await rename(`${file}.tmp`, file);
  }
}

// kepce.org — açık JSON API (https://kepce.org/api/v1).
// Kullanım şartı: verinin yanında görünür kaynak ve bağlantı (attribution).
// İsimsiz kullanımda sınır dakikada 240 istek; biz istekler arasında 1 sn bekliyoruz.
import { toCitySlug } from '../lib/cities.mjs';
import { firstDayOf, lastDayOf } from '../lib/dates.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const API = 'https://kepce.org/api/v1';
const PAGE_URL = 'https://kepce.org';

export const source = {
  id: 'kepce',
  name: 'kepce.org',
  homepage: PAGE_URL,
  delays: { 'kepce.org': 1000 },
  attribution: 'https://kepce.org - Veriler FSEK Ek Madde 8 ve TTK Madde 55 uyarınca kaynak belirtilerek kullanılabilir.',
  collect,
};

const MEALS = { breakfast: 'breakfast', dinner: 'dinner' };

function asList(json) {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  return [];
}

/**
 * Kepçe'nin yemek listesi: aynı sıra numarasındaki (order_index) yemekler birbirinin alternatifidir.
 * Her sıra tek satır olur: "Ezogelin Çorba / Brokoli Çorba". Asıl yemek önce, alternatifler Türkçe alfabe
 * sırasıyla gelir: API aynı günün alternatiflerini her istekte farklı sırada verebiliyor (1 Aralık 2026'da
 * görüldü), sabit sıra olmazsa arşiv her çalışmada "değişti" sanar.
 * Kaynağın kendi yazımı (raw_name) varsa o kullanılır ("500 ml Su", "Çeyrek Ekmek").
 */
export function kepceItems(items) {
  const slots = new Map();
  (Array.isArray(items) ? items : []).forEach((item, position) => {
    const name = (typeof item?.raw_name === 'string' && item.raw_name.trim()) || (typeof item?.name === 'string' && item.name.trim());
    if (!name) return;
    const order = Number.isFinite(item.order_index) ? item.order_index : 1000 + position;
    if (!slots.has(order)) slots.set(order, []);
    slots.get(order).push({ name, alternative: item.is_alternative === true, position });
  });
  return [...slots.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, dishes]) =>
      dishes
        .sort((a, b) => Number(a.alternative) - Number(b.alternative) || a.name.localeCompare(b.name, 'tr'))
        .map((dish) => dish.name)
        .join(' / ')
    );
}

/** /menus/range cevabını kayıtlara çevirir. Onaylanmamış (status ≠ approved) kayıtlar atılır. */
export function parseKepceRange(json) {
  const out = [];
  for (const entry of asList(json)) {
    if (entry?.status && entry.status !== 'approved') continue;
    const citySlug = toCitySlug(entry?.city_slug ?? entry?.city_name ?? '');
    const meal = MEALS[entry?.meal_type];
    const date = typeof entry?.serve_date === 'string' ? entry.serve_date.slice(0, 10) : null;
    if (!citySlug || !meal || !date) continue;
    out.push({
      citySlug,
      date,
      meal,
      items: kepceItems(entry.items),
      calories: entry.calorie_range_max ?? entry.calorie_range_min ?? null,
      url: PAGE_URL,
    });
  }
  return out;
}

/**
 * /menus/days cevabı: her il için menüsü olan günler.
 * @returns {Map<string, { theirSlug: string, dates: Set<string> }>} bizim il adımız → Kepçe'deki adı ve günler
 */
export function parseKepceDays(json) {
  const byCity = new Map();
  for (const entry of asList(json)) {
    const citySlug = toCitySlug(entry?.city_slug ?? '');
    if (!citySlug || typeof entry?.date !== 'string') continue;
    if (!byCity.has(citySlug)) byCity.set(citySlug, { theirSlug: entry.city_slug, dates: new Set() });
    byCity.get(citySlug).dates.add(entry.date.slice(0, 10));
  }
  return byCity;
}

/** /public/cities cevabı: bizim il adımız → Kepçe'deki adı. */
export function parseKepceCities(json) {
  const cities = new Map();
  for (const city of asList(json)) {
    const citySlug = toCitySlug(city?.slug ?? city?.name ?? '');
    if (citySlug && typeof city?.slug === 'string') cities.set(citySlug, city.slug);
  }
  return cities;
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  const { http } = ctx;

  // Hangi ilin hangi ayda menüsü var? (Ay başına tek istek.) Sadece menüsü olan iller istenir.
  const wanted = new Map(); // ay → Map(bizim il adı → Kepçe'deki adı) ya da null (bilinmiyor)
  for (const month of ctx.months) {
    const res = await http.get(`${API}/menus/days?month=${month}`, { accept: 'application/json', json: true });
    if (!res.ok) {
      if (res.blocked || res.disallowed) {
        run.note(failureNote(res));
        return run.finish(failureStatus(res));
      }
      run.note(`${month} gün listesi alınamadı (${res.reason}); bütün iller denenecek`);
      wanted.set(month, null);
      continue;
    }
    const cities = new Map();
    for (const [citySlug, { theirSlug, dates }] of parseKepceDays(res.body)) {
      if ([...dates].some((date) => inRange(date, ctx))) cities.set(citySlug, theirSlug);
    }
    wanted.set(month, cities);
  }

  // Gün listesi alınamayan aylar için Kepçe'nin il listesi kullanılır.
  let allCities = null;
  if ([...wanted.values()].some((cities) => cities === null)) {
    const res = await http.get(`${API}/public/cities`, { accept: 'application/json', json: true });
    if (!res.ok) {
      run.note(failureNote(res));
      return run.finish(failureStatus(res));
    }
    allCities = parseKepceCities(res.body);
  }

  for (const month of ctx.months) {
    const start = ctx.from > firstDayOf(month) ? ctx.from : firstDayOf(month);
    const end = ctx.to < lastDayOf(month) ? ctx.to : lastDayOf(month);
    for (const theirSlug of (wanted.get(month) ?? allCities ?? new Map()).values()) {
      const url = `${API}/menus/range?city=${encodeURIComponent(theirSlug)}&start_date=${start}&end_date=${end}&dietary_type=normal`;
      const res = await http.get(url, { accept: 'application/json', json: true });
      if (!res.ok) {
        if (res.notFound) continue;
        run.note(failureNote(res));
        if (res.blocked) return run.finish(run.sink.records.length > 0 ? 'ok' : 'blocked');
        continue;
      }
      for (const record of parseKepceRange(res.body)) {
        if (inRange(record.date, ctx)) run.sink.add(record);
      }
    }
  }
  return run.finish();
}

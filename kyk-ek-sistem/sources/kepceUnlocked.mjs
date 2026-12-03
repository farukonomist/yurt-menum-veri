// kepce.org — Eksik İl Odaklı Açık API Okuyucu (/api/v1).
// Yalnızca mevcut menus.json'da eksik yuvası olan illeri sorgular; kepce.org'un zorunlu atıf metnini korur.
import { toCitySlug } from '../lib/cities.mjs';

const API = 'https://kepce.org/api/v1';
const HOME = 'https://kepce.org';

function asList(json) {
  if (Array.isArray(json)) return json;
  if (Array.isArray(json?.data)) return json.data;
  return [];
}

function groupKepceItems(items) {
  const slots = new Map();
  (Array.isArray(items) ? items : []).forEach((item, pos) => {
    const name = (typeof item?.raw_name === 'string' && item.raw_name.trim()) || (typeof item?.name === 'string' && item.name.trim());
    if (!name) return;
    const order = Number.isFinite(item.order_index) ? item.order_index : 1000 + pos;
    if (!slots.has(order)) slots.set(order, []);
    slots.get(order).push({ name, alt: item.is_alternative === true });
  });
  return [...slots.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, list]) =>
      list
        .sort((a, b) => Number(a.alt) - Number(b.alt) || a.name.localeCompare(b.name, 'tr'))
        .map((x) => x.name)
        .join(' / ')
    );
}

export const source = {
  id: 'kepce',
  name: 'kepce.org',
  homepage: HOME,
  attribution: 'https://kepce.org - Veriler FSEK Ek Madde 8 ve TTK Madde 55 uyarınca kaynak belirtilerek kullanılabilir.',
  delays: { 'kepce.org': 1000 },
  async collect(ctx) {
    const records = [];
    const notes = [];
    const months = [...new Set([ctx.analysis.from.slice(0, 7), ctx.analysis.to.slice(0, 7)])];
    const jsonOpts = { accept: 'application/json', json: true };

    const citiesToFetch = new Map(); // citySlug -> theirSlug
    for (const month of months) {
      const dRes = await ctx.http.get(`${API}/menus/days?month=${month}`, jsonOpts);
      if (!dRes.ok) {
        if (dRes.blocked) return { status: 'blocked', records, notes };
        continue;
      }
      for (const entry of asList(dRes.body)) {
        const slug = toCitySlug(entry?.city_slug ?? '');
        const date = typeof entry?.date === 'string' ? entry.date.slice(0, 10) : null;
        if (!slug || !date) continue;
        if (ctx.analysis.needsSlot(date, slug, 'breakfast') || ctx.analysis.needsSlot(date, slug, 'dinner')) {
          citiesToFetch.set(slug, entry.city_slug);
        }
      }
    }

    if (citiesToFetch.size === 0) {
      notes.push('Kepçe üzerindeki tüm onaylı günler mevcut veride zaten dolu.');
      return { status: 'empty', records, notes };
    }

    for (const [citySlug, theirSlug] of citiesToFetch) {
      const url = `${API}/menus/range?city=${encodeURIComponent(theirSlug)}&start_date=${ctx.analysis.from}&end_date=${ctx.analysis.to}&dietary_type=normal`;
      const rRes = await ctx.http.get(url, jsonOpts);
      if (!rRes.ok) continue;
      for (const entry of asList(rRes.body)) {
        if (entry?.status && entry.status !== 'approved') continue;
        const meal = entry?.meal_type === 'breakfast' ? 'breakfast' : entry?.meal_type === 'dinner' ? 'dinner' : null;
        const date = typeof entry?.serve_date === 'string' ? entry.serve_date.slice(0, 10) : null;
        if (!meal || !date || !ctx.analysis.needsSlot(date, citySlug, meal)) continue;
        records.push({
          citySlug,
          date,
          meal,
          items: groupKepceItems(entry.items),
          calories: entry.calorie_range_max ?? entry.calorie_range_min ?? null,
          url: HOME,
        });
      }
    }

    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

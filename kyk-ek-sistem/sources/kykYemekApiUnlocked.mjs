// kyk-yemek-api (GitHub: BeratOrkun/kyk-yemek-api)
// Gerçek menü olmayan yedek veriler (standart_kyk, syrblo_yedek) kesin olarak elenir;
// geçerli kayıtlar asıl kaynağın (origin) kimliğiyle işaretlenir.
import { toCitySlug } from '../lib/cities.mjs';
import { isIsoDate } from '../lib/dates.mjs';

const BASE = 'https://raw.githubusercontent.com/BeratOrkun/kyk-yemek-api/main/data';
const FALLBACKS = new Set(['standart_kyk', 'syrblo_yedek']);

function collectFromMap(citySlugRaw, date, entry, out) {
  const citySlug = toCitySlug(citySlugRaw);
  if (!citySlug || !isIsoDate(date) || !entry || typeof entry !== 'object') return;
  for (const meal of ['breakfast', 'dinner']) {
    const raw = entry[meal];
    if (!raw || typeof raw !== 'object') continue;
    const origin = typeof raw.source === 'string' ? raw.source : '';
    if (!origin || FALLBACKS.has(origin)) continue;
    const items = Array.isArray(raw.items) ? raw.items.filter((x) => typeof x === 'string') : [];
    if (items.length === 0) continue;
    out.set(`${citySlug}|${date}|${meal}`, {
      citySlug,
      date,
      meal,
      items,
      calories: raw.calories ?? null,
      url: typeof raw.source_url === 'string' && /^https?:\/\//i.test(raw.source_url) ? raw.source_url : null,
      origin,
    });
  }
}

export const source = {
  id: 'kykYemekApi',
  name: 'kyk-yemek-api (GitHub)',
  homepage: 'https://github.com/BeratOrkun/kyk-yemek-api',
  delays: { 'raw.githubusercontent.com': 300 },
  async collect(ctx) {
    const jsonOpts = { accept: 'application/json', json: true };
    const [arch, tod] = await Promise.all([
      ctx.http.get(`${BASE}/kyk_menus.json`, jsonOpts),
      ctx.http.get(`${BASE}/kyk_today.json`, jsonOpts),
    ]);
    if (!arch.ok && !tod.ok) return { status: 'error', records: [], notes: ['GitHub dosyaları okunamadı'] };

    const map = new Map();
    if (arch.ok && typeof arch.body?.by_date === 'object') {
      for (const [date, cities] of Object.entries(arch.body.by_date)) {
        for (const [slug, entry] of Object.entries(cities ?? {})) collectFromMap(slug, date, entry, map);
      }
    }
    if (tod.ok && typeof tod.body?.menus === 'object') {
      for (const [slug, entry] of Object.entries(tod.body.menus)) {
        const date = entry?.date ?? tod.body?.date;
        collectFromMap(slug, date, entry, map);
      }
    }

    const records = [...map.values()].filter((r) => ctx.analysis.needsSlot(r.date, r.citySlug, r.meal));
    return { status: records.length > 0 ? 'ok' : 'empty', records, notes: [] };
  },
};

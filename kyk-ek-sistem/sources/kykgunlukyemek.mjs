// KYK Günlük Yemek Arşivi (GitHub: ramazanberatyildiz-create/kykgunlukyemek)
// Her gece GitHub Actions ile çalışan ve kykyemekliste.com verisini 38+ il için JSON olarak
// raw.githubusercontent.com üzerinde yayımlayan açık veri deposu.
// Asıl kaynak kykyemekliste.com olduğu için origin='kykyemekliste' olarak işaretlenir.
import { toCitySlug } from '../lib/cities.mjs';
import { isIsoDate } from '../lib/dates.mjs';

const BASE = 'https://raw.githubusercontent.com/ramazanberatyildiz-create/kykgunlukyemek/main/data';
const HOME = 'https://github.com/ramazanberatyildiz-create/kykgunlukyemek';

export function parseKykgunlukCity(json, fallbackSlug) {
  const citySlug = toCitySlug(json?.slug ?? json?.city ?? fallbackSlug ?? '');
  if (!citySlug || typeof json?.menus !== 'object' || json.menus === null) return [];
  const out = [];
  for (const [date, day] of Object.entries(json.menus)) {
    if (!isIsoDate(date) || !day || typeof day !== 'object') continue;
    for (const [trKey, meal, urlSuffix] of [['kahvalti', 'breakfast', 'kahvalti'], ['aksam', 'dinner', 'aksam']]) {
      const m = day[trKey];
      if (!m || !Array.isArray(m.items) || m.items.length === 0) continue;
      out.push({
        citySlug,
        date,
        meal,
        items: m.items,
        calories: m.calories ?? null,
        url: `https://kykyemekliste.com/${citySlug}/${urlSuffix}`,
        origin: 'kykyemekliste',
      });
    }
  }
  return out;
}

export const source = {
  id: 'kykgunlukyemek',
  name: 'kykyemekliste.com (GitHub Aynası)',
  homepage: HOME,
  delays: { 'raw.githubusercontent.com': 300 },
  async collect(ctx) {
    const idx = await ctx.http.get(`${BASE}/index.json`, { accept: 'application/json', json: true });
    if (!idx.ok) return { status: 'error', records: [], notes: ['index.json okunamadı'] };

    const available = Array.isArray(idx.body?.availableSlugs) ? idx.body.availableSlugs : [];
    const needed = available.filter((rawSlug) => {
      const slug = toCitySlug(rawSlug);
      return slug && ctx.analysis.needsCity(slug);
    });

    const records = [];
    for (const rawSlug of needed) {
      const res = await ctx.http.get(`${BASE}/${encodeURIComponent(rawSlug)}.json`, { accept: 'application/json', json: true });
      if (!res.ok) continue;
      for (const rec of parseKykgunlukCity(res.body, rawSlug)) {
        if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) {
          records.push(rec);
        }
      }
    }
    return {
      status: records.length > 0 ? 'ok' : 'empty',
      records,
      notes: [`${needed.length} eksik il kontrol edildi.`],
    };
  },
};

// Açık GitHub İl Depoları Keşfedici ve Okuyucu:
//  - Bilinen il depolarını (ör. cantsdlnn/tokat-kyk-menu) kontrol eder.
//  - Ayrıca GitHub açık arama API'si üzerinden son 45 günde güncellenen "<il>-kyk-menu" / "kyk"
//    depolarını tarar; standart JSON menü (data/menus/YYYY-MM.json veya data/<il>.json) bulursa otomatik okur!
import { toCitySlug } from '../lib/cities.mjs';
import { addDays, isIsoDate } from '../lib/dates.mjs';

const KNOWN_CITY_REPOS = [
  { citySlug: 'tokat', repo: 'cantsdlnn/tokat-kyk-menu', pattern: 'tokat-month' },
];

export function parseMonthDaysJson(json, citySlug, month, url) {
  const [year, monthNo] = month.split('-').map(Number);
  if (json?.year !== year || json?.month !== monthNo || !Array.isArray(json?.days)) return [];
  const sharedB = Array.isArray(json.sharedBreakfast) ? json.sharedBreakfast.filter((x) => typeof x === 'string') : [];
  const sharedD = Array.isArray(json.sharedDinner) ? json.sharedDinner.filter((x) => typeof x === 'string') : [];
  const out = [];
  for (const day of json.days) {
    const date = `${month}-${String(day?.day).padStart(2, '0')}`;
    if (!isIsoDate(date)) continue;
    const b = Array.isArray(day.breakfast) ? day.breakfast.filter((x) => typeof x === 'string') : [];
    const d = Array.isArray(day.dinner) ? day.dinner.filter((x) => typeof x === 'string') : [];
    if (b.length > 0) out.push({ citySlug, date, meal: 'breakfast', items: [...b, ...sharedB], calories: day.breakfastKcal ?? null, url });
    if (d.length > 0) out.push({ citySlug, date, meal: 'dinner', items: [...d, ...sharedD], calories: day.dinnerKcal ?? null, url });
  }
  return out;
}

export const source = {
  id: 'tokat',
  name: 'Açık GitHub İl Menü Depoları',
  homepage: 'https://github.com/cantsdlnn/tokat-kyk-menu',
  delays: { 'raw.githubusercontent.com': 400, 'api.github.com': 1500 },
  async collect(ctx) {
    const records = [];
    const notes = [];
    const months = [...new Set([ctx.analysis.from.slice(0, 7), ctx.analysis.to.slice(0, 7)])];
    const reposToCheck = [...KNOWN_CITY_REPOS];

    // Dinamik keşif: GitHub'da yeni açılmış "<il>-kyk-menu" depolarını ara
    const since = addDays(ctx.analysis.today, -45);
    const searchUrl = `https://api.github.com/search/repositories?q=${encodeURIComponent(`kyk menu pushed:>${since}`)}&sort=updated&per_page=30`;
    const searchRes = await ctx.http.get(searchUrl, { accept: 'application/vnd.github+json', json: true });
    if (searchRes.ok && Array.isArray(searchRes.body?.items)) {
      for (const item of searchRes.body.items) {
        const namePart = String(item?.name ?? '').replace(/[-_]?kyk[-_]?menu.*$/i, '');
        const guessedCity = toCitySlug(namePart);
        if (guessedCity && ctx.analysis.needsCity(guessedCity) && !reposToCheck.some((r) => r.repo === item.full_name)) {
          reposToCheck.push({ citySlug: guessedCity, repo: item.full_name, branch: item.default_branch || 'main' });
        }
      }
    }

    for (const entry of reposToCheck) {
      if (!ctx.analysis.needsCity(entry.citySlug)) continue;
      const branch = entry.branch || 'main';
      const repoHome = `https://github.com/${entry.repo}`;
      for (const month of months) {
        const url = `https://raw.githubusercontent.com/${entry.repo}/${branch}/data/menus/${month}.json`;
        const res = await ctx.http.get(url, { accept: 'application/json', json: true });
        if (!res.ok) continue;
        for (const rec of parseMonthDaysJson(res.body, entry.citySlug, month, repoHome)) {
          if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
        }
      }
    }

    notes.push(`${reposToCheck.length} il bazlı GitHub deposu kontrol edildi.`);
    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

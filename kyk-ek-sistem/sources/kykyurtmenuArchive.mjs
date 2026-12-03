// kykyurtmenu.com — Aylık Arşiv Sayfası Okuyucu (/{il}/arsiv/{ay}-{yıl}).
// robots.txt kuralları: ?date= ve /api/ kapalı; aylık /arsiv/ sayfaları açık.
// Bartın, Elazığ, Hatay ve Kastamonu gibi yalnızca bu sitede yer alan eksik illeri önceler.
// Site 403/429 döndürürse ilk istekte saygıyla durur ve kesinlikle zorlamaz.
import { foldTurkish } from '../lib/cities.mjs';
import { stripTags } from '../lib/clean.mjs';
import { TURKISH_MONTHS } from '../lib/dates.mjs';

const BASE = 'https://www.kykyurtmenu.com';
const EXCLUSIVE_PRIORITY = new Set(['bartin', 'elazig', 'hatay', 'kastamonu', 'afyonkarahisar', 'amasya', 'bilecik', 'edirne']);
const MAX_ARCHIVE_PAGES = 6;

export function parseKykyurtmenuArchive(html, citySlug) {
  const out = [];
  const text = String(html ?? '');
  const seenDates = new Set();

  // Her gün kartında ?date=YYYY-MM-DD bağlantısı ve altında Kahvaltı / Akşam listeleri bulunur
  const parts = text.split(/(?=<div[^>]*class=["'][^"']*glass-panel)/i);
  for (const part of parts) {
    const dm = /[?&]date=(\d{4}-\d{2}-\d{2})/.exec(part);
    if (!dm) continue;
    const date = dm[1];
    if (seenDates.has(date)) continue;
    seenDates.add(date);

    for (const block of part.matchAll(/<p[^>]*>([\s\S]*?)<\/p>\s*<ul[^>]*>([\s\S]*?)<\/ul>/gi)) {
      const label = stripTags(block[1]);
      const meal = /kahvalt/i.test(label) ? 'breakfast' : /akşam/i.test(label) ? 'dinner' : null;
      if (!meal) continue;
      const items = [...block[2].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => stripTags(m[1])).filter(Boolean);
      if (items.length > 0) {
        out.push({ citySlug, date, meal, items, calories: null, url: `${BASE}/${citySlug}` });
      }
    }
  }
  return out;
}

export const source = {
  id: 'kykyurtmenu',
  name: 'kykyurtmenu.com',
  homepage: BASE,
  delays: { 'www.kykyurtmenu.com': 8000 },
  async collect(ctx) {
    const records = [];
    const notes = [];
    const [year, mStr] = ctx.analysis.currentMonth.split('-');
    const monthSlug = foldTurkish(TURKISH_MONTHS[Number(mStr) - 1]);

    const targets = [
      ...ctx.analysis.targetCities.filter((c) => EXCLUSIVE_PRIORITY.has(c.slug)),
      ...ctx.analysis.targetCities.filter((c) => !EXCLUSIVE_PRIORITY.has(c.slug) && c.status !== 'eksik_gun'),
    ].slice(0, MAX_ARCHIVE_PAGES);

    for (const diag of targets) {
      const url = `${BASE}/${diag.slug}/arsiv/${monthSlug}-${year}`;
      const res = await ctx.http.get(url);
      if (!res.ok) {
        if (res.blocked) {
          notes.push(`Arşiv sayfası bu ağdan erişimi kabul etmedi (${res.reason}); zorlanmadı.`);
          return { status: records.length > 0 ? 'ok' : 'blocked', records, notes };
        }
        continue;
      }
      for (const rec of parseKykyurtmenuArchive(res.body, diag.slug)) {
        if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
      }
    }

    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

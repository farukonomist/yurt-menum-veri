// kykyemekmenu.com — il başına iki sayfa: /menu/{il}/sabah/ ve /menu/{il}/aksam/ (sadece o günün menüsü).
// İncelemede (1 Aralık 2026) sitedeki menüler Eylül tarihliydi; yani site güncellenmiyor.
// Bu yüzden önce TEK bir sayfaya bakılır; menü eskiyse diğer sayfalar hiç istenmez (siteyi yormamak için).
import * as cheerio from 'cheerio';
import { CITIES } from '../lib/cities.mjs';
import { addDays, parseTurkishDate } from '../lib/dates.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://kykyemekmenu.com';
const PROBE_CITY = 'kayseri';
const PATHS = { breakfast: 'sabah', dinner: 'aksam' };
/** Menü bundan daha eskiyse site "güncellenmiyor" sayılır. */
const STALE_AFTER_DAYS = 3;

export const source = {
  id: 'kykyemekmenu',
  name: 'kykyemekmenu.com',
  homepage: BASE,
  delays: { 'kykyemekmenu.com': 3000 },
  pageUrl: (citySlug, meal) => `${BASE}/menu/${citySlug}/${PATHS[meal] ?? PATHS.dinner}/`,
  collect,
};

/** Bir öğün sayfası → { date, items, calories } ya da null. "🍽️ 1100-1500 kcal" satırı kaloridir. */
export function parseMealPage(html) {
  const $ = cheerio.load(html);
  const main = $('main').first();
  const scope = main.length > 0 ? main : $('body');

  let date = null;
  scope.find('div, span, p, time').each((_, el) => {
    if (date) return;
    const text = cleanText($(el).text());
    if (text.includes('📅') && text.length < 60) date = parseTurkishDate(text);
  });

  const items = [];
  let calories = null;
  scope
    .find('ul')
    .first()
    .find('li')
    .each((_, li) => {
      const text = cleanText($(li).text()).replace(/^\p{Extended_Pictographic}️?\s*/u, '');
      const kcal = /^(\d{3,4})\s*(?:-\s*(\d{3,4}))?\s*kcal$/i.exec(text);
      if (kcal) {
        calories = Number(kcal[2] ?? kcal[1]);
        return;
      }
      if (text) items.push(text);
    });

  return date && items.length > 0 ? { date, items, calories } : null;
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  const { http } = ctx;

  const probe = await http.get(`${BASE}/menu/${PROBE_CITY}/aksam/`);
  if (!probe.ok) {
    run.note(failureNote(probe));
    return run.finish(failureStatus(probe));
  }
  const sample = parseMealPage(probe.body);
  if (!sample) {
    run.note('Örnek sayfa okunamadı; sayfa yapısı değişmiş olabilir.');
    return run.finish('error');
  }
  if (sample.date < addDays(ctx.today, -STALE_AFTER_DAYS)) {
    run.note(`Sitedeki menüler eski (${sample.date}); diğer sayfalar istenmedi.`);
    return run.finish('stale');
  }

  for (const city of CITIES) {
    for (const [meal, path] of Object.entries(PATHS)) {
      const url = `${BASE}/menu/${city.slug}/${path}/`;
      const res = await http.get(url);
      if (!res.ok) {
        if (res.notFound) continue;
        run.note(failureNote(res));
        if (res.blocked || res.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(res));
        continue;
      }
      const page = parseMealPage(res.body);
      if (page && inRange(page.date, ctx)) {
        run.sink.add({ citySlug: city.slug, date: page.date, meal, items: page.items, calories: page.calories, url });
      }
    }
  }
  return run.finish();
}

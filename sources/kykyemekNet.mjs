// kykyemek.net — WordPress sitesi. Sayfalar sunucuda hazırlanır:
//   /today-menu/  → bütün illerin bugünkü menüsü tek sayfada (il listesini de buradan alırız)
//   /{il}/        → o ilin içinde bulunulan aydaki bütün günleri
// Her gün bir <section class="kyk-day-box">; öğünler data-meal="kahvalti" / "aksam".
// robots.txt sadece /wp-admin/'i kapatıyor.
import * as cheerio from 'cheerio';
import { toCitySlug } from '../lib/cities.mjs';
import { daysInMonth, monthOf, parseTurkishDate } from '../lib/dates.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://kykyemek.net';
const MEALS = { kahvalti: 'breakfast', aksam: 'dinner' };

export const source = {
  id: 'kykyemekNet',
  name: 'kykyemek.net',
  homepage: BASE,
  delays: { 'kykyemek.net': 3000 },
  pageUrl: (citySlug) => `${BASE}/${citySlug}/`,
  collect,
};

/** Bir gün kutusundaki öğünler → [{ meal, items }] */
function parseDayBox($, box) {
  const out = [];
  $(box)
    .find('.kyk-meal-section[data-meal]')
    .each((_, section) => {
      const meal = MEALS[$(section).attr('data-meal')];
      if (!meal) return;
      const items = $(section)
        .find('ul.kyk-dishes li')
        .map((__, li) => cleanText($(li).text()))
        .get()
        .filter(Boolean);
      if (items.length > 0) out.push({ meal, items });
    });
  return out;
}

/** Gün kutusunun tarihi: aria-label ya da başlıktaki "1 Aralık 2026 Salı". */
function dayBoxDate($, box) {
  return parseTurkishDate($(box).attr('aria-label') ?? '') ?? parseTurkishDate(cleanText($(box).find('h3').first().text()));
}

/** İl sayfası → [{ date, meal, items }] */
export function parseCityPage(html) {
  const $ = cheerio.load(html);
  const out = [];
  $('section.kyk-day-box').each((_, box) => {
    const date = dayBoxDate($, box);
    if (!date) return;
    for (const meal of parseDayBox($, box)) out.push({ date, ...meal });
  });
  return out;
}

/** "Bugünün menüsü" sayfası → { cities: [{ citySlug, theirSlug }], records: [{ citySlug, date, meal, items }] } */
export function parseTodayPage(html) {
  const $ = cheerio.load(html);
  const cities = new Map();
  const records = [];
  $('section.kyk-day-box[data-city]').each((_, box) => {
    const theirSlug = $(box).attr('data-city');
    const citySlug = toCitySlug(theirSlug ?? '');
    if (!citySlug) return;
    if (!cities.has(citySlug)) cities.set(citySlug, theirSlug);
    const date = dayBoxDate($, box);
    if (!date) return;
    for (const meal of parseDayBox($, box)) records.push({ citySlug, date, ...meal });
  });
  return { cities: [...cities.entries()].map(([citySlug, theirSlug]) => ({ citySlug, theirSlug })), records };
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  const { http } = ctx;

  const todayRes = await http.get(`${BASE}/today-menu/`);
  if (!todayRes.ok) {
    run.note(failureNote(todayRes));
    return run.finish(failureStatus(todayRes));
  }
  const { cities, records } = parseTodayPage(todayRes.body);
  if (cities.length === 0) {
    run.note('İl listesi okunamadı; sayfa yapısı değişmiş olabilir.');
    return run.finish('error');
  }
  for (const record of records) {
    if (inRange(record.date, ctx)) run.sink.add({ ...record, url: `${BASE}/today-menu/` });
  }

  // İl sayfaları sadece içinde bulunulan ayı gösterir; istenen aylarda bu ay yoksa gerek yok.
  const month = monthOf(ctx.today);
  if (!ctx.months.includes(month)) return run.finish();

  // Bu ayın menüsü elimizde tam olan illerin sayfası 12 saatte bir yeniden okunur (düzeltmeler için).
  // Ay eksikse 3 saatte bir (çalışmalar 6 saat arayla geldiği için pratikte her çalışmada): site ayın ikinci
  // yarısını sonradan ekleyebiliyor (5 Aralık 2026: 15–30 Aralık sonradan geldi, 12 saat beklemek yüzünden
  // yayında yarım gün eksik kaldı). Menüsü hiç olmayan illere her çalışmada bakılır.
  const fullMonth = daysInMonth(month) - 1; // site bazen ayın son gününü vermiyor (Aralık: 1–30)
  let skipped = 0;
  for (const { citySlug, theirSlug } of cities) {
    const key = `${source.id}|${citySlug}|${month}`;
    const stored = ctx.storedDays(citySlug, month);
    if (stored > 0 && ctx.isFresh(key, stored >= fullMonth ? 12 : 3)) {
      skipped += 1;
      continue;
    }
    const url = `${BASE}/${encodeURIComponent(theirSlug)}/`;
    const res = await http.get(url);
    if (res.ok) ctx.markChecked(key);
    if (!res.ok) {
      if (res.notFound) continue;
      run.note(failureNote(res));
      if (res.blocked || res.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(res));
      continue;
    }
    for (const record of parseCityPage(res.body)) {
      if (inRange(record.date, ctx)) run.sink.add({ citySlug, ...record, url });
    }
  }
  if (skipped > 0) run.note(`${skipped} il sayfası yakın zamanda okunduğu için tekrar istenmedi.`);
  return run.finish();
}

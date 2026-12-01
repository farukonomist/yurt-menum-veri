// kykyemekliste.com — Next.js sitesi. İl ve öğün başına bir sayfa: /{il}/kahvalti ve /{il}/aksam.
// Sayfanın içine gömülü veride ("initialMenus") ayın bütün günleri var: her satırda tarih, öğün
// (0 = kahvaltı, 1 = akşam) ve sırayla dört yemek (first, second, third, fourth).
// robots.txt her yere izin veriyor. (Eskiden isteklerimize 403 veriyordu; 1 Aralık 2026'da açıldı.)
// Cloudflare arkasında: 4 sn arayla ~16 sayfadan sonra 429 ("çok fazla istek") verdi. Bu yüzden 10 sn beklenir
// ve bir çalışmada en fazla PAGES_PER_RUN sayfa okunur; hangilerinin okunacağına planlayıcı karar verir.
//
// Aynı gün için bazen iki satır var: genelde ikincisi daha dolu ("Tekirdağ Köfte" →
// "Tekirdağ Köfte / Soya Soslu Tavuk / Bamya Yemeği"), bazen de bir yemek farklı. Satırlar yemek yemek
// birleştirilir: biri diğerinin içinde geçiyorsa uzunu kalır, gerçekten farklıysa "A / B" yazılır.
// Hangisinin doğru olduğuna karşılaştırma adımı (diğer kaynaklarla çoğunluk) karar verir.
import * as cheerio from 'cheerio';
import { foldTurkish, toCitySlug } from '../lib/cities.mjs';
import { isIsoDate } from '../lib/dates.mjs';
import { extractJsonArray, nextFlightText } from '../lib/nextData.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://kykyemekliste.com';
const FIRST_PAGE = { theirSlug: 'istanbul', meal: 'breakfast' };
const PATHS = { breakfast: 'kahvalti', dinner: 'aksam' };
const MEAL_TYPES = { 0: 'breakfast', 1: 'dinner' };
const SLOTS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
/** Bir çalışmada en fazla bu kadar sayfa (her il için 2 sayfa var). */
const PAGES_PER_RUN = 8;

export const source = {
  id: 'kykyemekliste',
  name: 'kykyemekliste.com',
  homepage: BASE,
  delays: { 'kykyemekliste.com': 10_000 },
  pageUrl: (citySlug, meal) => `${BASE}/${citySlug}/${PATHS[meal] ?? PATHS.breakfast}`,
  collect,
};

/** Sayfadaki "/{il}/kahvalti" bağlantılarından il listesi → [{ citySlug, theirSlug }] */
export function parseCityLinks(html) {
  const $ = cheerio.load(html);
  const cities = new Map();
  $('a[href]').each((_, a) => {
    const match = /^(?:https?:\/\/(?:www\.)?kykyemekliste\.com)?\/([a-z0-9-]+)\/(?:kahvalti|aksam)\/?$/.exec($(a).attr('href') ?? '');
    const citySlug = match ? toCitySlug(match[1]) : null;
    if (citySlug && !cities.has(citySlug)) cities.set(citySlug, match[1]);
  });
  return [...cities.entries()].map(([citySlug, theirSlug]) => ({ citySlug, theirSlug }));
}

/** Karşılaştırma için: küçük harf, Türkçe harfler sade, boşluksuz. "Mercimek Çorba / Havuç" → "mercimekcorba/havuc" */
function squash(text) {
  return foldTurkish(text).replace(/\s+/g, '');
}

/** Aynı günün satırlarını yemek yemek birleştirir (bkz. dosya başı). */
export function mergeRows(rows) {
  const items = [];
  for (const slot of SLOTS) {
    const values = [];
    for (const row of rows) {
      const value = typeof row?.[slot] === 'string' ? cleanText(row[slot]) : '';
      if (!value) continue;
      const key = squash(value);
      if (values.some((existing) => squash(existing).includes(key))) continue;
      for (let i = values.length - 1; i >= 0; i -= 1) {
        if (key.includes(squash(values[i]))) values.splice(i, 1);
      }
      values.push(value);
    }
    if (values.length > 0) items.push(values.join(' / '));
  }
  return items;
}

/** Bir sayfanın gömülü verisi → [{ date, meal, items, calories }] */
export function parseMenuPage(html) {
  const rows = extractJsonArray(nextFlightText(html), 'initialMenus');
  if (!Array.isArray(rows)) return [];
  const groups = new Map();
  for (const row of [...rows].sort((a, b) => (a?.id ?? 0) - (b?.id ?? 0))) {
    const meal = MEAL_TYPES[row?.mealType];
    const date = typeof row?.date === 'string' ? row.date.slice(0, 10) : null;
    if (!meal || !isIsoDate(date)) continue;
    const key = `${date}|${meal}`;
    if (!groups.has(key)) groups.set(key, { date, meal, rows: [] });
    groups.get(key).rows.push(row);
  }
  return [...groups.values()].map(({ date, meal, rows: sameDay }) => ({
    date,
    meal,
    items: mergeRows(sameDay),
    calories: sameDay.at(-1)?.totalCalories ?? null,
  }));
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  // Sayfa sınırı en başta alınır: site ilk sayfada bile engellerse planlayıcı bunu bilip sınırı düşürsün.
  const budget = ctx.pageBudget(PAGES_PER_RUN);
  const { http } = ctx;
  const pageUrl = (theirSlug, meal) => `${BASE}/${theirSlug}/${PATHS[meal]}`;

  const add = (citySlug, theirSlug, meal, html) => {
    for (const record of parseMenuPage(html)) {
      if (record.meal === meal && inRange(record.date, ctx)) {
        run.sink.add({ citySlug, ...record, url: pageUrl(theirSlug, meal) });
      }
    }
  };

  // İlk sayfa hem İstanbul kahvaltısını hem de bütün illerin bağlantılarını verir.
  const firstUrl = pageUrl(FIRST_PAGE.theirSlug, FIRST_PAGE.meal);
  const first = await http.get(firstUrl);
  if (!first.ok) {
    run.note(failureNote(first));
    return run.finish(failureStatus(first));
  }
  const cities = parseCityLinks(first.body);
  if (!cities.some((city) => city.theirSlug === FIRST_PAGE.theirSlug)) cities.unshift({ citySlug: 'istanbul', theirSlug: 'istanbul' });
  if (parseMenuPage(first.body).length === 0 && !first.body.includes('initialMenus')) {
    run.note('Sayfadaki gömülü menü verisi bulunamadı; sayfa yapısı değişmiş olabilir.');
    return run.finish('error');
  }
  add('istanbul', FIRST_PAGE.theirSlug, FIRST_PAGE.meal, first.body);
  ctx.markChecked(`${source.id}|istanbul|${FIRST_PAGE.meal}`);

  const pages = cities
    .flatMap(({ citySlug, theirSlug }) =>
      Object.keys(PATHS).map((meal) => ({ citySlug, theirSlug, meal, key: `${source.id}|${citySlug}|${meal}` }))
    )
    .filter((page) => !(page.theirSlug === FIRST_PAGE.theirSlug && page.meal === FIRST_PAGE.meal));
  // İlk sayfa da sınıra dahildir.
  const chosen = ctx.pick(pages, Math.max(1, budget - 1));
  if (chosen.length < pages.length) {
    run.note(`Siteyi yormamak için bu çalışmada ${pages.length} sayfanın ${chosen.length} tanesi okundu; kalanlar sonraki çalışmalarda.`);
  }

  for (const { citySlug, theirSlug, meal, key } of chosen) {
    const res = await http.get(pageUrl(theirSlug, meal));
    if (res.ok || res.notFound) ctx.markChecked(key);
    if (!res.ok) {
      if (res.notFound) continue;
      run.note(failureNote(res));
      if (res.blocked || res.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(res));
      continue;
    }
    add(citySlug, theirSlug, meal, res.body);
  }
  return run.finish();
}

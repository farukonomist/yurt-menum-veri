// kykyurtmenu.com — il başına aylık arşiv sayfası: /{il}/arsiv/{ay}-{yıl} (ör. /ankara/arsiv/kasim-2026).
// Sayfa sunucuda hazırlanır; ayın bütün günleri kahvaltı ve akşam olarak listelenir.
// robots.txt: "?date=" içeren adresler ve /api/ yasak; arşiv sayfaları serbest.
// Site Cloudflare arkasında ve hızlı isteklere 429 ("çok fazla istek") veriyor (1 Aralık 2026: 4 sn arayla ~15 sayfadan sonra).
// Bu yüzden istekler arasında 10 sn beklenir ve bir çalışmada en fazla PAGES_PER_RUN sayfa okunur;
// iller çalışmalar arasında sırayla dolaşılır. Engel gelirse o çalışmada bırakılır.
// 429 cezası uzun sürüyor: ilk 429'dan 13 dk sonra da ilk sayfada yine 429 geldi; bu yüzden sınır düşük tutuldu.
import * as cheerio from 'cheerio';
import { toCitySlug } from '../lib/cities.mjs';
import { monthSlug } from '../lib/dates.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://www.kykyurtmenu.com';
const PAGES_PER_RUN = 8;
const NOT_CITY_PAGES = new Set(['sehirler', 'sss', 'hakkinda', 'gizlilik', 'iletisim', 'blog']);

export const source = {
  id: 'kykyurtmenu',
  name: 'kykyurtmenu.com',
  homepage: BASE,
  delays: { 'www.kykyurtmenu.com': 10_000, 'kykyurtmenu.com': 10_000 },
  pageUrl: (citySlug) => `${BASE}/${citySlug}`,
  collect,
};

/** /sehirler sayfasındaki il bağlantıları → [{ theirSlug, citySlug }] */
export function parseCityList(html) {
  const $ = cheerio.load(html);
  const cities = new Map();
  $('a[href]').each((_, a) => {
    const match = /^(?:https?:\/\/(?:www\.)?kykyurtmenu\.com)?\/([a-z0-9-]+)\/?$/.exec($(a).attr('href') ?? '');
    if (!match || NOT_CITY_PAGES.has(match[1])) return;
    const citySlug = toCitySlug(match[1]);
    if (citySlug && !cities.has(citySlug)) cities.set(citySlug, match[1]);
  });
  return [...cities.entries()].map(([citySlug, theirSlug]) => ({ citySlug, theirSlug }));
}

/**
 * Aylık arşiv sayfası → [{ date, meal, items }]
 * Her gün bir kart: başlıkta "Detay" bağlantısı (/{il}?date=YYYY-MM-DD) günün tarihini verir;
 * kartta "Kahvaltı" ve "Akşam" başlıklarının altındaki listeler o öğünün yemekleridir.
 */
export function parseArchive(html) {
  const $ = cheerio.load(html);
  const out = [];
  const seen = new Set();
  $('a[href*="?date="]').each((_, a) => {
    const date = /[?&]date=(\d{4}-\d{2}-\d{2})/.exec($(a).attr('href') ?? '')?.[1];
    if (!date || seen.has(date)) return;
    let card = $(a).closest('.glass-panel');
    if (card.length === 0) card = $(a).parent().parent();
    seen.add(date);
    card.find('p').each((__, p) => {
      const label = cleanText($(p).text());
      const meal = /kahvalt/i.test(label) ? 'breakfast' : /akşam/i.test(label) ? 'dinner' : null;
      if (!meal) return;
      const items = $(p)
        .nextAll('ul')
        .first()
        .find('li')
        .map((___, li) => cleanText($(li).text()))
        .get()
        .filter(Boolean);
      if (items.length > 0) out.push({ date, meal, items });
    });
  });
  return out;
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  // Sayfa sınırı en başta alınır: site ilk sayfada bile engellerse planlayıcı bunu bilip sınırı düşürsün.
  const budget = ctx.pageBudget(PAGES_PER_RUN);
  const { http } = ctx;

  const list = await http.get(`${BASE}/sehirler`);
  if (!list.ok) {
    run.note(failureNote(list));
    return run.finish(failureStatus(list));
  }
  const cities = parseCityList(list.body);
  if (cities.length === 0) {
    run.note('İl listesi okunamadı; sayfa yapısı değişmiş olabilir.');
    return run.finish('error');
  }

  // Okunacak sayfalar: her il için istenen her ayın arşivi. Hangilerinin okunacağına planlayıcı karar verir
  // (önce menüsü olmayan iller). İl listesi sayfası da sınıra dahildir.
  const pages = ctx.months.flatMap((month) =>
    cities.map((city) => ({ ...city, month, key: `${source.id}|${city.citySlug}|${month}` }))
  );
  const chosen = ctx.pick(pages, Math.max(1, budget - 1));
  if (chosen.length < pages.length) {
    run.note(`Siteyi yormamak için bu çalışmada ${pages.length} sayfanın ${chosen.length} tanesi okundu; kalanlar sonraki çalışmalarda.`);
  }

  for (const page of chosen) {
    const { citySlug, theirSlug, month } = page;
    const [year, monthNo] = month.split('-').map(Number);
    const url = `${BASE}/${theirSlug}/arsiv/${monthSlug(monthNo)}-${year}`;
    const res = await http.get(url);
    if (res.ok || res.notFound) ctx.markChecked(page.key);
    if (!res.ok) {
      if (res.notFound) continue;
      run.note(failureNote(res));
      if (res.blocked || res.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(res));
      continue;
    }
    for (const { date, meal, items } of parseArchive(res.body)) {
      if (date.startsWith(month) && inRange(date, ctx)) {
        run.sink.add({ citySlug, date, meal, items, url: `${BASE}/${theirSlug}` });
      }
    }
  }
  return run.finish();
}

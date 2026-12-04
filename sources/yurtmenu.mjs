// yurtmenu.net — kykyemek.com'un kopyası. 4 Aralık 2026'da sitenin "Veri Detayları" sayfasına göre Aralık verisi olan
// 19 il kykyemek.com'un 19 iliyle birebir aynı; menüler ve kaloriler de aynı. Diğer günleri tarayıcıya /api/'den yüklüyor
// (robots.txt kapatıyor, oraya hiç gidilmez). İl sayfaları (/{il}?date=GÜN) ise sunucuda hazırlanıyor ve robots'ta açık,
// ama her sayfa tek bir günü veriyor. Kullanıcının kararıyla (4 Aralık 2026) yedek olarak okunur:
//  - Kayıtlar asıl site adına işaretlenir (origin: 'kykyemek'): bir kopyanın uyuşması ayrı bir onay sayılmaz;
//    kykyemek.com'a ulaşılamadığı günlerde aynı veri buradan gelir.
//  - Sadece bugünün ve yarının sayfaları istenir. Verisi olan ilin sayfası günde bir okunur. Verisi olmayan ilin sadece
//    bugünkü sayfası haftada bir yoklanır (sitenin yeni il eklediğini görmek için). Çalışma başına en çok 12 sayfa.
//  - Sayfadaki tarih istenen günle uyuşmazsa kayıt alınmaz.
import * as cheerio from 'cheerio';
import { CITIES } from '../lib/cities.mjs';
import { addDays, monthOf, parseTurkishDate } from '../lib/dates.mjs';
import { looksLikeNoMenu } from '../lib/normalize.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://yurtmenu.net';
const PAGES_PER_RUN = 12;
const MEALS = ['breakfast', 'dinner'];

export const source = {
  id: 'yurtmenu',
  name: 'yurtmenu.net',
  homepage: BASE,
  delays: { 'yurtmenu.net': 3000 },
  pageUrl: (citySlug) => `${BASE}/${citySlug}`,
  collect,
};

/**
 * Bir il+gün sayfası → { date, meals: [{ meal, items, calories }] }; tarih okunamazsa null.
 *  - Tarih "p.menu-summary"de: "Cuma, 4 Aralık 2026 için kahvaltı ve akşam yemeği verisi mevcut."
 *  - Her öğün bir kart (article#breakfast-card / #dinner-card): yemekler li.menu-item, kalori .menu-card-meta
 *    ("1100-1500 kcal" → üst sınır, kepce gibi).
 *  - Verisi olmayan öğünde tek satır "Veri yok. Menüye sahipseniz ... mail atabilirsiniz." yazar; o öğün alınmaz.
 */
export function parseDayPage(html) {
  const $ = cheerio.load(html);
  const date = parseTurkishDate(cleanText($('.menu-summary').first().text()));
  if (!date) return null;
  const meals = [];
  for (const meal of MEALS) {
    const card = $(`article#${meal}-card`);
    const items = card
      .find(`#${meal}-menu li.menu-item`)
      .map((_, li) => cleanText($(li).text()))
      .get()
      .filter(Boolean);
    if (items.length === 0 || looksLikeNoMenu(items)) continue;
    const kcal = /(\d{2,4})(?:\s*[-–]\s*(\d{2,4}))?\s*kcal/i.exec(card.find('.menu-card-meta').text());
    meals.push({ meal, items, calories: kcal ? Number(kcal[2] ?? kcal[1]) : null });
  }
  return { date, meals };
}

async function collect(ctx) {
  const { http } = ctx;
  const run = startCollecting(source.id);
  const month = monthOf(ctx.today);
  const tomorrow = addDays(ctx.today, 1);

  // Verisi olan il: bugün ve yarın, günde bir. Verisi olmayan il: sadece bugün, haftada bir.
  const pages = [];
  for (const { slug } of CITIES) {
    const known = ctx.storedDays(slug, month) > 0;
    for (const date of known ? [ctx.today, tomorrow] : [ctx.today]) {
      if (!inRange(date, ctx)) continue;
      const key = `${source.id}|${slug}|${date}`;
      if (!ctx.isFresh(key, known ? 24 : 7 * 24)) pages.push({ citySlug: slug, date, key });
    }
  }
  const chosen = ctx.pick(pages, ctx.pageBudget(PAGES_PER_RUN));

  for (const page of chosen) {
    const url = `${BASE}/${page.citySlug}?date=${page.date}`;
    const res = await http.get(url);
    if (!res.ok) {
      if (res.notFound) {
        ctx.markChecked(page.key);
        continue;
      }
      run.note(failureNote(res));
      if (res.blocked || res.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(res));
      continue;
    }
    ctx.markChecked(page.key);
    const day = parseDayPage(res.body);
    if (!day || day.date !== page.date) {
      run.note(`${url}: sayfadaki tarih istenen günle uyuşmuyor; alınmadı.`);
      continue;
    }
    for (const { meal, items, calories } of day.meals) {
      // Kopya: oy asıl siteye (kykyemek.com) yazılır, uygulamada da o gösterilir.
      run.sink.add({ citySlug: page.citySlug, date: day.date, meal, items, calories, url, origin: 'kykyemek' });
    }
  }

  if (pages.length > chosen.length) {
    run.note(`Siteyi yormamak için bu çalışmada ${chosen.length} sayfa okundu; ${pages.length - chosen.length} sayfa sonraki çalışmalarda.`);
  }
  return run.finish();
}

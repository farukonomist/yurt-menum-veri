// kykyemek.com — KYK menülerinin asıl kaynaklarından biri (kepce.org ve kyk-yemek-api'nin verisi büyük ölçüde buradan).
// Menü adresi (/Menu/GetDailyMenu) botumuza 401 veriyor. Ana sayfa ise sitenin kendi "şehir seçimi" çereziyle
// (city=<İl>; mealType=false|true) o ilin o öğününün bütün ayını (31 gün) veriyor. robots.txt her yere izin veriyor;
// kullanıcı site sahibinden izin aldı (4 Aralık 2026). Bu yolu kyk-ek-sistem bulmuştu, önceden sadece yoklanıyordu.
//  - Sitede 19 il var (ana sayfadaki il listesi). Listede olmayan il istenirse site sessizce İstanbul'a düşer. Bu yüzden
//    sadece listedeki iller istenir; sayfa başlığı ("Ankara Kyk Akşam Yemeği Listesi") istenen il ve öğünle uyuşmazsa
//    sayfanın hiçbir kaydı alınmaz.
//  - Çerezdeki il adı UTF-8 ile kodlanır (city=%C3%87anakkale); ASCII yazım ("Canakkale") İstanbul'a düşüyor.
//  - Çerezsiz ana sayfa İstanbul kahvaltısıdır; il listesi de oradan okunur (ayrı istek gerekmez).
//  - Her sayfa ayın tamamını verdiği için il+öğün başına 12 saatte bir okumak yeter; çalışma başına sayfa sınırı var.
import * as cheerio from 'cheerio';
import { foldTurkish, toCitySlug } from '../lib/cities.mjs';
import { parseTurkishDate } from '../lib/dates.mjs';
import { looksLikeNoMenu } from '../lib/normalize.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://kykyemek.com';
const HOME = `${BASE}/`;
/** Çalışma başına en çok kaç sayfa (ana sayfa dahil). 19 il × 2 öğün = 38 sayfa, her biri 12 saatte bir yeter. */
const PAGES_PER_RUN = 16;
const MEAL_FLAGS = { breakfast: 'false', dinner: 'true' };

export const source = {
  id: 'kykyemek',
  name: 'kykyemek.com',
  homepage: BASE,
  delays: { 'kykyemek.com': 3000 },
  collect,
};

/** Ana sayfadaki il listesi → [{ citySlug, theirName }]. theirName ("Çanakkale") çerezde kullanılır. */
export function parseCityOptions(html) {
  const $ = cheerio.load(html);
  const out = [];
  const seen = new Set();
  $('option').each((_, el) => {
    const theirName = cleanText($(el).attr('value') ?? '');
    const citySlug = toCitySlug(theirName);
    if (!citySlug || seen.has(citySlug)) return;
    seen.add(citySlug);
    out.push({ citySlug, theirName });
  });
  return out;
}

/** Sayfa başlığı → { citySlug, meal }: "Ankara Kyk Akşam Yemeği Listesi" → ankara, dinner. Tanınmazsa null. */
export function parseTitle(html) {
  const $ = cheerio.load(html);
  const match = /^(.+?) kyk (kahvalti|aksam yemegi) listesi$/.exec(foldTurkish(cleanText($('#menuTitle').text())));
  const citySlug = match ? toCitySlug(match[1]) : null;
  if (!citySlug) return null;
  return { citySlug, meal: match[2] === 'kahvalti' ? 'breakfast' : 'dinner' };
}

/**
 * Bir il+öğün sayfasının günleri → [{ date, items, calories }]. Her gün bir kart:
 *  - tarih ".cardDate" ("1 Aralık 2026 Salı");
 *  - yemekler ilk <div>'deki <p>'ler: seçmeliler "/" ayracıyla (span.slash-separator), ekler ("+Elma Dilim Patates")
 *    span.food-detail-text ile gelir; su ve ekmek ayrı <p>;
 *  - kalori ikinci <div>'de "1100-1500 kcal" → üst sınır (kepce'deki gibi).
 */
export function parseMenuPage(html) {
  const $ = cheerio.load(html);
  const out = [];
  $('div.cardStyle').each((_, card) => {
    const date = parseTurkishDate(cleanText($(card).find('.cardDate').first().text()));
    if (!date) return;
    const items = [];
    $(card)
      .find('.card-body > div')
      .first()
      .children('p')
      .each((_, p) => {
        let text = '';
        $(p)
          .contents()
          .each((_, node) => {
            if (node.type === 'text') text += $(node).text();
            else if ($(node).hasClass('slash-separator')) text += ' / ';
            else if ($(node).hasClass('food-detail-text')) text += ` ${$(node).text()}`;
            else text += $(node).text();
          });
        const line = cleanText(text);
        if (line) items.push(line);
      });
    if (items.length === 0 || looksLikeNoMenu(items)) return; // o gün menü yok
    const kcal = /(\d{2,4})(?:\s*[-–]\s*(\d{2,4}))?\s*kcal/i.exec($(card).find('.card-body').text());
    out.push({ date, items, calories: kcal ? Number(kcal[2] ?? kcal[1]) : null });
  });
  return out;
}

function pageKey(citySlug, meal) {
  return `${source.id}|${citySlug}|${meal}`;
}

const MEAL_NAMES = { breakfast: 'kahvaltı', dinner: 'akşam' };

async function collect(ctx) {
  const { http } = ctx;
  const run = startCollecting(source.id);
  const addPage = (html, { citySlug, meal }) => {
    for (const day of parseMenuPage(html)) {
      if (inRange(day.date, ctx)) run.sink.add({ citySlug, meal, ...day, url: HOME });
    }
  };

  const home = await http.get(HOME);
  if (!home.ok) {
    run.note(failureNote(home));
    return run.finish(failureStatus(home));
  }
  const cities = parseCityOptions(home.body);
  if (cities.length === 0) {
    run.note('İl listesi okunamadı; sayfa yapısı değişmiş olabilir.');
    return run.finish('error');
  }
  // Çerezsiz ana sayfa İstanbul kahvaltısıdır; başlığı uyuyorsa onu da kullanırız.
  const homePage = parseTitle(home.body);
  if (homePage) {
    addPage(home.body, homePage);
    ctx.markChecked(pageKey(homePage.citySlug, homePage.meal));
  }

  const pages = cities
    .flatMap(({ citySlug, theirName }) =>
      Object.keys(MEAL_FLAGS).map((meal) => ({ citySlug, theirName, meal, key: pageKey(citySlug, meal) }))
    )
    .filter((page) => !(homePage && page.citySlug === homePage.citySlug && page.meal === homePage.meal));
  const due = pages.filter((page) => !ctx.isFresh(page.key, 12));
  const chosen = ctx.pick(due, Math.max(1, ctx.pageBudget(PAGES_PER_RUN) - 1)); // ana sayfa da bir sayfa sayılır

  for (const page of chosen) {
    const cookie = `city=${encodeURIComponent(page.theirName)}; mealType=${MEAL_FLAGS[page.meal]}`;
    const res = await http.get(HOME, { cookie });
    if (!res.ok) {
      run.note(failureNote(res));
      if (res.blocked || res.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(res));
      continue;
    }
    const got = parseTitle(res.body);
    if (!got || got.citySlug !== page.citySlug || got.meal !== page.meal) {
      // Site tanımadığı ili İstanbul'a düşürür: yanlış ilin menüsü asla alınmaz.
      run.note(`${page.theirName} ${MEAL_NAMES[page.meal]} istendi, başka bir sayfa geldi; alınmadı.`);
      continue;
    }
    ctx.markChecked(page.key);
    addPage(res.body, got);
  }

  if (pages.length > due.length) run.note(`${pages.length - due.length} sayfa yakın zamanda okunduğu için tekrar istenmedi.`);
  if (due.length > chosen.length) {
    run.note(`Siteyi yormamak için bu çalışmada ${chosen.length + 1} sayfa okundu; ${due.length - chosen.length} sayfa sonraki çalışmalarda.`);
  }
  return run.finish();
}

// kykgunlukyemek (GitHub: ramazanberatyildiz-create/kykgunlukyemek): kykyemekliste.com'un verisini her gece
// il başına bir JSON dosyasına yazan açık depo (lisans yok; kullanıcı kararıyla kullanılıyor, 4 Aralık 2026).
// kykyemekliste.com'un KOPYASI: kayıtlar `origin: 'kykyemekliste'` ile yazılır, karşılaştırmada ayrı oy sayılmaz.
// İşe yaradığı yer: kykyemekliste.com'u bir çalışmada sadece birkaç sayfa okuyabiliyoruz (429 veriyor); bu depo
// 38 ilin ayını tek seferde verir.
//
// data/index.json → { updatedAt, availableSlugs: ["adana", ...] }
// data/{il}.json  → { slug, menus: { "2026-11-28": { kahvalti: { items, calories }, aksam: { ... } } } }
// 5 Aralık 2026'da index güncel ama il dosyaları Kasım'da kalmıştı. İlk birkaç dosyada istenen günlerden hiç
// menü yoksa okuma o çalışmada bırakılır (durum "stale"), kalan dosyalar boşuna indirilmez.
import { toCitySlug } from '../lib/cities.mjs';
import { isIsoDate } from '../lib/dates.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://raw.githubusercontent.com/ramazanberatyildiz-create/kykgunlukyemek/main/data';
const HOME = 'https://github.com/ramazanberatyildiz-create/kykgunlukyemek';
const MEALS = [['kahvalti', 'breakfast'], ['aksam', 'dinner']];
const URL_PATHS = { breakfast: 'kahvalti', dinner: 'aksam' };
/** Bir çalışmada en fazla bu kadar il dosyası (her biri 12 saatte bir yeter). */
const FILES_PER_RUN = 20;
/** İlk bu kadar dosyada istenen günlerden hiç menü yoksa depo güncellenmiyor sayılır. */
const STALE_AFTER = 3;

export const source = {
  id: 'kykgunlukyemek',
  name: 'kykgunlukyemek (GitHub)',
  homepage: HOME,
  delays: { 'raw.githubusercontent.com': 1000 },
  pageUrl: (citySlug, meal) => `https://kykyemekliste.com/${citySlug}/${URL_PATHS[meal] ?? URL_PATHS.breakfast}`,
  collect,
};

/** index.json → depodaki dosya adları ve bizim il kimliğimiz: [{ citySlug, theirSlug }] */
export function parseIndex(json) {
  const slugs = Array.isArray(json?.availableSlugs) ? json.availableSlugs : [];
  return slugs
    .filter((slug) => typeof slug === 'string' && /^[a-z0-9-]+$/.test(slug))
    .map((theirSlug) => ({ citySlug: toCitySlug(theirSlug), theirSlug }))
    .filter(({ citySlug }) => citySlug);
}

/** Bir ilin dosyası → [{ citySlug, date, meal, items, calories }]. Dosyadaki il istenen ille uyuşmazsa boş. */
export function parseCityFile(json, citySlug) {
  if (toCitySlug(json?.slug ?? '') !== citySlug || !json.menus || typeof json.menus !== 'object') return [];
  const out = [];
  for (const [date, day] of Object.entries(json.menus)) {
    if (!isIsoDate(date) || !day || typeof day !== 'object') continue;
    for (const [theirMeal, meal] of MEALS) {
      const items = day[theirMeal]?.items;
      if (!Array.isArray(items) || items.length === 0) continue;
      out.push({ citySlug, date, meal, items, calories: day[theirMeal].calories ?? null });
    }
  }
  return out;
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  const index = await ctx.http.get(`${BASE}/index.json`, { accept: 'application/json', json: true });
  if (!index.ok) {
    run.note(failureNote(index));
    return run.finish(failureStatus(index));
  }
  const cities = parseIndex(index.body);
  if (cities.length === 0) {
    run.note('index.json\'da il listesi bulunamadı; dosya yapısı değişmiş olabilir.');
    return run.finish('error');
  }
  const pages = cities
    .map((city) => ({ ...city, key: `${source.id}|${city.citySlug}` }))
    .filter((page) => !ctx.isFresh(page.key, 12));
  const chosen = ctx.pick(pages, FILES_PER_RUN);

  let read = 0;
  let withMenus = 0;
  for (const { citySlug, theirSlug, key } of chosen) {
    const res = await ctx.http.get(`${BASE}/${theirSlug}.json`, { accept: 'application/json', json: true });
    if (res.ok || res.notFound) ctx.markChecked(key);
    if (!res.ok) {
      if (res.notFound) continue;
      run.note(failureNote(res));
      if (res.blocked || res.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(res));
      continue;
    }
    read += 1;
    const records = parseCityFile(res.body, citySlug).filter((record) => inRange(record.date, ctx));
    if (records.length > 0) withMenus += 1;
    for (const record of records) {
      run.sink.add({ ...record, url: source.pageUrl(citySlug, record.meal), origin: 'kykyemekliste' });
    }
    if (withMenus === 0 && read >= STALE_AFTER) {
      run.note(`İlk ${read} il dosyasında istenen günlerden menü yok; depo güncellenmiyor olabilir, bu çalışmada bırakıldı.`);
      return run.finish('stale');
    }
  }
  if (chosen.length < pages.length) {
    run.note(`Bu çalışmada ${pages.length} il dosyasının ${chosen.length} tanesi okundu; kalanlar sonraki çalışmalarda.`);
  }
  return run.finish();
}

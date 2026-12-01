// kykmenu.com.tr — sitenin kendi sayfasının kullandığı açık JSON adresleri (robots.txt her yere izin veriyor):
//   /api/cities                       → iller
//   /api/cities/{il}/dates            → o ilde menüsü olan günler
//   /api/menu-week?city={il}&date=... → o günün haftası (pazartesi–pazar), kahvaltı + akşam + kalori
// Sitenin notu: "Veriler kamuya açık kaynaklardan derlenir."
import { toCitySlug } from '../lib/cities.mjs';
import { addDays, mondayOf } from '../lib/dates.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://kykmenu.com.tr';
const PAGE_URL = `${BASE}/menu/`;

export const source = {
  id: 'kykmenu',
  name: 'kykmenu.com.tr',
  homepage: PAGE_URL,
  delays: { 'kykmenu.com.tr': 2000 },
  collect,
};

/** /api/cities → [{ citySlug, theirSlug }] */
export function parseCities(json) {
  const list = Array.isArray(json?.cities) ? json.cities : Array.isArray(json) ? json : [];
  const cities = new Map();
  for (const city of list) {
    const theirSlug = typeof city?.apiName === 'string' ? city.apiName : null;
    const citySlug = toCitySlug(theirSlug ?? city?.cityName ?? '');
    if (theirSlug && citySlug && !cities.has(citySlug)) cities.set(citySlug, theirSlug);
  }
  return [...cities.entries()].map(([citySlug, theirSlug]) => ({ citySlug, theirSlug }));
}

/** /api/cities/{il}/dates → ["2026-11-01", ...] */
export function parseDates(json) {
  return (Array.isArray(json?.dates) ? json.dates : []).filter((date) => typeof date === 'string');
}

/** /api/menu-week → [{ date, meal, items, calories }] (verisi olmayan günler atlanır) */
export function parseWeek(json) {
  const out = [];
  for (const day of Array.isArray(json?.days) ? json.days : []) {
    if (!day || day.hasData === false || typeof day.date !== 'string') continue;
    const meals = [
      ['breakfast', day.breakfast, day.breakfastCalorie],
      ['dinner', day.dinner, day.dinnerCalorie],
    ];
    for (const [meal, items, calories] of meals) {
      const list = Array.isArray(items) ? items.filter((item) => typeof item === 'string') : [];
      if (list.length > 0) out.push({ date: day.date, meal, items: list, calories: calories || null });
    }
  }
  return out;
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  const { http } = ctx;
  const json = { accept: 'application/json', json: true };

  const list = await http.get(`${BASE}/api/cities`, json);
  if (!list.ok) {
    run.note(failureNote(list));
    return run.finish(failureStatus(list));
  }
  const cities = parseCities(list.body);
  if (cities.length === 0) {
    run.note('İl listesi okunamadı; adres ya da biçim değişmiş olabilir.');
    return run.finish('error');
  }

  let skipped = 0;
  for (const { citySlug, theirSlug } of cities) {
    const datesRes = await http.get(`${BASE}/api/cities/${encodeURIComponent(theirSlug)}/dates`, json);
    if (!datesRes.ok) {
      if (datesRes.notFound) continue;
      run.note(failureNote(datesRes));
      if (datesRes.blocked || datesRes.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(datesRes));
      continue;
    }
    const wanted = new Set(parseDates(datesRes.body).filter((date) => inRange(date, ctx)));
    // Her hafta için tek istek: o haftanın pazartesisi sorulur. Geçmiş haftalar bir kez okunduysa tekrar
    // sorulmaz; bu ve sonraki haftalar 12 saatte bir yeniden okunur (menü sonradan düzeltilebilir).
    const weeks = [...new Set([...wanted].map(mondayOf))].sort();
    for (const monday of weeks) {
      const key = `${source.id}|${citySlug}|${monday}`;
      const past = addDays(monday, 6) < addDays(ctx.today, -1);
      if (ctx.isFresh(key, past ? 24 * 60 : 12)) {
        skipped += 1;
        continue;
      }
      const res = await http.get(`${BASE}/api/menu-week?city=${encodeURIComponent(theirSlug)}&date=${monday}`, json);
      if (res.ok) ctx.markChecked(key);
      if (!res.ok) {
        run.note(failureNote(res));
        if (res.blocked || res.disallowed) return run.finish(run.sink.records.length > 0 ? 'ok' : failureStatus(res));
        continue;
      }
      for (const record of parseWeek(res.body)) {
        if (wanted.has(record.date)) run.sink.add({ citySlug, ...record, url: PAGE_URL });
      }
    }
  }
  if (skipped > 0) run.note(`${skipped} hafta yakın zamanda okunduğu için tekrar istenmedi.`);
  return run.finish();
}

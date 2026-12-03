// kykmenu.com.tr — Hafta Kilitsiz Akıllı Eksik İl Okuyucu.
// Mevcut sistemdeki "30 Kasım Pazartesi (aynı hafta) 12 saat kilidi" sorununu ortadan kaldırır:
// Yalnızca eksik yuvası olan illerin /dates uç noktasına bakar; elimizde olmayan yeni bir gün
// yayınlandığı anda beklemeden haftalık menüyü çeker. Bozuk arayüz satırları merger katmanında elenir.
import { toCitySlug } from '../lib/cities.mjs';
import { mondayOf } from '../lib/dates.mjs';

const BASE = 'https://kykmenu.com.tr';
const PAGE_URL = `${BASE}/menu/`;

export function parseKykmenuWeek(json, citySlug) {
  const out = [];
  for (const day of Array.isArray(json?.days) ? json.days : []) {
    if (!day || day.hasData === false || typeof day.date !== 'string') continue;
    for (const [meal, items, cal] of [
      ['breakfast', day.breakfast, day.breakfastCalorie],
      ['dinner', day.dinner, day.dinnerCalorie],
    ]) {
      const list = Array.isArray(items) ? items.filter((x) => typeof x === 'string') : [];
      if (list.length > 0) {
        out.push({ citySlug, date: day.date, meal, items: list, calories: cal || null, url: PAGE_URL });
      }
    }
  }
  return out;
}

export const source = {
  id: 'kykmenu',
  name: 'kykmenu.com.tr',
  homepage: PAGE_URL,
  delays: { 'kykmenu.com.tr': 1500 },
  async collect(ctx) {
    const startedAt = Date.now();
    const DEADLINE_MS = 150_000;
    const records = [];
    const notes = [];
    const jsonOpts = { accept: 'application/json', json: true };

    const citiesRes = await ctx.http.get(`${BASE}/api/cities`, jsonOpts);
    if (!citiesRes.ok) {
      return { status: citiesRes.blocked ? 'blocked' : 'error', records, notes: [`Şehir listesi alınamadı (${citiesRes.reason ?? citiesRes.status})`] };
    }

    const rawList = Array.isArray(citiesRes.body?.cities) ? citiesRes.body.cities : [];
    const neededCities = [];
    const seen = new Set();
    for (const c of rawList) {
      const theirSlug = typeof c?.apiName === 'string' ? c.apiName : null;
      const citySlug = toCitySlug(theirSlug ?? c?.cityName ?? '');
      if (theirSlug && citySlug && !seen.has(citySlug) && ctx.analysis.needsCity(citySlug)) {
        seen.add(citySlug);
        neededCities.push({ citySlug, theirSlug });
      }
    }

    let checkedDatesCount = 0;
    let fetchedWeeks = 0;

    for (const { citySlug, theirSlug } of neededCities) {
      if (Date.now() - startedAt > DEADLINE_MS) {
        notes.push('Süre bütçesi dolduğu için kalan iller sonraki çalışmaya bırakıldı.');
        break;
      }
      const dRes = await ctx.http.get(`${BASE}/api/cities/${encodeURIComponent(theirSlug)}/dates`, jsonOpts);
      if (!dRes.ok) {
        if (dRes.blocked) break;
        continue;
      }
      checkedDatesCount += 1;
      const dates = Array.isArray(dRes.body?.dates) ? dRes.body.dates : [];
      // Sadece bizde EKSİK veya BOZUK olan günleri bul!
      const missingAvailable = dates.filter(
        (d) => typeof d === 'string' && (ctx.analysis.needsSlot(d, citySlug, 'breakfast') || ctx.analysis.needsSlot(d, citySlug, 'dinner'))
      );
      if (missingAvailable.length === 0) continue;

      const weeks = [...new Set(missingAvailable.map(mondayOf))].sort();
      for (const monday of weeks) {
        if (Date.now() - startedAt > DEADLINE_MS) break;
        const wRes = await ctx.http.get(`${BASE}/api/menu-week?city=${encodeURIComponent(theirSlug)}&date=${monday}`, jsonOpts);
        if (!wRes.ok) {
          if (wRes.blocked) break;
          continue;
        }
        fetchedWeeks += 1;
        for (const rec of parseKykmenuWeek(wRes.body, citySlug)) {
          if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
        }
      }
    }

    notes.push(`${checkedDatesCount} eksik ilin gün listesi kontrol edildi, ${fetchedWeeks} yeni hafta çekildi.`);
    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

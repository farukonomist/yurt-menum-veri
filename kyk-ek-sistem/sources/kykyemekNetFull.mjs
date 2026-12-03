// kykyemek.net — 12 Saat Kilitsiz Eksik İl Okuyucu.
// Hem /today-menu/ sayfasını hem de eksik illerin doğrudan /{il}/ sayfalarını dış paketsiz okur.
import { toCitySlug } from '../lib/cities.mjs';
import { stripTags } from '../lib/clean.mjs';
import { parseTurkishDate } from '../lib/dates.mjs';

const BASE = 'https://kykyemek.net';
const MEAL_MAP = { kahvalti: 'breakfast', aksam: 'dinner' };
const MAX_DIRECT_CITIES = 45;

function parseDayBoxHtml(boxHtml) {
  const out = [];
  for (const m of boxHtml.matchAll(/<div[^>]*class=["'][^"']*kyk-meal-section[^"']*["'][^>]*data-meal=["']([^"']+)["'][^>]*>([\s\S]*?)<\/div>/gi)) {
    const meal = MEAL_MAP[m[1]];
    if (!meal) continue;
    const ulMatch = /<ul[^>]*class=["'][^"']*kyk-dishes[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i.exec(m[2]);
    if (!ulMatch) continue;
    const items = [...ulMatch[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((li) => stripTags(li[1])).filter(Boolean);
    if (items.length > 0) out.push({ meal, items });
  }
  return out;
}

export function parseKykyemekNetHtml(html, forcedCitySlug = null) {
  const out = [];
  for (const boxMatch of String(html ?? '').matchAll(/<section[^>]*class=["'][^"']*kyk-day-box[^"']*["']([^>]*)>([\s\S]*?)<\/section>/gi)) {
    const attrs = boxMatch[1];
    const inner = boxMatch[2];
    const dataCity = /data-city=["']([^"']+)["']/i.exec(attrs)?.[1];
    const citySlug = forcedCitySlug ?? toCitySlug(dataCity ?? '');
    if (!citySlug) continue;

    const aria = /aria-label=["']([^"']+)["']/i.exec(attrs)?.[1] ?? '';
    const h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(inner)?.[1] ?? '';
    const date = parseTurkishDate(stripTags(aria)) ?? parseTurkishDate(stripTags(h3));
    if (!date) continue;

    for (const { meal, items } of parseDayBoxHtml(inner)) {
      out.push({ citySlug, date, meal, items, calories: null, url: `${BASE}/${citySlug}/` });
    }
  }
  return out;
}

export const source = {
  id: 'kykyemekNet',
  name: 'kykyemek.net',
  homepage: BASE,
  delays: { 'kykyemek.net': 2000 },
  async collect(ctx) {
    const records = [];
    const notes = [];

    const todayRes = await ctx.http.get(`${BASE}/today-menu/`);
    if (!todayRes.ok) {
      return { status: todayRes.blocked ? 'blocked' : 'error', records, notes: [`today-menu alınamadı (${todayRes.reason ?? todayRes.status})`] };
    }

    const listedSlugs = new Set(
      [...todayRes.body.matchAll(/data-city=["']([^"']+)["']/gi)].map((m) => toCitySlug(m[1])).filter(Boolean)
    );

    for (const rec of parseKykyemekNetHtml(todayRes.body)) {
      if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
    }

    // Sitede kayıtlı olup bizde eksik olan illeri öncele, ardından diğer acil illeri dene
    const candidates = [
      ...[...listedSlugs].filter((s) => ctx.analysis.needsCity(s)),
      ...ctx.analysis.targetCities.filter((c) => c.status !== 'eksik_gun' && !listedSlugs.has(c.slug)).map((c) => c.slug),
    ].slice(0, MAX_DIRECT_CITIES);

    for (const slug of candidates) {
      const res = await ctx.http.get(`${BASE}/${slug}/`);
      if (!res.ok) {
        if (res.blocked) break;
        continue;
      }
      for (const rec of parseKykyemekNetHtml(res.body, slug)) {
        if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
      }
    }

    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

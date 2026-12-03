// ogrenciyemek.com — Açık Şehir Sayfaları Okuyucu.
// robots.txt kuralları: "Allow: /" (yalnızca /tools/, ?mod=app ve ?ekran= kapalı; bu yollara hiç girilmez).
// /kyk-yemek-listesi/{il}/ sayfaları hem bugünün/yarının kalorili öğün kartlarını
// hem de "Aralık 2026 (aylık)" tam ay listesini içerir.
import { toCitySlug } from '../lib/cities.mjs';
import { parseCalories, stripTags } from '../lib/clean.mjs';
import { parseTurkishDate } from '../lib/dates.mjs';

const BASE = 'https://ogrenciyemek.com';
const INDEX_URL = `${BASE}/kyk-yemek-listesi/`;
const MAX_EXTRA_CITIES = 20;

export function parseOgrenciYemekCity(html, citySlug, defaultYear = 2026) {
  const text = String(html ?? '');
  if (text.includes('Bu günün menüsü henüz yayımlanmadı') && !text.includes('class="s-days"')) {
    return [];
  }

  const out = [];
  const pageUrl = `${BASE}/kyk-yemek-listesi/${citySlug}/`;

  // 1) Günlük kartlar (<section class="s-sec"> ... <h2>... 2 Aralık 2026 ...</h2> ... <div class="s-meal">...)
  for (const secMatch of text.matchAll(/<section[^>]*class=["'][^"']*s-sec[^"']*["'][^>]*>([\s\S]*?)<\/section>/gi)) {
    const sec = secMatch[1];
    const h2 = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(sec);
    if (!h2) continue;
    const h2Text = stripTags(h2[1]);

    // Aylık liste bölümü ("... Aralık 2026 (aylık)")
    if (/\(\s*aylık\s*\)/i.test(h2Text) || sec.includes('class="s-day"')) {
      const yearMatch = /(20\d{2})/.exec(h2Text);
      const year = yearMatch ? Number(yearMatch[1]) : defaultYear;
      for (const artMatch of sec.matchAll(/<article[^>]*class=["'][^"']*s-day[^"']*["'][^>]*>([\s\S]*?)<\/article>/gi)) {
        const art = artMatch[1];
        const h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(art);
        const date = h3 ? parseTurkishDate(stripTags(h3[1]), year) : null;
        if (!date) continue;
        for (const pMatch of art.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
          const pText = stripTags(pMatch[1]);
          const meal = /^kahvaltı\s*:/i.test(pText) ? 'breakfast' : /^akşam(?:\s+yemeği)?\s*:/i.test(pText) ? 'dinner' : null;
          if (!meal) continue;
          const rest = pText.replace(/^[^:]+:\s*/, '');
          const items = rest.split(/\s*,\s*/).map((s) => s.trim()).filter(Boolean);
          if (items.length > 0) {
            out.push({ citySlug, date, meal, items, calories: null, url: pageUrl });
          }
        }
      }
      continue;
    }

    // Bugün / Yarın bölümleri (kalorili tam liste)
    const date = parseTurkishDate(h2Text, defaultYear);
    if (!date) continue;
    for (const mealDiv of sec.matchAll(/<div[^>]*class=["'][^"']*s-meal[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)) {
      const block = mealDiv[1];
      const h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(block);
      const h3Text = h3 ? stripTags(h3[1]) : '';
      const meal = /kahvaltı/i.test(h3Text) ? 'breakfast' : /akşam/i.test(h3Text) ? 'dinner' : null;
      if (!meal) continue;
      const kcalMatch = /class=["'][^"']*s-kcal[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(block);
      const calories = kcalMatch ? parseCalories(stripTags(kcalMatch[1])) : null;
      const items = [...block.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map((m) => stripTags(m[1])).filter(Boolean);
      if (items.length > 0) {
        out.push({ citySlug, date, meal, items, calories, url: pageUrl });
      }
    }
  }

  return out;
}

export const source = {
  id: 'ogrenciyemek',
  name: 'ogrenciyemek.com',
  homepage: INDEX_URL,
  delays: { 'ogrenciyemek.com': 1200 },
  async collect(ctx) {
    const records = [];
    const notes = [];
    const year = Number(ctx.analysis.today.slice(0, 4));

    const idxRes = await ctx.http.get(INDEX_URL);
    if (!idxRes.ok) {
      return { status: idxRes.blocked ? 'blocked' : 'error', records, notes: [`Ana sayfa alınamadı (${idxRes.reason ?? idxRes.status})`] };
    }

    // Ana sayfada öne çıkarılan il bağlantılarını ve acil eksik illeri birleştir
    const featuredSlugs = [...idxRes.body.matchAll(/href=["']\/kyk-yemek-listesi\/([a-z0-9-]+)\/["']/gi)]
      .map((m) => toCitySlug(m[1]))
      .filter(Boolean);

    const priorityQueue = [
      ...new Set([
        ...featuredSlugs.filter((s) => ctx.analysis.needsCity(s)),
        ...ctx.analysis.targetCities.map((c) => c.slug),
      ]),
    ].slice(0, MAX_EXTRA_CITIES);

    for (const slug of priorityQueue) {
      const res = await ctx.http.get(`${BASE}/kyk-yemek-listesi/${slug}/`);
      if (!res.ok) {
        if (res.blocked) return { status: records.length > 0 ? 'ok' : 'blocked', records, notes };
        continue;
      }
      // Aynı gün hem günlük kartta (kalorili) hem aylık listede varsa kalorili olan korunsun
      const byKey = new Map();
      for (const rec of parseOgrenciYemekCity(res.body, slug, year)) {
        const k = `${rec.date}|${rec.meal}`;
        const prev = byKey.get(k);
        if (!prev || (!prev.calories && rec.calories)) byKey.set(k, rec);
      }
      for (const rec of byKey.values()) {
        if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
      }
    }

    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

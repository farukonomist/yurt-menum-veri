// kykyemekliste.com — Çift Öğün ve Eksik İl Odaklı Okuyucu.
// Mevcut sistem kotasını İstanbul'a harcayıp tek öğün (ör. Adana kahvaltı) alıp akşamı bırakabiliyordu.
// Bu okuyucu doğrudan yarım kalmış öğünlere (ör. adana/aksam) ve hiç taranmamış eksik illere odaklanır.
// Site yerel IP'ye 403 verirse ilk istekte saygıyla durur; GitHub Actions sunucusunda 200 döndüğünde eksikleri tamamlar.
import { foldTurkish } from '../lib/cities.mjs';
import { cleanText } from '../lib/clean.mjs';
import { isIsoDate } from '../lib/dates.mjs';

const BASE = 'https://kykyemekliste.com';
const PATHS = { breakfast: 'kahvalti', dinner: 'aksam' };
const MEAL_TYPES = { 0: 'breakfast', 1: 'dinner' };
const SLOTS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const MAX_PAGES = 10;

function extractFlightText(html) {
  const chunks = [];
  for (const m of String(html ?? '').matchAll(/self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g)) {
    try {
      chunks.push(JSON.parse(`"${m[1]}"`));
    } catch {
      // bozuk parça atlanır
    }
  }
  return chunks.join('');
}

function extractInitialMenus(text) {
  const keyIdx = text.indexOf('"initialMenus":[');
  if (keyIdx < 0) return [];
  const start = text.indexOf('[', keyIdx);
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (ch === '\\') i += 1;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return [];
        }
      }
    }
  }
  return [];
}

function mergeSameDayRows(rows) {
  const items = [];
  const squash = (s) => foldTurkish(s).replace(/\s+/g, '');
  for (const slot of SLOTS) {
    const vals = [];
    for (const r of rows) {
      const v = typeof r?.[slot] === 'string' ? cleanText(r[slot]) : '';
      if (!v) continue;
      const k = squash(v);
      if (vals.some((ex) => squash(ex).includes(k))) continue;
      for (let i = vals.length - 1; i >= 0; i -= 1) {
        if (k.includes(squash(vals[i]))) vals.splice(i, 1);
      }
      vals.push(v);
    }
    if (vals.length > 0) items.push(vals.join(' / '));
  }
  return items;
}

export function parseKykyemeklisteHtml(html, citySlug, expectedMeal) {
  const rows = extractInitialMenus(extractFlightText(html));
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const groups = new Map();
  for (const row of [...rows].sort((a, b) => (a?.id ?? 0) - (b?.id ?? 0))) {
    const meal = MEAL_TYPES[row?.mealType];
    const date = typeof row?.date === 'string' ? row.date.slice(0, 10) : null;
    if (!meal || meal !== expectedMeal || !isIsoDate(date)) continue;
    if (!groups.has(date)) groups.set(date, []);
    groups.get(date).push(row);
  }
  return [...groups.entries()].map(([date, sameDay]) => ({
    citySlug,
    date,
    meal: expectedMeal,
    items: mergeSameDayRows(sameDay),
    calories: sameDay.at(-1)?.totalCalories ?? null,
    url: `${BASE}/${citySlug}/${PATHS[expectedMeal]}`,
  }));
}

export const source = {
  id: 'kykyemekliste',
  name: 'kykyemekliste.com',
  homepage: BASE,
  delays: { 'kykyemekliste.com': 8000 },
  async collect(ctx) {
    const records = [];
    const notes = [];

    // Önce yarım öğünlü illerin eksik öğününü (ör. Adana dinner), sonra diğer eksik illerin iki öğününü sırala
    const queue = [];
    for (const diag of ctx.analysis.targetCities) {
      if (diag.status === 'yarim_ogun') {
        if (!diag.todayHasBreakfast) queue.push({ slug: diag.slug, meal: 'breakfast' });
        if (!diag.todayHasDinner) queue.push({ slug: diag.slug, meal: 'dinner' });
      }
    }
    for (const diag of ctx.analysis.targetCities) {
      if (diag.status === 'yarim_ogun' || diag.status === 'eksik_gun') continue;
      queue.push({ slug: diag.slug, meal: 'breakfast' });
      queue.push({ slug: diag.slug, meal: 'dinner' });
    }

    const chosen = queue.slice(0, MAX_PAGES);
    for (const { slug, meal } of chosen) {
      const url = `${BASE}/${slug}/${PATHS[meal]}`;
      const res = await ctx.http.get(url);
      if (!res.ok) {
        if (res.blocked) {
          notes.push(`Site bu ağdan erişimi kabul etmedi (${res.reason}); zorlanmadı.`);
          return { status: records.length > 0 ? 'ok' : 'blocked', records, notes };
        }
        continue;
      }
      for (const rec of parseKykyemeklisteHtml(res.body, slug, meal)) {
        if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
      }
    }

    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

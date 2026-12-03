// Isparta KYK Menü (GitHub: Syrblo/telegram-kyk-menu-botu)
// kyk_yemek.json dosyası Isparta KYK yurtlarının ay boyunca akşam yemeği listesini tutar ("MM-DD" anahtarlarıyla).
import { cleanText } from '../lib/clean.mjs';
import { isIsoDate } from '../lib/dates.mjs';

const RAW_URL = 'https://raw.githubusercontent.com/Syrblo/telegram-kyk-menu-botu/main/kyk_yemek.json';
const HOME_URL = 'https://github.com/Syrblo/telegram-kyk-menu-botu';
const WEEKDAY_INDEX = new Map([
  ['pazar', 0],
  ['pazartesi', 1],
  ['salı', 2],
  ['sali', 2],
  ['çarşamba', 3],
  ['carsamba', 3],
  ['perşembe', 4],
  ['persembe', 4],
  ['cuma', 5],
  ['cumartesi', 6],
]);

function utcWeekday(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function parseIspartaJson(json, windowDates) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return [];
  const byMmDd = new Map(windowDates.map((iso) => [iso.slice(5), iso]));
  const out = [];
  for (const [mmdd, value] of Object.entries(json)) {
    const date = isIsoDate(mmdd) ? mmdd : byMmDd.get(mmdd);
    if (!date || typeof value !== 'string') continue;
    const lines = value
      .split(/\r?\n/)
      .map((l) => cleanText(l))
      .filter(Boolean);
    if (lines.length > 0) {
      const firstLower = lines[0].toLocaleLowerCase('tr-TR');
      if (WEEKDAY_INDEX.has(firstLower)) {
        // Yıl içermeyen "AA-GG" anahtarının eski yıldan kalmadığını haftanın günüyle doğrula
        if (!isIsoDate(mmdd) && WEEKDAY_INDEX.get(firstLower) !== utcWeekday(date)) continue;
        lines.shift();
      }
    }
    if (lines.length >= 2) {
      out.push({ citySlug: 'isparta', date, meal: 'dinner', items: lines, calories: null, url: HOME_URL });
    }
  }
  return out;
}

export const source = {
  id: 'ispartaGithub',
  name: 'Isparta KYK Menü (GitHub)',
  homepage: HOME_URL,
  delays: { 'raw.githubusercontent.com': 400 },
  async collect(ctx) {
    if (!ctx.analysis.needsCity('isparta')) {
      return { status: 'empty', records: [], notes: [] };
    }
    const res = await ctx.http.get(RAW_URL, { accept: 'application/json', json: true });
    if (!res.ok) return { status: 'empty', records: [], notes: [] };
    const records = parseIspartaJson(res.body, ctx.analysis.allDates).filter((r) =>
      ctx.analysis.needsSlot(r.date, r.citySlug, r.meal)
    );
    return { status: records.length > 0 ? 'ok' : 'empty', records, notes: [] };
  },
};

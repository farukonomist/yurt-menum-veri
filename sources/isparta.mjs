// Isparta KYK akşam yemekleri: Syrblo/telegram-kyk-menu-botu deposundaki kyk_yemek.json (bir Telegram
// botunun verisi; lisans yok, kullanıcı kararıyla kullanılıyor, 4 Aralık 2026). Sadece Isparta, sadece akşam.
// Başka bir sitenin kopyası değil (yazımı kepce/kykyemek/kykyemek.net'ten farklı, menüler aynı; 5 Aralık 2026).
//
// Biçim: { "12-03": "Perşembe\nŞehriye Çorba / Toyga Çorba\n...\n500 ml Su", ... }. Tarihlerde YIL YOK.
// Yıl, istenen tarih aralığından bulunur; ilk satırdaki gün adı o tarihin gün adı değilse ya da gün adı hiç
// yazılmamışsa giriş alınmaz. Böylece güncellenmemiş bir dosyadaki geçen yılın menüsü bu yılın menüsü gibi
// gösterilmez (uygulamanın 6. veri kuralı).
//
// kyk-yemek-api'nin "syrblo_yedek" verisi (bu menünün başka illere yedek olarak kopyalanmışı) ayrı bir şeydir
// ve hâlâ alınmaz: bu okuyucu sadece Isparta'yı yazar.
import { foldTurkish } from '../lib/cities.mjs';
import { addDays } from '../lib/dates.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, startCollecting } from '../lib/source.mjs';

const RAW_URL = 'https://raw.githubusercontent.com/Syrblo/telegram-kyk-menu-botu/main/kyk_yemek.json';
const HOME = 'https://github.com/Syrblo/telegram-kyk-menu-botu';
const WEEKDAYS = ['pazar', 'pazartesi', 'sali', 'carsamba', 'persembe', 'cuma', 'cumartesi'];

export const source = {
  id: 'isparta',
  name: 'Isparta KYK Menü (GitHub)',
  homepage: HOME,
  delays: { 'raw.githubusercontent.com': 1000 },
  pageUrl: () => HOME,
  collect,
};

function weekdayOf(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/**
 * Dosya → [{ citySlug: 'isparta', date, meal: 'dinner', items }] (sadece from–to aralığındaki, gün adı doğrulanan günler)
 * Aralık en fazla birkaç hafta olduğu için her "AA-GG" aralıkta en fazla bir tarihe denk gelir.
 */
export function parseIspartaFile(json, from, to) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { records: [], wrongWeekday: 0 };
  const byMonthDay = new Map();
  for (let date = from; date <= to; date = addDays(date, 1)) byMonthDay.set(date.slice(5), date);
  const records = [];
  let wrongWeekday = 0;
  for (const [monthDay, value] of Object.entries(json)) {
    const date = byMonthDay.get(monthDay);
    if (!date || typeof value !== 'string') continue;
    const lines = value.split(/\r?\n/).map(cleanText).filter(Boolean);
    if (foldTurkish(lines[0] ?? '') !== weekdayOf(date)) {
      wrongWeekday += 1;
      continue;
    }
    const items = lines.slice(1);
    if (items.length > 0) records.push({ citySlug: 'isparta', date, meal: 'dinner', items });
  }
  return { records, wrongWeekday };
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  const res = await ctx.http.get(RAW_URL, { accept: 'application/json', json: true });
  if (!res.ok) {
    run.note(failureNote(res));
    return run.finish(failureStatus(res));
  }
  const { records, wrongWeekday } = parseIspartaFile(res.body, ctx.from, ctx.to);
  for (const record of records) run.sink.add({ ...record, url: HOME });
  if (wrongWeekday > 0) {
    run.note(`${wrongWeekday} günün gün adı tarihle uyuşmadı (dosya eski yıldan kalmış olabilir); o günler alınmadı.`);
    if (records.length === 0) return run.finish('stale');
  }
  return run.finish();
}

// Tarih yardımcıları. Bütün tarihler "YYYY-MM-DD" biçiminde metindir ve Türkiye saatine göredir.
// (Saat hesabı yapmadığımız için gün ekleme/çıkarma UTC üzerinden güvenle yapılır.)
import { foldTurkish } from './cities.mjs';

export const TURKISH_MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

/** "kasim" → 11 gibi, sadeleştirilmiş ay adından ay numarası. */
const MONTH_BY_FOLDED = new Map(TURKISH_MONTHS.map((name, i) => [foldTurkish(name), i + 1]));

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;

/** Gerçekten var olan bir "YYYY-MM-DD" tarihi mi? ("2026-02-30" değildir.) */
export function isIsoDate(value) {
  const match = typeof value === 'string' ? ISO_DATE.exec(value) : null;
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isIsoMonth(value) {
  const match = typeof value === 'string' ? ISO_MONTH.exec(value) : null;
  return Boolean(match) && Number(match[2]) >= 1 && Number(match[2]) <= 12;
}

function toUtc(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(date) {
  return date.toISOString().slice(0, 10);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** Türkiye'de bugünün tarihi. */
export function todayInTurkey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Türkiye saatiyle 6 saatlik çalışma dilimi: 00–06 → #0, 06–12 → #1, 12–18 → #2, 18–24 → #3.
 * new Date("2026-12-05T10:30:00Z") (Türkiye 13:30) → "2026-12-05#2".
 * İş akışı saatte bir uyanır; aynı dilimde çalışılmışsa toplama yapılmaz (bkz. scripts/dilim.mjs).
 */
export function slotOf(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23', // gece yarısı "24" değil "00" olsun
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}#${Math.floor(Number(part('hour')) / 6)}`;
}

/** "2026-11-30" + 1 → "2026-12-01" */
export function addDays(iso, days) {
  const date = toUtc(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

/** "2026-12-01" → "2026-12" */
export function monthOf(iso) {
  return iso.slice(0, 7);
}

/** "2026-02" → 28 */
export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function firstDayOf(month) {
  return `${month}-01`;
}

export function lastDayOf(month) {
  return `${month}-${pad2(daysInMonth(month))}`;
}

/** "2026-12" + 1 → "2027-01" */
export function addMonths(month, count) {
  const [y, m] = month.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1 + count, 1));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}`;
}

/** İki tarih arasındaki (ikisi dahil) bütün aylar: ("2026-11-28", "2026-12-10") → ["2026-11", "2026-12"] */
export function monthsBetween(fromIso, toIso) {
  const months = [];
  for (let month = monthOf(fromIso); month <= monthOf(toIso); month = addMonths(month, 1)) {
    months.push(month);
  }
  return months;
}

/** İki tarih arasındaki (ikisi dahil) bütün günler. */
export function daysBetween(fromIso, toIso) {
  const days = [];
  for (let day = fromIso; day <= toIso; day = addDays(day, 1)) days.push(day);
  return days;
}

/** Tarihin içinde bulunduğu haftanın pazartesisi: "2026-12-03" (Perşembe) → "2026-11-30" */
export function mondayOf(iso) {
  const date = toUtc(iso);
  const weekday = (date.getUTCDay() + 6) % 7; // pazartesi = 0
  date.setUTCDate(date.getUTCDate() - weekday);
  return fromUtc(date);
}

/** Ay numarası (1–12) → sadeleştirilmiş Türkçe ad: 11 → "kasim", 12 → "aralik" */
export function monthSlug(monthNumber) {
  return foldTurkish(TURKISH_MONTHS[monthNumber - 1]);
}

/** "Kasım", "KASIM", "kasim" → 11; tanınmazsa null. */
export function monthNumber(name) {
  return MONTH_BY_FOLDED.get(foldTurkish(name)) ?? null;
}

/**
 * Metindeki ilk Türkçe tarihi bulur: "1 Aralık 2026 Salı" → "2026-12-01".
 * Yıl yazılmamışsa `defaultYear` kullanılır ("14 Eylül" + 2026). Bulamazsa null.
 */
export function parseTurkishDate(text, defaultYear = null) {
  const match = /(\d{1,2})\s*\.?\s*([A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû]+)\s*(\d{4})?/u.exec(String(text));
  if (!match) return null;
  const month = monthNumber(match[2]);
  const year = match[3] ? Number(match[3]) : defaultYear;
  if (!month || !year) return null;
  const iso = `${year}-${pad2(month)}-${pad2(Number(match[1]))}`;
  return isIsoDate(iso) ? iso : null;
}

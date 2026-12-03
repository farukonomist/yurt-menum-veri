// Tarih yardımcıları (Türkiye saat dilimi ve ISO YYYY-MM-DD biçimi).
import { foldTurkish } from './cities.mjs';

export const TURKISH_MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

const MONTH_BY_FOLDED = new Map(TURKISH_MONTHS.map((name, i) => [foldTurkish(name), i + 1]));
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isIsoDate(value) {
  const match = typeof value === 'string' ? ISO_DATE.exec(value) : null;
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function toUtc(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(dt) {
  return dt.toISOString().slice(0, 10);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function todayInTurkey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDays(iso, days) {
  const dt = toUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUtc(dt);
}

export function monthOf(iso) {
  return iso.slice(0, 7);
}

export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function firstDayOfMonth(ym) {
  return `${ym}-01`;
}

export function lastDayOfMonth(ym) {
  return `${ym}-${pad2(daysInMonth(ym))}`;
}

export function daysBetween(fromIso, toIso) {
  const out = [];
  for (let d = fromIso; d <= toIso; d = addDays(d, 1)) out.push(d);
  return out;
}

export function mondayOf(iso) {
  const dt = toUtc(iso);
  const weekday = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - weekday);
  return fromUtc(dt);
}

export function monthNumber(name) {
  return MONTH_BY_FOLDED.get(foldTurkish(name)) ?? null;
}

export function parseTurkishDate(text, defaultYear = null) {
  const match = /(\d{1,2})\s*\.?\s*([A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû]+)\s*(\d{4})?/u.exec(String(text ?? ''));
  if (!match) return null;
  const month = monthNumber(match[2]);
  const year = match[3] ? Number(match[3]) : defaultYear;
  if (!month || !year) return null;
  const iso = `${year}-${pad2(month)}-${pad2(Number(match[1]))}`;
  return isIsoDate(iso) ? iso : null;
}

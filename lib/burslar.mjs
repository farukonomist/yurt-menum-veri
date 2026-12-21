// Burs listesinin biçim denetimi ve durumu: elle yazılan burslar (burslar/elle.json) ve uygulamanın indirdiği, sitelerden
// okunanlarla birleşmiş liste (burslar/burslar.json). Sitelerden gelen bursta `source` yazar; kontrol günü sitenin okunduğu
// gündür (`sources[…].readAt`), elle yazılanda `checkedAt`.
// Denetim bugünün tarihine bakmaz: npm test toplamanın kapısı, "45 gündür kontrol edilmedi" diye menüler durmasın.
import { daysBetween, isIsoDate } from './dates.mjs';

export const LEVELS = ['onlisans', 'lisans', 'yukseklisans', 'doktora'];

/** Bundan uzun süredir kontrol edilmeyen bursta uygulama "Bilgi eski olabilir" yazar. */
export const STALE_DAYS = 45;

const FIELDS = new Set([
  'id', 'name', 'org', 'levels', 'who', 'amount', 'periods', 'when', 'months', 'applyUrl', 'termsUrl', 'checkedAt',
  'source',
]);

const isText = (value) => typeof value === 'string' && value.trim() !== '' && value === value.trim();

function isHttps(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Dosyadaki bütün sorunlar, okunaklı cümlelerle; sorun yoksa boş liste. */
export function checkScholarships(file) {
  const problems = [];
  if (file?.version !== 1) problems.push('version 1 olmalı');
  if (!isIsoDate(file?.updatedAt)) problems.push('updatedAt tarih değil');
  if (!Array.isArray(file?.scholarships) || file.scholarships.length === 0) return [...problems, 'scholarships boş'];

  const ids = new Set();
  for (const item of file.scholarships) {
    const fail = (text) => problems.push(`${item?.id ?? '?'}: ${text}`);
    for (const key of Object.keys(item)) if (!FIELDS.has(key)) fail(`tanınmayan alan "${key}"`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(item.id ?? '')) fail('id küçük harf, rakam ve tire olmalı');
    if (ids.has(item.id)) fail('id iki kez var');
    ids.add(item.id);
    if (!isText(item.name)) fail('name eksik');
    if (!isText(item.org)) fail('org eksik');
    if (!Array.isArray(item.levels) || item.levels.length === 0 || !item.levels.every((level) => LEVELS.includes(level)))
      fail(`levels şunlardan olmalı: ${LEVELS.join(', ')}`);
    if (!Array.isArray(item.who) || (item.who.length === 0 && !item.source) || !item.who.every(isText)) fail('who eksik');
    if (item.amount !== null && !isText(item.amount)) fail('amount yazı ya da null olmalı (bilinmiyorsa null)');
    if (item.when !== undefined && !isText(item.when)) fail('when boş');
    if (item.months !== undefined && !(item.months.length > 0 && item.months.every((month) => month >= 1 && month <= 12)))
      fail('months 1–12 arası ay numaraları olmalı');
    if (!isHttps(item.applyUrl)) fail('applyUrl https adresi olmalı');
    if (item.termsUrl !== undefined && !isHttps(item.termsUrl)) fail('termsUrl https adresi olmalı');
    if (item.source !== undefined) {
      if (!isIsoDate(file.sources?.[item.source]?.readAt)) fail(`kaynağı tanınmıyor: ${item.source}`);
    } else if (!isIsoDate(item.checkedAt)) fail('checkedAt tarih değil');
    else if (item.checkedAt > file.updatedAt) fail('checkedAt, updatedAt tarihinden sonra (updatedAt güncellenmemiş)');

    if (!Array.isArray(item.periods)) {
      fail('periods liste olmalı (tarih bilinmiyorsa boş)');
      continue;
    }
    let previousEnd = '';
    for (const { from, to, toTime } of item.periods) {
      if (!isIsoDate(from) || !isIsoDate(to) || from > to) fail(`dönem tarihleri hatalı: ${from} – ${to}`);
      if (from <= previousEnd) fail('dönemler eskiden yeniye, çakışmadan yazılmalı');
      if (toTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(toTime)) fail(`saat hatalı: ${toTime}`);
      previousEnd = to;
    }
  }
  return problems;
}

/** Aylık kontrol için bir satır: durum, son dönem ve kaç gündür bakılmadığı. */
export function describeScholarship(item, today, sources = {}) {
  const checkedAt = item.checkedAt ?? sources[item.source].readAt;
  const age = Math.max(0, daysBetween(checkedAt, today).length - 1); // daysBetween iki uç dahil gün listesi verir
  const next = item.periods.find((period) => period.to >= today);
  const last = item.periods.at(-1);
  const state = next
    ? next.from <= today
      ? `AÇIK, son gün ${next.to}`
      : `${next.from} tarihinde açılıyor`
    : last
      ? `kapandı (${last.from} – ${last.to})`
      : item.months
        ? `genelde ${item.months.join(', ')}. ay`
        : 'tarihi belli değil';
  return `${age > STALE_DAYS ? 'ESKİ ' : '     '}${item.id}: ${state}; ${age} gün önce kontrol edildi; ${item.applyUrl}`;
}

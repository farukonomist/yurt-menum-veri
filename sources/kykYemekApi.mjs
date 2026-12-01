// kyk-yemek-api (GitHub) — uygulamanın şimdiye kadarki tek kaynağı; artık kaynaklardan biri.
// Kendisi de kykyemek.com ve kykyurtmenu.com'dan derliyor; her öğünde `source` alanı bunu söylüyor.
// Kurallar: `standart_kyk` ve `syrblo_yedek` gerçek il menüsü değil (genel/yedek veri), alınmaz.
// Yemek listeleri uygulamadaki kurallarla temizlenir (tekrarlar, "+Piyaz" gibi parçalar, bölünmüş yemekler).
// Karşılaştırmada bu kaynağın kayıtları asıl sitenin (origin) oyu sayılır; uygulamada da asıl site gösterilir.
import { cleanItems } from '../lib/cleanItems.mjs';
import { toCitySlug } from '../lib/cities.mjs';
import { isIsoDate } from '../lib/dates.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://raw.githubusercontent.com/BeratOrkun/kyk-yemek-api/main/data';

export const source = {
  id: 'kykYemekApi',
  name: 'kyk-yemek-api (GitHub)',
  homepage: 'https://github.com/BeratOrkun/kyk-yemek-api',
  delays: { 'raw.githubusercontent.com': 1000 },
  collect,
};

/** Gerçek menü olmayan, genel/yedek veri kaynakları. */
export const FALLBACK_ORIGINS = new Set(['standart_kyk', 'syrblo_yedek']);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseEntry(citySlugRaw, date, entry, out) {
  const citySlug = toCitySlug(citySlugRaw);
  if (!citySlug || !isIsoDate(date) || !isRecord(entry)) return;
  for (const meal of ['breakfast', 'dinner']) {
    const raw = entry[meal];
    if (!isRecord(raw)) continue;
    const origin = typeof raw.source === 'string' ? raw.source : '';
    if (!origin || FALLBACK_ORIGINS.has(origin)) continue;
    const items = cleanItems(Array.isArray(raw.items) ? raw.items.filter((item) => typeof item === 'string') : []);
    if (items.length === 0) continue;
    out.set(`${citySlug}|${date}|${meal}`, {
      citySlug,
      date,
      meal,
      items,
      calories: raw.calories ?? null,
      url: typeof raw.source_url === 'string' && /^https?:\/\//.test(raw.source_url) ? raw.source_url : null,
      origin,
    });
  }
}

/**
 * Arşiv (kyk_menus.json: by_date[tarih][il]) ve bugünün dosyası (kyk_today.json: menus[il]) → kayıtlar.
 * Aynı gün iki dosyada da varsa bugünün dosyası geçerlidir (daha yeni olabilir).
 */
export function parseKykYemekApi({ archive, today }) {
  const out = new Map();
  if (isRecord(archive?.by_date)) {
    for (const [date, cities] of Object.entries(archive.by_date)) {
      if (!isRecord(cities)) continue;
      for (const [citySlug, entry] of Object.entries(cities)) parseEntry(citySlug, date, entry, out);
    }
  }
  if (isRecord(today?.menus)) {
    for (const [citySlug, entry] of Object.entries(today.menus)) {
      const date = (isRecord(entry) && typeof entry.date === 'string' ? entry.date : null) ?? today.date;
      parseEntry(citySlug, date, entry, out);
    }
  }
  return [...out.values()];
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  const { http } = ctx;
  const json = { accept: 'application/json', json: true };

  const archive = await http.get(`${BASE}/kyk_menus.json`, json);
  const today = await http.get(`${BASE}/kyk_today.json`, json);
  if (!archive.ok && !today.ok) {
    run.note(failureNote(archive));
    run.note(failureNote(today));
    return run.finish(failureStatus(archive));
  }
  if (!archive.ok) run.note(`Arşiv alınamadı: ${failureNote(archive)}`);
  if (!today.ok) run.note(`Bugünün dosyası alınamadı: ${failureNote(today)}`);
  const updated = [archive.ok && archive.body?.last_updated, today.ok && today.body?.last_updated].filter(Boolean).sort().pop();
  if (updated) run.note(`Kaynağın son güncellemesi: ${updated}`);

  for (const record of parseKykYemekApi({ archive: archive.ok ? archive.body : null, today: today.ok ? today.body : null })) {
    if (inRange(record.date, ctx)) run.sink.add(record);
  }
  return run.finish();
}

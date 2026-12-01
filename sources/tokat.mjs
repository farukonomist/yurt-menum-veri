// Tokat KYK Menü (GitHub, MIT lisanslı): Tokat Gençlik ve Spor İl Müdürlüğünün pano fotoğraflarından
// aktarılmış aylık menüler. Dosya: data/menus/YYYY-MM.json. Sadece Tokat.
import { isIsoDate } from '../lib/dates.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const BASE = 'https://raw.githubusercontent.com/cantsdlnn/tokat-kyk-menu/main/data/menus';
const PAGE_URL = 'https://cantsdlnn.github.io/tokat-kyk-menu/';

export const source = {
  id: 'tokat',
  name: 'Tokat KYK Menü (GitHub)',
  homepage: 'https://github.com/cantsdlnn/tokat-kyk-menu',
  delays: { 'raw.githubusercontent.com': 1000 },
  pageUrl: () => PAGE_URL,
  collect,
};

function strings(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

/**
 * Bir ayın dosyası → [{ citySlug: 'tokat', date, meal, items }]
 * Her gün ortak olanlar (zeytin, çay, su, ekmek) o günün listesinin sonuna eklenir.
 */
export function parseTokatMonth(json, month) {
  const [year, monthNo] = month.split('-').map(Number);
  if (json?.year !== year || json?.month !== monthNo) return [];
  const sharedBreakfast = strings(json.sharedBreakfast);
  const sharedDinner = strings(json.sharedDinner);
  const out = [];
  for (const day of Array.isArray(json.days) ? json.days : []) {
    const date = `${month}-${String(day?.day).padStart(2, '0')}`;
    if (!isIsoDate(date)) continue;
    const breakfast = strings(day.breakfast);
    const dinner = strings(day.dinner);
    if (breakfast.length > 0) out.push({ citySlug: 'tokat', date, meal: 'breakfast', items: [...breakfast, ...sharedBreakfast] });
    if (dinner.length > 0) out.push({ citySlug: 'tokat', date, meal: 'dinner', items: [...dinner, ...sharedDinner] });
  }
  return out;
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  let reached = false;
  for (const month of ctx.months) {
    const res = await ctx.http.get(`${BASE}/${month}.json`, { accept: 'application/json', json: true });
    if (!res.ok) {
      if (res.notFound) {
        reached = true; // dosya henüz yok: o ayın menüsü eklenmemiş
        continue;
      }
      run.note(failureNote(res));
      if (res.blocked || res.disallowed) return run.finish(failureStatus(res));
      continue;
    }
    reached = true;
    for (const record of parseTokatMonth(res.body, month)) {
      if (inRange(record.date, ctx)) run.sink.add({ ...record, url: PAGE_URL });
    }
  }
  return run.finish(reached ? undefined : 'error');
}

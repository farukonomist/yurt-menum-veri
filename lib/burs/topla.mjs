// Burs sitelerini okur ve burslar/siteler.json'un yeni hâlini döndürür. Bir site okunamazsa ya da listesi birden
// küçülürse (sayfanın yapısı değişmiş olabilir) o sitenin eski kaydı aynen kalır, sorun `problems`'a yazılır.
import { daysBetween } from '../dates.mjs';
import { GUNCEL, parseGuncelDetail, parseGuncelList } from './guncelEgitim.mjs';
import { MICROFON, MICROFON_LIST, parseMicrofonDetail, parseMicrofonList } from './microfon.mjs';

export const SITES = [
  { ...MICROFON, listUrl: MICROFON_LIST, parseList: parseMicrofonList, parseDetail: parseMicrofonDetail },
  { ...GUNCEL, listUrl: GUNCEL.url, parseList: parseGuncelList, parseDetail: parseGuncelDetail },
];

/** Ayrıntı sayfası bu kadar günde bir yeniden okunur; her çalışmada en eski birkaçı (siteye yük olmasın). */
const DETAIL_DAYS = 30;
const REFRESH_PER_RUN = 8;
const NEW_PER_RUN = 60;

const ageOf = (item, today) => (item.detailAt ? daysBetween(item.detailAt, today).length - 1 : Infinity);

async function collectSite(site, old, { http, today, log, newPerRun }) {
  const oldItems = old?.items ?? [];
  const res = await http.get(site.listUrl);
  if (!res.ok) return { problem: `liste okunamadı (${res.reason})` };
  let list;
  try {
    list = site.parseList(res.body);
  } catch (error) {
    return { problem: `liste anlaşılamadı (${error.message})` };
  }
  if (list.length === 0 || list.length < oldItems.length / 2) {
    return { problem: `liste birden küçüldü (${oldItems.length} → ${list.length}); sayfa değişmiş olabilir` };
  }

  const known = new Map(oldItems.map((item) => [item.id, item]));
  const items = list.map((item) => {
    const before = known.get(item.id);
    return before?.detail ? { ...item, detail: before.detail, detailAt: before.detailAt } : item;
  });
  const missing = items.filter((item) => !item.detail).slice(0, newPerRun);
  const aging = items
    .filter((item) => item.detail && ageOf(item, today) >= DETAIL_DAYS && !(item.period && item.period.to < today))
    .sort((a, b) => a.detailAt.localeCompare(b.detailAt))
    .slice(0, REFRESH_PER_RUN);
  let failed = 0;
  for (const item of [...missing, ...aging]) {
    const page = await http.get(item.url);
    if (page.blocked) break;
    try {
      if (!page.ok) throw new Error(page.reason);
      item.detail = site.parseDetail(page.body);
      item.detailAt = today;
    } catch (error) {
      failed += 1;
      log(`${site.id}: ${item.id} okunamadı (${error.message})`);
    }
  }
  log(`${site.id}: ${items.length} burs, ${missing.length + aging.length - failed} ayrıntı sayfası okundu`);
  return { entry: { readAt: today, items } };
}

export async function collectSites({ old, http, today, log = () => {}, newPerRun = NEW_PER_RUN }) {
  const problems = [];
  const results = await Promise.all(
    SITES.map(async (site) => {
      const { entry, problem } = await collectSite(site, old?.sites?.[site.id], { http, today, log, newPerRun });
      if (problem) problems.push(`${site.name}: ${problem}`);
      return [site.id, entry ?? old?.sites?.[site.id] ?? { readAt: null, items: [] }];
    })
  );
  return { file: { triedAt: today, sites: Object.fromEntries(results) }, problems };
}

// Planlayıcı: hangi sayfanın bu çalışmada isteneceğine karar verir, böylece siteler gereksiz yere yorulmaz.
//
//  - Sayfa sınırı olan sitelerde (kykyurtmenu, kykyemekliste) önce menüsü hiç olmayan iller, sonra bugün tek
//    öğünü olan illerin eksik öğün sayfaları ("yarım öğün"), sonra ayın kalanında menüsüz günü olan iller (site yeni
//    haftayı yayımlamış olabilir), sonra o siteden başka kaynağı olmayan iller, sonra hiç bakılmamış sayfalar, en son
//    da en uzun süredir bakılmayanlar okunur.
//  - Son 12 saatte okunmuş sayfa öne alınmaz: aynı sayfa her çalışmada okunup bütçeyi doldurmasın (17 Aralık 2026'ya
//    kadar kykyemekliste'de Kars ve Sinop her çalışmada okunuyor, diğer zayıf iller sıra bekliyordu).
//  - Sitenin bu ay ve geçen ay hiç verisi olmayan ilinin sayfası en fazla 72 saatte bir okunur (site ili listeliyor
//    ama menüsünü koymuyor: kykyemekliste'de Kars ve Çankırı).
//  - Yakın zamanda bakılmış ve değişmesi beklenmeyen sayfalar atlanır (isFresh).
//  - Bir site "çok fazla istek" (429) ya da "kabul etmiyorum" (403) derse o sitenin çalışma başına sayfa
//    sınırı yarıya iner; sorunsuz
//    çalışmalarda her seferinde 1 artarak eski değerine döner.
//
// Durum data/state.json'da tutulur: { checked: { "anahtar": ISO zaman }, limits: { kaynak: { pagesPerRun, lastBlocked } } }
import { readFile, rename, writeFile } from 'node:fs/promises';
import { addDays, daysBetween, lastDayOf, monthOf } from './dates.mjs';
import { eachSlot } from './merge.mjs';
import { usableItems } from './normalize.mjs';
import { pickForThisRun } from './source.mjs';
import { stringifyStable } from './json.mjs';

const HOUR = 60 * 60 * 1000;
/** Bu kadar saat içinde okunmuş sayfa öne alınmaz (sıraya en eski bakılanlarla birlikte girer). */
const RECENT_HOURS = 12;
/** Sitenin hiç verisi olmayan ilinin sayfası en fazla bu kadar saatte bir okunur. */
const NEVER_HAD_HOURS = 72;

export async function loadState(file) {
  try {
    const state = JSON.parse(await readFile(file, 'utf8'));
    return { checked: state.checked ?? {}, limits: state.limits ?? {} };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { checked: {}, limits: {} };
  }
}

export async function saveState(file, state) {
  // 60 günden eski kontrol kayıtları atılır (dosya büyümesin).
  const cutoff = Date.now() - 60 * 24 * HOUR;
  const checked = Object.fromEntries(Object.entries(state.checked).filter(([, at]) => Date.parse(at) >= cutoff));
  await writeFile(`${file}.tmp`, stringifyStable({ checked, limits: state.limits }), 'utf8');
  await rename(`${file}.tmp`, file);
}

/**
 * Arşivden planlayıcının ihtiyaç duyduğu özet:
 *  - covered: bugün ve sonraki 2 gün için en az bir kaynakta menüsü olan iller
 *  - todayMeals: il → bugün en az bir kaynakta sağlam menüsü olan öğünler ("yarım öğün" önceliği için)
 *  - sourcesByCity: il → arşivde o il için verisi olan kaynaklar
 *  - daysBySourceCityMonth: "kaynak|il|ay" → o kaynağın o ilde o ay için kaç günü var
 *  - daysAhead: ayın kalanı (bugün+3 → ay sonu) kaç gün (`total`; ay sonunda 0) ve il başına bunların kaçında
 *    en az bir kaynakta menü var (`byCity`). Eksik günü olan il öne alınır.
 */
export function summarizeStore(store, today) {
  const soon = new Set([today, addDays(today, 1), addDays(today, 2)]);
  const aheadFrom = addDays(today, 3);
  const aheadTo = lastDayOf(monthOf(today));
  const covered = new Set();
  const todayMeals = new Map();
  const sourcesByCity = new Map();
  const days = new Map();
  const ahead = new Map();
  for (const { date, citySlug, meal } of eachSlot(store)) {
    const bySource = store.get(date.slice(0, 7)).days[date][citySlug][meal];
    // Arşivde kalmış eski bozuk gözlemler (sayfa yazısı vb.) "bu ilin menüsü var" sayılmaz; o il başka kaynaklardan aranır.
    const sources = Object.keys(bySource).filter((source) => usableItems(bySource[source].items));
    if (sources.length === 0) continue;
    if (soon.has(date)) covered.add(citySlug);
    if (date >= aheadFrom && date <= aheadTo) {
      if (!ahead.has(citySlug)) ahead.set(citySlug, new Set());
      ahead.get(citySlug).add(date);
    }
    if (date === today) {
      if (!todayMeals.has(citySlug)) todayMeals.set(citySlug, new Set());
      todayMeals.get(citySlug).add(meal);
    }
    if (!sourcesByCity.has(citySlug)) sourcesByCity.set(citySlug, new Set());
    for (const source of sources) {
      sourcesByCity.get(citySlug).add(source);
      const key = `${source}|${citySlug}|${date.slice(0, 7)}`;
      if (!days.has(key)) days.set(key, new Set());
      days.get(key).add(date);
    }
  }
  return {
    covered,
    todayMeals,
    sourcesByCity,
    daysBySourceCityMonth: new Map([...days.entries()].map(([key, set]) => [key, set.size])),
    daysAhead: {
      total: aheadFrom <= aheadTo ? daysBetween(aheadFrom, aheadTo).length : 0,
      byCity: new Map([...ahead.entries()].map(([citySlug, set]) => [citySlug, set.size])),
    },
  };
}

/**
 * @param {object} options
 * @param {{ checked: object, limits: object }} options.state
 * @param {ReturnType<typeof summarizeStore>} options.summary
 * @param {number} [options.now]
 */
export function createPlanner({ state, summary, now = Date.now() }) {
  const nowIso = new Date(now).toISOString();
  const defaults = {};

  const lastChecked = (key) => (state.checked[key] ? Date.parse(state.checked[key]) : null);

  function priority(sourceId, page) {
    const at = lastChecked(page.key);
    if (at !== null && now - at < RECENT_HOURS * HOUR) return 0; // az önce okundu: sıra başkalarında
    const others = [...(summary.sourcesByCity.get(page.citySlug) ?? [])].filter((s) => s !== sourceId);
    // Puanlar kesin bir sıra verir: her kural, altındaki kuralların toplamından büyüktür (16 > 8+4+2+1, 8 > 4+2+1, …).
    let score = 0;
    if (!summary.covered.has(page.citySlug)) score += 16; // yakın günlerde hiç menü yok
    if (bringsMissingMeal(page)) score += 8; // bugün tek öğünü var; bu sayfa eksik öğünü getirebilir
    if (hasGapsAhead(page.citySlug)) score += 4; // ayın kalanında menüsüz gün var; site yeni haftayı koymuş olabilir
    if (others.length === 0) score += 2; // bu ili başka kaynak vermiyor
    if (at === null) score += 1; // bu sayfaya hiç bakılmadı
    return score;
  }

  /** Ayın kalanında (bugün+3 → ay sonu) hiçbir kaynakta menüsü olmayan günü var mı? (Elle kurulmuş özetlerde hayır.) */
  function hasGapsAhead(citySlug) {
    const ahead = summary.daysAhead;
    return Boolean(ahead) && ahead.total > 0 && (ahead.byCity.get(citySlug) ?? 0) < ahead.total;
  }

  /** Sitenin bu ilde (yüklenen aylarda: bu ay ve geçen ay) hiç verisi yoksa sayfası 72 saatte bir okunur. */
  function coolingDown(sourceId, page) {
    if (summary.sourcesByCity.get(page.citySlug)?.has(sourceId)) return false;
    const at = lastChecked(page.key);
    return at !== null && now - at < NEVER_HAD_HOURS * HOUR;
  }

  /**
   * "Yarım öğün": ilin bugün tek öğünü varsa (ör. kahvaltı var, akşam yok), eksik öğünün sayfası
   * (kykyemekliste'de öğün başına ayrı sayfa) ya da iki öğünü birden veren sayfa (kykyurtmenu arşivi) öne alınır.
   */
  function bringsMissingMeal(page) {
    const meals = summary.todayMeals?.get(page.citySlug);
    if (!meals || meals.size !== 1) return false;
    return !page.meal || !meals.has(page.meal);
  }

  return {
    /** Okuyucuya verilecek araçlar (ctx'e eklenir). */
    forSource(sourceId) {
      return {
        /** Sayfalardan bu çalışmada okunacakları seçer. pages: [{ key, citySlug, ... }] */
        pick(pages, perRun) {
          const ordered = pages
            .map((page, index) => ({ page, index }))
            .filter(({ page }) => !coolingDown(sourceId, page))
            .map(({ page, index }) => ({ page, index, score: priority(sourceId, page), at: lastChecked(page.key) ?? 0 }))
            .sort((a, b) => b.score - a.score || a.at - b.at || a.index - b.index);
          return ordered.slice(0, perRun).map(({ page }) => page);
        },
        /** Sayfa başarıyla okundu (ya da sitede yok): son bakılma zamanını kaydet. */
        markChecked(key) {
          state.checked[key] = nowIso;
        },
        /** Bu sayfaya son `hours` saat içinde bakıldı mı? */
        isFresh(key, hours) {
          const at = lastChecked(key);
          return at !== null && now - at < hours * HOUR;
        },
        /** Arşivde bu kaynağın bu ilde bu ay için kaç günü var? */
        storedDays(citySlug, month) {
          return summary.daysBySourceCityMonth.get(`${sourceId}|${citySlug}|${month}`) ?? 0;
        },
        /** Çalışma başına sayfa sınırı (429 aldıysa düşürülmüş hali). */
        pageBudget(defaultPerRun) {
          defaults[sourceId] = defaultPerRun;
          const stored = state.limits[sourceId]?.pagesPerRun;
          return Number.isInteger(stored) && stored > 0 ? Math.min(stored, defaultPerRun) : defaultPerRun;
        },
      };
    },

    /**
     * Çalışma bitince sayfa sınırlarını günceller: 429 ya da 403 alan kaynağın sınırı yarıya (en az 2) iner,
     * sorunsuz çalışan kaynağınki 1 artar (varsayılanı geçmez).
     * @param {Record<string, { status: string, notes: string[] }>} results
     */
    finishRun(results) {
      for (const [sourceId, perRun] of Object.entries(defaults)) {
        const result = results[sourceId];
        if (!result) continue;
        const current = state.limits[sourceId]?.pagesPerRun ?? perRun;
        const slowDown = result.notes.some((note) => /HTTP (403|429)\b/.test(note));
        if (slowDown) {
          state.limits[sourceId] = { pagesPerRun: Math.max(2, Math.floor(current / 2)), lastBlocked: nowIso };
        } else if (result.status === 'ok' || result.status === 'empty') {
          const next = Math.min(perRun, current + 1);
          if (next >= perRun && !state.limits[sourceId]?.lastBlocked) delete state.limits[sourceId];
          else state.limits[sourceId] = { ...state.limits[sourceId], pagesPerRun: next };
        }
      }
    },
  };
}

/** Planlayıcı olmadan (testler, elle tam tarama) kullanılan basit araçlar: sırayla dolaşma, hiçbir şey "taze" değil. */
export function simpleTools(ctx) {
  return {
    pick: (pages, perRun) => pickForThisRun(pages, ctx, perRun),
    markChecked() {},
    isFresh: () => false,
    storedDays: () => 0,
    pageBudget: (defaultPerRun) => defaultPerRun,
  };
}

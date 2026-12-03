// Çok kaynaklı karar motoru, Altın Kural birleştiricisi ("Sağlam veriye asla dokunma")
// ve mobil uygulama şema doğrulayıcısı.
import { CITIES, CITY_SLUGS } from './cities.mjs';
import { cleanMealItems, isGarbageMeal, mealTokens, parseCalories, SAME_MENU, similarity } from './clean.mjs';
import { daysBetween, isIsoDate } from './dates.mjs';
import { MEALS } from './analyzer.mjs';

export const MENUS_VERSION = 1;

const TRUST_WEIGHTS = {
  kepce: 0.95,
  kykyemek: 0.94,
  yurtmenu: 0.90,
  kykyemekNet: 0.90,
  manisaGithub: 0.90,
  tokat: 0.88,
  ispartaGithub: 0.88,
  kykyemekliste: 0.87,
  kykgunlukyemek: 0.86,
  ogrenciyemek: 0.85,
  manisaKulaGithub: 0.84,
  kykmenu: 0.80,
};

const DISPLAY_ORDER = [
  'kepce',
  'kykyemek',
  'yurtmenu',
  'manisaGithub',
  'kykyemekNet',
  'kykyemekliste',
  'kykgunlukyemek',
  'ogrenciyemek',
  'tokat',
  'ispartaGithub',
  'manisaKulaGithub',
  'kykmenu',
];

function rankOf(sourceId) {
  const idx = DISPLAY_ORDER.indexOf(sourceId);
  return idx === -1 ? 50 : idx;
}

function voterOf(rec) {
  return rec.origin ?? rec.source;
}

/** Ham bir aday kaydı doğrular ve temizler; çöp/bozuk veriyi reddeder. */
export function validateCandidate(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { source, citySlug, date, meal, url = null, origin = null } = raw;
  if (!source || !CITY_SLUGS.has(citySlug) || !isIsoDate(date) || !MEALS.includes(meal)) return null;
  const items = cleanMealItems(raw.items);
  if (isGarbageMeal(items)) return null;
  const calories = parseCalories(raw.calories);
  const safeUrl = typeof url === 'string' && /^https?:\/\//i.test(url) ? url : null;
  return { source, citySlug, date, meal, items, calories, url: safeUrl, origin };
}

/** Aynı (tarih, il, öğün) için gelen aday kayıtlar arasından çoğunluk ve güven sırasıyla en iyisini seçer. */
export function decideBestCandidate(candidates) {
  if (!candidates || candidates.length === 0) return null;
  const sorted = [...candidates].sort(
    (a, b) =>
      (TRUST_WEIGHTS[voterOf(b)] ?? 0.75) - (TRUST_WEIGHTS[voterOf(a)] ?? 0.75) ||
      rankOf(a.source) - rankOf(b.source)
  );

  const clusters = [];
  for (const cand of sorted) {
    const tokens = mealTokens(cand.items);
    let bestCluster = null;
    let bestSim = 0;
    for (const cluster of clusters) {
      const sim = similarity(tokens, cluster.tokens);
      if (sim >= SAME_MENU && sim > bestSim) {
        bestCluster = cluster;
        bestSim = sim;
      }
    }
    if (bestCluster) bestCluster.members.push(cand);
    else clusters.push({ tokens, members: [cand] });
  }

  for (const cluster of clusters) {
    cluster.voters = [...new Set(cluster.members.map(voterOf))];
    cluster.weight = cluster.voters.reduce((sum, v) => sum + (TRUST_WEIGHTS[v] ?? 0.75), 0);
    cluster.bestRank = Math.min(...cluster.members.map((m) => rankOf(m.source)));
  }

  clusters.sort((a, b) => b.voters.length - a.voters.length || b.weight - a.weight || a.bestRank - b.bestRank);
  const winner = clusters[0];
  const orderedMembers = [...winner.members].sort((a, b) => rankOf(a.source) - rankOf(b.source));
  const chosen = orderedMembers[0];
  const shownSource = voterOf(chosen);
  const confirmedBy = winner.voters.filter((v) => v !== shownSource);
  const calories =
    chosen.calories ??
    orderedMembers.find((m) => Number.isFinite(m.calories) && m.calories > 0)?.calories ??
    null;

  return {
    items: chosen.items,
    calories,
    source: shownSource,
    url: chosen.url,
    confirmedBy,
  };
}

/**
 * ALTIN KURAL BİRLEŞTİRİCİSİ:
 *  - Mevcut sağlam verilerin (items, calories, source, url, confirmedBy) tek bir harfine bile DOKUNMAZ.
 *  - Yalnızca boş olan öğünleri doldurur ve bozuk arayüz yazısı sızmış kayıtları onarır/temizler.
 */
export function mergeSafely({ baseMenus, rawCandidates, sourceCatalog, generatedAt, targetFrom, targetTo }) {
  const next = structuredClone(baseMenus);
  next.generatedAt = generatedAt ?? baseMenus.generatedAt;
  next.from = targetFrom ?? baseMenus.from;
  next.to = targetTo ?? baseMenus.to;
  next.menus ??= {};
  next.sources = { ...(baseMenus.sources ?? {}) };

  const from = next.from;
  const to = next.to;

  // Yeni aya geçildiğinde pencere dışında kalan eski ay günlerini temizle
  for (const date of Object.keys(next.menus)) {
    if (date < from || date > to) {
      delete next.menus[date];
    }
  }

  // 1) Adayları doğrula ve (date|city|meal) bazında grupla (kaynak başına tek kayıt)
  const bySlot = new Map();
  let acceptedCandidates = 0;
  let rejectedCandidates = 0;

  for (const raw of rawCandidates) {
    const valid = validateCandidate(raw);
    if (!valid || valid.date < from || valid.date > to) {
      rejectedCandidates += 1;
      continue;
    }
    acceptedCandidates += 1;
    const slotKey = `${valid.date}|${valid.citySlug}|${valid.meal}`;
    if (!bySlot.has(slotKey)) bySlot.set(slotKey, new Map());
    bySlot.get(slotKey).set(valid.source, valid);
  }

  const stats = {
    acceptedCandidates,
    rejectedCandidates,
    protectedMeals: 0,
    addedMeals: 0,
    repairedCorruptMeals: 0,
    removedCorruptMeals: 0,
    addedByCity: {},
    repairedDetails: [],
  };

  // 2) Bütün gün/il/öğün yuvalarını tara
  for (const date of daysBetween(from, to)) {
    for (const city of CITIES) {
      for (const meal of MEALS) {
        const existing = next.menus?.[date]?.[city.slug]?.[meal];
        const slotKey = `${date}|${city.slug}|${meal}`;
        const slotCandidates = bySlot.has(slotKey) ? [...bySlot.get(slotKey).values()] : [];

        // ALTIN KURAL: Mevcut öğün sağlamsa KESİNLİKLE dokunma!
        if (existing && !isGarbageMeal(existing.items)) {
          stats.protectedMeals += 1;
          continue;
        }

        const decision = decideBestCandidate(slotCandidates);

        if (existing && isGarbageMeal(existing.items)) {
          if (decision) {
            next.menus[date][city.slug][meal] = {
              items: decision.items,
              calories: decision.calories,
              source: decision.source,
              url: decision.url ?? sourceCatalog.get(decision.source)?.homepage ?? null,
              confirmedBy: decision.confirmedBy,
            };
            stats.repairedCorruptMeals += 1;
            stats.addedByCity[city.slug] = (stats.addedByCity[city.slug] ?? 0) + 1;
            stats.repairedDetails.push({
              date,
              citySlug: city.slug,
              meal,
              action: 'onarildi',
              oldItems: existing.items,
              newSource: decision.source,
            });
          } else {
            // Gerçek yemek olmayan arayüz metnini temizle ("←Kars KYK Yemek Listesi" vb.)
            delete next.menus[date][city.slug][meal];
            if (Object.keys(next.menus[date][city.slug]).length === 0) {
              delete next.menus[date][city.slug];
            }
            if (Object.keys(next.menus[date]).length === 0) {
              delete next.menus[date];
            }
            stats.removedCorruptMeals += 1;
            stats.repairedDetails.push({
              date,
              citySlug: city.slug,
              meal,
              action: 'temizlendi',
              oldItems: existing.items,
            });
          }
          continue;
        }

        // Mevcut öğün boşsa ve geçerli yeni karar varsa ekle
        if (!existing && decision) {
          ((next.menus[date] ??= {})[city.slug] ??= {})[meal] = {
            items: decision.items,
            calories: decision.calories,
            source: decision.source,
            url: decision.url ?? sourceCatalog.get(decision.source)?.homepage ?? null,
            confirmedBy: decision.confirmedBy,
          };
          stats.addedMeals += 1;
          stats.addedByCity[city.slug] = (stats.addedByCity[city.slug] ?? 0) + 1;
        }
      }
    }
  }

  // 3) Kullanılan bütün kaynakların üst bilgilerini sources sözlüğüne eksiksiz ekle
  const usedSources = new Set();
  for (const cities of Object.values(next.menus)) {
    for (const meals of Object.values(cities)) {
      for (const entry of Object.values(meals)) {
        if (entry?.source) usedSources.add(entry.source);
        for (const c of entry?.confirmedBy ?? []) usedSources.add(c);
      }
    }
  }

  for (const id of usedSources) {
    if (!next.sources[id]) {
      const meta = sourceCatalog.get(id);
      if (meta) {
        next.sources[id] = {
          name: meta.name,
          url: meta.homepage,
          ...(meta.attribution ? { attribution: meta.attribution } : {}),
        };
      }
    }
  }
  // Artık hiçbir öğünde kullanılmayan kaynakları temiz tut
  for (const id of Object.keys(next.sources)) {
    if (!usedSources.has(id)) delete next.sources[id];
  }

  return { menus: next, stats };
}

/**
 * Matematiksel koruma kanıtı: aktif tarih penceresi içindeki baseMenus sağlam öğünlerinin
 * HİÇBİRİNİN değiştirilmediğini ya da silinmediğini doğrular.
 */
export function verifyProtectedMealsIntact(baseMenus, nextMenus, { from = null, to = null } = {}) {
  const violations = [];
  for (const [date, cities] of Object.entries(baseMenus?.menus ?? {})) {
    if ((from && date < from) || (to && date > to)) continue;
    for (const [citySlug, meals] of Object.entries(cities ?? {})) {
      for (const [meal, oldEntry] of Object.entries(meals ?? {})) {
        if (!oldEntry || isGarbageMeal(oldEntry.items)) continue;
        const nextEntry = nextMenus?.menus?.[date]?.[citySlug]?.[meal];
        if (!nextEntry) {
          violations.push(`${date} ${citySlug} ${meal}: sağlam veri silinmiş!`);
          continue;
        }
        if (JSON.stringify(oldEntry) !== JSON.stringify(nextEntry)) {
          violations.push(`${date} ${citySlug} ${meal}: sağlam veri değiştirilmiş!`);
        }
      }
    }
  }
  return violations;
}

/**
 * Mobil uygulamanın (kykyemek/src/data/menuSource.ts) ve ana toplayıcının (lib/output.mjs)
 * tüm şema kurallarını tek tek kontrol eder.
 */
export function validateMenusSchema(data) {
  const problems = [];
  if (data?.version !== MENUS_VERSION) problems.push('version 1 değil');
  if (!isIsoDate(data?.from) || !isIsoDate(data?.to) || data.from > data.to) problems.push('from/to tarih aralığı geçersiz');
  if (!Array.isArray(data?.cities) || data.cities.length !== 81) problems.push('cities listesi 81 il değil');
  const slugs = new Set((data?.cities ?? []).map((c) => c.slug));
  if (slugs.size !== 81) problems.push('tekrarlı il kısa adı var');

  for (const [date, cities] of Object.entries(data?.menus ?? {})) {
    if (!isIsoDate(date) || date < data.from || date > data.to) {
      problems.push(`aralık dışı tarih: ${date}`);
    }
    for (const [slug, meals] of Object.entries(cities ?? {})) {
      if (!slugs.has(slug)) problems.push(`tanınmayan il: ${slug}`);
      for (const [meal, entry] of Object.entries(meals ?? {})) {
        if (!MEALS.includes(meal)) problems.push(`tanınmayan öğün: ${date} ${slug} ${meal}`);
        if (!Array.isArray(entry?.items) || entry.items.length === 0 || entry.items.length > 25) {
          problems.push(`bozuk items dizisi: ${date} ${slug} ${meal}`);
        } else if (entry.items.some((i) => typeof i !== 'string' || !i.trim())) {
          problems.push(`boş yemek adı: ${date} ${slug} ${meal}`);
        } else if (isGarbageMeal(entry.items)) {
          problems.push(`çöp/arayüz verisi sızmış: ${date} ${slug} ${meal}`);
        }
        if (entry?.calories !== null && !(typeof entry.calories === 'number' && Number.isFinite(entry.calories) && entry.calories > 0 && entry.calories < 5000)) {
          problems.push(`geçersiz kalori: ${date} ${slug} ${meal}`);
        }
        if (!data.sources?.[entry?.source]) {
          problems.push(`tanımsız kaynak (${entry?.source}): ${date} ${slug} ${meal}`);
        }
        if (!Array.isArray(entry?.confirmedBy)) {
          problems.push(`confirmedBy dizi değil: ${date} ${slug} ${meal}`);
        } else {
          for (const conf of entry.confirmedBy) {
            if (!data.sources?.[conf]) problems.push(`tanımsız doğrulayan kaynak (${conf}): ${date} ${slug} ${meal}`);
          }
        }
      }
    }
    if (problems.length > 25) break;
  }
  return problems;
}

// Çıktılar:
//  - data/menus.json : uygulamanın indirdiği dosya (81 il, ayın tamamı — bkz. publishWindow — her öğünde seçilen menü)
//  - data/status.json: her kaynağın durumu, güven puanları, uyuşmazlıklar, site başına istekler
//  - data/kapsam.md  : 81 illik kapsam tablosu (insanlar için)
import { CITIES } from './cities.mjs';
import { computeTrust, decide, trustScores } from './compare.mjs';
import { addDays, daysBetween, firstDayOf, isIsoDate, lastDayOf, monthOf } from './dates.mjs';
import { eachSlot, observationsAt } from './merge.mjs';
import { displayItem, isNonDishLine, usableItems } from './normalize.mjs';
import { MEALS } from './record.mjs';

export const MENUS_VERSION = 1;

/**
 * Okuma ve yayın aralığı: ayın tamamı (kullanıcı kararı, 4 Aralık 2026; önceden bugün−3 → bugün+10).
 *  - Başlangıç: bugün−3 ile ay başından erken olanı (ayın ilk günlerinde geçen ayın son günleri de kalsın).
 *  - Bitiş: bugün+10 ile ay sonundan geç olanı (ay sonuna yaklaşınca gelecek ayın ilk günleri de gelsin).
 * Örnek: 4 Aralık → 1–31 Aralık; 25 Aralık → 1 Aralık–4 Ocak; 2 Ocak → 30 Aralık–31 Ocak.
 */
export function publishWindow(today, { daysBefore = 3, daysAfter = 10 } = {}) {
  const month = monthOf(today);
  const recent = addDays(today, -daysBefore);
  const ahead = addDays(today, daysAfter);
  return {
    from: recent < firstDayOf(month) ? recent : firstDayOf(month),
    to: ahead > lastDayOf(month) ? ahead : lastDayOf(month),
  };
}

/**
 * Arşivdeki bütün öğünler için karar verir. Önce başlangıç güven puanlarıyla, sonra bu kararlardan
 * hesaplanan güven puanlarıyla ikinci kez (eşitliklerde gerçek uyuşma oranı kullanılsın diye).
 * @returns {{ trust: ReturnType<typeof computeTrust>, decisions: Map<string, ReturnType<typeof decide>> }}
 */
export function decideAll(store) {
  const slots = [...eachSlot(store)];
  const first = slots.map(({ date, citySlug, meal }) => decide(usableObservationsAt(store, date, citySlug, meal)));
  const trust = computeTrust(first);
  const scores = trustScores(trust);
  const decisions = new Map();
  for (const { date, citySlug, meal } of slots) {
    const decision = decide(usableObservationsAt(store, date, citySlug, meal), scores);
    // Bütün gözlemleri bozuk olan öğünün kararı yoktur; haritaya hiç girmez (status, kapsam ve çıktı onu görmez).
    if (decision) decisions.set(`${date}|${citySlug}|${meal}`, decision);
  }
  return { trust, decisions };
}

/**
 * Karara girecek gözlemler. Yeni kayıtlar zaten makeRecord'dan geçiyor; bu süzgeç, kural eklenmeden önce arşive
 * girmiş bozuk gözlemleri (ör. kykmenu'nun "←Kars KYK Yemek Listesi" satırları) oylamanın dışında bırakır.
 * Bir öğünün hiç sağlam gözlemi kalmazsa karar çıkmaz, o öğün yayına girmez.
 */
function usableObservationsAt(store, date, citySlug, meal) {
  return observationsAt(store, date, citySlug, meal).filter((observation) => usableItems(observation.items));
}

/** Bir gözlemin uygulamada gösterilecek kaynağı: başka siteden aktarıldıysa asıl site. */
function shownSource(observation) {
  return observation.origin ?? observation.source;
}

function pageUrlFor(sourcesById, sourceId, citySlug, meal) {
  const source = sourcesById.get(sourceId);
  if (!source) return null;
  return source.pageUrl?.(citySlug, meal) ?? source.homepage ?? null;
}

/**
 * Uygulamanın dosyası.
 * menus[tarih][il] = { breakfast?: Öğün, dinner?: Öğün }
 * Öğün = { items, calories, source, url, confirmedBy }
 *   source: gösterilen listenin kaynağı (sources içinde adı ve adresi var)
 *   confirmedBy: aynı menüyü veren diğer bağımsız kaynaklar
 */
export function buildMenus({ decisions, sources, from, to, generatedAt }) {
  const sourcesById = new Map(sources.map((source) => [source.id, source]));
  const menus = {};
  const used = new Set();
  for (const date of daysBetween(from, to)) {
    for (const city of CITIES) {
      for (const meal of MEALS) {
        const decision = decisions.get(`${date}|${city.slug}|${meal}`);
        if (!decision) continue;
        const source = shownSource(decision.chosen);
        const entry = {
          // Arşivdeki eski gözlemlerde kalmış yemek olmayan satırlar ("Al Götür Menü" vb.) yayına girmez.
          items: decision.chosen.items.filter((item) => !isNonDishLine(item)).map(displayItem),
          calories: decision.calories ?? null,
          source,
          url: pageUrlFor(sourcesById, source, city.slug, meal),
          confirmedBy: decision.confirmedBy,
        };
        used.add(source);
        for (const other of decision.confirmedBy) used.add(other);
        ((menus[date] ??= {})[city.slug] ??= {})[meal] = entry;
      }
    }
  }
  const sourceInfo = {};
  for (const source of sources) {
    if (!used.has(source.id)) continue;
    sourceInfo[source.id] = { name: source.name, url: source.homepage, ...(source.attribution ? { attribution: source.attribution } : {}) };
  }
  return {
    version: MENUS_VERSION,
    generatedAt,
    from,
    to,
    cities: CITIES.map(({ slug, name }) => ({ slug, name })),
    sources: sourceInfo,
    menus,
  };
}

/** menus.json'un kontrolü: sorun listesi döndürür (boşsa dosya sağlam). */
export function validateMenus(data) {
  const problems = [];
  if (data?.version !== MENUS_VERSION) problems.push('sürüm yanlış');
  if (!isIsoDate(data?.from) || !isIsoDate(data?.to) || data.from > data.to) problems.push('tarih aralığı yanlış');
  if (!Array.isArray(data?.cities) || data.cities.length !== 81) problems.push('il listesi 81 değil');
  const slugs = new Set((data?.cities ?? []).map((city) => city.slug));
  for (const [date, cities] of Object.entries(data?.menus ?? {})) {
    if (!isIsoDate(date) || date < data.from || date > data.to) problems.push(`aralık dışı gün: ${date}`);
    for (const [slug, meals] of Object.entries(cities)) {
      if (!slugs.has(slug)) problems.push(`tanınmayan il: ${slug}`);
      for (const [meal, entry] of Object.entries(meals)) {
        if (!MEALS.includes(meal)) problems.push(`tanınmayan öğün: ${date} ${slug} ${meal}`);
        const items = entry?.items;
        if (!Array.isArray(items) || items.length === 0 || items.length > 25 || items.some((item) => typeof item !== 'string' || !item.trim())) {
          problems.push(`bozuk yemek listesi: ${date} ${slug} ${meal}`);
        }
        if (!data.sources?.[entry?.source]) problems.push(`kaynağı tanımsız: ${date} ${slug} ${meal}`);
      }
    }
    if (problems.length > 20) break;
  }
  return problems;
}

function countMeals(data, from, to) {
  let count = 0;
  for (const [date, cities] of Object.entries(data?.menus ?? {})) {
    if (date < from || date > to) continue;
    for (const meals of Object.values(cities)) count += Object.keys(meals).length;
  }
  return count;
}

/**
 * "Kötüyse yayımlama" kuralı: yeni dosya, yayındakiyle ortak günlerde belirgin şekilde daha azsa
 * (yarısından az menü) yayımlanmaz; yayındaki dosya kalır. Arşiv hiç silinmediği için bu ancak bir
 * hata durumunda olur.
 * @returns {{ publish: boolean, reason: string|null }}
 */
export function shouldPublish(previous, next) {
  const problems = validateMenus(next);
  if (problems.length > 0) return { publish: false, reason: `Yeni dosyada sorun var: ${problems.slice(0, 3).join('; ')}` };
  if (!previous?.menus) return { publish: true, reason: null };
  const from = previous.from > next.from ? previous.from : next.from;
  const to = previous.to < next.to ? previous.to : next.to;
  if (from > to) return { publish: true, reason: null };
  const before = countMeals(previous, from, to);
  const after = countMeals(next, from, to);
  if (before >= 20 && after < before / 2) {
    return { publish: false, reason: `Ortak günlerde menü sayısı ${before} → ${after} düştü; yayındaki dosya korundu.` };
  }
  return { publish: true, reason: null };
}

/** 81 il için bugün ve pencere boyunca durum. */
export function coverageRows({ menus, today }) {
  return CITIES.map((city) => {
    const todayMeals = menus.menus[today]?.[city.slug] ?? {};
    const days = Object.keys(menus.menus).filter((date) => menus.menus[date][city.slug]).length;
    const sources = new Set();
    for (const date of Object.keys(menus.menus)) {
      for (const entry of Object.values(menus.menus[date][city.slug] ?? {})) {
        sources.add(entry.source);
        for (const other of entry.confirmedBy) sources.add(other);
      }
    }
    const mealText = (meal) => {
      const entry = todayMeals[meal];
      if (!entry) return '-';
      return entry.confirmedBy.length > 0 ? `${entry.source} +${entry.confirmedBy.length}` : entry.source;
    };
    return {
      slug: city.slug,
      name: city.name,
      breakfast: mealText('breakfast'),
      dinner: mealText('dinner'),
      days,
      sources: [...sources].sort(),
    };
  });
}

/** Kapsam tablosunu Markdown olarak yazar (data/kapsam.md). */
export function renderCoverageMarkdown({ rows, menus, today, totalDays, status }) {
  const withToday = rows.filter((row) => row.breakfast !== '-' || row.dinner !== '-').length;
  const withAny = rows.filter((row) => row.days > 0).length;
  const lines = [
    '# Menü kapsamı',
    '',
    `Son kontrol: ${menus.generatedAt.slice(0, 16).replace('T', ' ')} (UTC) · Bugün: ${today} · Aralık: ${menus.from} → ${menus.to}`,
    '',
    `- Bugün menüsü olan il: **${withToday}/81**`,
    `- Aralıkta en az bir günü olan il: **${withAny}/81**`,
    '',
    'Tabloda "kepce +2": menü kepce.org\'dan gösteriliyor, 2 kaynak daha aynı menüyü veriyor.',
    '',
    `| İl | Bugün kahvaltı | Bugün akşam | Gün (${totalDays} günde) | Kaynaklar |`,
    '|---|---|---|---|---|',
    ...rows.map((row) => `| ${row.name} | ${row.breakfast} | ${row.dinner} | ${row.days || '—'} | ${row.sources.join(', ') || 'menü yok'} |`),
    '',
    '## Kaynakların durumu',
    '',
    '| Kaynak | Durum | Bu çalışmada okunan öğün | Güven | Not |',
    '|---|---|---|---|---|',
    ...Object.entries(status.sources).map(
      ([id, s]) => `| ${s.name} | ${s.status} | ${s.records} | ${s.trust ?? '—'} | ${(s.notes ?? []).join(' ').replace(/\|/g, '/') || ''} |`
    ),
    '',
  ];
  return lines.join('\n');
}

/** status.json içeriği. */
export function buildStatus({ run, menus, trust, decisions, rows, publishResult, merged, today }) {
  const conflicts = [];
  for (const [key, decision] of decisions) {
    const [date, citySlug, meal] = key.split('|');
    if (date < menus.from || date > menus.to || decision.disagreeing.length === 0) continue;
    conflicts.push({ date, city: citySlug, meal, chosen: decision.voters, outvoted: decision.disagreeing, tie: decision.conflict });
  }
  const sources = {};
  for (const [id, result] of Object.entries(run?.sources ?? {})) {
    sources[id] = {
      name: result.name,
      status: result.status,
      records: result.records.length,
      cities: new Set(result.records.map((r) => r.citySlug)).size,
      notes: result.notes,
      ...(result.rejected ? { rejected: result.rejected, problems: result.problems } : {}),
      // kyk-yemek-api başka sitelerin verisini aktarır; oyu asıl siteler adına sayılır (çoğunlukla kykyemek.com).
      trust: trust[id]?.score ?? (id === 'kykYemekApi' ? (trust.kykyemek?.score ?? null) : null),
      seconds: Math.round((result.durationMs ?? 0) / 1000),
    };
  }
  return {
    generatedAt: menus.generatedAt,
    today,
    window: { from: menus.from, to: menus.to },
    published: publishResult.publish,
    ...(publishResult.reason ? { notPublishedReason: publishResult.reason } : {}),
    summary: {
      citiesWithMenuToday: rows.filter((row) => row.breakfast !== '-' || row.dinner !== '-').length,
      citiesWithMenuInWindow: rows.filter((row) => row.days > 0).length,
      citiesWithoutMenu: rows.filter((row) => row.days === 0).map((row) => row.name),
      merged,
    },
    sources,
    trust,
    hosts: run?.hosts ?? {},
    conflicts: conflicts.slice(0, 200),
    conflictCount: conflicts.length,
  };
}

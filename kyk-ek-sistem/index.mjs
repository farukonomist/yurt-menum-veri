// KYK Ek Sistem — Bağımsız Tamamlayıcı ve Onarıcı Yan Modül.
//
// Mevcut çalışan dosyalara, veritabanına ve şemaya dokunmadan data/menus.json dosyasını okur;
// boş, eski ayda takılı kalmış, tek öğünü eksik veya bozuk arayüz metni sızmış illeri tespit eder;
// 13 kaynak üzerinden yalnızca eksik/bozuk yuvaları tamamlar.
//
// Kullanım:
//   node kyk-ek-sistem/index.mjs             (varsayılan: data/menus.json'a dokunmaz, kyk-ek-sistem/cikti/ altına yazar)
//   node kyk-ek-sistem/index.mjs --uygula    (doğrulamadan geçerse data/menus.json dosyasını atomik günceller)
//   node kyk-ek-sistem/index.mjs --kuru      (hiçbir dosya yazmadan çalıştırır ve raporu ekrana basar)
//   node kyk-ek-sistem/index.mjs --sadece kykyemek,manisaGithub

import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { analyzeMenus } from './lib/analyzer.mjs';
import { CITIES } from './lib/cities.mjs';
import { isGarbageMeal } from './lib/clean.mjs';
import { addDays, todayInTurkey } from './lib/dates.mjs';
import { createHttp } from './lib/http.mjs';
import { MENUS_VERSION, mergeSafely, validateMenusSchema, verifyProtectedMealsIntact } from './lib/merger.mjs';
import { renderComparisonReport, summarizeMenusState } from './lib/report.mjs';
import { SOURCE_CATALOG, SOURCES } from './sources/index.mjs';

const MODULE_DIR = import.meta.dirname;
const PROJECT_ROOT = path.resolve(MODULE_DIR, '..');
const DEFAULT_INPUT = path.join(PROJECT_ROOT, 'data', 'menus.json');
const DEFAULT_OUT_DIR = path.join(MODULE_DIR, 'cikti');

const { values: args } = parseArgs({
  options: {
    girdi: { type: 'string' },
    cikti: { type: 'string' },
    uygula: { type: 'boolean', default: false },
    kuru: { type: 'boolean', default: false },
    sadece: { type: 'string' },
    sessiz: { type: 'boolean', default: false },
  },
});

const log = args.sessiz ? () => {} : (msg) => console.error(`[ek-sistem ${new Date().toISOString().slice(11, 19)}] ${msg}`);

async function loadBaseMenus(file, today) {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8'));
    if (raw && typeof raw === 'object' && raw.version === MENUS_VERSION) return raw;
    throw new Error('Mevcut menus.json tanınmayan biçimde.');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return {
      version: MENUS_VERSION,
      generatedAt: new Date().toISOString(),
      from: addDays(today, -3),
      to: addDays(today, 10),
      cities: CITIES.map(({ slug, name }) => ({ slug, name })),
      sources: {},
      menus: {},
    };
  }
}

async function writeAtomic(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await writeFile(tmp, content, 'utf8');
  await rename(tmp, file);
}

const now = new Date();
const today = todayInTurkey(now);
const inputPath = args.girdi ? path.resolve(args.girdi) : DEFAULT_INPUT;
const baseMenus = await loadBaseMenus(inputPath, today);
const beforeSummary = summarizeMenusState(baseMenus, today);
const analysis = analyzeMenus(baseMenus, today);

log(
  `Mevcut durum (${today}): Bugün tam ${beforeSummary.todayBothMeals}/81 il · ` +
    `Aktif ay (${analysis.currentMonth}) ${beforeSummary.currentMonthCities}/81 il · ` +
    `Bozuk kayıt: ${beforeSummary.totalCorruptMeals} · İncelenecek hedef il: ${analysis.targetCities.length}`
);

const onlySet = args.sadece ? new Set(args.sadece.split(',').map((s) => s.trim()).filter(Boolean)) : null;
const activeSources = onlySet ? SOURCES.filter((s) => onlySet.has(s.id)) : SOURCES;

const http = createHttp({ log });
for (const src of activeSources) {
  for (const [host, delayMs] of Object.entries(src.delays ?? {})) {
    http.setDelay(host, delayMs);
  }
}

const SOURCE_TIMEOUT_MS = 180_000;

// Farklı alan adlarındaki okuyucular paralel çalışır; aynı alan adına giden istekler http.mjs içinde sırayla bekler.
const sourceRuns = await Promise.all(
  activeSources.map(async (src) => {
    const started = Date.now();
    try {
      let timeoutHandle;
      const timeoutPromise = new Promise((_, reject) => {
        timeoutHandle = setTimeout(() => reject(new Error('kaynak süre sınırı aşıldı (180 sn)')), SOURCE_TIMEOUT_MS);
      });
      const res = await Promise.race([
        src.collect({ http, analysis, log: (m) => log(`[${src.id}] ${m}`) }),
        timeoutPromise,
      ]).finally(() => clearTimeout(timeoutHandle));
      const durationSec = Math.round((Date.now() - started) / 1000);
      log(`[${src.id}] tamamlandı: ${res.status}, ${res.records.length} aday öğün (${durationSec} sn)`);
      return { id: src.id, name: src.name, durationSec, ...res };
    } catch (err) {
      log(`[${src.id}] beklenmeyen hata: ${err?.message ?? err}`);
      return { id: src.id, name: src.name, status: 'error', records: [], notes: [String(err?.message ?? err)], durationSec: Math.round((Date.now() - started) / 1000) };
    }
  })
);

const allCandidates = sourceRuns.flatMap((r) =>
  r.records.map((rec) => ({ ...rec, source: rec.source ?? r.id }))
);

const { menus: mergedMenus, stats: mergeStats } = mergeSafely({
  baseMenus,
  rawCandidates: allCandidates,
  sourceCatalog: SOURCE_CATALOG,
  generatedAt: now.toISOString(),
  targetFrom: analysis.from,
  targetTo: analysis.to,
});

function countValidMealsInRange(menusObj, from, to) {
  let total = 0;
  for (const [date, cities] of Object.entries(menusObj?.menus ?? {})) {
    if (date < from || date > to) continue;
    for (const meals of Object.values(cities ?? {})) {
      for (const entry of Object.values(meals ?? {})) {
        if (entry && !isGarbageMeal(entry.items)) total += 1;
      }
    }
  }
  return total;
}

// 1) ALTIN KURAL KONTROLÜ: Aktif penceredeki mevcut sağlam öğünlerin tek bir tanesi bile değiştiyse İPTAL ET!
const protectionViolations = verifyProtectedMealsIntact(baseMenus, mergedMenus, {
  from: analysis.from,
  to: analysis.to,
});
if (protectionViolations.length > 0) {
  console.error('GÜVENLİK İHLALİ: Mevcut sağlam veride değişiklik tespit edildi, hiçbir dosya yazılmadı!');
  for (const v of protectionViolations.slice(0, 10)) console.error(`  - ${v}`);
  process.exit(1);
}

// 2) MOBİL UYGULAMA ŞEMA KONTROLÜ
const schemaProblems = validateMenusSchema(mergedMenus);
if (schemaProblems.length > 0) {
  console.error('ŞEMA HATASI: Üretilen veri mobil uygulama şemasından geçemedi, hiçbir dosya yazılmadı!');
  for (const p of schemaProblems.slice(0, 10)) console.error(`  - ${p}`);
  process.exit(1);
}

const afterSummary = summarizeMenusState(mergedMenus, today);

// 3) GERİLEME KORUMASI: Aktif tarih penceresindeki sağlam öğün sayısı azalmış olamaz
const beforeInWindow = countValidMealsInRange(baseMenus, analysis.from, analysis.to);
const afterInWindow = countValidMealsInRange(mergedMenus, analysis.from, analysis.to);
if (afterInWindow < beforeInWindow) {
  console.error(
    `GERİLEME KORUMASI: Aktif penceredeki sağlam öğün sayısı düştü (${beforeInWindow} → ${afterInWindow}), hiçbir dosya yazılmadı!`
  );
  process.exit(1);
}

const reportMarkdown = renderComparisonReport({
  before: beforeSummary,
  after: afterSummary,
  mergeStats,
  sourceRuns,
});

if (!args.kuru) {
  const outMenusPath = args.uygula
    ? inputPath
    : args.cikti
      ? path.resolve(args.cikti)
      : path.join(DEFAULT_OUT_DIR, 'menus.json');
  const outReportPath = path.join(DEFAULT_OUT_DIR, 'rapor.md');

  await writeAtomic(outMenusPath, `${JSON.stringify(mergedMenus)}\n`);
  await writeAtomic(outReportPath, reportMarkdown);
  log(`Çıktı yazıldı: ${outMenusPath}`);
  log(`Rapor yazıldı: ${outReportPath}`);
}

console.log(
  `\nÖZET (${today} · Aralık: ${mergedMenus.from} → ${mergedMenus.to}):\n` +
    `  • Bugün iki öğünü de tam olan il         : ${beforeSummary.todayBothMeals}/81 → ${afterSummary.todayBothMeals}/81 (+${afterSummary.todayBothMeals - beforeSummary.todayBothMeals})\n` +
    `  • Aktif ayda (${afterSummary.currentMonth}) menüsü olan il     : ${beforeSummary.currentMonthCities}/81 → ${afterSummary.currentMonthCities}/81 (+${afterSummary.currentMonthCities - beforeSummary.currentMonthCities})\n` +
    `  • Ayın ${afterSummary.daysInActiveMonth} gününün tamamı dolu olan il : ${beforeSummary.fullMonthCities}/81 → ${afterSummary.fullMonthCities}/81 (+${afterSummary.fullMonthCities - beforeSummary.fullMonthCities})\n` +
    `  • Aktif aydaki toplam sağlam öğün        : ${beforeSummary.totalCurrentMonthMeals} → ${afterSummary.totalCurrentMonthMeals} (+${afterSummary.totalCurrentMonthMeals - beforeSummary.totalCurrentMonthMeals})\n` +
    `  • Dosyadaki toplam sağlam öğün           : ${beforeSummary.totalValidMeals} → ${afterSummary.totalValidMeals} (+${afterSummary.totalValidMeals - beforeSummary.totalValidMeals})\n` +
    `  • Temizlenen/onarılan bozuk öğün         : ${beforeSummary.totalCorruptMeals} → ${afterSummary.totalCorruptMeals}\n` +
    `  • Korunan mevcut sağlam öğün             : ${mergeStats.protectedMeals}/${beforeInWindow} (%100 dokunulmadı)`
);

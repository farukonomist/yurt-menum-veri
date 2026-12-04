// Ana komut: kaynakları okur, arşive ekler, karşılaştırır ve data/ klasöründeki dosyaları yazar.
//
//   npm run topla                       normal çalışma (GitHub Actions da bunu çalıştırır)
//   npm run topla -- --kuru             hiçbir dosya yazmadan dene
//   npm run topla -- --only kepce,tokat sadece bu kaynaklar
//   npm run topla -- --tam              sayfa sınırı ve planlayıcı olmadan (siteleri yorar)
//   npm run topla -- --onbellek cache/kapsam-2026-12-01.json   internete çıkmadan, daha önce
//                                       kaydedilmiş bir taramanın sonuçlarını arşive ekle
//   npm run topla -- --from 2026-11-01  okumayı daha eski günlerden başlat (çıktı yine ayın tamamı)
//
// Çıkış kodu: 0 = tamam, 1 = yeni dosya yayımlanmadı ("kötüyse yayımlama" kuralı ya da hata).
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { cleanItems } from './lib/cleanItems.mjs';
import { collectAll } from './lib/collect.mjs';
import { addMonths, daysBetween, isIsoDate, monthOf, monthsBetween, todayInTurkey } from './lib/dates.mjs';
import { createHttp } from './lib/http.mjs';
import { stringifyStable } from './lib/json.mjs';
import { loadMonths, mergeRecords, retractMissing, saveMonths } from './lib/merge.mjs';
import { buildMenus, buildStatus, coverageRows, decideAll, publishWindow, renderCoverageMarkdown, shouldPublish } from './lib/output.mjs';
import { createPlanner, loadState, saveState, summarizeStore } from './lib/planner.mjs';
import { makeRecord } from './lib/record.mjs';
import { SOURCES } from './sources/index.mjs';

const DATA = path.join(import.meta.dirname, 'data');
const FILES = {
  months: path.join(DATA, 'months'),
  state: path.join(DATA, 'state.json'),
  menus: path.join(DATA, 'menus.json'),
  status: path.join(DATA, 'status.json'),
  coverage: path.join(DATA, 'kapsam.md'),
};

const { values: args } = parseArgs({
  options: {
    kuru: { type: 'boolean', default: false },
    only: { type: 'string' },
    tam: { type: 'boolean', default: false },
    onbellek: { type: 'string', multiple: true },
    from: { type: 'string' },
    to: { type: 'string' },
    sessiz: { type: 'boolean', default: false },
  },
});

const log = args.sessiz ? () => {} : (msg) => console.error(`${new Date().toISOString().slice(11, 19)} ${msg}`);
const now = new Date();
const today = todayInTurkey(now);
// Uygulamanın dosyasındaki ve okunan gün aralığı: ayın tamamı (ayın ilk günlerinde geçen ayın son 3 günü,
// ay sonuna yaklaşınca gelecek ayın ilk günleri de). Arşivdeki ay sonu günleri de karar motorundan geçip yayımlanır.
const { from: windowFrom, to: windowTo } = publishWindow(today);
const collectFrom = args.from ?? windowFrom;
const collectTo = args.to ?? windowTo;
if (!isIsoDate(collectFrom) || !isIsoDate(collectTo) || collectFrom > collectTo) {
  console.error('--from ve --to YYYY-MM-DD biçiminde olmalı, --from önce gelmeli.');
  process.exit(2);
}
const only = args.only ? new Set(args.only.split(',').map((id) => id.trim())) : null;
const sources = only ? SOURCES.filter((source) => only.has(source.id)) : SOURCES;
const sourceIds = new Set(SOURCES.map((source) => source.id));

// 1) Arşiv ve planlayıcı durumu. Güven puanı ve "bu ili başka kim veriyor" için bir önceki ay da yüklenir.
const earliest = collectFrom < windowFrom ? collectFrom : windowFrom;
const latest = collectTo > windowTo ? collectTo : windowTo;
const store = await loadMonths(FILES.months, monthsBetween(`${addMonths(monthOf(earliest), -1)}-01`, latest));
const state = await loadState(FILES.state);
const planner = createPlanner({ state, summary: summarizeStore(store, today), now: now.getTime() });

// 2) Kayıtlar: internetten ya da kaydedilmiş bir taramadan.
let run;
if (args.onbellek) {
  run = await readCachedRuns(args.onbellek);
  log(`Önbellekten ${Object.values(run.sources).reduce((n, s) => n + s.records.length, 0)} kayıt okundu.`);
} else {
  log(`Kaynaklar okunuyor (${collectFrom} → ${collectTo}, ${sources.length} kaynak)…`);
  run = await collectAll({ sources, http: createHttp({ log }), from: collectFrom, to: collectTo, today, full: args.tam, planner, log });
  planner.finishRun(run.sources);
}
const records = Object.values(run.sources).flatMap((result) => result.records);

// 3) Arşive ekle (hiçbir şey silinmez).
await loadMonths(FILES.months, [...new Set(records.map((record) => monthOf(record.date)))], store);
const merged = mergeRecords(store, records, today);
// "Tam" kaynaklar (öğrenci gönderimleri): bütün dosyaları sorunsuz okunduysa, okunan günlerde artık olmayan
// öğünler arşivden de kalkar (yanlış eklenen menü, dosyası silinince yayından da kalksın).
merged.removed = 0;
if (!args.onbellek) {
  for (const [id, result] of Object.entries(run.sources)) {
    if (result.complete !== true) continue;
    const retracted = retractMissing(store, { source: id, from: collectFrom, to: collectTo, records: result.records });
    merged.removed += retracted.removed;
    for (const month of retracted.touched) merged.touched.add(month);
  }
}
log(`Arşiv: ${merged.added} yeni, ${merged.changed} değişen, ${merged.unchanged} aynı kayıt${merged.removed ? `, ${merged.removed} geri çekilen` : ''}.`);

// 4) Karşılaştır ve çıktıları hazırla.
const { trust, decisions } = decideAll(store);
const menus = buildMenus({ decisions, sources: SOURCES, from: windowFrom, to: windowTo, generatedAt: now.toISOString() });
const previous = await readJson(FILES.menus);
const publishResult = shouldPublish(previous, menus);
const rows = coverageRows({ menus, today });
const status = buildStatus({
  run,
  menus,
  trust,
  decisions,
  rows,
  publishResult,
  merged: { added: merged.added, changed: merged.changed, unchanged: merged.unchanged, removed: merged.removed },
  today,
});
const coverage = renderCoverageMarkdown({ rows, menus, today, totalDays: daysBetween(windowFrom, windowTo).length, status });

// 5) Yaz.
if (!args.kuru) {
  await saveMonths(FILES.months, store, merged.touched);
  if (publishResult.publish) await writeAtomic(FILES.menus, `${JSON.stringify(menus)}\n`);
  await writeAtomic(FILES.status, stringifyStable(status, { sortKeys: false }));
  await writeAtomic(FILES.coverage, coverage);
  if (!args.onbellek) await saveState(FILES.state, state);
}

// 6) Ekrana özet.
printSummary();
if (!publishResult.publish) {
  console.error(`\nYENİ DOSYA YAYIMLANMADI: ${publishResult.reason}`);
  process.exitCode = 1;
}

// ---------------------------------------------------------------------------

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function writeAtomic(file, text) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, text, 'utf8');
  await rename(`${file}.tmp`, file);
}

/**
 * `npm run kapsam` ile kaydedilmiş taramaları okur. Kayıtlar bugünkü kurallarla yeniden kontrol edilir
 * (kyk-yemek-api listeleri temizlenir, tanınmayan "origin" atılır).
 */
async function readCachedRuns(files) {
  const combined = { sources: {}, hosts: {} };
  for (const file of files) {
    const cached = JSON.parse(await readFile(file, 'utf8'));
    for (const [id, result] of Object.entries(cached.sources ?? {})) {
      const target = (combined.sources[id] ??= { ...result, records: [], notes: [...(result.notes ?? [])], rejected: 0, problems: [] });
      for (const raw of result.records ?? []) {
        const origin = raw.origin && sourceIds.has(raw.origin) && raw.origin !== raw.source ? raw.origin : null;
        const items = raw.source === 'kykYemekApi' ? cleanItems(raw.items) : raw.items;
        const checked = makeRecord({ ...raw, items, origin });
        if (checked.record) target.records.push(checked.record);
        else target.rejected += 1;
      }
    }
  }
  return combined;
}

function printSummary() {
  const pad = (text, width) => String(text).padEnd(width).slice(0, width);
  console.log(`\n81 İLİN DURUMU (bugün ${today}; tablo: ${menus.from} → ${menus.to})`);
  console.log(`${pad('İl', 16)}${pad('Bugün kahvaltı', 18)}${pad('Bugün akşam', 18)}${pad('Gün', 5)}Kaynaklar`);
  for (const row of rows) {
    console.log(`${pad(row.name, 16)}${pad(row.breakfast, 18)}${pad(row.dinner, 18)}${pad(row.days || '—', 5)}${row.sources.join(', ') || 'menü yok'}`);
  }
  const s = status.summary;
  console.log(`\nBugün menüsü olan il: ${s.citiesWithMenuToday}/81 · Aralıkta menüsü olan il: ${s.citiesWithMenuInWindow}/81`);
  console.log(`Menüsü olmayan iller: ${s.citiesWithoutMenu.join(', ') || 'yok'}`);
  console.log(`Uyuşmazlık (çoğunlukla çözülen): ${status.conflictCount}`);
  console.log('\nKAYNAKLAR');
  for (const [id, info] of Object.entries(status.sources)) {
    console.log(`- ${pad(info.name, 26)} ${pad(info.status, 13)} ${pad(`${info.records} öğün`, 11)} güven ${info.trust ?? '—'}${info.notes.length ? `  · ${info.notes.join(' | ')}` : ''}`);
  }
  if (args.kuru) console.log('\n(--kuru: hiçbir dosya yazılmadı)');
}

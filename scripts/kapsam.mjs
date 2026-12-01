// Kaynak başına kapsam raporu: hangi kaynak kaç il, kaç gün, kaç öğün veriyor.
//
// Kullanım:
//   npm run kapsam                                   (bugünden 3 gün önce → 10 gün sonra)
//   npm run kapsam -- --from 2026-11-01 --to 2026-12-31
//   npm run kapsam -- --only kepce,tokat
//   npm run kapsam -- --tam        (sayfa sınırı olmadan; siteleri yorar, sadece gerektiğinde)
//
// Ham sonuçlar cache/ klasörüne kaydedilir (git'e girmez); karşılaştırma motoru bunları kullanabilir.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { CITIES } from '../lib/cities.mjs';
import { collectAll } from '../lib/collect.mjs';
import { addDays, isIsoDate, monthOf, todayInTurkey } from '../lib/dates.mjs';
import { createHttp } from '../lib/http.mjs';
import { SOURCES } from '../sources/index.mjs';

const STATUS_TEXT = {
  ok: 'çalışıyor',
  empty: 'menü yok',
  stale: 'eski veri',
  blocked: 'engelli',
  disallowed: 'robots yasak',
  'needs-reader': 'okuyucu lazım',
  disabled: 'kullanılmıyor',
  error: 'hata',
};

const { values: args } = parseArgs({
  options: {
    from: { type: 'string' },
    to: { type: 'string' },
    only: { type: 'string' },
    quiet: { type: 'boolean', default: false },
    tam: { type: 'boolean', default: false },
  },
});

const today = todayInTurkey();
const from = args.from ?? addDays(today, -3);
const to = args.to ?? addDays(today, 10);
if (!isIsoDate(from) || !isIsoDate(to) || from > to) {
  console.error('Tarihler YYYY-MM-DD biçiminde olmalı ve --from, --to’dan önce gelmeli.');
  process.exit(1);
}
const only = args.only ? new Set(args.only.split(',').map((id) => id.trim())) : null;
const sources = only ? SOURCES.filter((source) => only.has(source.id)) : SOURCES;
if (sources.length === 0) {
  console.error(`Kaynak bulunamadı. Kaynaklar: ${SOURCES.map((source) => source.id).join(', ')}`);
  process.exit(1);
}

const log = args.quiet ? () => {} : (msg) => console.error(`${new Date().toISOString().slice(11, 19)} ${msg}`);
console.error(`Kaynaklar okunuyor: ${from} → ${to} (${sources.length} kaynak). Bu birkaç dakika sürebilir…`);
const run = await collectAll({ sources, http: createHttp({ log }), from, to, today, full: args.tam, log });

// --- Kaynak başına özet ---
const months = [...new Set(Object.values(run.sources).flatMap((r) => r.records.map((rec) => monthOf(rec.date))))].sort();
const rows = [];
for (const [id, result] of Object.entries(run.sources)) {
  const cities = new Set(result.records.map((r) => r.citySlug));
  const days = new Set(result.records.map((r) => `${r.citySlug}|${r.date}`));
  const dates = result.records.map((r) => r.date).sort();
  const perMonth = months.map((month) => new Set(result.records.filter((r) => r.date.startsWith(month)).map((r) => r.citySlug)).size);
  rows.push({
    Kaynak: result.name,
    Durum: STATUS_TEXT[result.status] ?? result.status,
    İl: cities.size,
    ...Object.fromEntries(months.map((month, i) => [`${month} il`, perMonth[i]])),
    'İl-gün': days.size,
    Öğün: result.records.length,
    'İlk gün': dates[0] ?? '-',
    'Son gün': dates.at(-1) ?? '-',
    Süre: `${Math.round(result.durationMs / 1000)} sn`,
  });
}
console.log(`\nKAYNAK BAŞINA KAPSAM (${from} → ${to})`);
console.table(rows);

// --- Notlar ---
console.log('\nNOTLAR');
for (const [id, result] of Object.entries(run.sources)) {
  const lines = [...result.notes, ...(result.rejected ? [`${result.rejected} kayıt kontrolden geçemedi: ${result.problems.join('; ')}`] : [])];
  if (lines.length) console.log(`- ${result.name}: ${lines.join(' | ')}`);
}

// --- Bütün kaynaklar birlikte ---
console.log('\nBÜTÜN KAYNAKLAR BİRLİKTE');
const all = Object.values(run.sources).flatMap((r) => r.records);
for (const month of months) {
  const covered = new Set(all.filter((r) => r.date.startsWith(month)).map((r) => r.citySlug));
  const missing = CITIES.filter((city) => !covered.has(city.slug)).map((city) => city.name);
  console.log(`- ${month}: ${covered.size}/81 ilde en az bir kaynakta menü var. Menüsüz: ${missing.join(', ') || 'yok'}`);
}
const todayCities = new Set(all.filter((r) => r.date === today).map((r) => r.citySlug));
console.log(`- Bugün (${today}): ${todayCities.size}/81 ilde menü var.`);

// --- Site başına istekler ---
console.log('\nSİTE BAŞINA İSTEK');
console.table(
  Object.entries(run.hosts).map(([host, s]) => ({
    Site: host,
    İstek: s.requests,
    Başarılı: s.ok,
    'Bulunamadı (404)': s.notFound,
    Hatalı: s.failed,
    'robots yasak': s.disallowed,
    Engel: s.blocked ?? '-',
  }))
);

// --- Ham sonuçları kaydet ---
const dir = path.join(import.meta.dirname, '..', 'cache');
await mkdir(dir, { recursive: true });
const suffix = only ? `-${[...only].join("+")}` : "";
const file = path.join(dir, `kapsam-${today}${suffix}.json`);
await writeFile(file, JSON.stringify(run, null, 1), 'utf8');
console.log(`\nHam sonuçlar: ${path.relative(process.cwd(), file)}`);

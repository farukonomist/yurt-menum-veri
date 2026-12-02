// Öğrenci gönderimi dosyalarını kontrol eder ve fotoğrafla karşılaştırmak için gün gün okunaklı yazar.
//
//   npm run gonderim -- gonderimler/2026-12/van.json   tek dosya (birden çok dosya da verilebilir)
//   npm run gonderim                                    gonderimler/ altındaki bütün dosyalar
//
// Çıkış kodu: 0 = hepsi sağlam, 1 = sorunlu dosya var (sorunlar Türkçe yazılır; sorunlu dosya yayına girmez).
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { cityName } from '../lib/cities.mjs';
import { daysInMonth, TURKISH_MONTHS } from '../lib/dates.mjs';
import { parseSubmission, readSubmission, SUBMISSIONS_DIR } from '../sources/ogrenci.mjs';

const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

const args = process.argv.slice(2);
const files = args.length > 0 ? args.map((file) => path.resolve(file)) : await allSubmissionFiles();
if (files.length === 0) {
  console.log('Hiç gönderim dosyası yok (gonderimler/YYYY-AA/<il>.json).');
  process.exit(0);
}

let failed = 0;
for (const file of files) {
  const relPath = `${path.basename(path.dirname(file))}/${path.basename(file)}`;
  console.log(`\n=== ${relPath}`);
  const read = await readSubmission(file);
  const parsed = 'json' in read ? parseSubmission(read.json, relPath) : { ok: false, errors: [read.error] };
  if (!parsed.ok) {
    failed += 1;
    console.log(`✗ ${parsed.errors.length} sorun var, bu dosya yayına girmez:`);
    for (const error of parsed.errors) console.log(`  - ${error}`);
    continue;
  }
  printSubmission(parsed);
}

console.log(failed === 0 ? '\nHepsi sağlam.' : `\n${failed} dosyada sorun var.`);
process.exitCode = failed === 0 ? 0 : 1;

// ---------------------------------------------------------------------------

async function allSubmissionFiles() {
  const out = [];
  let months;
  try {
    months = (await readdir(SUBMISSIONS_DIR, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
  } catch (error) {
    if (error.code === 'ENOENT') return out;
    throw error;
  }
  for (const month of months.sort()) {
    for (const name of (await readdir(path.join(SUBMISSIONS_DIR, month))).sort()) {
      if (name.toLowerCase().endsWith('.json')) out.push(path.join(SUBMISSIONS_DIR, month, name));
    }
  }
  return out;
}

function printSubmission({ city, month, dorm, records }) {
  const [year, monthNo] = month.split('-').map(Number);
  const monthName = TURKISH_MONTHS[monthNo - 1];
  console.log(`${cityName(city)} · ${monthName} ${year}${dorm ? ` · Yurt: ${dorm}` : ''}`);
  const byDate = new Map(); // tarih → { breakfast?, dinner? }
  for (const record of records) {
    if (!byDate.has(record.date)) byDate.set(record.date, {});
    byDate.get(record.date)[record.meal] = record;
  }
  for (const date of [...byDate.keys()].sort()) {
    const day = Number(date.slice(8));
    const weekday = WEEKDAYS[new Date(Date.UTC(year, monthNo - 1, day)).getUTCDay()];
    console.log(`\n${day} ${monthName} ${weekday}`);
    for (const [meal, label] of [['breakfast', 'Kahvaltı'], ['dinner', 'Akşam']]) {
      const record = byDate.get(date)[meal];
      if (!record) continue;
      const kcal = record.calories ? ` (${record.calories} kcal)` : '';
      console.log(`  ${label}${kcal}: ${record.items.join(' · ')}`);
    }
  }
  const missing = [];
  for (let day = 1; day <= daysInMonth(month); day += 1) {
    if (!byDate.has(`${month}-${String(day).padStart(2, '0')}`)) missing.push(day);
  }
  console.log(`\n✓ Sağlam: ${byDate.size} gün, ${records.length} öğün.${missing.length ? ` Menüsü yazılmamış günler: ${missing.join(', ')}.` : ''}`);
}

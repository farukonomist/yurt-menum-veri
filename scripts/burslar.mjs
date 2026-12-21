// Burs listesi.
//   npm run burslar            elle yazılan bursları denetler ve durumunu yazar (aylık kontrol için)
//   npm run burslar -- --hepsi uygulamanın indirdiği listenin tamamı (sitelerden gelenlerle)
//   npm run burslar:topla      siteleri okur, siteler.json ve burslar.json'u yeniler (GitHub Actions günde bir çalıştırır)
//   npm run burslar:birlestir  siteye gitmeden burslar.json'u yeniden yazar (elle.json değişince)
// Çıkış kodu 1 = sorun var; sorunlu liste yayımlanmaz, eskisi kalır.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { checkScholarships, describeScholarship } from '../lib/burslar.mjs';
import { mergeScholarships } from '../lib/burs/birlestir.mjs';
import { collectSites } from '../lib/burs/topla.mjs';
import { daysBetween, todayInTurkey } from '../lib/dates.mjs';
import { createHttp } from '../lib/http.mjs';

const path = (name) => new URL(`../burslar/${name}`, import.meta.url);
const read = (name) => (existsSync(path(name)) ? JSON.parse(readFileSync(path(name), 'utf8')) : null);
const write = (name, value) => writeFileSync(path(name), `${JSON.stringify(value, null, 1)}\n`);
const today = todayInTurkey();
const [mode = ''] = process.argv.slice(2);

const manual = read('elle.json');
const problems = checkScholarships(manual);

if (mode === '--topla' || mode === '--birlestir') {
  let sites = read('siteler.json') ?? { sites: {} };
  if (mode === '--topla') {
    const result = await collectSites({ old: sites, http: createHttp({ log: console.log }), today, log: console.log });
    sites = result.file;
    write('siteler.json', sites);
    for (const problem of result.problems) console.error(`Uyarı: ${problem}`);
    // Geçici bir aksaklık e-posta göndermesin; bir site 3 günden uzun okunamazsa çalışma kırmızı biter.
    for (const [id, site] of Object.entries(sites.sites)) {
      if (!site.readAt || daysBetween(site.readAt, today).length - 1 > 3) problems.push(`${id} sitesi 3 günden uzun süredir okunamıyor`);
    }
  }
  const list = mergeScholarships({ manual, sites, today });
  const listProblems = checkScholarships(list);
  problems.push(...listProblems);
  if (listProblems.length === 0) {
    write('burslar.json', list);
    console.log(`burslar.json yazıldı: ${list.scholarships.length} burs (${manual.scholarships.length} elle).`);
  }
} else {
  const list = mode === '--hepsi' ? read('burslar.json') : manual;
  console.log(`${list.scholarships.length} burs, liste ${list.updatedAt} tarihli (bugün ${today}):`);
  for (const item of list.scholarships) console.log(describeScholarship(item, today, list.sources));
}

for (const problem of problems) console.error(`Sorun: ${problem}`);
if (problems.length > 0) process.exit(1);

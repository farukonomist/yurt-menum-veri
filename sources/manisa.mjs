// Manisa KYK menüleri: iki ayrı açık GitHub deposu, ikisi de sadece Manisa (lisans yok; kullanıcı kararıyla
// kullanılıyor, 4 Aralık 2026). İkisi aynı resmî aylık listeyi ayrı ayrı aktarmış, birbirini doğruluyorlar
// (5 Aralık 2026'da karşılaştırıldı). Menüsünü başka hiçbir sitenin vermediği bir il.
//
//  1) Onurkan-Demir/kyk_yemek: ay başına bir dosya ("aralik-2026.js"). Dosya bir JavaScript değişkeni
//     (`const KYK_MENU_DATA = {...}`); kod çalıştırılmaz, süslü parantezlerin arası JSON olarak okunur.
//     Yemekler ayrı ayrı yazılmış: art arda gelen çorbalar ve "Ana yemek" notlu yemekler seçmeli olduğu için
//     "A / B" diye birleştirilir (kepce'deki gibi). Su ve ekmek uygulamanın tanıdığı yazıma çevrilir, çay atlanır.
//  2) ArdaaaU/KykYemek: sayfaya gömülü `breakfastData` / `dinnerData` nesneleri, gün başına
//     `"5": { d: "Cumartesi", c: "...", a: "...", ..., k: "835" }`. Ay ve yıl "Aralık 2026 Akşam" başlığından.
//     Sayfanın başlığında "Manisa Kula" yazıyor ama menü Manisa'nın genel listesiyle aynı.
//     Alan adları aydan aya değişebildiği için (d = gün adı, k = kalori dışında) hepsi sırayla alınır.
//     Gün adı tarihle uyuşmayan satır alınmaz (eski yılın sayfası bu yılın menüsü gibi görünmesin).
import { foldTurkish } from '../lib/cities.mjs';
import { isIsoDate, monthNumber, monthSlug } from '../lib/dates.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const ONURKAN_RAW = 'https://raw.githubusercontent.com/Onurkan-Demir/kyk_yemek/main';
const ONURKAN_HOME = 'https://github.com/Onurkan-Demir/kyk_yemek';
const ARDA_RAW = 'https://raw.githubusercontent.com/ArdaaaU/KykYemek/main/index.html';
const ARDA_HOME = 'https://github.com/ArdaaaU/KykYemek';

export const source = {
  id: 'manisa',
  name: 'Manisa KYK Menü (GitHub)',
  homepage: ONURKAN_HOME,
  delays: { 'raw.githubusercontent.com': 1000 },
  pageUrl: () => ONURKAN_HOME,
  collect: collectOnurkan,
};

export const kulaSource = {
  id: 'manisaKula',
  name: 'GSB Manisa Kula KYK Menü (GitHub)',
  homepage: ARDA_HOME,
  delays: { 'raw.githubusercontent.com': 1000 },
  pageUrl: () => ARDA_HOME,
  collect: collectArda,
};

const WEEKDAYS = ['pazar', 'pazartesi', 'sali', 'carsamba', 'persembe', 'cuma', 'cumartesi'];

/** "2026-12-05" → "cumartesi" */
function weekdayOf(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** "1055–1235 kcal" → 1235 (aralığın üst sınırı, kepce'deki gibi); "1005" → 1005 */
export function upperCalories(text) {
  const match = /(\d{3,4})(?:\s*[-–]\s*(\d{3,4}))?/.exec(String(text ?? ''));
  return match ? Number(match[2] ?? match[1]) : null;
}

/** Su, ekmek ve çay satırları: uygulamanın tanıdığı yazım ya da null (atla). Diğerleri olduğu gibi. */
function extraLine(name, portion = '') {
  const folded = foldTurkish(name);
  if (folded === 'su') return '500 ml Su';
  if (folded === 'ekmek') return foldTurkish(portion).includes('ceyrek') || !portion ? 'Çeyrek Ekmek' : 'Ekmek';
  if (/^cay\b/.test(folded)) return null;
  return name;
}

/**
 * Onurkan-Demir'in yemek adındaki tarif ve uzun notları atar, kısa notlar kalır:
 *  "Çıtır tavuk burger (hamburger ekmeği + 50 g patates kızartması + domates + marul)" → "Çıtır tavuk burger"
 *  "Peynirli Omlet veya Sebzeli Omlet (HER İKİ ALTERNATİF DE ÇIKARILACAK ...)" → "Peynirli Omlet veya Sebzeli Omlet"
 *  "Mücver (yoğurt ile)" ve "Pişi + havuç (roka / maydanoz)" olduğu gibi kalır.
 * Kaynakta kapanmamış parantez de var ("köfte (ekmek + ... / ekmek arası tavuk ızgara (ekmek + ..."): tarif
 * parantezi kapanmamışsa bir sonraki " / " ya da satır sonunda biter.
 */
export function shortenDishName(name) {
  return cleanText(
    String(name ?? '')
      .replace(/\s*\((?=[^()]*\+)[^()/]*?(?:\)|(?=\s\/\s)|$)/g, '')
      .replace(/\s*\([^()]*[A-ZÇĞİÖŞÜ]{6,}[^()]*\)/g, '')
  );
}

/** Onurkan-Demir dosyasının adı: 2026-12 → "aralik-2026.js" */
export function onurkanFile(month) {
  const [year, monthNo] = month.split('-').map(Number);
  return `${monthSlug(monthNo)}-${year}.js`;
}

/** Onurkan-Demir aylık dosyası → [{ citySlug, date, meal, items, calories }]. Sadece istenen ayın günleri. */
export function parseOnurkanMonth(text, month) {
  const body = String(text ?? '');
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return [];
  let data;
  try {
    data = JSON.parse(body.slice(start, end + 1));
  } catch {
    return [];
  }
  const out = [];
  for (const [date, day] of Object.entries(data?.days ?? {})) {
    if (!isIsoDate(date) || !date.startsWith(`${month}-`) || !day || typeof day !== 'object') continue;
    for (const meal of ['breakfast', 'dinner']) {
      const list = day[meal]?.items;
      if (!Array.isArray(list)) continue;
      const items = [];
      let lastKind = null;
      for (const item of list) {
        const name = shortenDishName(item?.name);
        if (!name) continue;
        const line = extraLine(name, cleanText(item?.portion));
        if (line === null) continue;
        const kind = /\bcorba/.test(foldTurkish(name)) ? 'soup' : /\bana yemek\b/.test(foldTurkish(item?.note ?? '')) ? 'main' : 'other';
        if (kind !== 'other' && kind === lastKind) items[items.length - 1] += ` / ${line}`;
        else items.push(line);
        lastKind = kind;
      }
      if (items.length > 0) out.push({ citySlug: 'manisa', date, meal, items, calories: upperCalories(day[meal].energy) });
    }
  }
  return out;
}

/** Metinde `const <ad> = {` ile başlayan nesnenin kaynak metni (tırnak içindeki parantezler sayılmaz). */
function objectSource(text, name) {
  const at = text.search(new RegExp(`const\\s+${name}\\s*=\\s*\\{`));
  if (at < 0) return null;
  const open = text.indexOf('{', at);
  let depth = 0;
  let quote = null;
  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '{') depth += 1;
    else if (ch === '}' && --depth === 0) return { at, body: text.slice(open, i + 1) };
  }
  return null;
}

/** Nesnenin önündeki son "Aralık 2026 Akşam" / "Kahvaltı" başlığından ay: "2026-12" */
function monthBefore(text, at) {
  let month = null;
  for (const match of text.slice(0, at).matchAll(/([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(20\d{2})\s+(?:Akşam|Kahvaltı)/gu)) {
    const monthNo = monthNumber(match[1]);
    if (monthNo) month = `${match[2]}-${String(monthNo).padStart(2, '0')}`;
  }
  return month;
}

/** ArdaaaU sayfası → [{ citySlug, date, meal, items, calories }] */
export function parseArdaPage(html) {
  const text = String(html ?? '');
  const out = [];
  for (const [name, meal] of [['breakfastData', 'breakfast'], ['dinnerData', 'dinner']]) {
    const found = objectSource(text, name);
    const month = found && monthBefore(text, found.at);
    if (!month) continue;
    for (const row of found.body.matchAll(/["'](\d{1,2})["']\s*:\s*\{([^{}]*)\}/g)) {
      const date = `${month}-${row[1].padStart(2, '0')}`;
      if (!isIsoDate(date)) continue;
      const fields = [...row[2].matchAll(/([A-Za-z_][\w]*)\s*:\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)')/g)].map((m) => [
        m[1],
        cleanText(m[2] ?? m[3]),
      ]);
      const weekday = fields.find(([key]) => key === 'd')?.[1];
      if (!weekday || foldTurkish(weekday) !== weekdayOf(date)) continue;
      const items = [];
      let previousKey = null;
      for (const [key, value] of fields) {
        if (key === 'd' || key === 'k' || !value || value === '-') continue;
        // Akşamda "a" ve "s" seçmeli iki ana yemek (Onurkan'ın dosyasında "Ana yemek · %80" ve "%20"): "A / B".
        // Kahvaltıda ikisi de verilir, ayrı kalır.
        if (meal === 'dinner' && key === 's' && previousKey === 'a') {
          items[items.length - 1] += ` / ${value}`;
          previousKey = key;
          continue;
        }
        previousKey = key;
        // "e" (ekler) virgülle yazılmış: "Beyaz Peynir, Zeytin, Ekmek, Çay"
        const parts = key === 'e' ? value.split(',').map(cleanText).filter(Boolean) : [value];
        for (const part of parts) {
          const line = extraLine(part);
          if (line !== null) items.push(line);
        }
      }
      const calories = upperCalories(fields.find(([key]) => key === 'k')?.[1]);
      if (items.length > 0) out.push({ citySlug: 'manisa', date, meal, items, calories });
    }
  }
  return out;
}

async function collectOnurkan(ctx) {
  const run = startCollecting(source.id);
  let reached = false;
  for (const month of ctx.months) {
    const res = await ctx.http.get(`${ONURKAN_RAW}/${onurkanFile(month)}`, { accept: 'text/plain' });
    if (!res.ok) {
      if (res.notFound) {
        reached = true; // o ayın dosyası henüz eklenmemiş
        continue;
      }
      run.note(failureNote(res));
      if (res.blocked || res.disallowed) return run.finish(failureStatus(res));
      continue;
    }
    reached = true;
    for (const record of parseOnurkanMonth(res.body, month)) {
      if (inRange(record.date, ctx)) run.sink.add({ ...record, url: ONURKAN_HOME });
    }
  }
  return run.finish(reached ? undefined : 'error');
}

async function collectArda(ctx) {
  const run = startCollecting(kulaSource.id);
  const res = await ctx.http.get(ARDA_RAW, { accept: 'text/html' });
  if (!res.ok) {
    run.note(failureNote(res));
    return run.finish(failureStatus(res));
  }
  const records = parseArdaPage(res.body);
  if (records.length === 0 && !/breakfastData|dinnerData/.test(res.body)) {
    run.note('Sayfadaki gömülü menü verisi bulunamadı; sayfa yapısı değişmiş olabilir.');
    return run.finish('error');
  }
  for (const record of records) {
    if (inRange(record.date, ctx)) run.sink.add({ ...record, url: ARDA_HOME });
  }
  if (records.length > 0 && run.sink.records.length === 0) {
    run.note(`Sayfadaki menüler istenen günlerin dışında (${records[0].date.slice(0, 7)}).`);
    return run.finish('stale');
  }
  return run.finish();
}

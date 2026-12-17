// Manisa KYK menüleri: iki ayrı açık GitHub deposu, ikisi de sadece Manisa (lisans yok; kullanıcı kararıyla
// kullanılıyor, 4 Aralık 2026). İkisi aynı resmî aylık listeyi ayrı ayrı aktarmış, birbirini doğruluyorlar
// (5 Aralık 2026'da karşılaştırıldı). Menüsünü başka hiçbir sitenin vermediği bir il.
//
//  1) Onurkan-Demir/kyk_yemek: ay başına bir dosya ("aralik-2026.js"). Dosya bir JavaScript değişkeni
//     (`const KYK_MENU_DATA = {...}`); kod çalıştırılmaz, süslü parantezlerin arası JSON olarak okunur.
//     Yemekler ayrı ayrı yazılmış: art arda gelen çorbalar ve "Ana yemek" notlu yemekler seçmeli olduğu için
//     "A / B" diye birleştirilir (kepce'deki gibi). Su ve ekmek uygulamanın tanıdığı yazıma çevrilir, çay atlanır.
//  2) ArdaaaU/KykYemek: menu.json, `{ year, month, breakfast, dinner }`; öğünde gün başına
//     `"5": { d: "Cumartesi", c: "...", a: "...", ..., k: "835" }`. (5 Aralık 2026'ya kadar aynı nesneler sayfaya
//     gömülüydü, `breakfastData` / `dinnerData`; depo o gün dosyaları ayırınca okuyucu 17 Aralık'a kadar okuyamadı.)
//     Sitenin başlığında "Manisa Kula" yazıyor ama menü Manisa'nın genel listesiyle aynı.
//     Alan adları aydan aya değişebildiği için (d = gün adı, k = kalori dışında) hepsi sırayla alınır.
//     Gün adı tarihle uyuşmayan satır alınmaz (eski yılın dosyası bu yılın menüsü gibi görünmesin).
import { foldTurkish } from '../lib/cities.mjs';
import { isIsoDate, monthSlug } from '../lib/dates.mjs';
import { cleanText } from '../lib/record.mjs';
import { failureNote, failureStatus, inRange, startCollecting } from '../lib/source.mjs';

const ONURKAN_RAW = 'https://raw.githubusercontent.com/Onurkan-Demir/kyk_yemek/main';
const ONURKAN_HOME = 'https://github.com/Onurkan-Demir/kyk_yemek';
const ARDA_DATA = 'https://raw.githubusercontent.com/ArdaaaU/KykYemek/main/menu.json';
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

/**
 * ArdaaaU'nun bir günü: alanlar dosyadaki sırayla [[ad, değer], ...] → kayıt; gün adı tarihle uyuşmuyorsa null
 * (eski yılın dosyası bu yılın menüsü gibi görünmesin).
 */
function ardaRecord(month, day, meal, fields) {
  const date = `${month}-${day.padStart(2, '0')}`;
  if (!isIsoDate(date)) return null;
  const weekday = fields.find(([key]) => key === 'd')?.[1];
  if (!weekday || foldTurkish(weekday) !== weekdayOf(date)) return null;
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
  return items.length > 0 ? { citySlug: 'manisa', date, meal, items, calories } : null;
}

/**
 * ArdaaaU'nun menu.json'ı → [{ citySlug, date, meal, items, calories }]; dosya bozuksa ya da yılı/ayı yoksa null.
 * Biçim: { year: 2026, month: 12, breakfast: { "5": { d: "Cumartesi", a: "...", ..., k: "835" } }, dinner: { ... } }
 */
export function parseArdaMenu(text) {
  let data;
  try {
    data = JSON.parse(String(text ?? ''));
  } catch {
    return null;
  }
  const year = Number(data?.year);
  const monthNo = Number(data?.month);
  if (!Number.isInteger(year) || !Number.isInteger(monthNo) || monthNo < 1 || monthNo > 12) return null;
  const month = `${year}-${String(monthNo).padStart(2, '0')}`;
  const out = [];
  for (const meal of ['breakfast', 'dinner']) {
    const days = data[meal];
    if (!days || typeof days !== 'object') continue;
    for (const [day, row] of Object.entries(days)) {
      if (!/^\d{1,2}$/.test(day) || !row || typeof row !== 'object') continue;
      const fields = Object.entries(row)
        .filter(([, value]) => typeof value === 'string' || typeof value === 'number')
        .map(([key, value]) => [key, cleanText(String(value))]);
      const record = ardaRecord(month, day, meal, fields);
      if (record) out.push(record);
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
  const res = await ctx.http.get(ARDA_DATA, { accept: 'application/json' });
  if (!res.ok) {
    run.note(failureNote(res));
    return run.finish(failureStatus(res));
  }
  const records = parseArdaMenu(res.body);
  if (records === null) {
    run.note('Menü dosyası (menu.json) okunamadı; yapısı değişmiş olabilir.');
    return run.finish('error');
  }
  for (const record of records) {
    if (inRange(record.date, ctx)) run.sink.add({ ...record, url: ARDA_HOME });
  }
  if (records.length > 0 && run.sink.records.length === 0) {
    run.note(`Dosyadaki menüler istenen günlerin dışında (${records[0].date.slice(0, 7)}).`);
    return run.finish('stale');
  }
  return run.finish();
}

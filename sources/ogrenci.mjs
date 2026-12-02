// Öğrenci gönderimleri: öğrencilerin uygulamadaki "Menü gönder" ile e-postayla yolladığı yurt panosu
// fotoğraflarından aktarılmış aylık menüler. Dosyalar bu depoda: gonderimler/YYYY-MM/<il>.json
// (ör. gonderimler/2026-12/van.json). İnternete çıkmaz, dosyaları diskten okur.
// Fotoğraflar ve gönderenin adı/e-postası depoya hiç girmez (depo herkese açık).
//
// Dosya biçimi (Tokat kaynağınınkine benzer):
// {
//   "city": "van",                                 il kısa adı = dosya adı
//   "month": "2026-12",                            ay = klasör adı
//   "dorm": "Yurdun adı",                          isteğe bağlı: menünün geldiği yurt
//   "sharedBreakfast": ["Çay"],                    isteğe bağlı: her kahvaltıda olanlar
//   "sharedDinner": ["500 ml Su", "Çeyrek Ekmek"], isteğe bağlı: her akşam yemeğinde olanlar
//   "days": [ { "day": 1, "breakfast": ["…"], "dinner": ["…"], "breakfastKcal": 650, "dinnerKcal": 1100 } ]
// }
//
// Bu kaynağın sonucu "tam"dır (complete): bütün dosyalar sorunsuz okunduysa, okunan günlerde dosyada artık
// olmayan öğünler arşivden de kalkar (lib/merge.mjs → retractMissing). Böylece yanlış eklenen bir menü,
// dosyası düzeltilince ya da silinince uygulamadan da kalkar.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { CITY_SLUGS } from '../lib/cities.mjs';
import { daysInMonth, isIsoMonth } from '../lib/dates.mjs';
import { makeRecord } from '../lib/record.mjs';
import { inRange, startCollecting } from '../lib/source.mjs';

export const SUBMISSIONS_DIR = path.join(import.meta.dirname, '..', 'gonderimler');

export const source = {
  id: 'ogrenci',
  name: 'Öğrenci gönderimi',
  homepage: null, // adresi yok: uygulama kaynak adını bağlantısız düz yazı olarak gösterir
  attribution: 'Öğrencilerin gönderdiği yurt panosu fotoğraflarından aktarıldı.',
  collect,
};

const TOP_KEYS = new Set(['city', 'month', 'dorm', 'sharedBreakfast', 'sharedDinner', 'days']);
const DAY_KEYS = new Set(['day', 'breakfast', 'dinner', 'breakfastKcal', 'dinnerKcal']);
/** [öğün, her gün eklenen ortaklar, kalori alanı, Türkçe adı] */
const MEAL_FIELDS = [
  ['breakfast', 'sharedBreakfast', 'breakfastKcal', 'kahvaltı'],
  ['dinner', 'sharedDinner', 'dinnerKcal', 'akşam yemeği'],
];

/**
 * Yemek adlarında olmaması gerekenler (kişisel bilgi ya da reklam sızmasın): bağlantı, e-posta, telefon.
 * Telefon: rakamlar ve aralarındaki boşluk . - ( ) birlikte okunur; 10 ve daha fazla rakam numara sayılır
 * ("0532 123 45 67"). Gramaj ve kalori gibi kısa sayılar ("250 gr", "500 ml Su") etkilenmez.
 */
export function forbiddenText(text) {
  if (/https?:\/\/|www\.|@/i.test(text)) return 'bağlantı ya da e-posta';
  if (/[\p{L}\d-]\.(?:com|net|org|tr|io|me|co)(?![\p{L}\d])/iu.test(text)) return 'bağlantı';
  const runs = text.match(/\+?\d[\d\s.\-()]*\d/g) ?? [];
  if (runs.some((run) => run.replace(/\D/g, '').length >= 10)) return 'telefon numarası';
  return null;
}

function stringList(value, label, errors) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    errors.push(`${label} yazılardan oluşan bir liste olmalı (ör. ["Çay"])`);
    return [];
  }
  return value;
}

/**
 * Bir gönderim dosyasını kontrol edip kayıtlara çevirir. Tek bir sorun bile varsa dosyanın hiçbir kaydı
 * kullanılmaz (yarım ya da yanlış menü yayına girmesin); bütün sorunlar Türkçe listelenir.
 * @param {unknown} json dosyanın içeriği
 * @param {string} relPath "2026-12/van.json" (klasör = ay, dosya adı = il)
 * @returns {{ ok: boolean, errors: string[], city?: string, month?: string, dorm?: string|null,
 *             records: { citySlug: string, date: string, meal: string, items: string[], calories: number|null }[] }}
 */
export function parseSubmission(json, relPath) {
  const errors = [];
  const [folder = '', file = ''] = relPath.split(/[\\/]/).slice(-2);
  const fileCity = file.replace(/\.json$/i, '');

  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    return { ok: false, errors: ['dosya { "city": …, "month": …, "days": [ … ] } biçiminde bir JSON nesnesi olmalı'], records: [] };
  }
  for (const key of Object.keys(json)) {
    if (!TOP_KEYS.has(key)) errors.push(`tanınmayan alan: "${key}"`);
  }

  const { city, month, dorm } = json;
  if (typeof city !== 'string' || !CITY_SLUGS.has(city)) {
    errors.push(`"city" tanınmayan il: ${JSON.stringify(city)} (il kısa adıyla yazılır: "van", "hakkari", "igdir")`);
  } else if (city !== fileCity) {
    errors.push(`dosya adı ile il uyuşmuyor: ${file} ↔ "${city}" (dosyanın adı ${city}.json olmalı)`);
  }
  if (!isIsoMonth(month)) {
    errors.push(`"month" YYYY-AA biçiminde olmalı (ör. "2026-12"): ${JSON.stringify(month)}`);
  } else if (month !== folder) {
    errors.push(`klasör ile ay uyuşmuyor: ${folder}/ ↔ "${month}" (dosya gonderimler/${month}/ içinde olmalı)`);
  }
  if (dorm !== undefined && dorm !== null) {
    if (typeof dorm !== 'string' || dorm.trim().length === 0 || dorm.length > 120) {
      errors.push('"dorm" yurdun adı olmalı (kısa bir yazı)');
    } else if (forbiddenText(dorm)) {
      errors.push(`"dorm" içinde ${forbiddenText(dorm)} olamaz`);
    }
  }
  const shared = {
    sharedBreakfast: stringList(json.sharedBreakfast, '"sharedBreakfast"', errors),
    sharedDinner: stringList(json.sharedDinner, '"sharedDinner"', errors),
  };
  if (!Array.isArray(json.days) || json.days.length === 0) {
    errors.push('"days" en az bir gün içeren bir liste olmalı');
  }
  // İl ya da ay bozuksa günlerin tarihi hesaplanamaz.
  if (errors.length > 0 && (!CITY_SLUGS.has(city) || !isIsoMonth(month) || !Array.isArray(json.days))) {
    return { ok: false, errors, records: [] };
  }

  const records = [];
  const lastDay = daysInMonth(month);
  const seenDays = new Set();
  for (const [index, day] of json.days.entries()) {
    if (typeof day !== 'object' || day === null || Array.isArray(day)) {
      errors.push(`days[${index}]: { "day": …, "breakfast": […], "dinner": […] } biçiminde olmalı`);
      continue;
    }
    const n = day.day;
    if (!Number.isInteger(n) || n < 1 || n > lastDay) {
      errors.push(`days[${index}]: "day" 1 ile ${lastDay} arasında bir sayı olmalı: ${JSON.stringify(n)}`);
      continue;
    }
    for (const key of Object.keys(day)) {
      if (!DAY_KEYS.has(key)) errors.push(`${n}. gün: tanınmayan alan "${key}"`);
    }
    if (seenDays.has(n)) {
      errors.push(`${n}. gün iki kez yazılmış`);
      continue;
    }
    seenDays.add(n);

    const date = `${month}-${String(n).padStart(2, '0')}`;
    let meals = 0;
    for (const [meal, sharedKey, kcalKey, label] of MEAL_FIELDS) {
      const items = stringList(day[meal], `${n}. gün "${meal}"`, errors);
      const kcal = day[kcalKey];
      if (kcal !== undefined && kcal !== null && !(Number.isFinite(kcal) && kcal > 0 && kcal < 5000)) {
        errors.push(`${n}. gün "${kcalKey}" 1 ile 4999 arasında bir sayı olmalı: ${JSON.stringify(kcal)}`);
      }
      if (items.length === 0) continue; // o gün bu öğün yok
      meals += 1;
      const all = [...items, ...shared[sharedKey]];
      for (const item of all) {
        const bad = forbiddenText(item);
        if (bad) errors.push(`${n}. gün ${label}: "${item}" içinde ${bad} olamaz`);
      }
      const checked = makeRecord({ source: source.id, citySlug: city, date, meal, items: all, calories: kcal ?? null });
      if (checked.error) errors.push(`${n}. gün ${label}: ${checked.error}`);
      else records.push({ citySlug: city, date, meal, items: checked.record.items, calories: checked.record.calories });
    }
    if (meals === 0) errors.push(`${n}. gün: kahvaltı da akşam yemeği de boş`);
  }

  if (errors.length > 0) return { ok: false, errors, records: [] };
  return { ok: true, errors, city, month, dorm: dorm ?? null, records };
}

/**
 * Bir gönderim dosyasını okur. Windows'taki bazı düzenleyicilerin dosya başına koyduğu görünmez işareti (BOM) atar.
 * @returns {Promise<{ json: unknown } | { error: string }>}
 */
export async function readSubmission(file) {
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    return { error: `dosya okunamadı (${error.code ?? error.message})` };
  }
  try {
    return { json: JSON.parse(text.replace(/^﻿/, '')) };
  } catch (error) {
    return { error: `JSON yazımı bozuk: ${error.message}` };
  }
}

async function collect(ctx) {
  const run = startCollecting(source.id);
  const root = ctx.submissionsDir ?? SUBMISSIONS_DIR;
  let broken = 0;
  let read = 0;
  for (const month of ctx.months) {
    let names;
    try {
      names = (await readdir(path.join(root, month))).filter((name) => name.toLowerCase().endsWith('.json')).sort();
    } catch (error) {
      if (error.code === 'ENOENT') continue; // bu ay için gönderim yok
      run.note(`${month}/ okunamadı: ${error.message}`);
      broken += 1;
      continue;
    }
    for (const name of names) {
      const relPath = `${month}/${name}`;
      const file = await readSubmission(path.join(root, month, name));
      const parsed = 'json' in file ? parseSubmission(file.json, relPath) : { ok: false, errors: [file.error] };
      if (!parsed.ok) {
        run.note(`${relPath} kullanılmadı: ${parsed.errors[0]}${parsed.errors.length > 1 ? ` (+${parsed.errors.length - 1} sorun daha)` : ''}`);
        broken += 1;
        continue;
      }
      read += 1;
      for (const record of parsed.records) {
        if (inRange(record.date, ctx)) run.sink.add(record);
      }
    }
  }
  if (read > 0) run.note(`${read} gönderim dosyası okundu`);
  // Bozuk dosya varken sonuç "tam" sayılmaz: arşivdeki eski (sağlam) kayıtlar korunur.
  const status = broken > 0 && run.sink.records.length === 0 ? 'error' : undefined;
  return { ...run.finish(status), complete: broken === 0 };
}

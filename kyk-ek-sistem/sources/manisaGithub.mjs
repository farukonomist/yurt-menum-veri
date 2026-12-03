// Manisa KYK Açık Veri Depoları (GitHub):
//  1) Onurkan-Demir/kyk_yemek (aralik-2026.js vb. dinamik ay dosyaları: 31 gün kahvaltı + akşam + kalori)
//  2) ArdaaaU/KykYemek (index.html gömülü veri: Manisa Kula KYK aylık menüleri)
import { foldTurkish } from '../lib/cities.mjs';
import { cleanText, parseCalories } from '../lib/clean.mjs';
import { isIsoDate, monthNumber, TURKISH_MONTHS } from '../lib/dates.mjs';

const ONURKAN_RAW = 'https://raw.githubusercontent.com/Onurkan-Demir/kyk_yemek/main';
const ONURKAN_HOME = 'https://github.com/Onurkan-Demir/kyk_yemek';

const ARDA_RAW = 'https://raw.githubusercontent.com/ArdaaaU/KykYemek/main/index.html';
const ARDA_HOME = 'https://github.com/ArdaaaU/KykYemek';

/** Onurkan-Demir/kyk_yemek içindeki yemek nesnelerini standart satırlara dönüştürür. */
export function parseOnurkanJs(jsText) {
  const start = String(jsText ?? '').indexOf('{');
  const end = String(jsText ?? '').lastIndexOf('}');
  if (start < 0 || end <= start) return [];

  let data;
  try {
    data = JSON.parse(jsText.slice(start, end + 1));
  } catch {
    return [];
  }

  const out = [];
  for (const [date, entry] of Object.entries(data?.days ?? {})) {
    if (!isIsoDate(date) || !entry || typeof entry !== 'object') continue;
    for (const meal of ['breakfast', 'dinner']) {
      const m = entry[meal];
      if (!m || !Array.isArray(m.items)) continue;
      const calories = parseCalories(m.energy);
      const grouped = [];

      for (const item of m.items) {
        const rawName = cleanText(item?.name ?? '');
        if (!rawName) continue;
        const folded = foldTurkish(rawName);
        const note = foldTurkish(item?.note ?? '');
        const portion = foldTurkish(item?.portion ?? '');

        if (folded === 'cay / bitki cayi' || folded === 'cay') continue;
        if (folded === 'su') {
          grouped.push({ text: '500 ml Su', kind: 'water' });
          continue;
        }
        if (folded === 'ekmek') {
          grouped.push({ text: portion.includes('ceyrek') ? 'Çeyrek Ekmek' : 'Çeyrek Ekmek', kind: 'bread' });
          continue;
        }

        const isSoup = /\bcorba/i.test(folded);
        const isMain = note.includes('ana yemek');
        const kind = isSoup ? 'soup' : isMain ? 'main' : 'other';

        const prev = grouped.at(-1);
        if (prev && prev.kind === kind && (kind === 'soup' || kind === 'main')) {
          prev.text = `${prev.text} / ${rawName}`;
        } else {
          grouped.push({ text: rawName, kind });
        }
      }

      const items = grouped.map((g) => g.text);
      if (items.length > 0) {
        out.push({ citySlug: 'manisa', date, meal, items, calories, url: ONURKAN_HOME });
      }
    }
  }
  return out;
}

/** ArdaaaU/KykYemek index.html içindeki gömülü aylık breakfastData / dinnerData nesnelerini okur. */
export function parseArdaHtml(html) {
  const text = String(html ?? '');
  // "// Kasım 2026 Akşam Yemeği Verileri" gibi başlıktan ay ve yılı bul
  const headerMatch = /([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(20\d{2})\s+(?:Akşam|Kahvaltı)/u.exec(text);
  if (!headerMatch) return [];
  const mNo = monthNumber(headerMatch[1]);
  const year = Number(headerMatch[2]);
  if (!mNo || !year) return [];
  const monthPrefix = `${year}-${String(mNo).padStart(2, '0')}`;

  const out = [];
  const extractBlock = (varName) => {
    const idx = text.indexOf(`const ${varName}`);
    if (idx < 0) return null;
    const open = text.indexOf('{', idx);
    if (open < 0) return null;
    let depth = 0;
    let inStr = null;
    for (let i = open; i < text.length; i += 1) {
      const ch = text[i];
      if (inStr) {
        if (ch === '\\') i += 1;
        else if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'") inStr = ch;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) return text.slice(open, i + 1);
      }
    }
    return null;
  };

  for (const [varName, meal] of [['breakfastData', 'breakfast'], ['dinnerData', 'dinner']]) {
    const rawObj = extractBlock(varName);
    if (!rawObj) continue;
    // Satır bazlı güvenli ayrıştırma (kod çalıştırmadan: "29": { d: "...", c: "...", a: "...", p: "...", e: "...", k: "1100" })
    for (const rowMatch of rawObj.matchAll(/["'](\d{1,2})["']\s*:\s*\{([^}]+)\}/g)) {
      const dayNum = Number(rowMatch[1]);
      const date = `${monthPrefix}-${String(dayNum).padStart(2, '0')}`;
      if (!isIsoDate(date)) continue;
      const fields = {};
      for (const fm of rowMatch[2].matchAll(/([a-zA-Z0-9_]+)\s*:\s*["']([^"']*)["']/g)) {
        fields[fm[1]] = cleanText(fm[2]);
      }
      const items = ['c', 'a', 'p', 'e', 'i1', 'i2', 'i3', 'i4']
        .map((k) => fields[k])
        .filter((v) => v && v !== '-');
      const calories = parseCalories(fields.k ?? fields.kcal ?? null);
      if (items.length >= 2) {
        out.push({ citySlug: 'manisa', date, meal, items, calories, url: ARDA_HOME });
      }
    }
  }
  return out;
}

export const manisaGithubSource = {
  id: 'manisaGithub',
  name: 'Manisa KYK Menü (GitHub)',
  homepage: ONURKAN_HOME,
  delays: { 'raw.githubusercontent.com': 400 },
  async collect(ctx) {
    if (!ctx.analysis.needsCity('manisa')) {
      return { status: 'empty', records: [], notes: ['Manisa zaten dolu.'] };
    }
    const records = [];
    const notes = [];
    const months = [...new Set([ctx.analysis.from.slice(0, 7), ctx.analysis.to.slice(0, 7)])];
    for (const ym of months) {
      const [year, mStr] = ym.split('-');
      const mSlug = foldTurkish(TURKISH_MONTHS[Number(mStr) - 1]);
      const url = `${ONURKAN_RAW}/${mSlug}-${year}.js`;
      const res = await ctx.http.get(url, { accept: 'text/plain' });
      if (!res.ok) continue;
      for (const rec of parseOnurkanJs(res.body)) {
        if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
      }
    }
    if (records.length > 0) notes.push(`Manisa için ${records.length} öğün açık GitHub deposundan alındı.`);
    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

export const manisaKulaSource = {
  id: 'manisaKulaGithub',
  name: 'Manisa Kula KYK (GitHub)',
  homepage: ARDA_HOME,
  delays: { 'raw.githubusercontent.com': 400 },
  async collect(ctx) {
    if (!ctx.analysis.needsCity('manisa')) {
      return { status: 'empty', records: [], notes: [] };
    }
    const res = await ctx.http.get(ARDA_RAW, { accept: 'text/html' });
    if (!res.ok) return { status: 'empty', records: [], notes: [] };
    const records = parseArdaHtml(res.body).filter((r) => ctx.analysis.needsSlot(r.date, r.citySlug, r.meal));
    return { status: records.length > 0 ? 'ok' : 'empty', records, notes: [] };
  },
};

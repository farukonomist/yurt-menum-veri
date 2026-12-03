// kykyemek.com — Açık HTML ana sayfa okuyucu.
// Mevcut sistem iç AJAX uç noktasından 401 aldığı için bu kaynağı tamamen "blocked" sayıyordu.
// Oysa sitenin robots.txt dosyası tamamen açık (Disallow: boş) ve ana sayfa (https://kykyemek.com/)
// görünüm çereziyle (city=<İl>; mealType=false|true) tüm aktif illerin 31 günlük menüsünü ve kalorisini veriyor.
// Güvenlik: Sayfadaki id="menuTitle" başlığı istenen ille eşleşmezse (ör. İstanbul'a düşerse) kayıt kesinlikle alınmaz.
import { toCitySlug } from '../lib/cities.mjs';
import { cleanText, decodeHtml, parseCalories, stripTags } from '../lib/clean.mjs';
import { parseTurkishDate } from '../lib/dates.mjs';

const BASE = 'https://kykyemek.com';

export const source = {
  id: 'kykyemek',
  name: 'kykyemek.com',
  homepage: BASE,
  delays: { 'kykyemek.com': 2000 },
  collect,
};

/** Ana sayfadaki şehir seçim menüsünden aktif illeri çıkarır → Map<citySlug, rawCityParam> */
export function parseActiveCityOptions(html) {
  const out = new Map();
  // <a ... onclick="selectCity('Ankara')" ...> ya da <option value="Ankara"> ya da şehir menüsü
  for (const m of String(html ?? '').matchAll(/<(?:option|a|button|li)[^>]*(?:value|data-city)=["']([^"']+)["'][^>]*>/gi)) {
    const raw = decodeHtml(m[1]).trim();
    const slug = toCitySlug(raw);
    if (slug && !out.has(slug)) out.set(slug, raw);
  }
  // Ayrıca dropdown içindeki düz metin seçenekleri
  const selectMatch = /<select[^>]*id=["'][^"']*city[^"']*["'][^>]*>([\s\S]*?)<\/select>/i.exec(html ?? '');
  if (selectMatch) {
    for (const opt of selectMatch[1].matchAll(/<option[^>]*>([\s\S]*?)<\/option>/gi)) {
      const raw = stripTags(opt[1]);
      const slug = toCitySlug(raw);
      if (slug && !out.has(slug)) out.set(slug, raw);
    }
  }
  // Şehir bağlantıları: selectCity('...')
  for (const m of String(html ?? '').matchAll(/selectCity\(\s*['"]([^'"]+)['"]\s*\)/gi)) {
    const raw = decodeHtml(m[1]).trim();
    const slug = toCitySlug(raw);
    if (slug && !out.has(slug)) out.set(slug, raw);
  }
  return out;
}

/** Bir öğün HTML sayfasını ayrıştırır; id="menuTitle" istenen ili doğrulamazsa boş döner. */
export function parseKykyemekHtml(html, expectedCitySlug, meal) {
  const titleMatch = /id=["']menuTitle["'][^>]*>([\s\S]*?)<\/h3>/i.exec(html ?? '');
  if (!titleMatch) return [];
  const titleText = stripTags(titleMatch[1]);
  const firstWordSlug = toCitySlug(titleText.split(/\s+/)[0] ?? '');
  if (firstWordSlug !== expectedCitySlug) {
    // Çerez yok sayıldıysa ve İstanbul menüsü döndüyse reddet!
    return [];
  }

  const out = [];
  const cards = String(html ?? '').split(/<div\s+class=['"]card\s+cardStyle/i).slice(1);
  for (const card of cards) {
    const dateMatch = /class=["'][^"']*cardDate[^"']*["'][^>]*>([\s\S]*?)<\/p>/i.exec(card);
    if (!dateMatch) continue;
    const date = parseTurkishDate(stripTags(dateMatch[1]));
    if (!date) continue;

    const beforeFooter = card.split(/cardFooter/i)[0] ?? card;
    const kcalMatch = /(\d{2,4}(?:\s*[-–]\s*\d{2,4})?\s*kcal)/i.exec(stripTags(beforeFooter));
    const calories = kcalMatch ? parseCalories(kcalMatch[1]) : null;

    const dishPart = beforeFooter.split(/<!--\s*Kalori/i)[0] ?? beforeFooter;
    const items = [];
    for (const pm of dishPart.matchAll(/<p\s+class=["']([^"']*)["'][^>]*>([\s\S]*?)<\/p>/gi)) {
      const cls = pm[1];
      if (/\bunderline\b|\bcardDate\b/i.test(cls)) continue;
      if (!/\bfood-main-text\b/i.test(cls)) continue;
      const inner = pm[2]
        .replace(/<span[^>]*slash-separator[^>]*>[\s\S]*?<\/span>/gi, ' / ')
        .replace(/<span[^>]*food-detail-text[^>]*>([\s\S]*?)<\/span>/gi, ' $1');
      const text = cleanText(stripTags(inner));
      if (text && !/\bkcal\b/i.test(text)) items.push(text);
    }

    if (items.length > 0) {
      out.push({ citySlug: expectedCitySlug, date, meal, items, calories, url: BASE });
    }
  }
  return out;
}

async function collect(ctx) {
  const records = [];
  const notes = [];

  const home = await ctx.http.get(`${BASE}/`);
  if (!home.ok) {
    return { status: home.blocked ? 'blocked' : 'error', records, notes: [`Ana sayfa alınamadı (${home.reason ?? home.status})`] };
  }

  const activeCities = parseActiveCityOptions(home.body);
  // Ana sayfa varsayılan olarak İstanbul kahvaltısını içerir; İstanbul'da eksik varsa değerlendir
  if (ctx.analysis.needsCity('istanbul')) {
    for (const rec of parseKykyemekHtml(home.body, 'istanbul', 'breakfast')) {
      if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
    }
  }

  const targets = [...activeCities.entries()].filter(([slug]) => ctx.analysis.needsCity(slug));
  if (targets.length === 0) {
    notes.push(`Aktif ${activeCities.size} ilin tamamı mevcut veride zaten dolu.`);
    return { status: 'empty', records, notes };
  }

  for (const [citySlug, rawCity] of targets) {
    const needBreakfast = ctx.analysis.allDates.some((d) => ctx.analysis.needsSlot(d, citySlug, 'breakfast'));
    const needDinner = ctx.analysis.allDates.some((d) => ctx.analysis.needsSlot(d, citySlug, 'dinner'));

    const mealPairs = [];
    if (needBreakfast && !(citySlug === 'istanbul')) mealPairs.push(['breakfast', 'false']);
    if (needDinner) mealPairs.push(['dinner', 'true']);

    for (const [meal, flag] of mealPairs) {
      const cookieCandidates = [
        `city=${encodeURIComponent(rawCity)}; mealType=${flag}`,
        `city=${rawCity.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/İ/g, 'I').replace(/ş/g, 's').replace(/Ş/g, 'S').replace(/ğ/g, 'g').replace(/Ğ/g, 'G').replace(/ü/g, 'u').replace(/Ü/g, 'U').replace(/ö/g, 'o').replace(/Ö/g, 'O').replace(/ç/g, 'c').replace(/Ç/g, 'C')}; mealType=${flag}`,
      ];
      for (const cookie of [...new Set(cookieCandidates)]) {
        const res = await ctx.http.get(`${BASE}/`, { cookie });
        if (!res.ok) {
          if (res.blocked) return { status: records.length > 0 ? 'ok' : 'blocked', records, notes };
          break;
        }
        const parsed = parseKykyemekHtml(res.body, citySlug, meal);
        if (parsed.length > 0) {
          for (const rec of parsed) {
            if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
          }
          break;
        }
      }
    }
  }

  return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
}

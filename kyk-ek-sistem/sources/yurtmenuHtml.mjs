// yurtmenu.net — Açık Şehir Sayfaları Okuyucu.
// robots.txt kuralları: "Allow: /" ve "Disallow: /api/".
// Bu okuyucu /api/ adresine HİÇ DOKUNMAZ; yalnızca robots.txt'nin açıkça izin verdiği
// https://yurtmenu.net/{il}?date=YYYY-MM-DD HTML sayfalarındaki sunucu çıktısını okur.
import { isGarbageMeal, parseCalories, stripTags } from '../lib/clean.mjs';
import { parseTurkishDate } from '../lib/dates.mjs';

const BASE = 'https://yurtmenu.net';
const MAX_CITIES_PER_RUN = 45;

export function parseYurtmenuHtml(html, citySlug, fallbackDate = null) {
  const text = String(html ?? '');
  if (!text.includes('id="breakfast-menu"') && !text.includes('id="dinner-menu"')) {
    return [];
  }

  // Sayfadaki seçili tarihi başlıktan doğrula ("Çarşamba, 2 Aralık 2026 için kahvaltı...")
  const dateHeader = /([0-9]{1,2}\s+[A-Za-zÇĞİÖŞÜçğıöşü]+\s+20\d{2})\s+için\s+kahvaltı/iu.exec(stripTags(text));
  const date = (dateHeader ? parseTurkishDate(dateHeader[1]) : null) ?? fallbackDate;
  if (!date) return [];

  const out = [];
  for (const [cardId, listId, meal] of [
    ['breakfast-card', 'breakfast-menu', 'breakfast'],
    ['dinner-card', 'dinner-menu', 'dinner'],
  ]) {
    const cardMatch = new RegExp(`<article[^>]*id=["']${cardId}["'][\\s\\S]*?<\\/article>`, 'i').exec(text);
    const scope = cardMatch ? cardMatch[0] : '';
    if (!scope) continue;

    const kcalMatch = /class=["'][^"']*menu-card-meta[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(scope);
    const calories = kcalMatch ? parseCalories(stripTags(kcalMatch[1])) : null;

    const ulMatch = new RegExp(`<ul[^>]*id=["']${listId}["'][^>]*>([\\s\\S]*?)<\\/ul>`, 'i').exec(scope);
    if (!ulMatch) continue;
    const items = [...ulMatch[1].matchAll(/<li[^>]*class=["'][^"']*menu-item[^"']*["'][^>]*>([\s\S]*?)<\/li>/gi)]
      .map((m) => stripTags(m[1]))
      .filter(Boolean);

    if (items.length > 0 && !isGarbageMeal(items)) {
      out.push({
        citySlug,
        date,
        meal,
        items,
        calories,
        url: `${BASE}/${citySlug}`,
      });
    }
  }
  return out;
}

export const source = {
  id: 'yurtmenu',
  name: 'yurtmenu.net',
  homepage: BASE,
  delays: { 'yurtmenu.net': 1200 },
  async collect(ctx) {
    const records = [];
    const notes = [];

    // Yalnızca aktif ayda henüz menüsü olmayan / yarım kalan öncelikli illeri kontrol et
    const targets = ctx.analysis.targetCities
      .filter((c) => c.status !== 'eksik_gun')
      .slice(0, MAX_CITIES_PER_RUN);

    for (const diag of targets) {
      const slug = diag.slug;
      // 1) Bugün eksikse önce ana şehir sayfasına bak; o ilde veri olup olmadığını da tek istekte öğreniriz
      const firstDate = diag.missingMealsByDate.find((m) => m.date >= ctx.analysis.today)?.date ?? diag.missingMealsByDate[0]?.date;
      if (!firstDate) continue;

      const firstUrl = firstDate === ctx.analysis.today ? `${BASE}/${slug}` : `${BASE}/${slug}?date=${firstDate}`;
      const res = await ctx.http.get(firstUrl);
      if (!res.ok) {
        if (res.blocked || res.disallowed) return { status: records.length > 0 ? 'ok' : 'blocked', records, notes };
        continue;
      }

      const foundFirst = parseYurtmenuHtml(res.body, slug, firstDate);
      if (foundFirst.length === 0) {
        // Bu ilde henüz Aralık verisi yok; diğer günler için gereksiz istek atma
        continue;
      }
      for (const rec of foundFirst) {
        if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
      }

      // Bu ilde veri var! Eksik olan diğer günleri de tamamla (en fazla 6 ek gün)
      const remainingDates = [...new Set(diag.missingMealsByDate.map((m) => m.date))]
        .filter((d) => d !== firstDate && d >= ctx.analysis.currentMonth + '-01')
        .slice(0, 6);

      for (const d of remainingDates) {
        const dayRes = await ctx.http.get(`${BASE}/${slug}?date=${d}`);
        if (!dayRes.ok) {
          if (dayRes.blocked) return { status: 'ok', records, notes };
          continue;
        }
        for (const rec of parseYurtmenuHtml(dayRes.body, slug, d)) {
          if (ctx.analysis.needsSlot(rec.date, rec.citySlug, rec.meal)) records.push(rec);
        }
      }
    }

    if (targets.length < ctx.analysis.targetCities.length) {
      notes.push(`Siteyi yormamak için en öncelikli ${targets.length} il kontrol edildi.`);
    }
    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

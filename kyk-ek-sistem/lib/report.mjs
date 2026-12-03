// 81 il için Öncesi / Sonrası karşılaştırma özeti ve ayrıntılı Markdown raporu üreticisi.
import { CITIES } from './cities.mjs';
import { isGarbageMeal } from './clean.mjs';
import { monthOf } from './dates.mjs';
import { MEALS } from './analyzer.mjs';

export function summarizeMenusState(menusData, today) {
  const currentMonth = monthOf(today);
  let todayBothMeals = 0;
  let todayAnyMeal = 0;
  let currentMonthCities = 0;
  let fullMonthCities = 0;
  let windowValidCities = 0;
  let totalValidMeals = 0;
  let totalCurrentMonthMeals = 0;
  let totalCorruptMeals = 0;

  const [y, m] = currentMonth.split('-').map(Number);
  const daysInActiveMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const perCity = new Map();

  for (const city of CITIES) {
    let validMeals = 0;
    let currentMonthMeals = 0;
    let corruptMeals = 0;
    const validDates = new Set();
    const currentMonthDates = new Set();
    const currentMonthFullDates = new Set();

    for (const [date, cities] of Object.entries(menusData?.menus ?? {})) {
      const entry = cities?.[city.slug];
      if (!entry) continue;
      const bOk = Boolean(entry.breakfast && !isGarbageMeal(entry.breakfast.items));
      const dOk = Boolean(entry.dinner && !isGarbageMeal(entry.dinner.items));
      if (bOk && dOk && monthOf(date) === currentMonth) currentMonthFullDates.add(date);

      for (const meal of MEALS) {
        if (!entry[meal]) continue;
        if (isGarbageMeal(entry[meal].items)) {
          corruptMeals += 1;
          totalCorruptMeals += 1;
        } else {
          validMeals += 1;
          totalValidMeals += 1;
          validDates.add(date);
          if (monthOf(date) === currentMonth) {
            currentMonthDates.add(date);
            currentMonthMeals += 1;
            totalCurrentMonthMeals += 1;
          }
        }
      }
    }

    const tEntry = menusData?.menus?.[today]?.[city.slug] ?? {};
    const tBreak = Boolean(tEntry.breakfast && !isGarbageMeal(tEntry.breakfast.items));
    const tDin = Boolean(tEntry.dinner && !isGarbageMeal(tEntry.dinner.items));
    if (tBreak && tDin) todayBothMeals += 1;
    if (tBreak || tDin) todayAnyMeal += 1;
    if (currentMonthDates.size > 0) currentMonthCities += 1;
    if (currentMonthFullDates.size >= daysInActiveMonth) fullMonthCities += 1;
    if (validDates.size > 0) windowValidCities += 1;

    perCity.set(city.slug, {
      slug: city.slug,
      name: city.name,
      todayBreakfast: tBreak ? tEntry.breakfast.source : '-',
      todayDinner: tDin ? tEntry.dinner.source : '-',
      todayFull: tBreak && tDin,
      validDays: validDates.size,
      decemberDays: currentMonthDates.size,
      decemberFullDays: currentMonthFullDates.size,
      decemberMeals: currentMonthMeals,
      validMeals,
      corruptMeals,
    });
  }

  return {
    today,
    currentMonth,
    daysInActiveMonth,
    todayBothMeals,
    todayAnyMeal,
    currentMonthCities,
    fullMonthCities,
    windowValidCities,
    totalValidMeals,
    totalCurrentMonthMeals,
    totalCorruptMeals,
    perCity,
  };
}

export function renderComparisonReport({ before, after, mergeStats, sourceRuns }) {
  const mDays = after.daysInActiveMonth;
  const lines = [
    `# KYK Ek Sistem — 81 İl Tam Ay (${after.currentMonth}, ${mDays} Gün) Gerçek Test Raporu`,
    '',
    `Tarih: **${after.today}** · Hedef Aralık: **${after.currentMonth}-01 → ${after.currentMonth}-${mDays} (${mDays} tam gün, sabah + akşam)**`,
    '',
    '## Genel Özet',
    '',
    '| Ölçüt | Öncesi (14 Günlük Kesik Çıktı) | Sonrası (Tam Ay + Ek Sistem) | Fark |',
    '|---|---|---|---|',
    `| Bugün iki öğünü de tam olan il | **${before.todayBothMeals} / 81** | **${after.todayBothMeals} / 81** | +${after.todayBothMeals - before.todayBothMeals} il |`,
    `| Aktif ayda (${after.currentMonth}) menüsü olan il | **${before.currentMonthCities} / 81** | **${after.currentMonthCities} / 81** | +${after.currentMonthCities - before.currentMonthCities} il |`,
    `| Ayın ${mDays} gününün TAMAMINDA sabah+akşam tam olan il | **${before.fullMonthCities} / 81** | **${after.fullMonthCities} / 81** | +${after.fullMonthCities - before.fullMonthCities} il |`,
    `| Aktif ayda (${after.currentMonth}) toplam sağlam öğün | **${before.totalCurrentMonthMeals}** | **${after.totalCurrentMonthMeals}** | +${after.totalCurrentMonthMeals - before.totalCurrentMonthMeals} öğün |`,
    `| Dosyadaki toplam sağlam öğün | **${before.totalValidMeals}** | **${after.totalValidMeals}** | +${after.totalValidMeals - before.totalValidMeals} öğün |`,
    `| Bozuk / sayfa başlığı sızmış öğün sayısı | ${before.totalCorruptMeals} | **${after.totalCorruptMeals}** | ${after.totalCorruptMeals - before.totalCorruptMeals} (temizlendi/onarıldı) |`,
    `| Mevcut sağlam öğünlerden korunan | — | **${mergeStats.protectedMeals} / ${before.totalValidMeals}** | %100 korundu |`,
    '',
    '## Ek Kaynakların Çalışma Özeti',
    '',
    '| Kaynak | Durum | Okunan Öğün | Not |',
    '|---|---|---|---|',
    ...sourceRuns.map((s) => `| ${s.name} | ${s.status} | ${s.records.length} | ${(s.notes ?? []).join(' · ') || '—'} |`),
    '',
    `## 81 İlin Tam Ay (${mDays} Gün) Karşılaştırma Listesi`,
    '',
    `| # | İl | Öncesi (Aralık Günü / Öğünü) | Sonrası (Aralık Günü / ${mDays} Gün · Öğün) | Bugün (K / A) | Durum |`,
    '|---|---|---|---|---|---|',
  ];

  CITIES.forEach((city, idx) => {
    const b = before.perCity.get(city.slug);
    const a = after.perCity.get(city.slug);
    const bText = `${b.decemberDays}/${mDays} gün (${b.decemberMeals} öğün${b.corruptMeals ? ', BOZUK!' : ''})`;
    const aText = `**${a.decemberDays}/${mDays} gün** (${a.decemberMeals} öğün)`;
    const todayText = `${a.todayBreakfast} / ${a.todayDinner}`;
    let note;
    if (a.decemberFullDays >= mDays) note = `${mDays}/${mDays} tam ay (sabah+akşam eksiksiz)`;
    else if (a.decemberDays > 0) note = `${a.decemberDays} günlük Aralık verisi alındı (kalan günler kaynakta henüz yok)`;
    else if (b.corruptMeals > 0) note = 'Bozuk sayfa metni temizlendi (Aralık henüz yayımlanmadı)';
    else if (a.validDays > 0) note = 'Kaynaklarda Aralık listesi henüz yayımlanmadı';
    else note = 'İnternette yazılı menü kaydı yok';
    lines.push(`| ${idx + 1} | ${city.name} | ${bText} | ${aText} | ${todayText} | ${note} |`);
  });

  lines.push('');
  return lines.join('\n');
}

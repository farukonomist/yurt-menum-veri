// Mevcut menus.json dosyasını inceleyerek hangi illerde ve hangi gün/öğünlerde
// boşluk, eski ay verisi, yarım öğün veya bozuk arayüz yazısı olduğunu tespit eder.
import { CITIES } from './cities.mjs';
import { isGarbageMeal } from './clean.mjs';
import { addDays, daysBetween, firstDayOfMonth, lastDayOfMonth, monthOf } from './dates.mjs';

export const MEALS = Object.freeze(['breakfast', 'dinner']);

const PRIORITY_BY_REASON = {
  yarim_ogun: 100,
  bozuk_veri: 95,
  eski_ay: 90,
  bos: 85,
  eksik_gun: 40,
  tam: 0,
};

/**
 * Mevcut menus.json verisini 81 il ve aktif ayın TAMAMI (1..30/31) için analiz eder.
 * @param {object} baseMenus data/menus.json içeriği
 * @param {string} today Türkiye'de bugünün tarihi ("YYYY-MM-DD")
 */
export function analyzeMenus(baseMenus, today) {
  const currentMonth = monthOf(today);
  const monthStart = firstDayOfMonth(currentMonth);
  const monthEnd = lastDayOfMonth(currentMonth);
  // Yeni aya geçildiğinde (ör. 1 Ocak) eski ayın tamamını tutmak yerine yalnızca son 3 günü + yeni ayın tamamını (1..28/29/30/31) kapsa
  const recentFloor = addDays(today, -3);
  const from = recentFloor < monthStart ? recentFloor : monthStart;
  const to = baseMenus.to && baseMenus.to > monthEnd ? baseMenus.to : monthEnd;
  const allDates = daysBetween(from, to);
  const currentMonthDates = daysBetween(monthStart, monthEnd);

  const corruptSlots = []; // [{ date, citySlug, meal, items }]
  const validSlotKeys = new Set(); // "date|citySlug|meal"
  const cityDiagnostics = new Map();

  for (const city of CITIES) {
    let validMealsTotal = 0;
    let validDaysInWindow = 0;
    let validDaysInCurrentMonth = 0;
    let corruptCount = 0;
    const missingMealsByDate = [];

    for (const date of allDates) {
      const dayEntry = baseMenus?.menus?.[date]?.[city.slug] ?? {};
      let dayHasValid = false;
      for (const meal of MEALS) {
        const entry = dayEntry[meal];
        if (!entry) {
          missingMealsByDate.push({ date, meal });
          continue;
        }
        if (isGarbageMeal(entry.items)) {
          corruptCount += 1;
          corruptSlots.push({ date, citySlug: city.slug, meal, items: entry.items, source: entry.source });
          missingMealsByDate.push({ date, meal });
        } else {
          validMealsTotal += 1;
          dayHasValid = true;
          validSlotKeys.add(`${date}|${city.slug}|${meal}`);
        }
      }
      if (dayHasValid) {
        validDaysInWindow += 1;
        if (monthOf(date) === currentMonth) validDaysInCurrentMonth += 1;
      }
    }

    const todayHasBreakfast = validSlotKeys.has(`${today}|${city.slug}|breakfast`);
    const todayHasDinner = validSlotKeys.has(`${today}|${city.slug}|dinner`);

    let status;
    let statusLabel;
    if (corruptCount > 0 && validDaysInCurrentMonth === 0) {
      status = 'bozuk_veri';
      statusLabel = 'Bozuk sayfa metni sızmış (Aralık menüsü yok)';
    } else if ((todayHasBreakfast && !todayHasDinner) || (!todayHasBreakfast && todayHasDinner)) {
      status = 'yarim_ogun';
      statusLabel = todayHasBreakfast ? 'Bugün akşam yemeği eksik' : 'Bugün kahvaltı eksik';
    } else if (validDaysInWindow === 0) {
      status = 'bos';
      statusLabel = 'Hiçbir kaynakta menüsü yok';
    } else if (validDaysInCurrentMonth === 0) {
      status = 'eski_ay';
      statusLabel = 'Sadece eski ay (Kasım sonu) verisi var';
    } else if (missingMealsByDate.length > 0) {
      status = 'eksik_gun';
      statusLabel = `Bugün tam, pencerede ${missingMealsByDate.length} öğün eksik`;
    } else {
      status = 'tam';
      statusLabel = `${currentMonthDates.length} gün tam ay eksiksiz`;
    }

    cityDiagnostics.set(city.slug, {
      slug: city.slug,
      name: city.name,
      status,
      statusLabel,
      priority: PRIORITY_BY_REASON[status] ?? 0,
      todayHasBreakfast,
      todayHasDinner,
      validMealsTotal,
      validDaysInWindow,
      validDaysInCurrentMonth,
      corruptCount,
      missingCount: missingMealsByDate.length,
      missingMealsByDate,
    });
  }

  /** Öncelik sırasına göre tamamlanması gereken iller (tam olan 10 il hariç). */
  const targetCities = [...cityDiagnostics.values()]
    .filter((d) => d.status !== 'tam')
    .sort((a, b) => b.priority - a.priority || a.name.localeCompare(b.name, 'tr'));

  /** Bugün veya aktif ayda menüsü tamamen eksik/yarım olan acil iller. */
  const urgentCitySlugs = new Set(
    targetCities.filter((d) => d.status !== 'eksik_gun').map((d) => d.slug)
  );

  function needsSlot(date, citySlug, meal) {
    if (date < from || date > to) return false;
    return !validSlotKeys.has(`${date}|${citySlug}|${meal}`);
  }

  function needsCity(citySlug) {
    const diag = cityDiagnostics.get(citySlug);
    return Boolean(diag && diag.status !== 'tam');
  }

  return {
    from,
    to,
    today,
    currentMonth,
    allDates,
    currentMonthDates,
    corruptSlots,
    validSlotKeys,
    cityDiagnostics,
    targetCities,
    urgentCitySlugs,
    needsSlot,
    needsCity,
  };
}

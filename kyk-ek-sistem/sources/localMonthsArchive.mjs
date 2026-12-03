// Mevcut Projenin Aylık Arşiv Okuyucusu (Salt-Okunur: ../data/months/YYYY-MM.json).
// Ana toplayıcı data/months/YYYY-MM.json içine ayın 31 gününü kaydediyor ancak data/menus.json
// yazarken bugünden 10 gün sonrasını kesiyordu. Bu okuyucu hiçbir dosyayı değiştirmeden
// arşivdeki 1–31 gün kayıtlarını tam ay çıktısına geri kazandırır.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isIsoDate } from '../lib/dates.mjs';

const MONTHS_DIR = path.resolve(import.meta.dirname, '..', '..', 'data', 'months');

const SOURCE_HOME = {
  kepce: 'https://kepce.org',
  kykyemek: 'https://kykyemek.com',
  kykyemekNet: 'https://kykyemek.net',
  kykyemekliste: 'https://kykyemekliste.com',
  kykyurtmenu: 'https://www.kykyurtmenu.com',
  kykmenu: 'https://kykmenu.com.tr/menu/',
  tokat: 'https://github.com/cantsdlnn/tokat-kyk-menu',
};

export const source = {
  id: 'localArchive',
  name: 'Yerel Aylık Arşiv (data/months)',
  homepage: null,
  async collect(ctx) {
    const records = [];
    const notes = [];
    const months = [...new Set([ctx.analysis.from.slice(0, 7), ctx.analysis.to.slice(0, 7)])];

    for (const ym of months) {
      let parsed;
      try {
        parsed = JSON.parse(await readFile(path.join(MONTHS_DIR, `${ym}.json`), 'utf8'));
      } catch (err) {
        if (err.code === 'ENOENT') continue;
        continue;
      }
      for (const [date, cities] of Object.entries(parsed?.days ?? {})) {
        if (!isIsoDate(date) || date < ctx.analysis.from || date > ctx.analysis.to) continue;
        for (const [citySlug, meals] of Object.entries(cities ?? {})) {
          for (const meal of ['breakfast', 'dinner']) {
            if (!ctx.analysis.needsSlot(date, citySlug, meal)) continue;
            const bySrc = meals?.[meal];
            if (!bySrc || typeof bySrc !== 'object') continue;
            for (const [srcId, obs] of Object.entries(bySrc)) {
              if (!Array.isArray(obs?.items) || obs.items.length === 0) continue;
              const effectiveOrigin = obs.origin ?? srcId;
              records.push({
                source: effectiveOrigin,
                origin: effectiveOrigin,
                citySlug,
                date,
                meal,
                items: obs.items,
                calories: obs.kcal ?? null,
                url: SOURCE_HOME[effectiveOrigin] ?? null,
              });
            }
          }
        }
      }
    }

    if (records.length > 0) {
      notes.push(`Arşivdeki kesilmiş tam ay günlerinden ${records.length} kayıt geri yüklendi.`);
    }
    return { status: records.length > 0 ? 'ok' : 'empty', records, notes };
  },
};

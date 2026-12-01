// Bütün kaynakları (ya da seçilenleri) aynı anda çalıştırır.
// Farklı siteler paralel okunur; aynı siteye istekler yine sırayla ve beklemeli gider (bkz. http.mjs).
// Bir okuyucu hata verirse diğerleri etkilenmez.
import { monthsBetween } from './dates.mjs';
import { simpleTools } from './planner.mjs';

/**
 * @param {object} options
 * @param {Array} options.sources okuyucular (sources/index.mjs)
 * @param {ReturnType<import('./http.mjs').createHttp>} options.http
 * @param {string} options.from ilk gün (dahil)
 * @param {string} options.to son gün (dahil)
 * @param {string} options.today Türkiye'de bugün
 * @param {boolean} [options.full] true ise okuyucular sayfa sınırı uygulamaz (elle tam tarama)
 * @param {ReturnType<import('./planner.mjs').createPlanner>} [options.planner] varsa hangi sayfaların okunacağına o karar verir
 * @param {number} [options.now] şimdiki zaman (ms); hangi "çalışma diliminde" olduğumuzu belirler
 * @param {(msg: string) => void} [options.log]
 */
export async function collectAll({ sources, http, from, to, today, full = false, planner = null, now = Date.now(), log = () => {} }) {
  const months = monthsBetween(from, to);
  // Günde 4 çalışma (6 saatte bir): her dilimde okuyucular farklı illeri sırayla okuyabilir.
  const runSlot = Math.floor(now / (6 * 60 * 60 * 1000));
  for (const source of sources) {
    for (const [host, ms] of Object.entries(source.delays ?? {})) http.setDelay(host, ms);
  }

  const startedAt = new Date().toISOString();
  const results = await Promise.all(
    sources.map(async (source) => {
      const started = Date.now();
      const base = { http, from, to, months, today, full, runSlot, log: (msg) => log(`[${source.id}] ${msg}`) };
      // Okuyucunun sayfa seçme araçları: planlayıcı varsa ondan, yoksa (testler, --tam) basit sırayla dolaşma.
      const ctx = { ...base, ...(planner && !full ? planner.forSource(source.id) : simpleTools(base)) };
      let result;
      try {
        result = await source.collect(ctx);
      } catch (error) {
        result = { status: 'error', records: [], rejected: 0, problems: [], notes: [`Beklenmeyen hata: ${error?.message ?? error}`] };
      }
      const durationMs = Date.now() - started;
      log(`[${source.id}] bitti: ${result.status}, ${result.records.length} kayıt, ${Math.round(durationMs / 1000)} sn`);
      return [source.id, { name: source.name, homepage: source.homepage, durationMs, ...result }];
    })
  );

  return {
    startedAt,
    finishedAt: new Date().toISOString(),
    from,
    to,
    today,
    full,
    sources: Object.fromEntries(results),
    hosts: http.report(),
  };
}

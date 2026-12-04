// Sitelere saygılı istek atan parça. Bütün okuyucular siteye sadece bunun üzerinden gider.
//  - Kendini "YurtMenumBot" olarak tanıtır.
//  - Aynı siteye istekleri sıraya koyar ve aralarında bekler (site başına ayarlanabilir).
//  - robots.txt kurallarına uyar; yasaklı adrese hiç istek atmaz.
//  - Site "istemiyorum" derse (401/403) ya da "çok istek" uyarısı verirse (429) o çalışmada
//    o siteye başka istek atmaz. Engeli aşmaya çalışmaz.
//  - Geçici hatalarda (ağ, 5xx) birkaç kez, artan aralıklarla tekrar dener.
import { isAllowed, parseRobots } from './robots.mjs';

export const BOT_NAME = 'YurtMenumBot';
export const USER_AGENT = `${BOT_NAME}/1.0`;

/**
 * @param {object} [options]
 * @param {number} [options.defaultDelayMs] aynı siteye iki istek arasındaki en kısa süre
 * @param {number} [options.timeoutMs] bir isteğin en uzun süresi
 * @param {number} [options.retries] geçici hatada en fazla kaç kez tekrar denensin
 * @param {(msg: string) => void} [options.log]
 * @param {typeof fetch} [options.fetchImpl] testler için
 * @param {(ms: number) => Promise<void>} [options.sleep] testler için
 * @param {() => number} [options.now] testler için
 */
export function createHttp(options = {}) {
  const {
    userAgent = USER_AGENT,
    botName = BOT_NAME,
    defaultDelayMs = 3000,
    timeoutMs = 20_000,
    retries = 2,
    log = () => {},
    fetchImpl = globalThis.fetch,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = () => Date.now(),
  } = options;

  /** host → durum */
  const hosts = new Map();

  function hostState(host) {
    let state = hosts.get(host);
    if (!state) {
      state = {
        queue: Promise.resolve(),
        lastHit: -Infinity,
        delayMs: defaultDelayMs,
        blocked: null, // engellendiysek nedeni
        robots: undefined, // Promise<robots | null | { unreachable }>
        stats: { requests: 0, ok: 0, notFound: 0, failed: 0, disallowed: 0 },
      };
      hosts.set(host, state);
    }
    return state;
  }

  /** Bir site için istekler arası bekleme süresini ayarlar. */
  function setDelay(urlOrHost, ms) {
    const host = urlOrHost.includes('/') ? new URL(urlOrHost).host : urlOrHost;
    hostState(host).delayMs = ms;
  }

  /** İşi, aynı sitedeki önceki işler bitip bekleme süresi dolunca çalıştırır. */
  function schedule(host, task) {
    const state = hostState(host);
    const run = state.queue.then(async () => {
      const wait = state.lastHit + state.delayMs - now();
      if (wait > 0) await sleep(wait);
      try {
        return await task();
      } finally {
        state.lastHit = now();
      }
    });
    state.queue = run.catch(() => {});
    return run;
  }

  async function rawFetch(url, accept, cookie = null) {
    try {
      const response = await fetchImpl(url, {
        // Çerez sadece okuyucu isterse gider (kykyemek.com'da il seçimi sitenin kendi çereziyle yapılıyor).
        headers: { 'User-Agent': userAgent, Accept: accept, ...(cookie ? { Cookie: cookie } : {}) },
        redirect: 'follow',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await response.text();
      return { status: response.status, text, headers: response.headers };
    } catch (error) {
      const reason = error?.name === 'TimeoutError' ? 'zaman aşımı' : (error?.cause?.code ?? error?.message ?? String(error));
      return { status: 0, text: '', error: reason };
    }
  }

  function robotsFor(origin, host) {
    const state = hostState(host);
    if (state.robots === undefined) {
      state.robots = schedule(host, () => rawFetch(`${origin}/robots.txt`, 'text/plain')).then((res) => {
        state.stats.requests += 1;
        if (res.status >= 200 && res.status < 300) return parseRobots(res.text);
        // Dosya yoksa (404 vb.) kural da yoktur.
        if (res.status >= 400 && res.status < 500 && ![401, 403, 429].includes(res.status)) return null;
        // Okunamıyorsa (engel, sunucu hatası, ağ hatası) bu çalışmada siteye girmeyiz.
        return { unreachable: true, reason: res.error ?? `HTTP ${res.status}` };
      });
    }
    return state.robots;
  }

  function blockedResult(state, url) {
    return { ok: false, status: 0, blocked: true, reason: state.blocked, url };
  }

  /**
   * Bir adresi indirir.
   * @param {string} url
   * @param {{ accept?: string, json?: boolean, cookie?: string }} [opts] cookie: gönderilecek Cookie başlığı
   * @returns {Promise<{ ok: boolean, status: number, body?: any, url: string,
   *   blocked?: boolean, disallowed?: boolean, notFound?: boolean, reason?: string }>}
   */
  async function get(url, { accept = 'text/html', json = false, cookie = null } = {}) {
    const { origin, host, pathname, search } = new URL(url);
    const state = hostState(host);
    if (state.blocked) return blockedResult(state, url);

    const robots = await robotsFor(origin, host);
    if (robots?.unreachable) {
      state.blocked ??= `robots.txt okunamadı (${robots.reason})`;
      return blockedResult(state, url);
    }
    if (robots && !isAllowed(robots, botName, pathname + search)) {
      state.stats.disallowed += 1;
      return { ok: false, status: 0, disallowed: true, reason: 'robots.txt bu adrese izin vermiyor', url };
    }

    for (let attempt = 0; ; attempt += 1) {
      if (state.blocked) return blockedResult(state, url);
      const res = await schedule(host, () => rawFetch(url, accept, cookie));
      state.stats.requests += 1;

      if (res.status >= 200 && res.status < 300) {
        if (!json) {
          state.stats.ok += 1;
          return { ok: true, status: res.status, body: res.text, url };
        }
        try {
          const body = JSON.parse(res.text);
          state.stats.ok += 1;
          return { ok: true, status: res.status, body, url };
        } catch {
          state.stats.failed += 1;
          return { ok: false, status: res.status, reason: 'cevap JSON değil', url };
        }
      }
      if (res.status === 404 || res.status === 410) {
        state.stats.notFound += 1;
        return { ok: false, status: res.status, notFound: true, reason: `HTTP ${res.status}`, url };
      }
      if (res.status === 401 || res.status === 403) {
        state.stats.failed += 1;
        state.blocked = `site isteklerimizi kabul etmiyor (HTTP ${res.status})`;
        log(`${host}: ${state.blocked}; bu çalışmada bu siteye başka istek atılmayacak`);
        return blockedResult(state, url);
      }

      const temporary = res.status === 0 || res.status === 429 || res.status >= 500;
      if (!temporary || attempt >= retries) {
        state.stats.failed += 1;
        if (res.status === 429) {
          state.blocked = 'site "çok fazla istek" dedi (HTTP 429)';
          log(`${host}: ${state.blocked}; bu çalışmada bu siteye başka istek atılmayacak`);
          return blockedResult(state, url);
        }
        return { ok: false, status: res.status, reason: res.error ?? `HTTP ${res.status}`, url };
      }

      const retryAfter = Number(res.headers?.get?.('retry-after'));
      const waitMs =
        res.status === 429 && Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 120_000)
          : (attempt + 1) * 10_000;
      log(`${host}: ${res.error ?? `HTTP ${res.status}`}; ${Math.round(waitMs / 1000)} sn sonra tekrar denenecek`);
      await sleep(waitMs);
    }
  }

  /** Site başına istek sayıları ve engel nedenleri (rapor için). */
  function report() {
    return Object.fromEntries(
      [...hosts.entries()].map(([host, state]) => [host, { ...state.stats, blocked: state.blocked }])
    );
  }

  return { get, setDelay, report };
}

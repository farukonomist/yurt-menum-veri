// Saygılı HTTP istemcisi:
//  - YurtMenumBot/1.0 kimliğiyle istek atar (tarayıcı taklidi yapmaz).
//  - Her alan adı için önce robots.txt kurallarını kontrol eder; yasaklı yollara girmez.
//  - Aynı siteye giden istekleri sıraya koyar ve aralarında bekler.
//  - 401/403/429 gelirse o çalışmada siteyi zorlamaz ve bırakır.

export const BOT_NAME = 'YurtMenumBot';
export const USER_AGENT = `${BOT_NAME}/1.0`;

/** Basit ve güvenilir RFC 9309 robots.txt yorumlayıcı (* ve YurtMenumBot gruplarını okur). */
export function parseRobots(text) {
  const groups = [];
  let current = null;
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) {
      current = null;
      continue;
    }
    const idx = line.indexOf(':');
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === 'user-agent') {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(val.toLowerCase());
    } else if ((key === 'allow' || key === 'disallow') && current) {
      current.rules.push({ type: key, pattern: val });
    }
  }
  return groups;
}

function ruleMatches(pattern, pathWithQuery) {
  if (!pattern) return false;
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  const anchored = escaped.endsWith('$') ? `^${escaped}` : `^${escaped}`;
  return new RegExp(anchored).test(pathWithQuery);
}

export function isRobotsAllowed(groups, botName, pathWithQuery) {
  if (!groups || groups.length === 0) return true;
  const bot = botName.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a === bot || bot.startsWith(a)));
  const relevant = specific.length > 0 ? specific : groups.filter((g) => g.agents.includes('*'));
  if (relevant.length === 0) return true;

  let best = null;
  for (const g of relevant) {
    for (const r of g.rules) {
      if (!r.pattern) continue;
      if (ruleMatches(r.pattern, pathWithQuery)) {
        if (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.type === 'allow')) {
          best = r;
        }
      }
    }
  }
  return best ? best.type === 'allow' : true;
}

export function createHttp(options = {}) {
  const {
    userAgent = USER_AGENT,
    botName = BOT_NAME,
    defaultDelayMs = 1500,
    timeoutMs = 15000,
    retries = 1,
    log = () => {},
    fetchImpl = globalThis.fetch,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    now = () => Date.now(),
  } = options;

  const hosts = new Map();

  function hostState(host) {
    let state = hosts.get(host);
    if (!state) {
      state = {
        queue: Promise.resolve(),
        lastHit: -Infinity,
        delayMs: defaultDelayMs,
        blocked: null,
        robots: undefined,
        stats: { requests: 0, ok: 0, notFound: 0, failed: 0, disallowed: 0 },
      };
      hosts.set(host, state);
    }
    return state;
  }

  function setDelay(host, ms) {
    hostState(host).delayMs = ms;
  }

  function schedule(host, fn) {
    const state = hostState(host);
    const run = state.queue.then(async () => {
      const wait = state.lastHit + state.delayMs - now();
      if (wait > 0) await sleep(wait);
      try {
        return await fn();
      } finally {
        state.lastHit = now();
      }
    });
    state.queue = run.catch(() => {});
    return run;
  }

  async function rawFetch(url, { accept = 'text/html', cookie = '' } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = { 'User-Agent': userAgent, Accept: accept };
      if (cookie) headers.Cookie = cookie;
      const res = await fetchImpl(url, {
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });
      const text = await res.text();
      return { status: res.status, text };
    } catch (err) {
      const reason = err?.name === 'AbortError' || err?.name === 'TimeoutError' ? 'zaman aşımı' : (err?.cause?.code ?? err?.message ?? String(err));
      return { status: 0, text: '', error: reason };
    } finally {
      clearTimeout(timer);
    }
  }

  function getRobots(origin, host) {
    const state = hostState(host);
    if (state.robots === undefined) {
      // raw.githubusercontent.com ve api.github.com açık veri API'sidir
      if (host === 'raw.githubusercontent.com' || host === 'api.github.com') {
        state.robots = Promise.resolve(null);
      } else {
        state.robots = schedule(host, () => rawFetch(`${origin}/robots.txt`, { accept: 'text/plain' })).then((res) => {
          state.stats.requests += 1;
          if (res.status >= 200 && res.status < 300) return parseRobots(res.text);
          if (res.status >= 400 && res.status < 500 && ![401, 403, 429].includes(res.status)) return null;
          return { unreachable: true, reason: res.error ?? `HTTP ${res.status}` };
        });
      }
    }
    return state.robots;
  }

  async function get(url, { accept = 'text/html', json = false, cookie = '' } = {}) {
    const { origin, host, pathname, search } = new URL(url);
    const state = hostState(host);
    if (state.blocked) return { ok: false, status: 0, blocked: true, reason: state.blocked, url };

    const robots = await getRobots(origin, host);
    if (robots?.unreachable) {
      state.blocked ??= `robots.txt okunamadı (${robots.reason})`;
      return { ok: false, status: 0, blocked: true, reason: state.blocked, url };
    }
    if (robots && !isRobotsAllowed(robots, botName, pathname + search)) {
      state.stats.disallowed += 1;
      return { ok: false, status: 0, disallowed: true, reason: 'robots.txt izin vermiyor', url };
    }

    for (let attempt = 0; ; attempt += 1) {
      if (state.blocked) return { ok: false, status: 0, blocked: true, reason: state.blocked, url };
      const res = await schedule(host, () => rawFetch(url, { accept, cookie }));
      state.stats.requests += 1;

      if (res.status >= 200 && res.status < 300) {
        if (!json) {
          state.stats.ok += 1;
          return { ok: true, status: res.status, body: res.text, url };
        }
        try {
          const parsed = JSON.parse(res.text.replace(/^\uFEFF/, ''));
          state.stats.ok += 1;
          return { ok: true, status: res.status, body: parsed, url };
        } catch {
          state.stats.failed += 1;
          return { ok: false, status: res.status, reason: 'geçersiz JSON', url };
        }
      }
      if (res.status === 404 || res.status === 410) {
        state.stats.notFound += 1;
        return { ok: false, status: res.status, notFound: true, reason: `HTTP ${res.status}`, url };
      }
      if ([401, 403, 429].includes(res.status)) {
        state.stats.failed += 1;
        state.blocked = `HTTP ${res.status}`;
        log(`${host}: erişim kabul edilmedi (${state.blocked}); bu çalışmada zorlanmayacak.`);
        return { ok: false, status: res.status, blocked: true, reason: state.blocked, url };
      }
      if ((res.status === 0 || res.status >= 500) && attempt < retries) {
        await sleep(3000);
        continue;
      }
      state.stats.failed += 1;
      return { ok: false, status: res.status, reason: res.error ?? `HTTP ${res.status}`, url };
    }
  }

  function report() {
    return Object.fromEntries([...hosts.entries()].map(([h, s]) => [h, { ...s.stats, blocked: s.blocked }]));
  }

  return { get, setDelay, report };
}

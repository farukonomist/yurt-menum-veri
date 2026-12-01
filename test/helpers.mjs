// Testlerin ortak yardımcıları: örnek dosyaları okumak ve internete çıkmayan sahte istek parçası.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { monthsBetween } from '../lib/dates.mjs';
import { simpleTools } from '../lib/planner.mjs';

const FIXTURES = path.join(import.meta.dirname, 'fixtures');

export function fixture(name) {
  return readFileSync(path.join(FIXTURES, name), 'utf8');
}

export function fixtureJson(name) {
  return JSON.parse(fixture(name));
}

/**
 * Sahte http: adres → cevap. Listede olmayan adresler 404 döner.
 * Cevap biçimleri: { body } (başarılı), { status: 404 }, { blocked: true }, { disallowed: true }, { status: 500 }
 * `requested` hangi adreslerin istendiğini sırayla tutar.
 */
export function fakeHttp(routes = {}) {
  const requested = [];
  return {
    requested,
    setDelay() {},
    report() {
      return {};
    },
    async get(url) {
      requested.push(url);
      const route = routes[url];
      if (!route || route.status === 404) return { ok: false, status: 404, notFound: true, reason: 'HTTP 404', url };
      if (route.blocked) return { ok: false, status: 403, blocked: true, reason: 'site isteklerimizi kabul etmiyor (HTTP 403)', url };
      if (route.disallowed) return { ok: false, status: 0, disallowed: true, reason: 'robots.txt bu adrese izin vermiyor', url };
      if (route.status && route.status !== 200) return { ok: false, status: route.status, reason: `HTTP ${route.status}`, url };
      return { ok: true, status: 200, body: route.body, url };
    },
  };
}

/**
 * Okuyuculara verilen bağlam. `tools` verilirse (ör. gerçek planlayıcının araçları) onlar kullanılır,
 * yoksa planlayıcısız basit araçlar (sırayla dolaşma).
 */
export function ctxFor({ http, from, to, today = to, full = false, runSlot = 0, tools = null }) {
  const base = { http, from, to, today, full, runSlot, months: monthsBetween(from, to), log: () => {} };
  return { ...base, ...(tools ?? simpleTools(base)) };
}

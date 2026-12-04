import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createHttp } from '../lib/http.mjs';
import { isAllowed, parseRobots } from '../lib/robots.mjs';

// kykyurtmenu.com'un robots.txt'sinin kısaltılmışı: Cloudflare grubu + sitenin kendi grubu.
const KYKYURTMENU_ROBOTS = `
# BEGIN Cloudflare Managed content
User-agent: *
Content-Signal: search=yes,ai-train=no,use=reference
Allow: /

User-agent: GPTBot
Disallow: /
# END Cloudflare Managed Content

User-Agent: *
Allow: /
Disallow: /*?date=*
Disallow: /api/
Sitemap: https://kykyurtmenu.com/sitemap.xml
`;

describe('robots.txt', () => {
  const robots = parseRobots(KYKYURTMENU_ROBOTS);

  it('arşiv sayfalarına izin verir, ?date= ve /api/ adreslerini yasaklar', () => {
    assert.ok(isAllowed(robots, 'YurtMenumBot', '/ankara/arsiv/kasim-2026'));
    assert.ok(isAllowed(robots, 'YurtMenumBot', '/sehirler'));
    assert.ok(!isAllowed(robots, 'YurtMenumBot', '/ankara?date=2026-11-01'));
    assert.ok(!isAllowed(robots, 'YurtMenumBot', '/api/menu'));
  });

  it('başka botlara yazılmış kurallar bizi bağlamaz', () => {
    assert.ok(!isAllowed(robots, 'GPTBot', '/ankara'));
    assert.ok(isAllowed(robots, 'YurtMenumBot', '/ankara'));
  });

  it('bize özel grup varsa "*" yerine o kullanılır', () => {
    const own = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: YurtMenumBot\nAllow: /menu/\nDisallow: /\n');
    assert.ok(isAllowed(own, 'YurtMenumBot', '/menu/ankara'));
    assert.ok(!isAllowed(own, 'YurtMenumBot', '/admin'));
    assert.ok(!isAllowed(own, 'BaskaBot', '/menu/ankara'));
  });

  it('"$" adres sonunu, boş Disallow "her şey serbest" demektir; eşitlikte Allow kazanır', () => {
    const r = parseRobots('User-agent: *\nDisallow: /*.pdf$\nDisallow:\nAllow: /a\nDisallow: /a\n');
    assert.ok(!isAllowed(r, 'YurtMenumBot', '/menu.pdf'));
    assert.ok(isAllowed(r, 'YurtMenumBot', '/menu.pdf?x=1'));
    assert.ok(isAllowed(r, 'YurtMenumBot', '/a'));
    assert.ok(isAllowed(parseRobots(''), 'YurtMenumBot', '/her/yer'));
  });
});

/** Sahte saat ve sahte internetle http parçası. routes: adres → cevap dizisi (sırayla verilir). */
function setup(routes, options = {}) {
  let clock = 0;
  const sleeps = [];
  const calls = [];
  const http = createHttp({
    defaultDelayMs: 3000,
    now: () => clock,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock += ms;
    },
    fetchImpl: async (url, init) => {
      calls.push({ url, at: clock, userAgent: init.headers['User-Agent'], cookie: init.headers.Cookie });
      const queue = routes[url];
      const next = Array.isArray(queue) ? (queue.length > 1 ? queue.shift() : queue[0]) : queue;
      if (next === undefined) return new Response('yok', { status: 404 });
      if (next instanceof Error) throw next;
      clock += 100; // her istek 100 ms sürsün
      return new Response(next.body ?? '', { status: next.status ?? 200, headers: next.headers ?? {} });
    },
    ...options,
  });
  return { http, sleeps, calls };
}

describe('saygılı istek parçası', () => {
  it('çerezi sadece istenen istekte gönderir (robots.txt isteğinde göndermez)', async () => {
    const { http, calls } = setup({
      'https://a.test/robots.txt': { status: 404 },
      'https://a.test/': [{ body: 'istanbul' }, { body: 'ankara' }],
    });
    await http.get('https://a.test/');
    const withCookie = await http.get('https://a.test/', { cookie: 'city=Ankara; mealType=true' });
    assert.equal(withCookie.body, 'ankara');
    assert.deepEqual(calls.map((call) => call.cookie), [undefined, undefined, 'city=Ankara; mealType=true']);
  });

  it('kendini YurtMenumBot olarak tanıtır ve aynı siteye istekler arasında bekler', async () => {
    const { http, calls } = setup({
      'https://a.test/robots.txt': { status: 404 },
      'https://a.test/1': { body: 'bir' },
      'https://a.test/2': { body: 'iki' },
    });
    const [one, two] = await Promise.all([http.get('https://a.test/1'), http.get('https://a.test/2')]);
    assert.equal(one.body, 'bir');
    assert.equal(two.body, 'iki');
    assert.ok(calls.every((call) => call.userAgent === 'YurtMenumBot/1.0'));
    const times = calls.map((call) => call.at);
    assert.equal(calls.length, 3); // robots.txt + 2 sayfa
    assert.ok(times[1] - times[0] >= 3000 && times[2] - times[1] >= 3000, `beklemeler: ${times}`);
  });

  it('robots.txt yasaklıyorsa adrese hiç gitmez', async () => {
    const { http, calls } = setup({
      'https://b.test/robots.txt': { body: 'User-agent: *\nDisallow: /gizli' },
      'https://b.test/gizli/sayfa': { body: 'olmamalı' },
    });
    const res = await http.get('https://b.test/gizli/sayfa');
    assert.equal(res.ok, false);
    assert.equal(res.disallowed, true);
    assert.deepEqual(calls.map((c) => c.url), ['https://b.test/robots.txt']);
  });

  it('403 gelince o çalışmada o siteye bir daha istek atmaz', async () => {
    const { http, calls } = setup({
      'https://c.test/robots.txt': { status: 404 },
      'https://c.test/1': { status: 403 },
      'https://c.test/2': { body: 'olmamalı' },
    });
    const first = await http.get('https://c.test/1');
    const second = await http.get('https://c.test/2');
    assert.equal(first.blocked, true);
    assert.equal(second.blocked, true);
    assert.equal(calls.filter((c) => c.url === 'https://c.test/2').length, 0);
    assert.match(http.report()['c.test'].blocked, /403/);
  });

  it('429 gelince Retry-After kadar bekleyip tekrar dener', async () => {
    const { http, sleeps } = setup({
      'https://d.test/robots.txt': { status: 404 },
      'https://d.test/x': [{ status: 429, headers: { 'Retry-After': '5' } }, { body: 'tamam' }],
    });
    const res = await http.get('https://d.test/x');
    assert.equal(res.body, 'tamam');
    assert.ok(sleeps.includes(5000));
  });

  it('geçici hatalarda artan aralıklarla 2 kez tekrar dener, sonra vazgeçer', async () => {
    const { http, calls, sleeps } = setup({
      'https://e.test/robots.txt': { status: 404 },
      'https://e.test/x': [{ status: 503 }],
      'https://e.test/y': [new TypeError('fetch failed'), new TypeError('fetch failed'), { body: 'oldu' }],
    });
    const failed = await http.get('https://e.test/x');
    assert.equal(failed.ok, false);
    assert.equal(failed.status, 503);
    assert.equal(calls.filter((c) => c.url === 'https://e.test/x').length, 3);
    assert.ok(sleeps.includes(10_000) && sleeps.includes(20_000));
    const recovered = await http.get('https://e.test/y');
    assert.equal(recovered.body, 'oldu');
  });

  it('robots.txt okunamıyorsa (sunucu hatası) siteye girmez', async () => {
    const { http, calls } = setup({
      'https://f.test/robots.txt': [{ status: 500 }],
      'https://f.test/x': { body: 'olmamalı' },
    });
    const res = await http.get('https://f.test/x');
    assert.equal(res.blocked, true);
    assert.equal(calls.filter((c) => c.url === 'https://f.test/x').length, 0);
  });

  it('JSON bekleyip başka bir şey gelirse başarısız sayar; 404 "bulunamadı" olarak döner', async () => {
    const { http } = setup({
      'https://g.test/robots.txt': { status: 404 },
      'https://g.test/a.json': { body: '<html>' },
      'https://g.test/b.json': { body: '{"x":1}' },
    });
    const bad = await http.get('https://g.test/a.json', { json: true });
    assert.equal(bad.ok, false);
    assert.match(bad.reason, /JSON/);
    assert.deepEqual((await http.get('https://g.test/b.json', { json: true })).body, { x: 1 });
    const missing = await http.get('https://g.test/c.json', { json: true });
    assert.equal(missing.notFound, true);
  });
});

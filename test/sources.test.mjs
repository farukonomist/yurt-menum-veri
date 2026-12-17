// Okuyucu testleri: sitelerden alınmış gerçek örnek sayfalarla (test/fixtures) ve sahte internetle.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { collectAll } from '../lib/collect.mjs';
import { decide } from '../lib/compare.mjs';
import { kepceItems, parseKepceCities, parseKepceDays, parseKepceRange, source as kepce } from '../sources/kepce.mjs';
import { parseCities, parseDates, parseWeek, source as kykmenu } from '../sources/kykmenu.mjs';
import { parseKykYemekApi, source as kykYemekApi } from '../sources/kykYemekApi.mjs';
import {
  parseCityOptions as parseKykyemekCities,
  parseMenuPage as parseKykyemekPage,
  parseTitle as parseKykyemekTitle,
  source as kykyemek,
} from '../sources/kykyemek.mjs';
import { parseIspartaFile, source as isparta } from '../sources/isparta.mjs';
import { parseCityFile as parseKgyCity, parseIndex as parseKgyIndex, source as kykgunlukyemek } from '../sources/kykgunlukyemek.mjs';
import { kulaSource as manisaKula, onurkanFile, parseArdaMenu, parseOnurkanMonth, shortenDishName, source as manisa, upperCalories } from '../sources/manisa.mjs';
import { probeSource } from '../sources/_probe.mjs';
import { mergeRows, parseCityLinks, parseMenuPage, source as kykyemekliste } from '../sources/kykyemekliste.mjs';
import { pickForThisRun } from '../lib/source.mjs';
import { parseMealPage, source as kykyemekmenu } from '../sources/kykyemekmenu.mjs';
import { parseCityPage, parseTodayPage, source as kykyemekNet } from '../sources/kykyemekNet.mjs';
import { parseArchive, parseCityList, source as kykyurtmenu } from '../sources/kykyurtmenu.mjs';
import { SOURCES } from '../sources/index.mjs';
import { forbiddenText, parseSubmission, source as ogrenci } from '../sources/ogrenci.mjs';
import { parseTokatMonth, source as tokat } from '../sources/tokat.mjs';
import { parseDayPage as parseYurtmenuDay, source as yurtmenu } from '../sources/yurtmenu.mjs';
import { ctxFor, fakeHttp, fixture, fixtureJson } from './helpers.mjs';

const recordsOf = (result, citySlug) => result.records.filter((r) => r.citySlug === citySlug);

describe('kaynak listesi', () => {
  it('her kaynağın kimliği tekil, adı ve okuyucusu var', () => {
    const ids = SOURCES.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const s of SOURCES) {
      assert.equal(typeof s.name, 'string');
      assert.equal(typeof s.collect, 'function');
      // Öğrenci gönderimlerinin sitesi yok (uygulama adını bağlantısız gösterir); diğer her kaynağın https adresi var.
      if (s.id === 'ogrenci') assert.equal(s.homepage, null);
      else assert.match(s.homepage, /^https:\/\//);
    }
  });
});

describe('kepce.org', () => {
  it('aynı sıradaki yemekleri alternatif olarak tek satırda birleştirir, kaynağın yazımını kullanır', () => {
    const items = kepceItems([
      { order_index: 1, is_alternative: true, name: 'Bezelye Yemeği' },
      { order_index: 0, is_alternative: false, name: 'Ezogelin Çorbası', raw_name: 'Ezogelin Çorba' },
      { order_index: 1, is_alternative: false, name: 'İnegöl Köfte' },
      { order_index: 0, is_alternative: true, name: 'Brokoli Çorbası' },
      { order_index: 2, is_alternative: false, name: 'Su', raw_name: '500 ml Su' },
    ]);
    assert.deepEqual(items, ['Ezogelin Çorba / Brokoli Çorbası', 'İnegöl Köfte / Bezelye Yemeği', '500 ml Su']);
  });

  it('API alternatifleri farklı sırada verse de aynı satırı üretir (asıl yemek önce, sonra alfabe sırası)', () => {
    const a = [
      { order_index: 1, is_alternative: false, name: 'İnegöl Köfte + Piyaz' },
      { order_index: 1, is_alternative: true, name: 'Tavuk Baget + Elma Dilim Patates' },
      { order_index: 1, is_alternative: true, name: 'Bezelye Yemeği' },
    ];
    const expected = ['İnegöl Köfte + Piyaz / Bezelye Yemeği / Tavuk Baget + Elma Dilim Patates'];
    assert.deepEqual(kepceItems(a), expected);
    assert.deepEqual(kepceItems([a[2], a[0], a[1]]), expected);
    assert.deepEqual(kepceItems([a[1], a[2], a[0]]), expected);
  });

  it('gerçek örnekten İstanbul 30 Kasım akşam yemeğini okur', () => {
    const records = parseKepceRange(fixtureJson('kepce/range-istanbul-2026-11-29.json'));
    assert.equal(records.length, 4);
    const dinner = records.find((r) => r.date === '2026-11-30' && r.meal === 'dinner');
    assert.deepEqual(dinner.items, [
      'Ezogelin Çorba / Brokoli Çorba',
      'İnegöl Köfte + Piyaz / Bezelye Yemeği / Tavuk Baget + Elma Dilim Patates',
      'Pirinç Pilavı',
      'Havuç Aysberg Salata',
      '500 ml Su',
      'Çeyrek Ekmek',
    ]);
    assert.equal(dinner.calories, 1500);
    assert.equal(dinner.citySlug, 'istanbul');
  });

  it('onaylanmamış kayıtları almaz', () => {
    const records = parseKepceRange([
      { city_slug: 'ankara', serve_date: '2026-12-01', meal_type: 'breakfast', status: 'pending', items: [{ name: 'Simit' }] },
      { city_slug: 'ankara', serve_date: '2026-12-01', meal_type: 'dinner', status: 'approved', items: [{ name: 'Pilav' }] },
    ]);
    assert.deepEqual(records.map((r) => r.meal), ['dinner']);
  });

  it('gün ve il listelerini okur', () => {
    const days = parseKepceDays(fixtureJson('kepce/days-2026-11.json'));
    assert.ok(days.get('istanbul').dates.has('2026-11-30'));
    assert.equal(parseKepceDays(fixtureJson('kepce/days-2026-12.json')).size, 0);
    const cities = parseKepceCities(fixtureJson('kepce/cities.json'));
    assert.equal(cities.size, 53);
    assert.equal(cities.get('istanbul'), 'istanbul');
  });

  it('sadece istenen günlerde menüsü olan illeri sorar', async () => {
    const api = 'https://kepce.org/api/v1';
    const http = fakeHttp({
      [`${api}/menus/days?month=2026-11`]: { body: fixtureJson('kepce/days-2026-11.json') },
      [`${api}/menus/range?city=istanbul&start_date=2026-11-29&end_date=2026-11-30&dietary_type=normal`]: {
        body: fixtureJson('kepce/range-istanbul-2026-11-29.json'),
      },
    });
    const result = await kepce.collect(ctxFor({ http, from: '2026-11-29', to: '2026-11-30' }));
    assert.equal(result.status, 'ok');
    assert.equal(recordsOf(result, 'istanbul').length, 4);
    const asked = http.requested.filter((url) => url.includes('/menus/range'));
    const cities = new Set([...parseKepceDays(fixtureJson('kepce/days-2026-11.json')).keys()]);
    assert.equal(asked.length, cities.size);
  });

  it('engellenirse "blocked" der', async () => {
    const http = fakeHttp({ 'https://kepce.org/api/v1/menus/days?month=2026-12': { blocked: true } });
    const result = await kepce.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-10' }));
    assert.equal(result.status, 'blocked');
  });
});

describe('kykyurtmenu.com', () => {
  it('il listesini okur (sayfa bağlantılarını il saymaz)', () => {
    const cities = parseCityList(fixture('kykyurtmenu/sehirler.html'));
    assert.equal(cities.length, 63);
    assert.deepEqual(cities.find((c) => c.citySlug === 'sanliurfa'), { citySlug: 'sanliurfa', theirSlug: 'sanliurfa' });
    assert.ok(!cities.some((c) => ['sehirler', 'sss', 'hakkinda'].includes(c.theirSlug)));
  });

  it('aylık arşivden ayın bütün günlerini okur', () => {
    const records = parseArchive(fixture('kykyurtmenu/ankara-arsiv-kasim-2026.html'));
    assert.equal(records.length, 60);
    assert.deepEqual(records[0], {
      date: '2026-11-01',
      meal: 'breakfast',
      items: ['Peynirli Omlet', 'Domates Soslu Biber Kızartma', 'Sade Poğaça', 'Labne Peynir'],
    });
    assert.deepEqual(records[1].items, ['Tarhana', 'Körili Soslu Tavuk + Elma Dilim Patates', 'Tereyağlı Makarna', 'Yeşil Salata']);
    assert.ok(records.every((r) => r.date.startsWith('2026-11-')));
  });

  it('arşiv adresini Türkçe ay adıyla kurar ve sadece istenen günleri alır', async () => {
    const base = 'https://www.kykyurtmenu.com';
    const http = fakeHttp({
      [`${base}/sehirler`]: { body: fixture('kykyurtmenu/sehirler.html') },
      [`${base}/ankara/arsiv/kasim-2026`]: { body: fixture('kykyurtmenu/ankara-arsiv-kasim-2026.html') },
    });
    const result = await kykyurtmenu.collect(ctxFor({ http, from: '2026-11-28', to: '2026-11-30', full: true }));
    assert.equal(result.status, 'ok');
    assert.equal(result.records.length, 6);
    assert.ok(result.records.every((r) => r.citySlug === 'ankara' && r.url === `${base}/ankara`));
  });

  it('bir çalışmada en fazla 8 sayfa okur (il listesi + 7 arşiv), sonraki çalışma başka illeri okur', async () => {
    const pagesOf = async (runSlot) => {
      const http = fakeHttp({ 'https://www.kykyurtmenu.com/sehirler': { body: fixture('kykyurtmenu/sehirler.html') } });
      const result = await kykyurtmenu.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-10', runSlot }));
      assert.match(result.notes.join(' '), /yormamak/);
      return http.requested.filter((url) => url.includes('/arsiv/'));
    };
    const first = await pagesOf(0);
    const second = await pagesOf(1);
    assert.equal(first.length, 7);
    assert.equal(second.length, 7);
    assert.ok(!first.some((url) => second.includes(url)));
  });

  it('il listesi engellenirse durur', async () => {
    const http = fakeHttp({ 'https://www.kykyurtmenu.com/sehirler': { blocked: true } });
    const result = await kykyurtmenu.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-10' }));
    assert.equal(result.status, 'blocked');
    assert.equal(http.requested.length, 1);
  });
});

describe('kykmenu.com.tr', () => {
  it('il, gün ve hafta cevaplarını okur', () => {
    assert.equal(parseCities(fixtureJson('kykmenu/cities.json')).length, 43);
    assert.equal(parseDates(fixtureJson('kykmenu/dates-istanbul.json')).length, 205);
    assert.deepEqual(parseWeek(fixtureJson('kykmenu/menu-week-istanbul.json')), [
      { date: '2026-11-30', meal: 'breakfast', items: ['Haşlanmış Yumurta', 'Patates Salatası', 'Kaşar Peynir', 'Sade Poğaça'], calories: 560 },
      {
        date: '2026-11-30',
        meal: 'dinner',
        items: ['Havuç Aysberg Salata', 'Ezogelin Çorba', 'Bezelye Yemeği', 'Brokoli Çorba', 'Pirinç Pilavı', 'İnegöl Köfte', 'Tavuk Baget'],
        calories: 1130,
      },
    ]);
  });

  it('her hafta için tek istek atar (haftanın pazartesisi)', async () => {
    const base = 'https://kykmenu.com.tr';
    const http = fakeHttp({
      [`${base}/api/cities`]: { body: fixtureJson('kykmenu/cities.json') },
      [`${base}/api/cities/istanbul/dates`]: { body: fixtureJson('kykmenu/dates-istanbul.json') },
      [`${base}/api/menu-week?city=istanbul&date=2026-11-30`]: { body: fixtureJson('kykmenu/menu-week-istanbul.json') },
    });
    const result = await kykmenu.collect(ctxFor({ http, from: '2026-11-30', to: '2026-12-06' }));
    assert.equal(result.status, 'ok');
    assert.equal(recordsOf(result, 'istanbul').length, 2);
    assert.deepEqual(
      http.requested.filter((url) => url.includes('menu-week')),
      [`${base}/api/menu-week?city=istanbul&date=2026-11-30`]
    );
  });
});

describe('kykyemek.net', () => {
  it('il sayfasından ayın bütün günlerini okur', () => {
    const records = parseCityPage(fixture('kykyemekNet/ankara.html'));
    assert.equal(records.length, 62);
    assert.deepEqual(records[0], {
      date: '2026-12-01',
      meal: 'breakfast',
      items: ['Kaşarlı Omlet', 'Sosis Kızartması', 'Dere Otlu Poğaça', 'Beyaz Peynir', 'Siyah/Yeşil Zeytin'],
    });
    assert.equal(records.at(-1).date, '2026-12-31');
  });

  it('menüsü eklenmemiş il sayfasında kayıt üretmez', () => {
    assert.equal(parseCityPage(fixture('kykyemekNet/kayseri.html')).length, 0);
  });

  it('"bugünün menüsü" sayfasından il listesini ve bugünkü menüleri okur', () => {
    const { cities, records } = parseTodayPage(fixture('kykyemekNet/today-menu.html'));
    assert.equal(cities.length, 41);
    assert.deepEqual([...new Set(records.map((r) => r.citySlug))], ['ankara', 'antalya', 'istanbul', 'sakarya']);
    assert.ok(records.every((r) => r.date === '2026-12-01'));
  });

  it('bugünün sayfası ile il sayfası aynı günü verirse tek kayıt tutar', async () => {
    const base = 'https://kykyemek.net';
    const http = fakeHttp({
      [`${base}/today-menu/`]: { body: fixture('kykyemekNet/today-menu.html') },
      [`${base}/ankara/`]: { body: fixture('kykyemekNet/ankara.html') },
      [`${base}/kayseri/`]: { body: fixture('kykyemekNet/kayseri.html') },
    });
    const result = await kykyemekNet.collect(ctxFor({ http, from: '2026-11-28', to: '2026-12-11', today: '2026-12-01' }));
    assert.equal(result.status, 'ok');
    assert.equal(recordsOf(result, 'ankara').length, 22); // 1–11 Aralık × 2 öğün
    assert.equal(recordsOf(result, 'istanbul').length, 2); // sadece bugünün sayfasından
    assert.equal(recordsOf(result, 'kayseri').length, 0);
  });

  it('ayı tam olan ilin sayfasını 12 saat bekletir, ayı eksik olanı 3 saatte bir yeniden okur', async () => {
    const base = 'https://kykyemek.net';
    const http = fakeHttp({ [`${base}/today-menu/`]: { body: fixture('kykyemekNet/today-menu.html') } });
    // Hepsine 5 saat önce bakılmış. Ankara'nın 31 günü var, Antalya'nın 14 günü, İstanbul'un hiç yok.
    const tools = {
      pick: (pages, n) => pages.slice(0, n),
      markChecked() {},
      isFresh: (key, hours) => 5 < hours,
      storedDays: (citySlug) => ({ ankara: 31, antalya: 14 })[citySlug] ?? 0,
      pageBudget: (n) => n,
    };
    await kykyemekNet.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-31', today: '2026-12-05', tools }));
    assert.ok(!http.requested.includes(`${base}/ankara/`));
    assert.ok(http.requested.includes(`${base}/antalya/`));
    assert.ok(http.requested.includes(`${base}/istanbul/`));
  });
});

describe('kyk-yemek-api (GitHub)', () => {
  const records = parseKykYemekApi({
    archive: fixtureJson('kykYemekApi/kyk_menus.json'),
    today: fixtureJson('kykYemekApi/kyk_today.json'),
  });

  it('yedek/genel veriyi (standart_kyk, syrblo_yedek) almaz', () => {
    assert.ok(records.every((r) => r.origin === 'kykyemek' || r.origin === 'kykyurtmenu'));
    assert.equal(recordsOf({ records }, 'adiyaman').length, 0);
  });

  it('hangi siteden geldiğini (origin) ve kaynak adresini korur', () => {
    const bursa = records.find((r) => r.citySlug === 'bursa' && r.date === '2026-11-30');
    assert.equal(bursa.origin, 'kykyurtmenu');
    const ankara = records.find((r) => r.citySlug === 'ankara' && r.date === '2026-11-30' && r.meal === 'breakfast');
    assert.equal(ankara.origin, 'kykyemek');
    assert.match(ankara.url, /^https:\/\/kykyemek\.com\//);
    assert.ok(ankara.items.includes('Haşlanmış Yumurta'));
  });

  it('öğünü boş olan günde sadece dolu öğünü alır', () => {
    const kirklareli = records.filter((r) => r.citySlug === 'kirklareli' && r.date === '2026-11-30');
    assert.deepEqual(kirklareli.map((r) => r.meal), ['breakfast']);
  });

  it('istenen tarih aralığını uygular', async () => {
    const base = 'https://raw.githubusercontent.com/BeratOrkun/kyk-yemek-api/main/data';
    const http = fakeHttp({
      [`${base}/kyk_menus.json`]: { body: fixtureJson('kykYemekApi/kyk_menus.json') },
      [`${base}/kyk_today.json`]: { body: fixtureJson('kykYemekApi/kyk_today.json') },
    });
    const result = await kykYemekApi.collect(ctxFor({ http, from: '2026-11-30', to: '2026-12-10' }));
    assert.equal(result.status, 'ok');
    assert.ok(result.records.length > 0 && result.records.every((r) => r.date === '2026-11-30'));
  });
});

describe('Tokat (GitHub)', () => {
  it('ayın günlerini okur, ortak yiyecekleri her günün sonuna ekler', () => {
    const records = parseTokatMonth(fixtureJson('tokat/2026-11.json'), '2026-11');
    assert.equal(records.length, 6);
    assert.deepEqual(records[0].items, [
      'Peynirli omlet', 'Biber kızartması', 'Sade poğaça', 'Labne peyniri',
      'Siyah / Yeşil zeytin', 'Çeyrek ekmek', '500 ml su', 'Çay / Bitki çayı',
    ]);
    assert.ok(records.every((r) => r.citySlug === 'tokat'));
  });

  it('dosyadaki ay istenen ay değilse hiçbir şey almaz', () => {
    assert.equal(parseTokatMonth(fixtureJson('tokat/2026-11.json'), '2026-12').length, 0);
  });

  it('henüz eklenmemiş ayı (404) hata saymaz', async () => {
    const base = 'https://raw.githubusercontent.com/cantsdlnn/tokat-kyk-menu/main/data/menus';
    const http = fakeHttp({ [`${base}/2026-11.json`]: { body: fixtureJson('tokat/2026-11.json') } });
    const result = await tokat.collect(ctxFor({ http, from: '2026-11-01', to: '2026-12-31' }));
    assert.equal(result.status, 'ok');
    assert.equal(result.records.length, 6);
    assert.ok(result.records.every((r) => r.origin === null));
  });
});

describe('Manisa (iki GitHub deposu)', () => {
  const ONURKAN = 'https://raw.githubusercontent.com/Onurkan-Demir/kyk_yemek/main';
  const ARDA = 'https://raw.githubusercontent.com/ArdaaaU/KykYemek/main/menu.json';

  it('aylık dosyanın adı Türkçe ay adından', () => {
    assert.equal(onurkanFile('2026-12'), 'aralik-2026.js');
    assert.equal(onurkanFile('2027-01'), 'ocak-2027.js');
  });

  it('kalori aralığının üst sınırını alır', () => {
    assert.equal(upperCalories('1055–1235 kcal'), 1235);
    assert.equal(upperCalories('1000-1170'), 1170);
    assert.equal(upperCalories('835'), 835);
    assert.equal(upperCalories(''), null);
  });

  it('Onurkan-Demir: çorbaları ve ana yemekleri seçmeli birleştirir, su/ekmeği çevirir, çayı atlar', () => {
    const records = parseOnurkanMonth(fixture('manisa/aralik-2026.js'), '2026-12');
    assert.equal(records.length, 4);
    const dinner = records.find((r) => r.date === '2026-12-01' && r.meal === 'dinner');
    assert.deepEqual(dinner.items, [
      'Tarhana çorba / Yoğurt çorba',
      'Çıtır tavuk burger / Karnabahar kızartması',
      'Fırın makarna',
      'Kaşık salata / ayran',
      '500 ml Su',
      'Çeyrek Ekmek',
    ]);
    assert.equal(dinner.calories, 1235);
    const breakfast = records.find((r) => r.date === '2026-12-01' && r.meal === 'breakfast');
    assert.ok(!breakfast.items.some((item) => /çay/i.test(item)));
    assert.equal(breakfast.calories, 1005);
  });

  it('Onurkan-Demir: tarif parantezlerini ve uzun notları atar, kısa notları bırakır', () => {
    assert.equal(shortenDishName('Çıtır tavuk burger (hamburger ekmeği + 50 g patates kızartması + domates + marul)'), 'Çıtır tavuk burger');
    assert.equal(shortenDishName('Mücver (yoğurt ile)'), 'Mücver (yoğurt ile)');
    assert.equal(shortenDishName('Pişi + havuç + turp + yeşillik (roka / maydanoz)'), 'Pişi + havuç + turp + yeşillik (roka / maydanoz)');
    assert.equal(shortenDishName('Peynirli Omlet veya Sebzeli Omlet (HER İKİ ALTERNATİF DE ÇIKARILACAK)'), 'Peynirli Omlet veya Sebzeli Omlet');
    // Kaynakta kapanmamış parantez (28 Aralık 2026)
    assert.equal(
      shortenDishName('Ekmek arası köfte (ekmek veya lavaş + domates + 50 g patates kızartması / ekmek arası tavuk ızgara (ekmek veya lavaş + domates'),
      'Ekmek arası köfte / ekmek arası tavuk ızgara'
    );
  });

  it('Onurkan-Demir: dosyadaki başka ayın günlerini almaz, bozuk dosyada boş döner', () => {
    assert.equal(parseOnurkanMonth(fixture('manisa/aralik-2026.js'), '2026-11').length, 0);
    assert.equal(parseOnurkanMonth('const KYK_MENU_DATA = { bozuk', '2026-12').length, 0);
  });

  it('ArdaaaU: bütün alanları sırayla okur (s ve y dahil), akşamda iki ana yemeği seçmeli birleştirir', () => {
    const records = parseArdaMenu(fixture('manisa/kula-menu.json'));
    assert.equal(records.length, 4);
    const dinner = records.find((r) => r.date === '2026-12-01' && r.meal === 'dinner');
    assert.deepEqual(dinner.items, [
      'Tarhana Çorba / Yoğurt Çorba',
      'Çıtır Tavuk Burger (Patates Kızartması İle) / Karnabahar Kızartması',
      'Fırın Makarna',
      'Kaşık Salata / Ayran',
      '500 ml Su',
    ]);
    assert.equal(dinner.calories, 1235);
    const breakfast = records.find((r) => r.date === '2026-12-05' && r.meal === 'breakfast');
    assert.deepEqual(breakfast.items, ['Peynirli Omlet', 'Menemen Sosu', 'Pişi + Havuç-Turp-Yeşillik', 'Labne Peynir', 'Zeytin', 'Çeyrek Ekmek']);
  });

  it('ArdaaaU: gün adı tarihle uyuşmayan satırı (eski yılın dosyası) almaz', () => {
    const lastYear = JSON.stringify({ ...JSON.parse(fixture('manisa/kula-menu.json')), year: 2025 });
    assert.equal(parseArdaMenu(lastYear).length, 0);
  });

  it('ArdaaaU: bozuk dosyada ya da eski sayfa biçiminde (5 Aralık 2026 öncesi) okumaz, açık not yazar', async () => {
    assert.equal(parseArdaMenu('{ bozuk'), null);
    assert.equal(parseArdaMenu(JSON.stringify({ year: 2026, breakfast: {} })), null, 'ay yok');
    const http = fakeHttp({ [ARDA]: { body: '<html><script>const dinnerData = {};</script></html>' } });
    const result = await manisaKula.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-31' }));
    assert.equal(result.status, 'error');
    assert.match(result.notes[0], /menu\.json/);
  });

  it('iki depo aynı menüyü veriyor: karar motoru ikisini aynı menü sayar', () => {
    const a = parseOnurkanMonth(fixture('manisa/aralik-2026.js'), '2026-12');
    const b = parseArdaMenu(fixture('manisa/kula-menu.json'));
    for (const record of a) {
      const other = b.find((r) => r.date === record.date && r.meal === record.meal);
      const decision = decide([
        { source: 'manisa', items: record.items },
        { source: 'manisaKula', items: other.items },
      ]);
      assert.deepEqual(decision.voters.sort(), ['manisa', 'manisaKula'], `${record.date} ${record.meal}`);
      assert.equal(decision.chosen.source, 'manisaKula'); // yazımı düzgün olan gösterilir
    }
  });

  it('okuyucular: henüz eklenmemiş ayı (404) hata saymaz, sadece istenen günleri yazar', async () => {
    const http = fakeHttp({ [`${ONURKAN}/aralik-2026.js`]: { body: fixture('manisa/aralik-2026.js') }, [ARDA]: { body: fixture('manisa/kula-menu.json') } });
    const ctx = ctxFor({ http, from: '2026-12-02', to: '2027-01-10' });
    const first = await manisa.collect(ctx);
    assert.equal(first.status, 'ok');
    assert.deepEqual([...new Set(first.records.map((r) => r.date))], ['2026-12-05']);
    assert.ok(http.requested.includes(`${ONURKAN}/ocak-2027.js`));
    const second = await manisaKula.collect(ctx);
    assert.equal(second.status, 'ok');
    assert.equal(second.records.length, 2);
  });

  it('ArdaaaU dosyası eski ayda kalmışsa durum "stale"', async () => {
    const http = fakeHttp({ [ARDA]: { body: fixture('manisa/kula-menu.json') } });
    const result = await manisaKula.collect(ctxFor({ http, from: '2027-01-01', to: '2027-01-31' }));
    assert.equal(result.status, 'stale');
  });
});

describe('Isparta (Syrblo, GitHub)', () => {
  const URL = 'https://raw.githubusercontent.com/Syrblo/telegram-kyk-menu-botu/main/kyk_yemek.json';

  it('yılı tarih aralığından bulur, gün adı satırını atar', () => {
    const { records, wrongWeekday } = parseIspartaFile(fixtureJson('isparta/kyk_yemek.json'), '2026-12-01', '2026-12-31');
    assert.equal(records.length, 5);
    assert.equal(wrongWeekday, 0);
    assert.deepEqual(records.find((r) => r.date === '2026-12-03').items, [
      'Şehriye Çorba / Toyga Çorba',
      'Karnıyarık / Tavuk Haşlama (Kemikli) / Havuçlu Bezelye Yemeği',
      'Domatesli Bulgur Pilavı',
      'Akdeniz Salata',
      'Çeyrek Ekmek',
      '500 ml Su',
    ]);
    assert.ok(records.every((r) => r.citySlug === 'isparta' && r.meal === 'dinner'));
  });

  it('gün adı tarihle uyuşmuyorsa (geçen yılın dosyası) ya da hiç yazılmamışsa almaz', () => {
    const lastYear = parseIspartaFile(fixtureJson('isparta/kyk_yemek.json'), '2025-12-01', '2025-12-31');
    assert.equal(lastYear.records.length, 0);
    assert.equal(lastYear.wrongWeekday, 5);
    const noWeekday = parseIspartaFile({ '12-03': 'Mercimek Çorba\nPilav' }, '2026-12-01', '2026-12-31');
    assert.equal(noWeekday.records.length, 0);
  });

  it('dosyanın hiçbir günü doğrulanamazsa durum "stale"', async () => {
    const http = fakeHttp({ [URL]: { body: fixtureJson('isparta/kyk_yemek.json') } });
    const result = await isparta.collect(ctxFor({ http, from: '2025-12-01', to: '2025-12-31' }));
    assert.equal(result.status, 'stale');
    assert.equal(result.records.length, 0);
    const now = await isparta.collect(ctxFor({ http, from: '2026-12-03', to: '2026-12-31' }));
    assert.equal(now.status, 'ok');
    assert.equal(now.records.length, 3);
  });
});

describe('kykgunlukyemek (kykyemekliste kopyası, GitHub)', () => {
  const BASE = 'https://raw.githubusercontent.com/ramazanberatyildiz-create/kykgunlukyemek/main/data';

  it('il listesini ve il dosyasını okur', () => {
    assert.deepEqual(parseKgyIndex(fixtureJson('kykgunlukyemek/index.json')).map((c) => c.citySlug), ['ankara', 'isparta', 'istanbul']);
    const records = parseKgyCity(fixtureJson('kykgunlukyemek/isparta.json'), 'isparta');
    assert.equal(records.length, 4);
    assert.equal(records[0].calories, 558);
    // Dosyadaki il istenen il değilse hiçbir şey alınmaz.
    assert.equal(parseKgyCity(fixtureJson('kykgunlukyemek/isparta.json'), 'ankara').length, 0);
  });

  it('kayıtlar kykyemekliste adına sayılır (ayrı oy değil), bağlantı kykyemekliste sayfası', async () => {
    const http = fakeHttp({
      [`${BASE}/index.json`]: { body: fixtureJson('kykgunlukyemek/index.json') },
      [`${BASE}/isparta.json`]: { body: fixtureJson('kykgunlukyemek/isparta.json') },
    });
    const result = await kykgunlukyemek.collect(ctxFor({ http, from: '2026-11-25', to: '2026-12-10' }));
    assert.equal(result.status, 'ok');
    assert.equal(result.records.length, 4);
    assert.ok(result.records.every((r) => r.origin === 'kykyemekliste'));
    assert.equal(result.records.find((r) => r.meal === 'dinner').url, 'https://kykyemekliste.com/isparta/aksam');
  });

  it('il dosyaları eski kalmışsa ilk birkaç dosyadan sonra bırakır', async () => {
    const isp = fixtureJson('kykgunlukyemek/isparta.json');
    const routes = { [`${BASE}/index.json`]: { body: fixtureJson('kykgunlukyemek/index.json') } };
    for (const slug of ['ankara', 'isparta', 'istanbul']) routes[`${BASE}/${slug}.json`] = { body: { ...isp, slug } };
    const http = fakeHttp(routes);
    const result = await kykgunlukyemek.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-31' }));
    assert.equal(result.status, 'stale');
    assert.equal(result.records.length, 0);
  });
});

describe('Öğrenci gönderimi (gonderimler/)', () => {
  const DIR = path.join(import.meta.dirname, 'fixtures', 'ogrenci');
  const sample = () => fixtureJson('ogrenci/2026-11/ankara.json');
  const ctx = (from, to, submissionsDir = DIR) => ({ ...ctxFor({ http: fakeHttp(), from, to }), submissionsDir });

  it('günleri okur, her gün aynı olanları her öğüne ekler, kaloriyi alır', () => {
    const parsed = parseSubmission(sample(), '2026-11/ankara.json');
    assert.deepEqual(parsed.errors, []);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.dorm, 'Örnek Öğrenci Yurdu');
    assert.equal(parsed.records.length, 5);
    const first = parsed.records[0];
    assert.deepEqual([first.date, first.meal, first.calories], ['2026-11-28', 'breakfast', 650]);
    assert.deepEqual(first.items, ['Haşlanmış Yumurta', 'Beyaz Peynir', 'Siyah / Yeşil Zeytin', 'Domates Salatalık', 'Çay']);
    const last = parsed.records.at(-1);
    assert.deepEqual([last.date, last.meal, last.calories, last.items.at(-1)], ['2026-11-30', 'dinner', 1200, 'Çeyrek Ekmek']);
    assert.ok(!parsed.records.some((r) => r.date === '2026-11-30' && r.meal === 'breakfast'), 'kahvaltısı yazılmayan gün');
  });

  it('sorunları tek tek Türkçe söyler; sorunlu dosyanın hiçbir kaydı kullanılmaz', () => {
    const bad = sample();
    bad.days.push({ day: 31, dinner: ['Pilav'] }); // Kasım 30 gün
    bad.days.push({ day: 29, dinner: ['Pilav'] }); // iki kez
    bad.days.push({ day: 1, dinnner: ['Pilav'] }); // yazım hatası: tanınmayan alan, gün boş kalır
    bad.days.push({ day: 2, dinner: ['Bilgi için 0532 123 45 67'] });
    bad.days.push({ day: 3, breakfast: ['Menü: www.ornek.com'] });
    const parsed = parseSubmission(bad, '2026-11/ankara.json');
    assert.equal(parsed.ok, false);
    assert.deepEqual(parsed.records, []);
    for (const text of ['1 ile 30 arasında', 'iki kez', 'tanınmayan alan "dinnner"', 'boş', 'telefon numarası', 'bağlantı']) {
      assert.ok(parsed.errors.some((e) => e.includes(text)), `"${text}" bekleniyordu: ${parsed.errors.join(' | ')}`);
    }
  });

  it('dosya adı ile il, klasör ile ay tutmalı', () => {
    assert.match(parseSubmission(sample(), '2026-11/van.json').errors.join(), /dosya adı ile il uyuşmuyor/);
    assert.match(parseSubmission(sample(), '2026-12/ankara.json').errors.join(), /klasör ile ay uyuşmuyor/);
    assert.match(parseSubmission({ ...sample(), city: 'atlantis' }, '2026-11/atlantis.json').errors.join(), /tanınmayan il/);
    assert.match(parseSubmission({ ...sample(), month: '2026-13' }, '2026-13/ankara.json').errors.join(), /YYYY-AA/);
    assert.match(parseSubmission([], '2026-11/ankara.json').errors.join(), /JSON nesnesi/);
  });

  it('gramaj, kalori ve tarih gibi kısa sayıları telefon saymaz', () => {
    for (const text of ['500 ml Su', '250 gr Yoğurt', '1/4 Ekmek', '01.12.2026 Özel Menü', 'Fırın Makarna (2 adet)']) {
      assert.equal(forbiddenText(text), null, text);
    }
    assert.equal(forbiddenText('Bize yaz: ornek@eposta.com'), 'bağlantı ya da e-posta');
    assert.equal(forbiddenText('+90 532 123 45 67'), 'telefon numarası');
    assert.equal(forbiddenText('kykyemek.net'), 'bağlantı');
  });

  it('klasördeki dosyaları okur; aralık dışını almaz; adresi ve aktarıldığı başka site yoktur', async () => {
    const result = await ogrenci.collect(ctx('2026-11-29', '2026-12-12'));
    assert.equal(result.status, 'ok');
    assert.equal(result.complete, true);
    assert.deepEqual(result.records.map((r) => `${r.date} ${r.meal}`), ['2026-11-29 breakfast', '2026-11-29 dinner', '2026-11-30 dinner']);
    assert.ok(result.records.every((r) => r.source === 'ogrenci' && r.url === null && r.origin === null));
  });

  it('bozuk dosya diğerlerini durdurmaz ama sonuç "tam" sayılmaz (arşivdeki eski menü korunur)', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ogrenci-'));
    try {
      await mkdir(path.join(dir, '2026-11'));
      // Windows'taki bazı düzenleyiciler dosya başına görünmez bir işaret (BOM) koyar; yine de okunmalı.
      await writeFile(path.join(dir, '2026-11', 'ankara.json'), `﻿${JSON.stringify(sample())}`);
      await writeFile(path.join(dir, '2026-11', 'van.json'), '{ "city": "van", ');
      const result = await ogrenci.collect(ctx('2026-11-01', '2026-11-30', dir));
      assert.equal(result.status, 'ok');
      assert.equal(result.records.length, 5);
      assert.equal(result.complete, false);
      assert.ok(result.notes.some((n) => n.startsWith('2026-11/van.json kullanılmadı')), result.notes.join(' | '));
    } finally {
      await rm(dir, { recursive: true });
    }
  });

  it('o ay için gönderim yoksa sorun saymaz', async () => {
    const result = await ogrenci.collect(ctx('2027-01-01', '2027-01-10'));
    assert.deepEqual([result.status, result.complete, result.records.length], ['empty', true, 0]);
  });
});

describe('kykyemekmenu.com', () => {
  it('öğün sayfasını okur, kalori satırını yemek saymaz', () => {
    assert.deepEqual(parseMealPage(fixture('kykyemekmenu/kayseri-aksam.html')), {
      date: '2026-09-14',
      items: [
        'Ezogelin Çorba/Yoğurtlu Yarma Çorba',
        'Terbiyeli Misket Köfte/Fırında Tavuk Kanat/Kaşarlı Sebzeli Mantar Tava',
        'Soslu Makarna',
        'Cevizli Baklava',
        '200 ml Bardak Su',
      ],
      calories: 1500,
    });
  });

  it('menüler eskiyse tek sayfaya bakıp durur', async () => {
    const http = fakeHttp({ 'https://kykyemekmenu.com/menu/kayseri/aksam/': { body: fixture('kykyemekmenu/kayseri-aksam.html') } });
    const result = await kykyemekmenu.collect(ctxFor({ http, from: '2026-11-28', to: '2026-12-11', today: '2026-12-01' }));
    assert.equal(result.status, 'stale');
    assert.equal(http.requested.length, 1);
    assert.match(result.notes[0], /2026-09-14/);
  });
});

describe('kykyemekliste.com', () => {
  it('sayfaya gömülü veriyi (iki parçaya bölünmüş) okur, aynı günün satırlarını birleştirir', () => {
    const breakfast = parseMenuPage(fixture('kykyemekliste/istanbul-kahvalti.html'));
    assert.deepEqual(
      breakfast.map((r) => [r.date, r.meal, r.items]),
      [
        ['2026-11-01', 'breakfast', ['Peynirli Omlet', 'Domates Soslu Biber Kızartma', 'Sade Poğaça', 'Labne Peynir']],
        ['2026-11-02', 'breakfast', ['Haşlanmış Yumurta', 'Patates Kızartması', 'Zeytinli / Peynirli Açma', 'Beyaz Peynir']],
        ['2026-11-03', 'breakfast', ['Kaşarlı Omlet', 'Patates Kroket / Patates Salatası', 'Dere Otlu Poğaça', 'Kaşar Peynir']],
      ]
    );
    const dinner = parseMenuPage(fixture('kykyemekliste/istanbul-aksam.html'));
    assert.deepEqual(dinner[0].items, ['Mercimek Çorba/Havuç Çorba', 'Tekirdağ Köfte / Soya Soslu Tavuk / Bamya Yemeği', 'Pirinç Pilavı', 'Haydari']);
    assert.ok(dinner.every((r) => r.meal === 'dinner'));
  });

  it('satır birleştirme: içinde geçen kısa yazım atılır, farklı yemekler "A / B" olur', () => {
    assert.deepEqual(
      mergeRows([
        { first: 'Menemen', second: 'Domates' },
        { first: 'Menemen', second: 'Domates Soslu Biber' },
        { first: 'MENEMEN ', second: 'Salçalı Sosis' },
      ]),
      ['Menemen', 'Domates Soslu Biber / Salçalı Sosis']
    );
  });

  it('il bağlantılarını okur ve her il için iki sayfa ister', async () => {
    const base = 'https://kykyemekliste.com';
    assert.equal(parseCityLinks(fixture('kykyemekliste/istanbul-kahvalti.html')).length, 61);
    const http = fakeHttp({
      [`${base}/istanbul/kahvalti`]: { body: fixture('kykyemekliste/istanbul-kahvalti.html') },
      [`${base}/istanbul/aksam`]: { body: fixture('kykyemekliste/istanbul-aksam.html') },
    });
    const result = await kykyemekliste.collect(ctxFor({ http, from: '2026-11-01', to: '2026-11-30', full: true }));
    assert.equal(result.status, 'ok');
    assert.equal(recordsOf(result, 'istanbul').length, 6);
    assert.equal(http.requested.length, 1 + 61 * 2 - 1); // ilk sayfa + 61 il × 2 öğün (ilk sayfa tekrar istenmez)
  });

  it('sınırlı çalışmada en fazla 8 sayfa okur (ilk sayfa dahil) ve not düşer', async () => {
    const http = fakeHttp({ 'https://kykyemekliste.com/istanbul/kahvalti': { body: fixture('kykyemekliste/istanbul-kahvalti.html') } });
    const result = await kykyemekliste.collect(ctxFor({ http, from: '2026-11-01', to: '2026-11-30', runSlot: 7 }));
    assert.equal(http.requested.length, 8);
    assert.match(result.notes.join(' '), /yormamak/);
  });
});

describe('sayfaları çalışmalara dağıtma', () => {
  const items = Array.from({ length: 10 }, (_, i) => i);

  it('her çalışma farklı bir dilim alır, birkaç çalışmada hepsi dolaşılır', () => {
    assert.deepEqual(pickForThisRun(items, { runSlot: 0 }, 4), [0, 1, 2, 3]);
    assert.deepEqual(pickForThisRun(items, { runSlot: 1 }, 4), [4, 5, 6, 7]);
    assert.deepEqual(pickForThisRun(items, { runSlot: 2 }, 4), [8, 9, 0, 1]);
    const seen = new Set([0, 1, 2].flatMap((runSlot) => pickForThisRun(items, { runSlot }, 4)));
    assert.equal(seen.size, 10);
  });

  it('tam taramada ya da liste kısaysa hepsini alır', () => {
    assert.equal(pickForThisRun(items, { runSlot: 3, full: true }, 4).length, 10);
    assert.equal(pickForThisRun(items, { runSlot: 3 }, 20).length, 10);
  });
});

describe('kykyemek.com (ana sayfa + şehir çerezi)', () => {
  /** Sahte site: çerezsiz → İstanbul kahvaltısı; Ankara akşamı → Ankara sayfası; tanımadığı her şey → İstanbul akşamı. */
  function fakeSite() {
    const cookies = [];
    const http = {
      setDelay() {},
      report: () => ({}),
      async get(url, { cookie } = {}) {
        cookies.push(cookie ?? null);
        const name = !cookie ? 'ana-sayfa' : cookie === 'city=Ankara; mealType=true' ? 'ankara-aksam' : 'yanlis-il';
        return { ok: true, status: 200, body: fixture(`kykyemek/${name}.html`), url };
      },
    };
    return { http, cookies };
  }

  it('il listesini, başlığı ve günleri okur; kaloride aralığın üst sınırını alır', () => {
    const cities = parseKykyemekCities(fixture('kykyemek/ana-sayfa.html'));
    assert.equal(cities.length, 19);
    assert.deepEqual(cities.find((c) => c.citySlug === 'canakkale'), { citySlug: 'canakkale', theirName: 'Çanakkale' });
    assert.ok(cities.some((c) => c.citySlug === 'istanbul' && c.theirName === 'İstanbul'));
    assert.deepEqual(parseKykyemekTitle(fixture('kykyemek/ana-sayfa.html')), { citySlug: 'istanbul', meal: 'breakfast' });
    assert.deepEqual(parseKykyemekTitle(fixture('kykyemek/ankara-aksam.html')), { citySlug: 'ankara', meal: 'dinner' });
    const days = parseKykyemekPage(fixture('kykyemek/ankara-aksam.html'));
    assert.deepEqual(days.map((d) => d.date), ['2026-12-01', '2026-12-02', '2026-12-31']);
    assert.deepEqual(days[0], {
      date: '2026-12-01',
      items: [
        'Mercimek Çorbası / Kremalı Mantar Çorba',
        'Kemikli Tavuk Pirzola +Elma Dilim Patates / Et Fajita +Elma Dilim Patates / Pırasa Yemeği',
        'Salçalı Makarna',
        'Mevsim Salata',
        '500 ml Su',
        'Çeyrek Ekmek',
      ],
      calories: 1500,
    });
  });

  it('sadece listedeki illeri ister; çerezde il adı UTF-8 kodlanır; başlığı tutmayan sayfayı almaz', async () => {
    const { http, cookies } = fakeSite();
    const result = await kykyemek.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-31' }));
    assert.equal(result.status, 'ok');
    const records = (citySlug, meal) => result.records.filter((r) => r.citySlug === citySlug && r.meal === meal);
    assert.equal(records('ankara', 'dinner').length, 3);
    // Çerezsiz ana sayfa İstanbul kahvaltısı; "Al Götür Menü" satırı kayda girmez.
    assert.equal(records('istanbul', 'breakfast').length, 2);
    assert.ok(records('istanbul', 'breakfast').every((r) => !r.items.includes('Al Götür Menü')));
    // Ankara kahvaltısı, Antalya vb. istendiğinde site İstanbul akşamını verdi: hiçbiri alınmadı.
    assert.ok(result.records.every((r) => ['ankara', 'istanbul'].includes(r.citySlug)));
    assert.equal(records('ankara', 'breakfast').length, 0);
    assert.ok(result.notes.some((n) => n.includes('başka bir sayfa geldi')));
    assert.ok(cookies.includes('city=%C3%87anakkale; mealType=false'));
    assert.ok(cookies.length <= 16, 'çalışma başına en çok 16 sayfa (ana sayfa dahil)');
  });

  it('12 saat içinde okunmuş sayfaları yeniden istemez', async () => {
    const { http, cookies } = fakeSite();
    const tools = { pick: (pages, n) => pages.slice(0, n), markChecked() {}, isFresh: () => true, storedDays: () => 0, pageBudget: (n) => n };
    const result = await kykyemek.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-31', tools }));
    assert.deepEqual(cookies, [null], 'sadece ana sayfa istenir');
    assert.ok(result.notes.some((n) => n.startsWith('37 sayfa yakın zamanda okunduğu için')));
  });
});

describe('kapalı ve kullanılmayan siteler', () => {
  it('yoklama okuyucusu: kapalı site "blocked", açılırsa "needs-reader" der', async () => {
    const url = 'https://ornek.test/menu';
    const probe = probeSource({ id: 'ornek', name: 'ornek.test', homepage: 'https://ornek.test', probeUrl: url });
    const closed = await probe.collect(ctxFor({ http: fakeHttp({ [url]: { blocked: true } }), from: '2026-12-01', to: '2026-12-02' }));
    assert.equal(closed.status, 'blocked');
    const open = await probe.collect(ctxFor({ http: fakeHttp({ [url]: { body: '{}' } }), from: '2026-12-01', to: '2026-12-02' }));
    assert.equal(open.status, 'needs-reader');
  });

});

describe('yurtmenu.net (kykyemek.com kopyası, yedek)', () => {
  it('günün sayfasını okur; verisi olmayan günde öğün almaz', () => {
    const day = parseYurtmenuDay(fixture('yurtmenu/ankara-2026-12-04.html'));
    assert.equal(day.date, '2026-12-04');
    assert.deepEqual(day.meals.map((m) => [m.meal, m.items.length, m.calories]), [['breakfast', 7, 864], ['dinner', 6, 1500]]);
    assert.deepEqual(day.meals[1].items.slice(0, 2), ['Tarhana Çorbası / Mısır Çorbası', 'Tavuk Şinitzel + Patates Püresi / Ispanak Kavurma']);
    assert.deepEqual(parseYurtmenuDay(fixture('yurtmenu/van-2026-12-04.html')), { date: '2026-12-04', meals: [] });
  });

  it('verisi olan ilde bugünü ve yarını ister; kayıtlar asıl site (kykyemek) adına; tarihi tutmayan sayfa alınmaz', async () => {
    const requested = [];
    const http = {
      setDelay() {},
      report: () => ({}),
      async get(url) {
        requested.push(url);
        const name = url.startsWith('https://yurtmenu.net/ankara?') ? 'ankara-2026-12-04' : 'van-2026-12-04';
        return { ok: true, status: 200, body: fixture(`yurtmenu/${name}.html`), url };
      },
    };
    // Ankara'nın bu ay verisi var (bugün + yarın); Van'ın yok (sadece bugün, haftada bir).
    const tools = {
      pick: (pages, n) => pages.filter((p) => ['ankara', 'van'].includes(p.citySlug)).slice(0, n),
      markChecked() {},
      isFresh: () => false,
      storedDays: (citySlug) => (citySlug === 'ankara' ? 3 : 0),
      pageBudget: (n) => n,
    };
    const result = await yurtmenu.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-31', today: '2026-12-04', tools }));
    assert.deepEqual(requested, [
      'https://yurtmenu.net/ankara?date=2026-12-04',
      'https://yurtmenu.net/ankara?date=2026-12-05',
      'https://yurtmenu.net/van?date=2026-12-04',
    ]);
    assert.deepEqual(result.records.map((r) => `${r.citySlug} ${r.date} ${r.meal} ${r.origin}`), [
      'ankara 2026-12-04 breakfast kykyemek',
      'ankara 2026-12-04 dinner kykyemek',
    ]);
    // Yarının sayfası bugünün tarihiyle geldi: alınmadı.
    assert.ok(result.notes.some((n) => n.includes('ankara?date=2026-12-05') && n.includes('uyuşmuyor')));
  });

  it('verisi olmayan il haftada bir yoklanır (anahtar tarihsiz); geçen ay verisi olan il bilinir; bütçe önce bilinen illere', async () => {
    const http = fakeHttp({});
    const offered = [];
    const marked = [];
    const hoursAgo = { 'yurtmenu|van|yokla': 3 * 24, 'yurtmenu|kars|yokla': 8 * 24 };
    const tools = {
      pick: (pages, n) => {
        offered.push(...pages);
        return pages.slice(0, n);
      },
      markChecked: (key) => marked.push(key),
      isFresh: (key, hours) => key in hoursAgo && hoursAgo[key] < hours,
      // Ayın ilk günü: Ankara'nın bu ay verisi henüz yok ama geçen ay var; İzmir'in bu ay var.
      storedDays: (citySlug, month) => ({ 'ankara|2026-11': 30, 'izmir|2026-12': 1 })[`${citySlug}|${month}`] ?? 0,
      pageBudget: (n) => n,
    };
    await yurtmenu.collect(ctxFor({ http, from: '2026-11-28', to: '2026-12-31', today: '2026-12-01', tools }));
    assert.equal(http.requested.length, 12);
    assert.deepEqual(http.requested.slice(0, 4), [
      'https://yurtmenu.net/ankara?date=2026-12-01',
      'https://yurtmenu.net/ankara?date=2026-12-02',
      'https://yurtmenu.net/izmir?date=2026-12-01',
      'https://yurtmenu.net/izmir?date=2026-12-02',
    ]);
    // Sonra yoklama: sadece bugünün sayfası. Van 3 gün önce yoklandı (sıraya girmez), Kars 8 gün önce (girer).
    assert.ok(http.requested.slice(4).every((url) => url.endsWith('?date=2026-12-01')));
    const probed = offered.filter((page) => page.key.endsWith('|yokla')).map((page) => page.citySlug);
    assert.equal(probed.length, 81 - 2 - 1);
    assert.ok(probed.includes('kars') && !probed.includes('van'));
    // Yoklamanın anahtarında tarih yok: ertesi gün de aynı anahtar, bir hafta "taze".
    assert.ok(marked.includes('yurtmenu|adana|yokla'));
    assert.ok(marked.includes('yurtmenu|ankara|2026-12-01'));
  });

  it('çalışma başına en çok 12 sayfa; /api/ adresine hiç gitmez', async () => {
    const http = fakeHttp({});
    await yurtmenu.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-31', today: '2026-12-04' }));
    assert.equal(http.requested.length, 12);
    assert.ok(http.requested.every((url) => /^https:\/\/yurtmenu\.net\/[a-z]+\?date=2026-12-04$/.test(url)));
  });
});

describe('hepsini birlikte çalıştırma', () => {
  it('bir okuyucu çökerse diğerleri etkilenmez', async () => {
    const broken = { id: 'bozuk', name: 'Bozuk', homepage: 'https://bozuk.test', collect: async () => { throw new Error('sayfa değişti'); } };
    const closed = {
      id: 'kapali',
      name: 'Kapalı',
      homepage: 'https://kapali.test',
      collect: async () => ({ status: 'disabled', records: [], rejected: 0, problems: [], notes: ['bilerek kullanılmıyor'] }),
    };
    const run = await collectAll({ sources: [broken, closed], http: fakeHttp({}), from: '2026-12-01', to: '2026-12-02', today: '2026-12-01' });
    assert.equal(run.sources.bozuk.status, 'error');
    assert.match(run.sources.bozuk.notes[0], /sayfa değişti/);
    assert.equal(run.sources.kapali.status, 'disabled');
  });
});

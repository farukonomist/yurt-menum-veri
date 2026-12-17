// Karşılaştırma motoru, arşiv, planlayıcı ve çıktı testleri.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { cleanItems } from '../lib/cleanItems.mjs';
import { computeTrust, decide, trustScores } from '../lib/compare.mjs';
import { daysBetween } from '../lib/dates.mjs';
import { stringifyStable } from '../lib/json.mjs';
import { eachSlot, loadMonths, mergeRecords, observationsAt, retractMissing, saveMonths } from '../lib/merge.mjs';
import {
  dishTokens,
  displayItem,
  isNonDishLine,
  looksLikeNoMenu,
  looksLikePageText,
  mealProblem,
  onlyExtras,
  SAME_MENU,
  similarity,
} from '../lib/normalize.mjs';
import { buildMenus, coverageRows, decideAll, publishWindow, renderCoverageMarkdown, shouldPublish, validateMenus } from '../lib/output.mjs';
import { createPlanner, summarizeStore } from '../lib/planner.mjs';
import { makeRecord } from '../lib/record.mjs';
import { source as kykyemekliste } from '../sources/kykyemekliste.mjs';
import { source as kykyurtmenu } from '../sources/kykyurtmenu.mjs';
import { SOURCES } from '../sources/index.mjs';
import { ctxFor, fakeHttp, fixture } from './helpers.mjs';

// Gerçek veriden: İstanbul, 30 Kasım 2026 akşam yemeği (üç kaynağın yazımı)
const KEPCE = ['Ezogelin Çorba / Brokoli Çorba', 'İnegöl Köfte + Piyaz / Bezelye Yemeği / Tavuk Baget + Elma Dilim Patates', 'Pirinç Pilavı', 'Havuç Aysberg Salata', '500 ml Su', 'Çeyrek Ekmek'];
const KYKMENU = ['Havuç Aysberg Salata', 'Ezogelin Çorba', 'Bezelye Yemeği', 'Brokoli Çorba', 'Pirinç Pilavı', 'İnegöl Köfte', 'Tavuk Baget'];
const KYKYURTMENU = ['Ezogelin', 'İnegöl Köfte + Piyaz', 'Pirinç Pilavı', 'Havuç Aysberg Salata'];
// Aynı ilin bir sonraki günü (farklı menü)
const OTHER_DAY = ['Mercimek Çorbası / Kremalı Mantar Çorba', 'Kemikli Tavuk Pirzola + Elma Dilim Patates', 'Salçalı Makarna', 'Mevsim Salata'];
// kykmenu'nun Sakarya için akşama yazdığı kahvaltı (gerçek hata örneği)
const WRONG_MEAL = ['Çeçil-dil-tel-örgü Peynir', 'Haşlanmış Yumurta', 'Haşlanmış Patates', 'Karışık Pizza'];
// Arşivden (kykmenu.com.tr, Kars akşam yemeği): yemek yerine sayfanın başlığı ve düğmeleri
const KARS_PAGE_TEXT = ['←Kars KYK Yemek Listesi', '- Kahvaltı Menüsü', 'KahvaltıAkşam']; // 29 Kasım
const KARS_NAV_TEXT = [
  'AdanaAnkaraAntalyaBursaGaziantepMersinİstanbulİzmirKayseriKonyaSamsunTrabzon',
  'Ekim 2026Eylül 2026Ağustos 2026Temmuz 2026Haziran 2026',
  'Ana SayfaŞehirlerSSSHakkında',
]; // 26 Kasım
// Arşivden (kyk-yemek-api, İstanbul 1 Kasım kahvaltı): kykyemek.com'daki "Al Götür Menü" bağlantısının yazısı karışmış
const ISTANBUL_TAKEAWAY = ['Peynirli Omlet', 'Domates+Salatalık', 'Sade Poğaça', 'Labne Peynir', 'Siyah, Yeşil Zeytin', '500 ml Su', 'Çeyrek Ekmek', 'Al Götür Menü'];

describe('sadeleştirme ve benzerlik', () => {
  it('aynı yemeğin farklı yazımlarını aynı sayar', () => {
    assert.deepEqual(dishTokens('Mercimek Çorbası'), dishTokens('MERCİMEK ÇORBA'));
    assert.deepEqual(dishTokens('Mercimek Çorbası'), dishTokens('Mercimek'));
    assert.deepEqual(dishTokens('500 ml Su'), new Set());
  });

  it('aynı günün farklı kaynaklarını benzer, farklı günleri farklı bulur', () => {
    assert.ok(similarity(KEPCE, KYKMENU) >= SAME_MENU);
    assert.ok(similarity(KEPCE, KYKYURTMENU) >= SAME_MENU);
    assert.ok(similarity(KEPCE, OTHER_DAY) < SAME_MENU);
    assert.ok(similarity(KEPCE, WRONG_MEAL) < 0.3);
    // Kahvaltılar çok benzer olabiliyor; yine de farklı günler ayrılmalı.
    const day1 = ['Haşlanmış Yumurta', 'Patates Kızartması', 'Sade Poğaça', 'Beyaz Peynir'];
    const day2 = ['Kaşarlı Omlet', 'Sosis Kızartması', 'Dere Otlu Poğaça', 'Beyaz Peynir'];
    assert.ok(similarity(day1, day2) < SAME_MENU);
    assert.equal(similarity([], KEPCE), 0);
  });

  it('gösterim için alternatif ve ek işaretlerini düzenler', () => {
    assert.equal(displayItem('Mercimek Çorbası/Kremalı Mantar Çorba'), 'Mercimek Çorbası / Kremalı Mantar Çorba');
    assert.equal(displayItem('Pirzola+Elma Dilim Patates'), 'Pirzola + Elma Dilim Patates');
    assert.equal(displayItem('1/4 Ekmek'), '1/4 Ekmek');
    assert.equal(displayItem('+Yoğurt'), '+Yoğurt');
    assert.equal(displayItem('Makarna (Yoğurt+Sos)'), 'Makarna (Yoğurt + Sos)');
  });

  it('"menü yok" yazılarını tanır ve kayıt olarak kabul etmez', () => {
    assert.ok(looksLikeNoMenu(['🍽️ Menü Bulunamadı']));
    assert.ok(looksLikeNoMenu(['Bu gün için bu öğünün menüsü listede yer almıyor.']));
    assert.ok(!looksLikeNoMenu(KEPCE));
    const rejected = makeRecord({ source: 'x', citySlug: 'ankara', date: '2026-12-01', meal: 'dinner', items: ['Menü bulunamadı'] });
    assert.match(rejected.error, /menü yok/);
  });
});

describe('kyk-yemek-api listelerini temizleme (uygulamadaki kurallar)', () => {
  it('ard arda yazılmış parçaları siler, birleşik yemeği tutar', () => {
    assert.deepEqual(
      cleanItems(['Tarhana Çorba', 'Halep Dolma +Yoğurt', 'Halep Dolma', '+Yoğurt', 'Patates Kızartması', '500 ml Su']),
      ['Tarhana Çorba', 'Halep Dolma +Yoğurt', 'Patates Kızartması', '500 ml Su']
    );
    assert.deepEqual(cleanItems(['Izgara Tavuk +Garnitür', 'Izgara Tavuk', '+Garnitür', 'Pilav']), ['Izgara Tavuk +Garnitür', 'Pilav']);
  });

  it('sahipsiz ek parçayı bir önceki yemeğe ekler', () => {
    assert.deepEqual(cleanItems(['Mücver', '+Yoğurt', '500 ml Su']), ['Mücver +Yoğurt', '500 ml Su']);
    assert.deepEqual(cleanItems(['Makarna', '(Seçenekli Soslu)', 'Ayran']), ['Makarna (Seçenekli Soslu)', 'Ayran']);
  });

  it('bölünmüş yemekleri birleştirir, ilgisizleri birleştirmez', () => {
    assert.deepEqual(cleanItems(['Beyaz Peynir', 'Siyah', 'Yeşil Zeytin']), ['Beyaz Peynir', 'Siyah, Yeşil Zeytin']);
    assert.deepEqual(cleanItems(['Patatesli', 'Peynirli', 'Ispanaklı Börek']), ['Patatesli, Peynirli, Ispanaklı Börek']);
    const unrelated = ['Simit', 'Labne Peynir', 'Kek', 'Milföy Börek', 'Peynirli', '500 ml Su', 'Muz'];
    assert.deepEqual(cleanItems(unrelated), unrelated);
  });

  it('aynı olanları ve boş satırları atar', () => {
    assert.deepEqual(cleanItems(['Ayran', '  ayran ', '', 'Mercimek   Çorbası', 'MERCİMEK ÇORBASI']), ['Ayran', 'Mercimek Çorbası']);
  });
});

describe('bozuk satır süzgeci', () => {
  it('sayfadan sızan yazıları tanır', () => {
    for (const line of [...KARS_PAGE_TEXT, ...KARS_NAV_TEXT, 'Şehir Seçin', 'Giriş Yap', 'Uygulamada Aç', 'https://ornek.com', 'www.ornek.com']) {
      assert.ok(looksLikePageText(line), line);
    }
  });

  it('gerçek yemeklere dokunmaz', () => {
    const dishes = [
      ...KEPCE, ...KYKMENU, ...KYKYURTMENU, ...OTHER_DAY, ...WRONG_MEAL, ...ISTANBUL_TAKEAWAY.slice(0, -1),
      'Siyah / Yeşil Zeytin', 'Ayran', 'Zeytinyağlı Taze Fasulye', 'Karnıyarık', 'Sütlaç', 'Zeytinyağlı Enginar Kalbi (Bezelyeli)',
    ];
    for (const dish of dishes) {
      assert.ok(!looksLikePageText(dish), dish);
      assert.ok(!isNonDishLine(dish), dish);
    }
    for (const meal of [KEPCE, KYKMENU, KYKYURTMENU, OTHER_DAY, WRONG_MEAL]) assert.equal(mealProblem(meal), null);
  });

  it('yemek olmayan satırı atar, öğünü bırakır', () => {
    for (const line of ['Al Götür Menü', 'AL GÖTÜR', '850 kcal', '600-750 kcal', '-', '1']) assert.ok(isNonDishLine(line), line);
    for (const line of ['Su', '500 ml Su', 'Ayran', 'Çay']) assert.ok(!isNonDishLine(line), line);
    const { record } = makeRecord({ source: 'kykYemekApi', citySlug: 'istanbul', date: '2026-11-01', meal: 'breakfast', items: ISTANBUL_TAKEAWAY, origin: 'kykyemek' });
    assert.deepEqual(record.items, ISTANBUL_TAKEAWAY.slice(0, -1));
  });

  it('sayfa yazısı ya da sadece su/ekmek/çay olan öğünü hiç almaz', () => {
    const kars = (items) => makeRecord({ source: 'kykmenu', citySlug: 'kars', date: '2026-11-29', meal: 'dinner', items });
    assert.equal(kars(KARS_PAGE_TEXT).error, 'sayfa yazısı sızmış');
    assert.equal(kars(KARS_NAV_TEXT).error, 'sayfa yazısı sızmış');
    // Gerçek yemeklerin arasına tek bir sayfa satırı karışsa da o sayfa yanlış okunmuştur.
    assert.equal(kars([...OTHER_DAY, 'KahvaltıAkşam']).error, 'sayfa yazısı sızmış');
    assert.equal(kars(['500 ml Su', 'Çeyrek Ekmek', 'Çay']).error, 'sadece su, ekmek ya da çay');
    assert.ok(onlyExtras(['500 ml Su', 'Çeyrek Ekmek', 'Çay / Bitki Çayı']));
    assert.ok(!onlyExtras(['Menemen', 'Çay']));
  });
});

describe('karşılaştırma motoru', () => {
  const obs = (source, items, extra = {}) => ({ source, items, kcal: null, origin: null, ...extra });

  it('çoğunluk kazanır, azınlık "uyuşmayan" olarak kaydedilir', () => {
    const d = decide([obs('kykmenu', WRONG_MEAL), obs('kepce', KEPCE, { kcal: 1500 }), obs('kykYemekApi', KYKMENU, { origin: 'kykyemek' })]);
    assert.equal(d.chosen.source, 'kepce');
    assert.deepEqual(d.voters.sort(), ['kepce', 'kykyemek']);
    assert.deepEqual(d.confirmedBy, ['kykyemek']);
    assert.deepEqual(d.disagreeing, ['kykmenu']);
    assert.equal(d.conflict, false);
    assert.equal(d.calories, 1500);
  });

  it('aynı sitenin verisi iki kaynaktan gelse de tek oy sayılır', () => {
    // kykyurtmenu + onu aktaran kyk-yemek-api (1 bağımsız oy) ↔ kepce + kykmenu (2 bağımsız oy)
    const d = decide([
      obs('kykyurtmenu', OTHER_DAY),
      obs('kykYemekApi', OTHER_DAY, { origin: 'kykyurtmenu' }),
      obs('kepce', KEPCE),
      obs('kykmenu', KYKMENU),
    ]);
    assert.equal(d.chosen.source, 'kepce');
    assert.deepEqual(d.disagreeing, ['kykyurtmenu']);
  });

  it('eşitlikte güven puanı karar verir ve bu "çatışma" diye işaretlenir', () => {
    const d = decide([obs('kykmenu', OTHER_DAY), obs('kepce', KEPCE)]);
    assert.equal(d.chosen.source, 'kepce');
    assert.equal(d.conflict, true);
    const flipped = decide([obs('kykmenu', OTHER_DAY), obs('kepce', KEPCE)], { kykmenu: 0.99, kepce: 0.5 });
    assert.equal(flipped.chosen.source, 'kykmenu');
  });

  it('kazanan gruptan en düzgün yazılmış listeyi gösterir, kaloriyi başka kaynaktan tamamlar', () => {
    const d = decide([obs('kykmenu', KYKMENU, { kcal: 1130 }), obs('kykyurtmenu', KYKYURTMENU), obs('kepce', KEPCE)]);
    assert.equal(d.chosen.source, 'kepce');
    assert.deepEqual(d.confirmedBy.sort(), ['kykmenu', 'kykyurtmenu']);
    assert.equal(d.calories, 1130);
  });

  it('tek kaynak varsa onu seçer; hiç yoksa null', () => {
    assert.equal(decide([obs('tokat', ['Menemen', 'Simit'])]).chosen.source, 'tokat');
    assert.equal(decide([]), null);
  });

  it('güven puanı: uyuşma oranı, az veride başlangıç puanına yakın', () => {
    const decisions = [
      decide([obs('kepce', KEPCE), obs('kykmenu', KYKMENU)]),
      decide([obs('kepce', KEPCE), obs('kykYemekApi', KYKMENU, { origin: 'kykyemek' }), obs('kykmenu', WRONG_MEAL)]),
      decide([obs('tokat', KEPCE)]), // tek kaynak: sayılmaz
    ];
    const trust = computeTrust(decisions);
    assert.deepEqual([trust.kepce.agree, trust.kepce.total], [2, 2]);
    assert.deepEqual([trust.kykmenu.agree, trust.kykmenu.total], [1, 2]);
    assert.equal(trust.tokat, undefined);
    assert.ok(trust.kykmenu.score < 0.8 && trust.kykmenu.score > 0.5);
    assert.equal(trustScores(trust).kepce, trust.kepce.score);
  });
});

/** Testler için arşiv: geçici klasörde ay dosyaları. */
async function tempDir() {
  return mkdtemp(path.join(tmpdir(), 'yurt-menum-test-'));
}

const rec = (source, citySlug, date, meal, items, extra = {}) => ({ source, citySlug, date, meal, items, calories: null, origin: null, ...extra });

describe('ay dosyaları (arşiv)', () => {
  it('yeni kaydı ekler, aynısını değiştirmez, değişeni günceller; hiçbir şey silinmez', async () => {
    const store = await loadMonths(await tempDir(), ['2026-12']);
    const first = mergeRecords(store, [rec('kepce', 'ankara', '2026-12-01', 'dinner', KEPCE), rec('kykmenu', 'ankara', '2026-12-01', 'dinner', KYKMENU)], '2026-12-01');
    assert.deepEqual([first.added, first.changed, first.unchanged], [2, 0, 0]);

    const second = mergeRecords(store, [rec('kepce', 'ankara', '2026-12-01', 'dinner', KEPCE)], '2026-12-02');
    assert.deepEqual([second.added, second.changed, second.unchanged], [0, 0, 1]);
    assert.equal(second.touched.size, 0);

    const third = mergeRecords(store, [rec('kepce', 'ankara', '2026-12-01', 'dinner', OTHER_DAY)], '2026-12-03');
    assert.equal(third.changed, 1);
    const saved = store.get('2026-12').days['2026-12-01'].ankara.dinner;
    assert.deepEqual(saved.kepce, { items: OTHER_DAY, seen: '2026-12-01', changed: '2026-12-03' });
    assert.ok(saved.kykmenu, 'bu çalışmada gelmeyen kaynağın kaydı silinmemeli');
    assert.equal(observationsAt(store, '2026-12-01', 'ankara', 'dinner').length, 2);
    assert.deepEqual([...eachSlot(store)], [{ date: '2026-12-01', citySlug: 'ankara', meal: 'dinner' }]);
  });

  it('aynı yemekler sadece farklı sırada gelirse değişiklik saymaz, arşivdeki sırayı korur', async () => {
    const store = await loadMonths(await tempDir(), ['2026-11']);
    mergeRecords(store, [rec('kepce', 'istanbul', '2026-11-30', 'dinner', ['A / B', 'Pilav', 'Salata'])], '2026-11-30');
    const again = mergeRecords(store, [rec('kepce', 'istanbul', '2026-11-30', 'dinner', ['Salata', 'B / A', 'Pilav'])], '2026-12-01');
    assert.deepEqual([again.changed, again.unchanged, again.touched.size], [0, 1, 0]);
    assert.deepEqual(store.get('2026-11').days['2026-11-30'].istanbul.dinner.kepce.items, ['A / B', 'Pilav', 'Salata']);
    const real = mergeRecords(store, [rec('kepce', 'istanbul', '2026-11-30', 'dinner', ['A / C', 'Pilav', 'Salata'])], '2026-12-01');
    assert.equal(real.changed, 1);
  });

  it('yazıp tekrar okuyunca aynı kalır; değişiklik yoksa dosya birebir aynıdır', async () => {
    const dir = await tempDir();
    const store = await loadMonths(dir, ['2026-11']);
    mergeRecords(store, [rec('tokat', 'tokat', '2026-11-30', 'breakfast', ['Menemen', 'Simit'], { calories: 600 })], '2026-11-30');
    await saveMonths(dir, store, ['2026-11']);
    const text = await readFile(path.join(dir, '2026-11.json'), 'utf8');
    const again = await loadMonths(dir, ['2026-11']);
    assert.deepEqual(again.get('2026-11'), store.get('2026-11'));
    await saveMonths(dir, again, ['2026-11']);
    assert.equal(await readFile(path.join(dir, '2026-11.json'), 'utf8'), text);
    assert.match(text, /"items": \["Menemen","Simit"\]/);
    await rm(dir, { recursive: true });
  });

  it('yüklenmemiş aya kayıt eklemeye çalışınca hata verir', async () => {
    const store = await loadMonths(await tempDir(), ['2026-12']);
    assert.throws(() => mergeRecords(store, [rec('kepce', 'ankara', '2027-01-01', 'dinner', KEPCE)], '2026-12-31'), /yüklenmeden/);
  });

  it('"tam" kaynak (öğrenci gönderimi) bu çalışmada vermediği öğünü kaldırır; başka kaynağa ve aralık dışına dokunmaz', async () => {
    const store = await loadMonths(await tempDir(), ['2026-12']);
    mergeRecords(
      store,
      [
        rec('ogrenci', 'van', '2026-12-01', 'breakfast', ['Menemen', 'Simit']),
        rec('ogrenci', 'van', '2026-12-01', 'dinner', ['Ezogelin Çorba', 'Pilav']),
        rec('ogrenci', 'van', '2026-12-20', 'dinner', ['Mercimek Çorba', 'Makarna']), // aralık dışı
        rec('ogrenci', 'ankara', '2026-12-02', 'dinner', KEPCE),
        rec('kepce', 'ankara', '2026-12-02', 'dinner', KEPCE),
      ],
      '2026-12-01'
    );
    // Bu çalışmada sadece Van'ın 1 Aralık kahvaltısı geldi: akşam yemeği dosyadan silinmiş, Ankara dosyası kaldırılmış.
    const thisRun = [rec('ogrenci', 'van', '2026-12-01', 'breakfast', ['Menemen', 'Simit'])];
    const result = retractMissing(store, { source: 'ogrenci', from: '2026-12-01', to: '2026-12-14', records: thisRun });
    assert.equal(result.removed, 2);
    assert.deepEqual([...result.touched], ['2026-12']);
    const days = store.get('2026-12').days;
    assert.deepEqual(Object.keys(days['2026-12-01'].van), ['breakfast']);
    assert.deepEqual(Object.keys(days['2026-12-02'].ankara.dinner), ['kepce'], 'başka kaynağın kaydı kalmalı');
    assert.ok(days['2026-12-20'].van.dinner.ogrenci, 'aralık dışındaki gün kalmalı');
    // İçinde hiçbir şey kalmayan il ve gün de silinir.
    retractMissing(store, { source: 'ogrenci', from: '2026-12-01', to: '2026-12-14', records: [] });
    assert.equal(days['2026-12-01'], undefined);
  });
});

describe('planlayıcı', () => {
  async function storeWith(records) {
    const store = await loadMonths(await tempDir(), ['2026-11', '2026-12']);
    mergeRecords(store, records, '2026-12-01');
    return store;
  }

  it('arşiv özeti: yakın günlerde menüsü olan iller ve il başına kaynaklar', async () => {
    const store = await storeWith([
      rec('kepce', 'ankara', '2026-12-02', 'dinner', KEPCE),
      rec('kykmenu', 'izmir', '2026-11-20', 'dinner', KEPCE),
    ]);
    const summary = summarizeStore(store, '2026-12-01');
    assert.deepEqual([...summary.covered], ['ankara']);
    assert.deepEqual([...summary.sourcesByCity.get('izmir')], ['kykmenu']);
    assert.equal(summary.daysBySourceCityMonth.get('kepce|ankara|2026-12'), 1);
  });

  it('önce menüsü olmayan, sonra başka kaynağı olmayan, sonra hiç bakılmamış, en son eski bakılmış sayfalar', async () => {
    const store = await storeWith([
      rec('kepce', 'ankara', '2026-12-01', 'dinner', KEPCE), // ankara: menüsü var, başka kaynak da var
      rec('kykyurtmenu', 'bursa', '2026-12-01', 'dinner', KEPCE), // bursa: menüsü var ama sadece bu siteden
      rec('kepce', 'izmir', '2026-11-20', 'dinner', KEPCE), // izmir: yakın günlerde menü yok
    ]);
    // (Ankara'ya 4 gün önce bakıldı: sitenin hiç verisi olmayan ilinin sayfası 72 saat beklenir, o süre dolmuş.)
    const state = { checked: { 'kykyurtmenu|ankara|2026-12': '2026-11-27T00:00:00Z', 'kykyurtmenu|adana|2026-12': '2026-11-20T00:00:00Z' }, limits: {} };
    const planner = createPlanner({ state, summary: summarizeStore(store, '2026-12-01'), now: Date.parse('2026-12-01T06:00:00Z') });
    const tools = planner.forSource('kykyurtmenu');
    const page = (citySlug) => ({ citySlug, key: `kykyurtmenu|${citySlug}|2026-12` });
    const order = tools.pick([page('ankara'), page('adana'), page('bursa'), page('izmir'), page('hatay')], 5).map((p) => p.citySlug);
    // hatay: menü yok + başka kaynak yok + hiç bakılmadı; izmir: menü yok; adana: menü yok + başka kaynak yok ama bakılmış
    assert.deepEqual(order, ['hatay', 'adana', 'izmir', 'bursa', 'ankara']);
    assert.equal(tools.pick([page('ankara'), page('hatay')], 1)[0].citySlug, 'hatay');
  });

  it('"yarım öğün": bugün tek öğünü olan ilin eksik öğün sayfası öne alınır, var olan öğününki alınmaz', async () => {
    const store = await storeWith([
      rec('kepce', 'adana', '2026-12-01', 'breakfast', ['Menemen', 'Simit']), // adana: bugün sadece kahvaltı
      rec('kepce', 'ankara', '2026-12-01', 'breakfast', ['Menemen', 'Simit']),
      rec('kepce', 'ankara', '2026-12-01', 'dinner', KEPCE), // ankara: bugün iki öğün de var
    ]);
    const summary = summarizeStore(store, '2026-12-01');
    assert.deepEqual([...summary.todayMeals.get('adana')], ['breakfast']);
    const tools = createPlanner({ state: { checked: {}, limits: {} }, summary, now: Date.parse('2026-12-01T06:00:00Z') }).forSource('kykyemekliste');
    const page = (citySlug, meal) => ({ citySlug, meal, key: `kykyemekliste|${citySlug}|${meal}` });
    const order = tools.pick([page('ankara', 'dinner'), page('adana', 'breakfast'), page('adana', 'dinner')], 3);
    assert.deepEqual(order.map((p) => `${p.citySlug} ${p.meal}`), ['adana dinner', 'ankara dinner', 'adana breakfast']);
    // İki öğünü birden veren sayfa (kykyurtmenu aylık arşivi) da eksik öğünü getirebilir.
    const whole = (citySlug) => ({ citySlug, key: `kykyurtmenu|${citySlug}|2026-12` });
    assert.equal(tools.pick([whole('ankara'), whole('adana')], 1)[0].citySlug, 'adana');
  });

  it('ayın kalanında menüsüz günü olan ilin sayfası öne alınır (site yeni haftayı koymuş olabilir)', async () => {
    const store = await storeWith([
      ...daysBetween('2026-12-01', '2026-12-31').map((date) => rec('kepce', 'ankara', date, 'dinner', KEPCE)), // ayın tamamı var
      ...daysBetween('2026-12-01', '2026-12-10').map((date) => rec('kepce', 'izmir', date, 'dinner', KEPCE)), // 10'una kadar
    ]);
    const summary = summarizeStore(store, '2026-12-01');
    assert.equal(summary.daysAhead.total, 28, '4–31 Aralık');
    assert.equal(summary.daysAhead.byCity.get('ankara'), 28);
    assert.equal(summary.daysAhead.byCity.get('izmir'), 7);
    const now = Date.parse('2026-12-01T12:00:00Z');
    const longAgo = new Date(now - 100 * 3600_000).toISOString();
    const state = { checked: { 'kykyemekliste|ankara|dinner': longAgo, 'kykyemekliste|izmir|dinner': longAgo }, limits: {} };
    const tools = createPlanner({ state, summary, now }).forSource('kykyemekliste');
    const page = (citySlug) => ({ citySlug, meal: 'dinner', key: `kykyemekliste|${citySlug}|dinner` });
    assert.deepEqual(tools.pick([page('ankara'), page('izmir')], 2).map((p) => p.citySlug), ['izmir', 'ankara']);
    // Ay sonunda (bugün+3 gelecek aya düşünce) bu kural çalışmaz.
    assert.equal(summarizeStore(store, '2026-12-29').daysAhead.total, 0);
  });

  it('son 12 saatte okunan sayfa öne alınmaz; sitenin hiç verisi olmayan ilinin sayfası 72 saatte bir okunur', async () => {
    // 17 Aralık 2026: kykyemekliste'de Kars (sitede hiç verisi yok) ve Sinop (ayın ilk yarısı var) her çalışmada
    // okunuyordu; aynı durumdaki Bartın ve diğer zayıf iller sıra bekliyordu.
    const store = await storeWith([
      rec('kykyemekliste', 'sinop', '2026-11-20', 'dinner', KEPCE), // yakın günlerde menü yok; site eskiden vermiş
      rec('kykyemekliste', 'bartin', '2026-11-20', 'dinner', KEPCE), // aynı durumda
      rec('kepce', 'ankara', '2026-12-01', 'breakfast', ['Menemen', 'Simit']),
      rec('kepce', 'ankara', '2026-12-01', 'dinner', KEPCE), // menüsü var, ama bu sitede hiç yok
    ]);
    const summary = summarizeStore(store, '2026-12-01');
    const now = Date.parse('2026-12-01T12:00:00Z');
    const hoursAgo = (hours) => new Date(now - hours * 3600_000).toISOString();
    const state = {
      checked: {
        'kykyemekliste|kars|dinner': hoursAgo(30), // sitede hiç verisi yok, 72 saat dolmadı: okunmaz
        'kykyemekliste|cankiri|dinner': hoursAgo(80), // sitede hiç verisi yok, 72 saat doldu
        'kykyemekliste|sinop|dinner': hoursAgo(6), // az önce okundu: sona kalır
        'kykyemekliste|bartin|dinner': hoursAgo(20),
        'kykyemekliste|ankara|dinner': hoursAgo(100),
      },
      limits: {},
    };
    const page = (citySlug) => ({ citySlug, meal: 'dinner', key: `kykyemekliste|${citySlug}|dinner` });
    const pages = ['kars', 'cankiri', 'sinop', 'bartin', 'ankara'].map(page);
    const tools = createPlanner({ state, summary, now }).forSource('kykyemekliste');
    assert.deepEqual(tools.pick(pages, 5).map((p) => p.citySlug), ['cankiri', 'bartin', 'ankara', 'sinop']);
    // İki gün sonra Kars'ın 72 saati dolar.
    const later = createPlanner({ state, summary, now: now + 48 * 3600_000 }).forSource('kykyemekliste');
    assert.ok(later.pick(pages, 5).some((p) => p.citySlug === 'kars'));
  });

  it('bakılan sayfayı kaydeder; "taze" sayfaları atlatır', () => {
    const state = { checked: {}, limits: {} };
    const now = Date.parse('2026-12-01T06:00:00Z');
    const tools = createPlanner({ state, summary: { covered: new Set(), sourcesByCity: new Map(), daysBySourceCityMonth: new Map() }, now }).forSource('kykmenu');
    assert.equal(tools.isFresh('k', 12), false);
    tools.markChecked('k');
    assert.equal(state.checked.k, '2026-12-01T06:00:00.000Z');
    assert.equal(tools.isFresh('k', 12), true);
    const later = createPlanner({ state, summary: { covered: new Set(), sourcesByCity: new Map(), daysBySourceCityMonth: new Map() }, now: now + 13 * 3600_000 }).forSource('kykmenu');
    assert.equal(later.isFresh('k', 12), false);
  });

  it('429 alınca sayfa sınırı yarıya iner, sorunsuz çalışmalarda yavaşça geri çıkar', () => {
    const state = { checked: {}, limits: {} };
    const empty = { covered: new Set(), sourcesByCity: new Map(), daysBySourceCityMonth: new Map() };
    const runWith = (notes, status = 'ok') => {
      const planner = createPlanner({ state, summary: empty });
      const budget = planner.forSource('kykyurtmenu').pageBudget(8);
      planner.finishRun({ kykyurtmenu: { status, notes } });
      return budget;
    };
    assert.equal(runWith(['https://x: site "çok fazla istek" dedi (HTTP 429)'], 'blocked'), 8);
    assert.equal(state.limits.kykyurtmenu.pagesPerRun, 4);
    assert.equal(runWith([]), 4);
    assert.equal(state.limits.kykyurtmenu.pagesPerRun, 5);
    runWith(['HTTP 429']);
    assert.equal(state.limits.kykyurtmenu.pagesPerRun, 2);
    for (let i = 0; i < 10; i += 1) runWith([]);
    assert.equal(state.limits.kykyurtmenu.pagesPerRun, 8);
    // 403 ("kabul etmiyorum") de yavaşlama işaretidir
    runWith(['https://x: site isteklerimizi kabul etmiyor (HTTP 403)'], 'ok');
    assert.equal(state.limits.kykyurtmenu.pagesPerRun, 4);
    assert.ok(state.limits.kykyurtmenu.lastBlocked);
    // "HTTP 4030" gibi başka bir sayı yavaşlatmaz
    runWith(['HTTP 4030']);
    assert.equal(state.limits.kykyurtmenu.pagesPerRun, 5);
  });

  it('site ilk sayfada engellese de sayfa sınırı düşer', async () => {
    const state = { checked: {}, limits: {} };
    const planner = createPlanner({ state, summary: { covered: new Set(), sourcesByCity: new Map(), daysBySourceCityMonth: new Map() } });
    const http = fakeHttp({ 'https://kykyemekliste.com/istanbul/kahvalti': { blocked: true } });
    const result = await kykyemekliste.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-10', tools: planner.forSource('kykyemekliste') }));
    assert.equal(result.status, 'blocked');
    planner.finishRun({ kykyemekliste: result });
    assert.equal(state.limits.kykyemekliste.pagesPerRun, 4);
  });

  it('okuyucu planlayıcıyla çalışınca önce menüsü olmayan illeri okur', async () => {
    const store = await storeWith([rec('kepce', 'ankara', '2026-12-01', 'dinner', KEPCE)]);
    const planner = createPlanner({ state: { checked: {}, limits: {} }, summary: summarizeStore(store, '2026-12-01') });
    const http = fakeHttp({ 'https://www.kykyurtmenu.com/sehirler': { body: fixture('kykyurtmenu/sehirler.html') } });
    await kykyurtmenu.collect(ctxFor({ http, from: '2026-12-01', to: '2026-12-10', tools: planner.forSource('kykyurtmenu') }));
    const asked = http.requested.filter((url) => url.includes('/arsiv/'));
    assert.equal(asked.length, 7);
    assert.ok(!asked.some((url) => url.includes('/ankara/')), 'menüsü olan Ankara sona kalmalı');
  });
});

describe('arşivde kalmış eski bozuk gözlemler', () => {
  // Süzgeç eklenmeden önce arşive girmiş gibi: mergeRecords doğrudan yazar (makeRecord'dan geçmez).
  async function oldStore() {
    const store = await loadMonths(await tempDir(), ['2026-11', '2026-12']);
    mergeRecords(
      store,
      [
        rec('kykmenu', 'kars', '2026-11-29', 'dinner', KARS_PAGE_TEXT),
        rec('kykmenu', 'manisa', '2026-11-29', 'dinner', KARS_PAGE_TEXT),
        rec('kykyemekNet', 'manisa', '2026-11-29', 'dinner', OTHER_DAY),
        rec('kykYemekApi', 'istanbul', '2026-11-29', 'breakfast', ISTANBUL_TAKEAWAY, { origin: 'kykyemek' }),
        rec('kykmenu', 'kars', '2026-12-05', 'dinner', KARS_PAGE_TEXT),
        rec('kepce', 'ankara', '2026-12-05', 'dinner', KEPCE),
      ],
      '2026-11-29'
    );
    return store;
  }

  it('oylamaya girmez; sadece bozuk gözlemi olan öğün yayına çıkmaz; "Al Götür Menü" yayımlanmaz', async () => {
    const { decisions } = decideAll(await oldStore());
    assert.ok(!decisions.has('2026-11-29|kars|dinner'), 'sadece bozuk gözlemi olan öğünün kararı olmaz');
    assert.ok([...decisions.values()].every(Boolean), 'haritada boş karar kalmaz (durum raporu çökmesin)');
    const manisa = decisions.get('2026-11-29|manisa|dinner');
    assert.deepEqual([manisa.chosen.source, manisa.disagreeing.length], ['kykyemekNet', 0]);
    const menus = buildMenus({ decisions, sources: SOURCES, from: '2026-11-27', to: '2026-12-10', generatedAt: 'x' });
    assert.equal(menus.menus['2026-11-29'].kars, undefined);
    assert.equal(menus.menus['2026-11-29'].manisa.dinner.source, 'kykyemekNet');
    assert.deepEqual(menus.menus['2026-11-29'].istanbul.breakfast.items, ISTANBUL_TAKEAWAY.slice(0, -1).map(displayItem));
    assert.deepEqual(validateMenus(menus), []);
  });

  it('planlayıcı bozuk gözlem yüzünden ili "menüsü var" saymaz', async () => {
    const summary = summarizeStore(await oldStore(), '2026-12-05');
    assert.ok(summary.covered.has('ankara'));
    assert.ok(!summary.covered.has('kars'));
    assert.ok(!summary.sourcesByCity.has('kars'));
  });
});

describe('yayın aralığı (ayın tamamı)', () => {
  it('ayın tamamını kapsar; ay başında geçen ayın son günleri, ay sonunda gelecek ayın ilk günleri de gelir', () => {
    assert.deepEqual(publishWindow('2026-12-04'), { from: '2026-12-01', to: '2026-12-31' });
    assert.deepEqual(publishWindow('2026-12-20'), { from: '2026-12-01', to: '2026-12-31' });
    assert.deepEqual(publishWindow('2026-12-25'), { from: '2026-12-01', to: '2027-01-04' });
    assert.deepEqual(publishWindow('2027-01-02'), { from: '2026-12-30', to: '2027-01-31' });
    assert.deepEqual(publishWindow('2027-02-10'), { from: '2027-02-01', to: '2027-02-28' });
    assert.deepEqual(publishWindow('2028-02-10'), { from: '2028-02-01', to: '2028-02-29' }); // artık yıl
  });

  it('arşivdeki ay sonu günleri de karar motorundan geçip yayına girer', async () => {
    const store = await loadMonths(await tempDir(), ['2026-12']);
    mergeRecords(store, [rec('kykyurtmenu', 'bursa', '2026-12-28', 'dinner', OTHER_DAY)], '2026-12-04');
    const { decisions } = decideAll(store);
    const { from, to } = publishWindow('2026-12-04');
    const menus = buildMenus({ decisions, sources: SOURCES, from, to, generatedAt: 'x' });
    assert.deepEqual([menus.from, menus.to], ['2026-12-01', '2026-12-31']);
    assert.equal(menus.menus['2026-12-28'].bursa.dinner.source, 'kykyurtmenu');
    assert.deepEqual(validateMenus(menus), []);
  });
});

describe('çıktılar', () => {
  async function sampleStore() {
    const store = await loadMonths(await tempDir(), ['2026-11', '2026-12']);
    mergeRecords(
      store,
      [
        rec('kepce', 'istanbul', '2026-11-30', 'dinner', KEPCE, { calories: 1500 }),
        rec('kykmenu', 'istanbul', '2026-11-30', 'dinner', KYKMENU),
        rec('kykYemekApi', 'istanbul', '2026-11-30', 'dinner', KYKMENU, { origin: 'kykyemek' }),
        rec('kykYemekApi', 'bursa', '2026-12-01', 'breakfast', ['Menemen', 'Simit'], { origin: 'kykyurtmenu' }),
        rec('kykyemekNet', 'ankara', '2026-12-01', 'breakfast', ['Kaşarlı Omlet', 'Siyah/Yeşil Zeytin']),
        rec('kepce', 'ankara', '2026-11-01', 'breakfast', ['Eski Gün']), // aralık dışı
      ],
      '2026-12-01'
    );
    return store;
  }

  it('uygulamanın dosyasını kurar: seçilen liste, kaynak, adres, doğrulayanlar', async () => {
    const { decisions, trust } = decideAll(await sampleStore());
    const menus = buildMenus({ decisions, sources: SOURCES, from: '2026-11-28', to: '2026-12-11', generatedAt: '2026-12-01T03:00:00.000Z' });
    assert.equal(menus.cities.length, 81);
    assert.deepEqual(Object.keys(menus.menus).sort(), ['2026-11-30', '2026-12-01']);
    const istanbul = menus.menus['2026-11-30'].istanbul.dinner;
    assert.equal(istanbul.source, 'kepce');
    assert.equal(istanbul.calories, 1500);
    assert.deepEqual(istanbul.confirmedBy.sort(), ['kykmenu', 'kykyemek']);
    assert.equal(istanbul.url, 'https://kepce.org');
    // kyk-yemek-api'nin aktardığı veri asıl sitesiyle gösterilir
    const bursa = menus.menus['2026-12-01'].bursa.breakfast;
    assert.equal(bursa.source, 'kykyurtmenu');
    assert.equal(bursa.url, 'https://www.kykyurtmenu.com/bursa');
    assert.deepEqual(menus.menus['2026-12-01'].ankara.breakfast.items, ['Kaşarlı Omlet', 'Siyah / Yeşil Zeytin']);
    assert.equal(menus.menus['2026-12-01'].ankara.breakfast.url, 'https://kykyemek.net/ankara/');
    assert.match(menus.sources.kepce.attribution, /FSEK/);
    assert.ok(menus.sources.kykyemek && !menus.sources.yurtmenu);
    assert.deepEqual(validateMenus(menus), []);
    assert.ok(trust.kepce);
  });

  it('sadece öğrenci gönderimi olan il de yayına girer; bu kaynağın adresi yoktur', async () => {
    const store = await loadMonths(await tempDir(), ['2026-12']);
    mergeRecords(store, [rec('ogrenci', 'van', '2026-12-01', 'dinner', ['Ezogelin Çorba', 'Tavuk Sote', 'Pilav', '500 ml Su'], { calories: 1100 })], '2026-12-01');
    const { decisions } = decideAll(store);
    const menus = buildMenus({ decisions, sources: SOURCES, from: '2026-11-28', to: '2026-12-11', generatedAt: 'x' });
    const van = menus.menus['2026-12-01'].van.dinner;
    assert.deepEqual([van.source, van.url, van.calories, van.confirmedBy], ['ogrenci', null, 1100, []]);
    assert.deepEqual(menus.sources.ogrenci, {
      name: 'Öğrenci gönderimi',
      url: null,
      attribution: 'Öğrencilerin gönderdiği yurt panosu fotoğraflarından aktarıldı.',
    });
    assert.deepEqual(validateMenus(menus), []);
  });

  it('dosya kontrolü bozuklukları yakalar', () => {
    const bad = { version: 1, from: '2026-12-01', to: '2026-12-10', cities: [], sources: {}, menus: { '2026-12-20': { atlantis: { lunch: { items: [] } } } } };
    const problems = validateMenus(bad);
    for (const text of ['il listesi', 'aralık dışı', 'tanınmayan il', 'tanınmayan öğün', 'bozuk yemek listesi', 'kaynağı tanımsız']) {
      assert.ok(problems.some((p) => p.includes(text)), `"${text}" bekleniyordu: ${problems}`);
    }
  });

  it('"kötüyse yayımlama": ortak günlerde menü sayısı yarıdan aza düşerse yayımlamaz', async () => {
    const { decisions } = decideAll(await sampleStore());
    const good = buildMenus({ decisions, sources: SOURCES, from: '2026-11-28', to: '2026-12-11', generatedAt: 'x' });
    assert.deepEqual(shouldPublish(null, good), { publish: true, reason: null });
    // Yayında 30'dan fazla öğünü olan bir dosya varmış gibi yapalım (15 il × 2 öğün)
    const big = structuredClone(good);
    const meal = good.menus['2026-12-01'].ankara.breakfast;
    for (const city of good.cities.slice(0, 15)) (big.menus['2026-12-02'] ??= {})[city.slug] = { breakfast: meal, dinner: meal };
    const verdict = shouldPublish(big, good);
    assert.equal(verdict.publish, false);
    assert.match(verdict.reason, /düştü/);
    assert.equal(shouldPublish(good, good).publish, true);
    assert.equal(shouldPublish(null, { ...good, cities: [] }).publish, false);
  });

  it('81 illik kapsam tablosu', async () => {
    const { decisions } = decideAll(await sampleStore());
    const menus = buildMenus({ decisions, sources: SOURCES, from: '2026-11-28', to: '2026-12-11', generatedAt: '2026-12-01T03:00:00.000Z' });
    const rows = coverageRows({ menus, today: '2026-12-01' });
    assert.equal(rows.length, 81);
    const ankara = rows.find((r) => r.slug === 'ankara');
    assert.deepEqual([ankara.breakfast, ankara.dinner, ankara.days], ['kykyemekNet', '-', 1]);
    const istanbul = rows.find((r) => r.slug === 'istanbul');
    assert.deepEqual([istanbul.breakfast, istanbul.days, istanbul.sources], ['-', 1, ['kepce', 'kykmenu', 'kykyemek']]);
    const md = renderCoverageMarkdown({ rows, menus, today: '2026-12-01', totalDays: 14, status: { sources: {} } });
    assert.match(md, /\| İstanbul \| - \| - \| 1 \| kepce, kykmenu, kykyemek \|/);
    assert.match(md, /Bugün menüsü olan il: \*\*2\/81\*\*/);
  });
});

describe('düzenli JSON yazımı', () => {
  it('anahtarları sıralar, metin listelerini tek satırda yazar', () => {
    assert.equal(stringifyStable({ b: 1, a: { items: ['x', 'y'], z: null } }), '{\n "a": {\n  "items": ["x","y"],\n  "z": null\n },\n "b": 1\n}\n');
    assert.equal(stringifyStable({ b: 1, a: 2 }, { sortKeys: false }), '{\n "b": 1,\n "a": 2\n}\n');
  });
});

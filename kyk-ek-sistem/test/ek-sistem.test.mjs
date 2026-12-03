import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeMenus } from '../lib/analyzer.mjs';
import { CITIES } from '../lib/cities.mjs';
import { cleanMealItems, isGarbageMeal } from '../lib/clean.mjs';
import { isRobotsAllowed, parseRobots } from '../lib/http.mjs';
import { mergeSafely, validateMenusSchema, verifyProtectedMealsIntact } from '../lib/merger.mjs';
import { SOURCE_CATALOG } from '../sources/index.mjs';
import { parseIspartaJson } from '../sources/ispartaGithub.mjs';
import { parseKykyemekHtml } from '../sources/kykyemekHtml.mjs';
import { parseOnurkanJs } from '../sources/manisaGithub.mjs';
import { parseOgrenciYemekCity } from '../sources/ogrenciyemek.mjs';
import { parseYurtmenuHtml } from '../sources/yurtmenuHtml.mjs';

function makeSampleBase() {
  return {
    version: 1,
    generatedAt: '2026-12-02T00:00:00.000Z',
    from: '2026-11-29',
    to: '2026-12-12',
    cities: CITIES.map(({ slug, name }) => ({ slug, name })),
    sources: {
      kepce: {
        name: 'kepce.org',
        url: 'https://kepce.org',
        attribution: 'https://kepce.org - Veriler FSEK Ek Madde 8 ve TTK Madde 55 uyarınca kaynak belirtilerek kullanılabilir.',
      },
      kykmenu: { name: 'kykmenu.com.tr', url: 'https://kykmenu.com.tr/menu/' },
    },
    menus: {
      '2026-11-29': {
        bursa: {
          breakfast: { items: ['Menemen', 'Beyaz Peynir'], calories: 700, source: 'kykmenu', url: 'https://kykmenu.com.tr/menu/', confirmedBy: [] },
          dinner: { items: ['Mercimek Çorba', 'Tavuk Sote'], calories: 1100, source: 'kykmenu', url: 'https://kykmenu.com.tr/menu/', confirmedBy: [] },
        },
        manisa: {
          dinner: { items: ['←Manisa KYK Yemek Listesi', '- Kahvaltı Menüsü', 'KahvaltıAkşam'], calories: 540, source: 'kykmenu', url: 'https://kykmenu.com.tr/menu/', confirmedBy: [] },
        },
        kars: {
          dinner: { items: ['←Kars KYK Yemek Listesi', '- Kahvaltı Menüsü', 'KahvaltıAkşam'], calories: 540, source: 'kykmenu', url: 'https://kykmenu.com.tr/menu/', confirmedBy: [] },
        },
      },
      '2026-12-02': {
        ankara: {
          breakfast: { items: ['Haşlanmış Yumurta', 'Simit', '500 ml Su'], calories: 675, source: 'kepce', url: 'https://kepce.org', confirmedBy: [] },
          dinner: { items: ['Domates Çorba', 'Nohut Yemeği', 'Pirinç Pilavı'], calories: 1500, source: 'kepce', url: 'https://kepce.org', confirmedBy: [] },
        },
        adana: {
          breakfast: { items: ['Haşlanmış Yumurta', 'Patates Kavurması', 'Simit'], calories: 767, source: 'kepce', url: 'https://kepce.org', confirmedBy: [] },
        },
      },
    },
  };
}

test('Çöp ve bozuk sayfa metni süzgeci Kars/Manisa/Sinop hatasını yakalar', () => {
  assert.equal(isGarbageMeal(['←Kars KYK Yemek Listesi', '- Kahvaltı Menüsü', 'KahvaltıAkşam']), true);
  assert.equal(isGarbageMeal(['AdanaAnkaraAntalyaBursaGaziantepMersinİstanbulİzmirKayseriKonyaSamsunTrabzon', 'Ana SayfaŞehirlerSSSHakkında']), true);
  assert.equal(isGarbageMeal(['Bu günün menüsü henüz yayımlanmadı']), true);
  assert.equal(isGarbageMeal(['500 ml Su', 'Çeyrek Ekmek']), true);
  assert.equal(isGarbageMeal(['Mercimek Çorbası', 'Tavuk Sote', 'Pirinç Pilavı']), false);

  const cleaned = cleanMealItems(['Kaşarlı Omlet', 'Siyah/Yeşil Zeytin', 'Al Götür Menü', 'Su', 'Çeyrek Ekmek']);
  assert.deepEqual(cleaned, ['Kaşarlı Omlet', 'Siyah / Yeşil Zeytin', '500 ml Su', 'Çeyrek Ekmek']);
});

test('Teşhis motoru yarım öğün, eski ay, bozuk veri ve boş illeri doğru ayırır', () => {
  const base = makeSampleBase();
  const analysis = analyzeMenus(base, '2026-12-02');
  assert.equal(analysis.to, '2026-12-31');
  assert.equal(analysis.currentMonthDates.length, 31);
  assert.equal(analysis.cityDiagnostics.get('adana').status, 'yarim_ogun');
  assert.equal(analysis.cityDiagnostics.get('manisa').status, 'bozuk_veri');
  assert.equal(analysis.cityDiagnostics.get('bursa').status, 'eski_ay');
  assert.equal(analysis.cityDiagnostics.get('van').status, 'bos');
  assert.equal(analysis.needsSlot('2026-12-02', 'ankara', 'breakfast'), false);
  assert.equal(analysis.needsSlot('2026-12-31', 'ankara', 'breakfast'), true);
  assert.equal(analysis.needsSlot('2026-12-02', 'adana', 'dinner'), true);
  assert.equal(analysis.needsSlot('2026-11-29', 'manisa', 'dinner'), true);
});

test('Altın Kural: Mevcut sağlam veriye asla dokunulmaz, sadece eksikler ve bozuklar tamamlanır', () => {
  const base = makeSampleBase();
  const candidates = [
    // Ankara 2026-12-02 breakfast zaten sağlam; farklı bir menü gelse bile ASLA yazılmamalı!
    {
      source: 'kykyemek',
      citySlug: 'ankara',
      date: '2026-12-02',
      meal: 'breakfast',
      items: ['Farklı Yemek', 'Değişmemeli'],
      calories: 999,
      url: 'https://kykyemek.com',
    },
    // Adana'nın eksik akşam yemeği tamamlanmalı
    {
      source: 'kykyemekliste',
      citySlug: 'adana',
      date: '2026-12-02',
      meal: 'dinner',
      items: ['Mercimek Çorba', 'Kuru Fasulye', 'Pirinç Pilavı'],
      calories: 1100,
      url: 'https://kykyemekliste.com/adana/aksam',
    },
    // Manisa'nın 2026-11-29 bozuk kaydı gerçek yemekle onarılmalı
    {
      source: 'manisaKulaGithub',
      citySlug: 'manisa',
      date: '2026-11-29',
      meal: 'dinner',
      items: ['Tarhana Çorbası', 'Tavuk Sote', 'Bulgur Pilavı'],
      calories: 1150,
      url: 'https://github.com/ArdaaaU/KykYemek',
    },
    // Bozuk bir aday gelirse kesinlikle reddedilmeli
    {
      source: 'kykmenu',
      citySlug: 'van',
      date: '2026-12-02',
      meal: 'dinner',
      items: ['←Van KYK Yemek Listesi', 'KahvaltıAkşam'],
      calories: 540,
      url: 'https://kykmenu.com.tr/menu/',
    },
  ];

  const { menus, stats } = mergeSafely({
    baseMenus: base,
    rawCandidates: candidates,
    sourceCatalog: SOURCE_CATALOG,
    generatedAt: '2026-12-02T05:00:00.000Z',
  });

  // 1) Sağlam verilerin tamamı (%100) değişmeden kaldı mı?
  assert.deepEqual(verifyProtectedMealsIntact(base, menus), []);
  assert.deepEqual(menus.menus['2026-12-02'].ankara.breakfast.items, ['Haşlanmış Yumurta', 'Simit', '500 ml Su']);

  // 2) Adana akşam eklendi mi?
  assert.deepEqual(menus.menus['2026-12-02'].adana.dinner.items, ['Mercimek Çorba', 'Kuru Fasulye', 'Pirinç Pilavı']);

  // 3) Manisa bozuk kaydı onarıldı mı ve Kars'taki karşılıksız bozuk arayüz metni temizlendi mi?
  assert.deepEqual(menus.menus['2026-11-29'].manisa.dinner.items, ['Tarhana Çorbası', 'Tavuk Sote', 'Bulgur Pilavı']);
  assert.equal(menus.menus['2026-11-29'].kars, undefined);
  assert.equal(menus.menus['2026-12-02'].van, undefined);

  // 4) Şema doğrulaması kusursuz mu?
  assert.deepEqual(validateMenusSchema(menus), []);
  assert.equal(stats.addedMeals, 1);
  assert.equal(stats.repairedCorruptMeals, 1);
  assert.equal(stats.removedCorruptMeals, 1);
});

test('kykyemek.com okuyucusu İstanbul yedek düşmesini (fallback) reddeder, eşleşen ili alır', () => {
  const sampleHtml = `
    <h3 id="menuTitle">Bolu Kyk Kahvaltı Listesi</h3>
    <div class="card cardStyle">
      <p class="cardDate">12 Aralık 2026 Cumartesi</p>
      <p class="food-main-text">Haşlanmış Yumurta</p>
      <p class="food-main-text">Peynirli Börek <span class="slash-separator">/</span> Ispanaklı Börek</p>
      <p class="food-main-text underline">Al Götür Menü</p>
      <!--Kalori-->
      <span>650-850 kcal</span>
      <div class="cardFooter"></div>
    </div>
  `;
  // Bursa isterken başlıkta Bolu/İstanbul yazarsa boş dönmeli!
  assert.deepEqual(parseKykyemekHtml(sampleHtml, 'bursa', 'breakfast'), []);
  // Bolu isterken doğru ayrıştırmalı!
  const bolu = parseKykyemekHtml(sampleHtml, 'bolu', 'breakfast');
  assert.equal(bolu.length, 1);
  assert.equal(bolu[0].date, '2026-12-12');
  assert.equal(bolu[0].calories, 850);
  assert.deepEqual(bolu[0].items, ['Haşlanmış Yumurta', 'Peynirli Börek / Ispanaklı Börek']);
});

test('Manisa, Isparta, yurtmenu.net ve ogrenciyemek.com ayrıştırıcıları doğru çalışır', () => {
  const manisa = parseOnurkanJs(`const KYK_MENU_DATA = {
    "days": {
      "2026-12-02": {
        "dinner": {
          "energy": "1055–1235 kcal",
          "items": [
            { "name": "Tarhana çorba", "portion": "250 g" },
            { "name": "Yoğurt çorba", "portion": "250 g" },
            { "name": "Tavuk sote", "note": "Ana yemek · %80" },
            { "name": "Sebze graten", "note": "Ana yemek · %20" },
            { "name": "Pirinç pilavı" },
            { "name": "Su", "portion": "500 ml" },
            { "name": "Ekmek", "portion": "Çeyrek" }
          ]
        }
      }
    }
  };`);
  assert.equal(manisa.length, 1);
  assert.equal(manisa[0].calories, 1235);
  assert.deepEqual(manisa[0].items, ['Tarhana çorba / Yoğurt çorba', 'Tavuk sote / Sebze graten', 'Pirinç pilavı', '500 ml Su', 'Çeyrek Ekmek']);

  const isparta = parseIspartaJson(
    { '12-12': 'Cumartesi\nEzogelin Çorba / Yayla Çorbası\nTavuk Şinitzel\nPirinç Pilavı\nAyran' },
    ['2026-12-11', '2026-12-12']
  );
  assert.equal(isparta.length, 1);
  assert.equal(isparta[0].date, '2026-12-12');

  const ym = parseYurtmenuHtml(
    `<h1>Ankara</h1><p>Çarşamba, 2 Aralık 2026 için kahvaltı ve akşam yemeği verisi mevcut.</p>
     <article id="breakfast-card"><span class="menu-card-meta">675 kcal</span>
       <ul id="breakfast-menu"><li class="menu-item"><span>Haşlanmış Yumurta</span></li><li class="menu-item"><span>Simit</span></li></ul>
     </article>`,
    'ankara'
  );
  assert.equal(ym.length, 1);
  assert.equal(ym[0].calories, 675);

  const oy = parseOgrenciYemekCity(
    `<section class="s-sec"><h2>Ankara KYK menü bugün · 2 Aralık 2026 Çarşamba</h2>
       <div class="s-meal"><h3>🍳 KYK kahvaltı menüsü <span class="s-kcal">675 kcal</span></h3>
         <ul class="s-dishes"><li>Haşlanmış Yumurta</li><li>Simit</li></ul>
       </div>
     </section>`,
    'ankara',
    2026
  );
  assert.equal(oy.length, 1);
  assert.equal(oy[0].date, '2026-12-02');
});

test('robots.txt yorumlayıcı Allow:/ ve Disallow:/api/ kurallarını doğru uygular', () => {
  const groups = parseRobots('User-agent: *\nAllow: /\nDisallow: /api/\n');
  assert.equal(isRobotsAllowed(groups, 'YurtMenumBot', '/ankara?date=2026-12-02'), true);
  assert.equal(isRobotsAllowed(groups, 'YurtMenumBot', '/api/menus'), false);
});

test('Yeni aya geçişte (ör. Ocak 2027 ve Şubat 2027) pencere otomatik yenilenir ve eski ay temizlenir', () => {
  const decBase = makeSampleBase();
  decBase.to = '2026-12-31';
  decBase.menus['2026-12-30'] = {
    ankara: {
      breakfast: { items: ['Kaşarlı Tost', 'Zeytin'], calories: 680, source: 'kepce', url: 'https://kepce.org', confirmedBy: [] },
    },
  };

  // 1 Ocak 2027 günü: son 3 gün (29–31 Aralık) korunur, 2026-11-29 ve 2026-12-02 gibi eski günler düşer, hedef 31 Ocak olur
  const janAnalysis = analyzeMenus(decBase, '2027-01-01');
  assert.equal(janAnalysis.currentMonth, '2027-01');
  assert.equal(janAnalysis.from, '2026-12-29');
  assert.equal(janAnalysis.to, '2027-01-31');

  const { menus: janMenus } = mergeSafely({
    baseMenus: decBase,
    rawCandidates: [
      {
        source: 'kykyemek',
        citySlug: 'ankara',
        date: '2027-01-15',
        meal: 'dinner',
        items: ['Mercimek Çorbası', 'Tas Kebabı', 'Pirinç Pilavı'],
        calories: 1120,
        url: 'https://kykyemek.com',
      },
    ],
    sourceCatalog: SOURCE_CATALOG,
    generatedAt: '2027-01-01T06:17:00.000Z',
    targetFrom: janAnalysis.from,
    targetTo: janAnalysis.to,
  });

  assert.equal(janMenus.from, '2026-12-29');
  assert.equal(janMenus.to, '2027-01-31');
  assert.equal(janMenus.menus['2026-11-29'], undefined);
  assert.equal(janMenus.menus['2026-12-02'], undefined);
  assert.deepEqual(janMenus.menus['2026-12-30'].ankara.breakfast.items, ['Kaşarlı Tost', 'Zeytin']);
  assert.deepEqual(janMenus.menus['2027-01-15'].ankara.dinner.items, ['Mercimek Çorbası', 'Tas Kebabı', 'Pirinç Pilavı']);
  assert.deepEqual(verifyProtectedMealsIntact(decBase, janMenus, { from: janAnalysis.from, to: janAnalysis.to }), []);
  assert.deepEqual(validateMenusSchema(janMenus), []);

  // Şubat 2027 (28 gün) kontrolü
  const febAnalysis = analyzeMenus(janMenus, '2027-02-10');
  assert.equal(febAnalysis.from, '2027-02-01');
  assert.equal(febAnalysis.to, '2027-02-28');

  // Isparta eski yıl ("12-12" Cumartesi 2026 iken 2027-12-12 Pazar) koruması
  const staleIsparta = parseIspartaJson(
    { '12-12': 'Cumartesi\nEzogelin Çorba\nTavuk Şinitzel\nPirinç Pilavı' },
    ['2027-12-12']
  );
  assert.deepEqual(staleIsparta, []);
});

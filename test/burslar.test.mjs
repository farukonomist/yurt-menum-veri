import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { cleanTitle, mergeScholarships, sameOrg, usableLink } from '../lib/burs/birlestir.mjs';
import { parseGuncelDetail, parseGuncelList } from '../lib/burs/guncelEgitim.mjs';
import { fixTitleCased, levelsIn, monthsIn, sentenceCase } from '../lib/burs/metin.mjs';
import { parseMicrofonDetail, parseMicrofonList } from '../lib/burs/microfon.mjs';
import { collectSites } from '../lib/burs/topla.mjs';
import { checkScholarships, describeScholarship } from '../lib/burslar.mjs';

// Sadece elle yazılan liste denetlenir. Sitelerden gelen veri bu testlere girmez: npm test menü toplamasının kapısı,
// burs sitesindeki bir değişiklik menüleri durdurmasın (o veriyi yazmadan önce scripts/burslar.mjs denetler).
const file = JSON.parse(readFileSync(new URL('../burslar/elle.json', import.meta.url), 'utf8'));

const sample = (change = {}) => ({
  version: 1,
  updatedAt: '2026-12-21',
  scholarships: [
    {
      id: 'ornek-burs', name: 'Örnek burs', org: 'Örnek Vakfı', levels: ['lisans'], who: ['Herkes.'], amount: null,
      periods: [], applyUrl: 'https://ornek.org/burs', checkedAt: '2026-12-21', ...change,
    },
  ],
});

describe('burs listesi', () => {
  it('elle yazılan listede sorun yok', () => {
    assert.deepEqual(checkScholarships(file), []);
  });

  it('eksik ve hatalı alanları yakalar', () => {
    assert.deepEqual(checkScholarships(sample()), []);
    for (const change of [
      { id: 'Örnek Burs' }, { name: '' }, { levels: ['lise'] }, { months: [13] }, { source: 'yok' }, { who: [] }, { amount: '' },
      { applyUrl: 'http://ornek.org' }, { applyUrl: 'ornek.org' }, { checkedAt: '21.12.2026' }, { tutar: 'yazım hatası' },
      { checkedAt: '2026-12-22' },
      { periods: [{ from: '2026-10-31', to: '2026-10-22' }] },
      { periods: [{ from: '2026-10-05', to: '2026-10-27', toTime: '25:00' }] },
      { periods: [{ from: '2026-10-05', to: '2026-10-27' }, { from: '2026-03-02', to: '2026-03-24' }] },
    ]) {
      assert.equal(checkScholarships(sample(change)).length, 1, JSON.stringify(change));
    }
  });

  it('aynı kimlik iki kez olamaz', () => {
    const twice = sample();
    twice.scholarships.push(twice.scholarships[0]);
    assert.deepEqual(checkScholarships(twice), ['ornek-burs: id iki kez var']);
  });

  it('durumu ve kontrol yaşını yazar', () => {
    const [item] = sample({ periods: [{ from: '2027-01-05', to: '2027-01-20' }] }).scholarships;
    assert.match(describeScholarship(item, '2026-12-25'), /^ {5}ornek-burs: 2027-01-05 tarihinde açılıyor; 4 gün/);
    assert.match(describeScholarship(item, '2027-01-20'), /AÇIK, son gün 2027-01-20/);
    assert.match(describeScholarship(item, '2027-03-01'), /^ESKİ .*kapandı \(2027-01-05 – 2027-01-20\)/);
  });
});

describe('burs sitelerini okuma', () => {
  const next = (pageProps) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps } })}</script>`;
  const ad = (change = {}) => ({
    formIdentityNumber: '104188', title: 'Armaş Yaşam Bursu 2026-2027', company: 'Armaş Vakfı', amount: '13500,00',
    currency: { id: 'Try' }, applyMounts: '9 Ay (Ekim-Haziran)', startDate: '2026-10-19T08:45:31Z', dueDate: '2026-10-31T23:59:31Z',
    ...change,
  });
  const list = (...ads) =>
    parseMicrofonList(ads.map((item) => `<a href="/scholarship/burs-${item.formIdentityNumber}">x</a>`).join('') + next({ ssrAds: ads }));

  it('Microfon listesi: tutar, tarih, saat; bilinmeyen tutar null', () => {
    assert.deepEqual(list(ad()), [
      {
        id: 'mf-104188', url: 'https://microfon.co/scholarship/burs-104188', title: 'Armaş Yaşam Bursu 2026-2027', org: 'Armaş Vakfı',
        amount: '13.500 TL, 9 ay', period: { from: '2026-10-19', to: '2026-10-31' },
      },
    ]);
    const [other] = list(ad({ company: 'Microfon Topluluğu', amount: '0,00', currency: { id: 'Unknown' }, dueDate: '2026-10-25T17:00:00Z' }));
    assert.equal(other.org, null);
    assert.equal(other.amount, null);
    assert.equal(other.period.toTime, '17:00');
  });

  it('Microfon listesi: yurt dışı ve yabancı para birimli ilanlar, tekrarlar alınmaz', () => {
    assert.equal(list(ad(), ad(), ad({ formIdentityNumber: '2', currency: { id: 'Usd' } }), ad({ formIdentityNumber: '3', title: 'CSU Scholarship' })).length, 1);
  });

  const detail = (form, education = {}) =>
    parseMicrofonDetail(next({
      advertisementDataServer: { form: { scopeType: { id: 'Domestic' }, amount: '0,00', applicationConditions: '', linkedUrl: '', ...form } },
      formEducationsServer: JSON.stringify({ schoolTypes: [{ id: 'StateUniversity' }], steps: [{ name: 'Ön Lisans' }, { name: 'Lisans' }], ...education }),
    }));

  it('Microfon ilanı: şartlar ilk bölümden, sayıyla başlayan şart bozulmadan; aylık tutar', () => {
    const result = detail({
      amount: '13500,00', explanation: '<p>Aylık 13.500 TL burs desteği sağlanır.</p>', linkedUrl: 'https://ornek.org/burs',
      applicationConditions: '<h2>Koşullar</h2><ul><li>25 yaşını geçmemiş olmak,</li><li>1. T.C. vatandaşı olmak</li><li>Bilgi: 0212 555 44 33</li></ul><h2>Belgeler</h2><ul><li>Öğrenci belgesi</li></ul>',
    });
    assert.deepEqual(result, {
      domestic: true, levels: ['onlisans', 'lisans'], who: ['25 yaşını geçmemiş olmak', 'T.C. vatandaşı olmak'], monthly: true,
      applyUrl: 'https://ornek.org/burs',
    });
    assert.equal(detail({ amount: '13500,00', explanation: 'Yılda 13.500 TL' }).monthly, false);
    assert.deepEqual(
      detail({
        applicationConditions:
          '<p>ÖRNEK EĞİTİM VAKFI BURS KOŞULLARI</p><p>Hazırlık, 1., 2. ve 3. sınıflara verilir.</p><p>T.C. vatandaşı olan,2. 24 yaşını tamamlamamış,3. Lisans okuyan öğrenciler</p><ul><li>Öğrenci Belgesi (e-devletten alınabilir)</li><li>Maddi Desteğe İhtiyaç Duymak</li><li>Ege Üniversitesi</li><li>Gazi Üniversitesi</li></ul>',
      }).who,
      ['Hazırlık, 1., 2. ve 3. sınıflara verilir.', 'T.C. vatandaşı olan', '24 yaşını tamamlamamış', 'Lisans okuyan öğrenciler', 'Maddi desteğe ihtiyaç duymak', 'Ege Üniversitesi, Gazi Üniversitesi']
    );
    assert.deepEqual(detail({}, { steps: [{ id: 'Graduate', name: 'Mezun' }, { id: 'Doctorate', name: 'Doktora' }] }).levels, ['yukseklisans', 'doktora']);
    assert.equal(detail({}, { schoolTypes: [{ id: 'OverseasUniversity' }] }).domestic, false);
  });

  const guncel = (...items) =>
    parseGuncelList(`<div class="reading">${items
      .map(([name, slug, ...lines]) => `<p><strong>${name}</strong><br>${lines.join('<br>')}<br><strong>Detaylar <a href="https://www.guncel-egitim.org/${slug}/">Linkte</a></strong></p>`)
      .join('')}</div>`);

  it('Güncel Eğitim listesi: düzey, aylar, düzgün cümle; sadece liseye burs veren alınmaz', () => {
    assert.deepEqual(
      guncel(
        ['Atlas Sağlık Vakfı', 'atlas', 'Atlas Sağlık Eğitim Vakfı Bursu İzmir’deki Lisans Öğrencilerine Verilmektedir.', 'Eğitim Seviyesi: Ön Lisans, Lisans', 'Başvuru Zamanı: Ağustos – Eylül'],
        ['Lise Vakfı', 'lise', 'Eğitim Seviyesi: Lise', 'Başvuru Zamanı: Eylül']
      ),
      [
        {
          id: 'ge-atlas', url: 'https://www.guncel-egitim.org/atlas/', name: 'Atlas Sağlık Vakfı', levels: ['onlisans', 'lisans'], months: [8, 9],
          who: ['Atlas Sağlık Eğitim Vakfı bursu İzmir’deki lisans öğrencilerine verilmektedir.'],
        },
      ]
    );
  });

  it('Güncel Eğitim yazısı: kurumun adresi (sosyal medya ve PDF değil), yeni başvuru alınmıyor bilgisi', () => {
    const page = (text) => `<div class="reading">${text}<a href="https://www.instagram.com/x">i</a><a href="https://vakif.org/a.pdf">p</a><a href="https://vakif.org/burs">b</a></div>`;
    assert.deepEqual(parseGuncelDetail(page('')), { applyUrl: 'https://vakif.org/burs', paused: false });
    assert.equal(parseGuncelDetail(page('Bu Dönem Yeni Başvuru Alınmayacaktır.')).paused, true);
  });

  it('metin yardımcıları', () => {
    assert.deepEqual(levelsIn('Lisansüstü'), ['yukseklisans', 'doktora']);
    assert.deepEqual(levelsIn('Yüksek Lisans'), ['yukseklisans']);
    assert.deepEqual(monthsIn('Ağustos – Eylül'), [8, 9]);
    for (const [text, expected] of [
      ['T.C. Vatandaşı Olmak', 'T.C. vatandaşı olmak'],
      ['Ailesinin Gelir Durumu Maddi Desteğe İhtiyaç Duyacak Düzeyde Olmak', 'Ailesinin gelir durumu maddi desteğe ihtiyaç duyacak düzeyde olmak'],
      ['İstanbul’da Yer Alan Üniversitelerde Okumak (Kredi Ve Yurtlar Kurumu Kredisi Hariç)', 'İstanbul’da yer alan üniversitelerde okumak (Kredi ve Yurtlar Kurumu kredisi hariç)'],
      ['15 Eylül – 15 Ekim Tarihleri Arasında Başvurmak', '15 Eylül – 15 Ekim tarihleri arasında başvurmak'],
      ['Tıp Fakültesi öğrencisi olmak', 'Tıp Fakültesi öğrencisi olmak'],
    ])
      assert.equal(fixTitleCased(text), expected);
    assert.equal(sentenceCase('Vakıf Canan Bayraktar Adına Öğrencilere Burs Vermektedir.'), 'Vakıf Canan Bayraktar Adına öğrencilere burs vermektedir.');
    assert.equal(cleanTitle('Köksal Eğitim Vakfı Burs Başvurusu 2026 -2027'), 'Köksal Eğitim Vakfı Bursu');
  });
});

describe('burs listesini birleştirme', () => {
  const manual = { covers: ['türk eğitim vakfı'], skip: { 'ge-atla': 'neden' }, scholarships: sample().scholarships };
  const ad = (id, title, org, change = {}) => ({
    id: `mf-${id}`, url: `https://microfon.co/scholarship/${id}`, title, org, amount: null, period: { from: '2026-10-01', to: '2026-10-16' },
    detail: { domestic: true, levels: ['lisans'], who: ['Ortak şart', `Şart ${id}`], monthly: false, applyUrl: null }, detailAt: '2026-12-22', ...change,
  });
  const org = (slug, name, change = {}) => ({
    id: `ge-${slug}`, url: `https://www.guncel-egitim.org/${slug}/`, name, levels: ['lisans'], months: [9], who: ['Açıklama.'],
    detail: { applyUrl: `https://${slug}.org/`, paused: false }, detailAt: '2026-12-22', ...change,
  });
  const merge = (ads, orgs) =>
    mergeScholarships({
      manual, today: '2026-12-22',
      sites: { sites: { microfon: { readAt: '2026-12-22', items: ads }, guncelegitim: { readAt: '2026-12-21', items: orgs } } },
    });

  it('aynı kurumun aynı dönemdeki ilanları tek satır; adresi öteki siteden', () => {
    const list = merge(
      [
        ad('1', 'Sabancı Vakfı Bursu Marmara Üniversitesi', 'Hacı Ömer Sabancı Vakfı', { amount: '12.000 TL, 10 ay' }),
        ad('2', 'Sabancı Vakfı Bursu Çukurova Üniversitesi', 'Hacı Ömer Sabancı Vakfı', { amount: '12.000 TL, 10 ay' }),
      ],
      [org('sabanci', 'Sabancı Vakfı'), org('tev', 'TEV Türk Eğitim Vakfı'), org('atla', 'Atlanan Vakıf'), org('nef', 'Nef Vakfı')]
    );
    assert.deepEqual(checkScholarships(list), []);
    assert.deepEqual(list.scholarships.map((item) => item.id), ['ornek-burs', 'mf-1', 'ge-nef']);
    const [, sabanci, nef] = list.scholarships;
    assert.equal(sabanci.name, 'Hacı Ömer Sabancı Vakfı Bursu');
    assert.deepEqual(sabanci.who, ['Ortak şart', 'Açıklama.']);
    assert.equal(sabanci.applyUrl, 'https://sabanci.org/');
    assert.equal(sabanci.termsUrl, 'https://microfon.co/scholarship/1');
    assert.deepEqual([nef.name, nef.months, nef.periods], ['Nef Vakfı Bursu', [9], []]);
  });

  it('eski ve yurt dışı ilanlar düşer; yeni başvuru almayan kurum ay yerine bunu yazar', () => {
    const abroad = ad('3', 'Yurt dışı bursu', 'A Vakfı');
    abroad.detail = { ...abroad.detail, domestic: false };
    const list = merge(
      [ad('4', 'Eski Vakfı Bursu', null, { period: { from: '2025-09-01', to: '2025-10-01' } }), abroad],
      [org('kizilay', 'Kızılay Bursu', { detail: { applyUrl: null, paused: true } })]
    );
    const [, kizilay, ...rest] = list.scholarships;
    assert.equal(rest.length, 0);
    assert.equal(kizilay.when, 'Bu dönem yeni başvuru alınmıyor');
    assert.equal(kizilay.months, undefined);
    assert.equal(kizilay.applyUrl, 'https://www.guncel-egitim.org/kizilay/');
    assert.equal(kizilay.termsUrl, undefined);
  });

  it('geri ödenen destek kredi diye yazar; açıklamadaki düzeyler eklenir', () => {
    const [, kredi] = merge([], [org('kredi', 'Örnek Vakfı', { who: ['Vakıf lisans ve yüksek lisans öğrencilerine geri ödemeli öğrenim kredisi vermektedir.'] })]).scholarships;
    assert.equal(kredi.name, 'Örnek Vakfı öğrenim kredisi');
    assert.deepEqual(kredi.levels, ['lisans', 'yukseklisans']);
  });

  it('kurumun adresi: https, izleme eki yok, geçen yılların duyurusu ve açılmayan adres yok', () => {
    const link = (href, today = '2026-12-22') => usableLink(href, { today, deadLinks: ['https://b.org/yok'] });
    assert.equal(link('https://a.org/basvuru?ref=guncel-egitim'), 'https://a.org/basvuru');
    assert.equal(link('https://a.org/burs-2026-2027'), 'https://a.org/burs-2026-2027');
    assert.equal(link('https://a.org/2025/09/01/2025-2026-burs'), 'https://a.org/');
    assert.equal(link('https://a.org/2026/09/burs', '2027-02-01'), 'https://a.org/2026/09/burs');
    for (const href of ['http://a.org/', 'https://b.org/yok', null]) assert.equal(link(href), null);
  });

  it('aynı kurum mu? ortak il adı ya da "eğitim vakfı" yetmez', () => {
    for (const [a, b] of [['KEV Köksal Eğitim Vakfı', 'Köksal Eğitim Vakfı'], ['Dent Group', 'Dentgroup Eğitim Bursu'], ['İstanbul Ticaret Odası', 'İstanbul Ticaret Odası Bursu']])
      assert.equal(sameOrg(a, b), true, `${a} = ${b}`);
    for (const [a, b] of [['İstanbul Vakfı', 'İstanbul Ticaret Odası'], ['Güney Eğitim Vakfı', 'Köksal Eğitim Vakfı'], ['Çağdaş Eğitim Vakfı', 'Ege Çağdaş Eğitim Vakfı'], ['Eğitim Vakfı', 'Sağlık Vakfı']])
      assert.equal(sameOrg(a, b), false, `${a} ≠ ${b}`);
  });
});

describe('burs sitelerini toplama', () => {
  const http = (body) => ({ get: async () => (body ? { ok: true, body } : { ok: false, reason: 'HTTP 500' }) });

  it('okunamayan ya da boşalan site eski kaydını korur ve sorun yazar', async () => {
    const old = { sites: { microfon: { readAt: '2026-12-20', items: [{ id: 'mf-1' }] }, guncelegitim: { readAt: '2026-12-20', items: [{ id: 'ge-a' }] } } };
    for (const body of [null, '<html></html>']) {
      const { file: next, problems } = await collectSites({ old, http: http(body), today: '2026-12-22' });
      assert.deepEqual(next.sites, old.sites);
      assert.equal(next.triedAt, '2026-12-22');
      assert.equal(problems.length, 2);
    }
  });
});

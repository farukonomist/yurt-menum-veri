// Elle yazılan burslarla (burslar/elle.json) sitelerden okunanları (burslar/siteler.json) tek listeye çevirir:
//  - Elle yazılan burs hep esastır; `covers` ile işaret ettiği kurumlar sitelerden bir daha alınmaz.
//  - Microfon'daki ilanların kesin tarihi var; aynı kurumun aynı dönemdeki ilanları (üniversite üniversite açılanlar) tek
//    satır olur. Güncel Eğitim'de aylar var; kurum Microfon'da da varsa sadece eksik kalanı (kurumun adresi, düzey) tamamlar.
//  - Bilinmeyen tutar null, bilinmeyen tarih boş kalır; ay bilgisi `months`'a yazılır, tarih gibi gösterilmez.
import { CITIES, foldTurkish } from '../cities.mjs';
import { addDays } from '../dates.mjs';
import { LEVELS } from '../burslar.mjs';
import { SITES } from './topla.mjs';
import { clean, levelsIn, titleCase, words } from './metin.mjs';

/** Bu kadar gün önce kapanmış ilan listeden düşer (yeni dönemin ilanı ayrı gelir). */
const KEEP_CLOSED_DAYS = 330;

const GENERIC = new Set(
  `vakfi vakif dernegi dernek odasi kurumu birligi bursu burslari burs programi programlari destek destekleri destegi egitim
  egitime kultur saglik yardim yardimlasma dayanisma ve ile icin turkiye turk genclik holding sirketi universite universiteli
  yuksek lisans lisansustu ogrenim uluslararasi hizmet tek`.split(/\s+/)
);
// Tek başına kurumu tanıtmayan kelimeler: il ve bölge adları, "çağdaş" gibi birçok kurumda geçenler.
const WEAK_WORDS = new Set([...CITIES.map((city) => foldTurkish(city.name)), 'cagdas', 'anadolu', 'ege', 'ilim']);

/** Kurumu tanıtan kelimeler: "KEV Köksal Eğitim Vakfı" → ["kev", "koksal"] */
const keyWords = (name) => [...new Set(words(name).filter((word) => !GENERIC.has(word) && !/^20\d\d$/.test(word)))];

/** İki ad aynı kurum mu? Biri ötekinin bütün ayırt edici kelimelerini taşımalı; ortak kelime sadece il adıysa sayılmaz (`WEAK_WORDS`). */
export function sameOrg(a, b) {
  const [x, y] = [keyWords(a), keyWords(b)].sort((p, q) => p.length - q.length);
  if (x.length === 0) return false;
  if (x.join('') === y.join('')) return true;
  return x.every((word) => y.includes(word)) && x.some((word) => !WEAK_WORDS.has(word) && (word.length > 3 || x.length > 1));
}

/** İlan adından yıl ve "başvurusu" gibi fazlalıklar atılır: "Köksal Eğitim Vakfı Burs Başvurusu 2026 -2027" → "… Bursu" */
export function cleanTitle(title) {
  return titleCase(
    clean(title)
      .replace(/\b20\d\d\s*[-–]\s*20\d\d(\s+(Akademik Yılı|Dönemi|Yılı))?|\b20\d\d\b/gi, ' ')
      .replace(/Burs(u|ları)? Başvuru(su|ları)/gi, 'Bursu')
      .replace(/\(\s*\)/g, ' ')
      .replace(/^[\s-–]+|[\s-–]+$/g, '')
  );
}

const orgFromTitle = (title) =>
  /^(.*?(?:Vakfı|Derneği|Odası|Birliği|Fonu|Hareketi Derneği))(\s|$)/.exec(title)?.[1] ??
  title.replace(/\s+(Eğitim )?(Bursu|Bursları|Burs Programı).*$/, '');

const NAMES_AID = /(^|\s)(burs|bursu|bursları|desteği|destekleri|programı|kredisi|yardımı|fonu)(\s|$)/;
/** Adın sonunda ne olduğu yazsın: "Nef Vakfı" → "Nef Vakfı Bursu" */
const withBurs = (name) => (NAMES_AID.test(name.toLocaleLowerCase('tr-TR')) ? name : `${name} Bursu`);
/** Aynı şartın iki yazılışı ("…vatandaşı olmak" / "…vatandaşı olması.") aynı sayılsın. */
const conditionKey = (line) => foldTurkish(line).replace(/(olmak|olmasi)?\.?$/, '');

/**
 * Kurumun adresi, kullanılabilir hâliyle: sadece https; izleme eki (`?ref=`) atılır; geçen öğretim yıllarının
 * duyurusuna giden adres yerine kurumun ana sayfası; `deadLinks`'teki (açılmayan) adresler alınmaz.
 */
export function usableLink(href, { today, deadLinks = [] }) {
  if (!href?.startsWith('https://') || deadLinks.includes(href)) return null;
  const url = new URL(href);
  if (url.searchParams.has('ref')) url.searchParams.delete('ref');
  const [year, month] = today.split('-').map(Number);
  const schoolYear = month >= 7 ? year : year - 1;
  const years = (url.pathname.match(/(?<!\d)20[12]\d(?!\d)/g) ?? []).map(Number);
  return years.length > 0 && Math.min(...years) < schoolYear ? `${url.origin}/` : url.href;
}

const sortLevels = (levels) => LEVELS.filter((level) => levels.includes(level));

function groupMicrofon(items, today, link) {
  const oldest = addDays(today, -KEEP_CLOSED_DAYS);
  const groups = new Map();
  for (const item of items) {
    if (!item.detail?.domestic || item.period.to < oldest) continue;
    const title = cleanTitle(item.title);
    const org = titleCase(item.org ?? orgFromTitle(title));
    // Tutarı da son günü de aynıysa tek burs; tutar bilinmiyorsa ayrı burslar olabilir, birleştirilmez.
    const key = item.amount ? [foldTurkish(org), item.amount, item.period.to].join('|') : item.id;
    if (!groups.has(key)) groups.set(key, { org, ads: [] });
    groups.get(key).ads.push({ ...item, title });
  }
  return [...groups.values()].map(({ org, ads }) => {
    const [first] = ads.sort((a, b) => a.title.length - b.title.length); // en kısa ad, en genel ilan
    const single = ads.length === 1;
    const official = single ? link(first.detail.applyUrl) : null;
    // Düzeyi seçilmemiş ilanda düzey adında ya da şartlarında yazar.
    const levels = [ads.flatMap((ad) => ad.detail.levels), levelsIn(first.title), levelsIn(first.detail.who.join(' ')), ['lisans']];
    return {
      id: first.id,
      name: single ? withBurs(first.title) : withBurs(org),
      org,
      levels: sortLevels(levels.find((list) => list.length > 0)),
      // Birkaç ilan birleşince sadece hepsinde yazan şartlar kalır.
      who: first.detail.who.filter((line) => ads.every((ad) => ad.detail.who.some((other) => conditionKey(other) === conditionKey(line)))),
      amount: ads.some((ad) => ad.detail.monthly) ? first.amount?.replace(' TL', ' TL/ay') : first.amount,
      periods: [{ ...first.period, from: ads.map((ad) => ad.period.from).sort()[0] }],
      applyUrl: official ?? first.url,
      page: first.url,
      official: official !== null,
      source: 'microfon',
    };
  });
}

/**
 * @param {{ manual: object, sites: object, today: string }} input elle.json, siteler.json, bugün
 * @returns uygulamanın indirdiği dosya (burslar/burslar.json)
 */
export function mergeScholarships({ manual, sites, today }) {
  const covered = manual.covers.map(foldTurkish);
  const isCovered = (...names) => {
    const text = ` ${names.filter(Boolean).map((name) => words(name).join(' ')).join(' ')} `;
    return covered.some((phrase) => text.includes(` ${phrase} `));
  };
  const link = (href) => usableLink(href, { today, deadLinks: manual.deadLinks });
  const skipped = new Set(Object.keys(manual.skip));
  const itemsOf = (id) => (sites.sites[id]?.items ?? []).filter((item) => !skipped.has(item.id));

  const ads = groupMicrofon(itemsOf('microfon'), today, link).filter((item) => !isCovered(item.name, item.org));
  const listed = [];
  for (const item of itemsOf('guncelegitim')) {
    if (isCovered(item.name)) continue;
    const official = link(item.detail?.applyUrl);
    const name = cleanTitle(item.name);
    const same = ads.filter((ad) => sameOrg(ad.org, name));
    for (const ad of same) {
      if (!ad.official && official && same.length === 1) ad.applyUrl = official;
      if (ad.who.length < 2) ad.who = [...ad.who, ...item.who];
    }
    if (same.length > 0) continue;
    listed.push({
      id: item.id,
      // Geri ödenen destek burs diye görünmesin.
      name: /geri ödemeli/i.test(item.who.join(' ')) ? `${name} öğrenim kredisi` : withBurs(name),
      org: name.replace(/\s+(Eğitim )?(Bursu|Bursları)$/, ''),
      levels: sortLevels([...item.levels, ...levelsIn(item.who.join(' '))]),
      who: item.who,
      amount: null,
      periods: [],
      ...(item.detail?.paused ? { when: 'Bu dönem yeni başvuru alınmıyor' } : item.months.length > 0 ? { months: item.months } : {}),
      applyUrl: official ?? item.url,
      page: item.url,
      source: 'guncelegitim',
    });
  }

  // Sitedeki sayfa ikinci bağlantı olur ("Şartların tamamı"): satırlar kısaltılmış olabilir, kurumun adresi de değişebilir.
  const publish = ({ official: _, page, ...item }) => (item.applyUrl === page ? item : { ...item, termsUrl: page });

  return {
    version: 1,
    updatedAt: today,
    sources: Object.fromEntries(
      SITES.filter(({ id }) => sites.sites[id]?.readAt).map(({ id, name, url }) => [id, { name, url, readAt: sites.sites[id].readAt }])
    ),
    scholarships: [...manual.scholarships, ...[...ads, ...listed].map(publish)],
  };
}

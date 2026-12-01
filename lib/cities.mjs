// Türkiye'nin 81 ili. Kısa adlar (slug) uygulamadakiyle birebir aynıdır;
// bütün kaynakların il adları buradaki kısa adlara çevrilir.

/** [kısa ad, il adı] */
const CITY_ROWS = [
  ['adana', 'Adana'], ['adiyaman', 'Adıyaman'], ['afyonkarahisar', 'Afyonkarahisar'],
  ['agri', 'Ağrı'], ['aksaray', 'Aksaray'], ['amasya', 'Amasya'], ['ankara', 'Ankara'],
  ['antalya', 'Antalya'], ['ardahan', 'Ardahan'], ['artvin', 'Artvin'], ['aydin', 'Aydın'],
  ['balikesir', 'Balıkesir'], ['bartin', 'Bartın'], ['batman', 'Batman'], ['bayburt', 'Bayburt'],
  ['bilecik', 'Bilecik'], ['bingol', 'Bingöl'], ['bitlis', 'Bitlis'], ['bolu', 'Bolu'],
  ['burdur', 'Burdur'], ['bursa', 'Bursa'], ['canakkale', 'Çanakkale'], ['cankiri', 'Çankırı'],
  ['corum', 'Çorum'], ['denizli', 'Denizli'], ['diyarbakir', 'Diyarbakır'], ['duzce', 'Düzce'],
  ['edirne', 'Edirne'], ['elazig', 'Elazığ'], ['erzincan', 'Erzincan'], ['erzurum', 'Erzurum'],
  ['eskisehir', 'Eskişehir'], ['gaziantep', 'Gaziantep'], ['giresun', 'Giresun'],
  ['gumushane', 'Gümüşhane'], ['hakkari', 'Hakkâri'], ['hatay', 'Hatay'], ['igdir', 'Iğdır'],
  ['isparta', 'Isparta'], ['istanbul', 'İstanbul'], ['izmir', 'İzmir'],
  ['kahramanmaras', 'Kahramanmaraş'], ['karabuk', 'Karabük'], ['karaman', 'Karaman'],
  ['kars', 'Kars'], ['kastamonu', 'Kastamonu'], ['kayseri', 'Kayseri'],
  ['kirikkale', 'Kırıkkale'], ['kirklareli', 'Kırklareli'], ['kirsehir', 'Kırşehir'],
  ['kilis', 'Kilis'], ['kocaeli', 'Kocaeli'], ['konya', 'Konya'], ['kutahya', 'Kütahya'],
  ['malatya', 'Malatya'], ['manisa', 'Manisa'], ['mardin', 'Mardin'], ['mersin', 'Mersin'],
  ['mugla', 'Muğla'], ['mus', 'Muş'], ['nevsehir', 'Nevşehir'], ['nigde', 'Niğde'],
  ['ordu', 'Ordu'], ['osmaniye', 'Osmaniye'], ['rize', 'Rize'], ['sakarya', 'Sakarya'],
  ['samsun', 'Samsun'], ['sanliurfa', 'Şanlıurfa'], ['siirt', 'Siirt'], ['sinop', 'Sinop'],
  ['sivas', 'Sivas'], ['sirnak', 'Şırnak'], ['tekirdag', 'Tekirdağ'], ['tokat', 'Tokat'],
  ['trabzon', 'Trabzon'], ['tunceli', 'Tunceli'], ['usak', 'Uşak'], ['van', 'Van'],
  ['yalova', 'Yalova'], ['yozgat', 'Yozgat'], ['zonguldak', 'Zonguldak'],
];

/** @type {ReadonlyArray<{ slug: string, name: string }>} */
export const CITIES = Object.freeze(CITY_ROWS.map(([slug, name]) => Object.freeze({ slug, name })));

export const CITY_SLUGS = new Set(CITIES.map((city) => city.slug));

const CITY_NAMES = new Map(CITIES.map((city) => [city.slug, city.name]));

/** "istanbul" → "İstanbul" */
export function cityName(slug) {
  return CITY_NAMES.get(slug) ?? null;
}

const FOLD = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', â: 'a', î: 'i', û: 'u' };

/**
 * Türkçe harfleri sadeleştirip küçük harfe çevirir: "Şanlıurfa" → "sanliurfa", "İZMİR" → "izmir".
 * Karşılaştırma ve arama için kullanılır.
 */
export function foldTurkish(text) {
  return String(text)
    .replace(/I/g, 'ı')
    .replace(/İ/g, 'i')
    .toLowerCase()
    .replace(/̇/g, '') // bazı yazılarda "i" üstüne eklenen ayrı nokta
    .replace(/[ıüğşöçâîû]/g, (ch) => FOLD[ch] ?? ch)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Kaynaklarda görülen eski ya da kısa il adları. */
const ALIASES = {
  afyon: 'afyonkarahisar',
  antep: 'gaziantep',
  maras: 'kahramanmaras',
  kmaras: 'kahramanmaras',
  urfa: 'sanliurfa',
  icel: 'mersin',
  izmit: 'kocaeli',
  adapazari: 'sakarya',
};

const SLUG_BY_KEY = new Map();
for (const city of CITIES) {
  SLUG_BY_KEY.set(city.slug, city.slug);
  SLUG_BY_KEY.set(foldTurkish(city.name).replace(/[^a-z]/g, ''), city.slug);
}
for (const [alias, slug] of Object.entries(ALIASES)) SLUG_BY_KEY.set(alias, slug);

/**
 * Bir kaynağın il adını ya da kısa adını bizim kısa adımıza çevirir.
 * "Hakkari", "hakkari", "HAKKÂRİ" → "hakkari"; "Kahramanmaraş", "k-maras" → "kahramanmaras".
 * Tanınmayan adlar için null döner (o kayıt kullanılmaz).
 */
export function toCitySlug(nameOrSlug) {
  if (typeof nameOrSlug !== 'string') return null;
  const key = foldTurkish(nameOrSlug).replace(/[^a-z]/g, '');
  return SLUG_BY_KEY.get(key) ?? null;
}

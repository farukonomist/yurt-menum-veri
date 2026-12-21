// Burs okuyucularının ortak metin işleri.
import { CITIES, foldTurkish } from '../cities.mjs';

export const clean = (text) => String(text ?? '').replace(/[\s\u00a0]+/g, ' ').trim();
const lower = (text) => text.toLocaleLowerCase('tr-TR');
const upperFirst = (text) => (text ? text[0].toLocaleUpperCase('tr-TR') + text.slice(1) : text);

export const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];

/** "Ağustos – Eylül – Ekim" → [8, 9, 10] */
export function monthsIn(text) {
  const words = lower(clean(text)).split(/[^a-zçğıöşü]+/);
  return MONTHS.flatMap((month, index) => (words.includes(month) ? [index + 1] : []));
}

/** Yazıda geçen düzeyler: "Ön Lisans, Lisansüstü" → onlisans, yukseklisans, doktora */
export function levelsIn(text) {
  const value = lower(clean(text));
  // "lisans" tek başına aranırken ön lisans, yüksek lisans ve lisansüstü sayılmasın.
  const bare = value.replace(/ön ?lisans|yüksek ?lisans|lisansüstü/g, ' ');
  return [
    ['onlisans', /ön ?lisans/.test(value)],
    ['lisans', /lisans/.test(bare)],
    ['yukseklisans', /yüksek ?lisans|lisansüstü/.test(value)],
    ['doktora', /doktora|lisansüstü/.test(value)],
  ].flatMap(([level, found]) => (found ? [level] : []));
}

// Cümle içinde küçük yazılacak sıradan kelimeler. Listede olmayan kelime (özel ad olabilir) olduğu gibi kalır.
const COMMON = new Set(
  `ve veya ya yada da de ile için ise bir her olarak olan olup olmayan göre üzere arasında içinde birlikte sadece sahip sahibi
  burs bursu bursları burslar öğrenci öğrenciye öğrenciler öğrencilere öğrencileri öğrencilerine öğrencisi öğrencilerin
  üniversite üniversiteye üniversiteler üniversitelere üniversitelerin üniversitelerde üniversitelerdeki üniversitelerinde
  üniversitelerindeki üniversiteli fakülte fakültesi fakültelerinde fakültelerindeki bölüm bölümleri bölümlerdeki
  bölümlerde bölümlerinde bölümlerindeki program programı programları programlarında programlarındaki programından programıdır
  ön lisans lisansüstü yüksek yükseköğretim yükseköğrenim öğrenim öğretim öğretimde orta ortaöğretim ilköğretim ilkokul ortaokul
  lise lisesi meslek mesleki okul okulu okullara doktora tezli örgün eğitim eğitime eğitimde eğitimini kademesindeki
  kademesinden seviyesi seviyesindeki sınıf sınıfta birinci okuyan okuyor gören gösteren duyan eden giren doğan tamamlayan
  bulunan kayıtlı belirli belirtilen ödenir ödenen ödenmek ödemeli ödemesiz geri karşılıksız kredisi kredi tek seferde maddi
  manevi destek desteği desteğe ihtiyaç ihtiyacı başarı başarılı üstün durumu iyi öncelikli engelli kız erkek yabancı uyruklu
  vatandaşı devlet vakıf dernek kurum şirket belediye il ili ilinde ilindeki ilçe sınırları sınırlarında sınırlarındaki yurt içi
  içindeki içerisindeki dışı genel geneli ikamet hangi birine alanı alanında alanlarında alanlarındaki kapsamındaki kurumlarında
  faaliyet sanat güzel sosyal bilimler bilimleri kültür kültürel toplumsal sağlık tıp hukuk mühendislik eczacılık diş hekimliği
  spor sporcu başvuru başvurular başvuruları başvurusu başvurular tarihleri çoğunlukla farklı açılabilmektedir ayında aylarında
  ayın alınmaktadır online ilan edilmektedir merkez şubeleri aracılığıyla yönelik yöneliktir vermektedir verilmektedir veriyor
  verecek verilecek oluşuyor giriş yılında kurulan kurduğu sınavında sıralamasında ilk bin lirası yeni yenilikçi çözümler
  üreten üretebilecek kamuya açık fonu velisi çalışanı çalışanları araştırmacı araştırma insan ofislerine karşılığı
  kalkınmada iller tercih alanları elçileri geleceğe sanatlar`.split(/\s+/)
);
const INSTITUTION = /^(vakfı|derneği|odası|kurumu|birliği|kooperatifi|müdürlüğü|holding|belediyesi|enstitüsü|cemiyeti|bakanlığı)$/;
// Kurum adının içinde geçebilen sıradan kelimeler ("Atlas Sağlık Eğitim Vakfı").
const IN_NAMES = new Set(
  've eğitim kültür kültürel sağlık sosyal yardım bilim bilimler sanat spor insan genel araştırma yüksek öğrenim destek kız eğitime okuyor'.split(' ')
);
const ALWAYS_LOWER = new Set(['ve', 'veya', 'ile', 'için', 'ya', 'da', 'de']);
const base = (word) => lower(word.replace(/^[("“']+/, '')).split(/['’.,;:)!?]/)[0];

/** "Köksal Eğitim Ve Kültür Vakfı" → "Köksal Eğitim ve Kültür Vakfı" */
export const titleCase = (text) =>
  clean(text)
    .split(' ')
    .map((word, index) => (index > 0 && ALWAYS_LOWER.has(lower(word)) ? lower(word) : word))
    .join(' ');

/**
 * "Her Kelimesi Büyük Yazılmış" cümleyi düzeltir: sıradan kelimeler küçülür; cümle başı, kurum adları, kısaltmalar ve
 * tanınmayan kelimeler (kişi, yer, program adı olabilir) olduğu gibi kalır.
 */
export function sentenceCase(text) {
  const list = upperFirst(clean(text).replace(/\byada\b/gi, 'ya da')).split(' ');
  const keep = list.map((word, index) => index === 0 || /[.!?:]$/.test(list[index - 1]));
  list.forEach((word, index) => {
    if (!INSTITUTION.test(base(word))) return;
    keep[index] = true;
    for (let i = index - 1; i >= 0 && !/[.!?,:]$/.test(list[i]); i -= 1) {
      if (COMMON.has(base(list[i])) && !IN_NAMES.has(base(list[i]))) break;
      keep[i] = true;
    }
  });
  return list
    .map((word, index) => {
      const common = COMMON.has(base(word)) && !/^\p{Lu}{2,}/u.test(word);
      return (common && !keep[index]) || (index > 0 && ALWAYS_LOWER.has(base(word))) ? lower(word) : word;
    })
    .join(' ');
}

// Şart satırında büyük kalan kelimeler: yer adları, "Türk", "Atatürk". Ayları günüyle birlikte tanırız ("15 Eylül").
const PROPER = [...CITIES.map((city) => lower(city.name)), 'türkiye', 'türk', 'atatürk', 'marmara', 'ege', 'anadolu', 'ingilizce'];
const isProper = (word) => PROPER.some((name) => word === name || (word.startsWith(name) && /^(yi|ye|de|da|den|dan|nin|nın|un|ün|li|lı|lu|lü)$/.test(word.slice(name.length))));
const NAMES = ['Kredi ve Yurtlar Kurumu', 'Türkiye Cumhuriyeti', 'Yükseköğretim Kurulu'];

/**
 * Şart satırı "Her Kelimesi Büyük" yazılmışsa cümle düzenine çevirir, normal yazılmışsa dokunmaz. Kurum tanıtımından
 * (`sentenceCase`) farklı olarak kişi adı beklenmez: tanınan özel adlar, kısaltmalar ve `names` dışında her şey küçülür.
 */
export function fixTitleCased(text, names = []) {
  const list = clean(text).split(' ');
  const long = list.filter((word) => /^\(?\p{L}{4,}/u.test(word));
  const capitals = long.filter((word) => /^\(?\p{Lu}/u.test(word));
  let result = clean(text);
  if (long.length >= 2 && capitals.length / long.length > 0.7) {
    result = list
      .map((word, index) => {
        const before = list[index - 1] ?? '.';
        const month = MONTHS.includes(base(word)) && /\d$|^[–-]$/.test(before);
        return /[.!?:•]$/.test(before) || /^\P{L}*\p{Lu}[\p{Lu}.]/u.test(word) || isProper(base(word)) || month ? word : lower(word);
      })
      .join(' ');
  }
  for (const name of [...NAMES, ...names]) {
    const at = lower(result).indexOf(lower(name));
    if (at >= 0 && lower(result).length === result.length) result = result.slice(0, at) + name + result.slice(at + name.length);
  }
  return result.replace(/T\.C\. Vatandaşı/g, 'T.C. vatandaşı');
}

/** Bağlantı, e-posta ya da telefon geçen satır listeye girmez. */
export const hasContact = (text) => /https?:|www\.|@|\b0?\s?\(?[2-5]\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}\b/i.test(text);

/** Uzun satırı kelime ortasından bölmeden kısaltır. */
export function shorten(text, max = 220) {
  if (text.length <= max) return text;
  return `${text.slice(0, max).replace(/\s+\S*$/, '').replace(/[,;:]$/, '')}…`;
}

export const words = (text) => foldTurkish(clean(text)).split(/[^a-z0-9]+/).filter(Boolean);
export { upperFirst };

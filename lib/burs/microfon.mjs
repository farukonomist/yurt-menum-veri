// Microfon (microfon.co) burs ilanları. Kullanım izni: kullanıcının beyanı (22 Aralık 2026).
// Sayfalara gömülü veri metin olarak okunur (kod çalıştırılmaz). Listede ad, kurum, tutar ve kesin tarihler; ilanın
// kendi sayfasında şartlar, düzeyler ve kurumun başvuru adresi (`linkedUrl`) var.
import * as cheerio from 'cheerio';
import { clean, fixTitleCased, hasContact, levelsIn, shorten, upperFirst } from './metin.mjs';

export const MICROFON = { id: 'microfon', name: 'Microfon', url: 'https://microfon.co/scholarship' };
/** Türkiye'deki üniversite bursları, tek sayfada (en çok 200). */
export const MICROFON_LIST = 'https://microfon.co/scholarship?level=University&locationId=223&pageSize=200';

const pageProps = ($) => JSON.parse($('#__NEXT_DATA__').text()).props.pageProps;

// Saatler sayfada yazdığı gibi (Türkiye saati); sondaki "Z"ye rağmen çevrilmez: 23:59, 17:30.
const day = (value) => (/^\d{4}-\d{2}-\d{2}T/.test(value ?? '') ? value.slice(0, 10) : null);
const time = (value) => value.slice(11, 16);

function amountText({ amount, currency, applyMounts }) {
  const number = Number(String(amount ?? '').replace(/\./g, '').replace(',', '.'));
  if (currency?.id !== 'Try' || !(number > 0)) return null;
  const months = /^(\d{1,2})\s*ay\b|\(\s*(\d{1,2})\s*ay\s*\)/i.exec(clean(applyMounts));
  const text = `${new Intl.NumberFormat('tr-TR').format(number)} TL`;
  return months ? `${text}, ${months[1] ?? months[2]} ay` : text;
}

/** Liste sayfası → ilanlar. Yabancı para birimli ve İngilizce adlı (yurt dışı) ilanlar alınmaz. */
export function parseMicrofonList(html) {
  const $ = cheerio.load(html);
  const links = new Map();
  $('a[href*="/scholarship/"]').each((_, a) => {
    const href = $(a).attr('href');
    const id = /-(\d+)$/.exec(href)?.[1];
    if (id) links.set(id, new URL(href, MICROFON.url).href);
  });
  const seen = new Set();
  return pageProps($).ssrAds.flatMap((ad) => {
    const id = ad.formIdentityNumber;
    const from = day(ad.startDate);
    const to = day(ad.dueDate);
    const title = clean(ad.title);
    if (!id || seen.has(id) || !links.has(id) || !title || !from || !to || from > to) return [];
    seen.add(id);
    if (!['Try', 'Unknown'].includes(ad.currency?.id) || /scholarship|fellowship|program+me\b/i.test(title)) return [];
    const toTime = time(ad.dueDate);
    return [
      {
        id: `mf-${id}`,
        url: links.get(id),
        title,
        org: ad.company === 'Microfon Topluluğu' ? null : clean(ad.company),
        amount: amountText(ad),
        period: { from, to, ...(toTime === '23:59' ? {} : { toTime }) },
      },
    ];
  });
}

/** İlan metninde tutarın aylık olduğu yazıyor mu ("Aylık 13.500 TL burs desteği", "ayda 6.500 TL")? */
function saysMonthly(form) {
  const amount = clean(form.amount).split(',')[0];
  if (!/^[1-9]/.test(amount)) return false;
  const text = clean(cheerio.load(`${form.explanation ?? ''} ${form.applicationConditions ?? ''}`, null, false).text());
  const number = amount.replace(/(\d)(?=(\d{3})+$)/g, '$1[.\\s]?');
  return new RegExp(`(aylık|ayda|her ay|aylık burs)[^.;]{0,40}\\b${number}\\b|\\b${number}[^.;]{0,15}(aylık|/ ?ay)`, 'i').test(text);
}

// İlanlarda düzeylerin kimliği; sitede "Graduate" yanlışlıkla "Mezun" diye çevrilmiş, yüksek lisans demek.
const STEP_LEVELS = { Undergraduate: 'lisans', Graduate: 'yukseklisans', Doctorate: 'doktora' };

const LIST_TITLE =
  /^(başvuru koşulları|temel şartlar|burs yardımları|burs verilecek öğrencilerin .*|.*burs koşulları|.*öğrencilerden|.*bölümlerdeki öğrenciler başvuru yapabilir)\.?$/i;
const DOCUMENTS_TITLE = /^(başvuru için )?(gerekli|istenen) belgeler/i;
const DOCUMENT = /(belgesi|belgeleri|formu)\s*(\(|$)/i;
const UNIVERSITY = /^(\S+ ){1,5}(Üniversitesi)$/;

/** İlanın şartları, en çok 6 satır: ilk bölümdekiler; başlıklar, istenen belgeler ve iletişim bilgileri alınmaz. */
function conditions(html, names) {
  const $ = cheerio.load(html ?? '', null, false);
  const lines = [];
  for (const element of $('h1,h2,h3,h4,li,p').get()) {
    if (/^h\d$/.test(element.tagName)) {
      if (lines.length > 0) break; // sonraki bölüm: bursiyerin yükümlülükleri, belgeler
      continue;
    }
    if (element.tagName === 'p' && $(element).find('li').length > 0) continue;
    // Tek paragrafa sıkışmış maddeler ayrılır: "…olmak,2. 24 yaşını…", "…olmak,>Tam zamanlı…", "Mimarlık• Makine…"
    lines.push(...clean($(element).text()).split(/(?<=[,.])(?=\d{1,2}\.\s)|(?<=[,.])\s*(?=>)|\s*[•✓]\s*|\s+(?=>)/));
  }
  const who = [];
  for (const raw of lines) {
    const text = raw.replace(/^(?:[-*–>]\s*|\d{1,2}[.)]\s+)+/, '').replace(/[,;]$/, '').trim();
    const line = UNIVERSITY.test(text) ? text : upperFirst(fixTitleCased(text, names));
    if (DOCUMENTS_TITLE.test(line)) break;
    if (line.length <= 8 || line.endsWith(':') || LIST_TITLE.test(line.toLocaleLowerCase('tr-TR')) || hasContact(line)) continue;
    if (DOCUMENT.test(line) && !/olmak|olması|sahip/i.test(line)) continue;
    if (UNIVERSITY.test(line) && UNIVERSITY.test(who.at(-1)?.split(', ').at(-1) ?? '')) {
      who.push(`${who.pop()}, ${line}`); // üniversite listesi tek satır
      continue;
    }
    if (who.length === 6) break;
    if (!who.includes(line)) who.push(line);
  }
  return who.map((line) => shorten(line));
}

/** İlan sayfası → { domestic, levels, who, monthly, applyUrl } */
export function parseMicrofonDetail(html) {
  const props = pageProps(cheerio.load(html));
  const { form } = props.advertisementDataServer;
  const education = typeof props.formEducationsServer === 'string' ? JSON.parse(props.formEducationsServer) : {};
  const schools = (education.schoolTypes ?? []).map((type) => type.id);
  const inTurkey = schools.includes('StateUniversity') || schools.includes('FoundationUniversity');
  const domestic = form.scopeType?.id === 'Domestic' ? inTurkey || schools.length === 0 : form.scopeType?.id === 'Unknown' && inTurkey;
  return {
    domestic,
    levels: (education.steps ?? []).flatMap((step) => STEP_LEVELS[step.id] ?? levelsIn(step.name)),
    who: conditions(form.applicationConditions, [clean(form.title).replace(/^20\d\d.20\d\d\s+|\s+(Yüksek Lisans |Başarı |Eğitim )?Burs.*$/g, '')].filter((name) => name.includes(' '))),
    monthly: saysMonthly(form),
    applyUrl: /^https?:\/\/[^\s]+$/.test(form.linkedUrl ?? '') ? form.linkedUrl : null,
  };
}

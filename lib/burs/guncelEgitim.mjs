// Güncel Eğitim (guncel-egitim.org) "Öğrencilere burs veren kurumlar" listesi. Kullanım izni: kullanıcının beyanı
// (22 Aralık 2026). Listede kurum, kısa açıklama, düzey ve başvuru ayları; kurumun yazısında kendi sitesinin adresi var.
import * as cheerio from 'cheerio';
import { clean, hasContact, levelsIn, monthsIn, sentenceCase, shorten, titleCase } from './metin.mjs';

export const GUNCEL = {
  id: 'guncelegitim',
  name: 'Güncel Eğitim',
  url: 'https://www.guncel-egitim.org/ogrencilere-burs-veren-kurumlar/',
};

const FIELD = /^(Burs Süresi|Eğitim Seviyesi|Seviye|Başvuru Zamanı|Başvuru Tarihleri|Başvuru Tarihi|Başvuru Şekli|Detaylar?ı?|Detaylı)(?=[\s:]|$)\s*:?\s*(.*)$/i;

/** Liste sayfası → kurumlar. Sadece lise ve altına burs verenler alınmaz. */
export function parseGuncelList(html) {
  const $ = cheerio.load(html);
  const seen = new Set();
  return $('.reading p')
    .get()
    .flatMap((element) => {
      const p = $(element);
      const url = p
        .find('a')
        .map((_, a) => $(a).attr('href'))
        .get()
        .find((href) => /^https:\/\/www\.guncel-egitim\.org\/[a-z0-9-]+\/$/.test(href ?? ''));
      p.find('br').replaceWith('\n');
      // Bazı kurumlarda düzey, açıklamayla aynı satırda yazılmış.
      const text = p.text().replace(/(Eğitim Seviyesi|Başvuru Zamanı) ?:/g, '\n$1:');
      const [name, ...lines] = text.split('\n').map(clean).filter(Boolean);
      if (!url || !name || lines.length === 0 || seen.has(url)) return [];
      seen.add(url);

      const fields = {};
      const sentences = [];
      for (const line of lines) {
        const match = FIELD.exec(line);
        if (match) fields[match[1].toLocaleLowerCase('tr-TR')] ??= match[2];
        else sentences.push(line);
      }
      const description = sentences.join(' ').replace(/\s*Detay(lar|lı)[^.]*(Linkte|Tıklayın)\.?$/i, '');
      const levelText = fields['eğitim seviyesi'] ?? fields.seviye ?? '';
      let levels = levelsIn(levelText);
      if (levels.length === 0) {
        if (levelText && !/üniversite|yüksek ?öğr/i.test(levelText)) return [];
        levels = levelsIn(description);
        if (levels.length === 0) levels = ['lisans'];
      }
      const when =
        fields['başvuru zamanı'] ??
        fields['başvuru tarihleri'] ??
        fields['başvuru tarihi'] ??
        sentences.join(' ').split(/(?<=\.) /).find((sentence) => /^Başvuru.*(ay|Ay)(ında|larında)/.test(sentence)) ??
        '';
      return [
        {
          id: `ge-${new URL(url).pathname.replace(/\//g, '')}`,
          url,
          name: titleCase(name),
          levels,
          months: monthsIn(when),
          who: description && !hasContact(description) ? [shorten(sentenceCase(description), 260)] : [],
        },
      ];
    });
}

const NOT_OFFICIAL = /guncel-egitim|instagram|facebook|twitter|x\.com|t\.me|telegram|whatsapp|youtube|youtu\.be|google|linkedin|wordpress|weebly|blogspot|wp\.me/i;

/** Kurumun yazısı → { applyUrl, paused }: kurumun kendi adresi ve "bu dönem yeni başvuru alınmayacak" bilgisi. */
export function parseGuncelDetail(html) {
  const $ = cheerio.load(html);
  const body = $('.reading').first();
  const links = body
    .find('a')
    .map((_, a) => $(a).attr('href'))
    .get()
    .filter((href) => /^https?:\/\//.test(href ?? '') && !NOT_OFFICIAL.test(new URL(href).host));
  return {
    // PDF yerine sayfa; o da yoksa null.
    applyUrl: links.find((href) => !/\.(pdf|docx?|jpe?g|png)(\?|$)/i.test(href)) ?? null,
    paused: /yeni başvuru(lar)? (alınmayacak|alınmamakta|kabul edilmeyecek)/i.test(clean(body.text()).toLocaleLowerCase('tr-TR')),
  };
}

// Ek sistemin bütün otomatik kaynak okuyucuları (13 bağımsız/tamamlayıcı okuyucu).
import { source as localArchive } from './localMonthsArchive.mjs';
import { source as kepce } from './kepceUnlocked.mjs';
import { source as kykyemek } from './kykyemekHtml.mjs';
import { manisaGithubSource, manisaKulaSource } from './manisaGithub.mjs';
import { source as ispartaGithub } from './ispartaGithub.mjs';
import { source as kykgunlukyemek } from './kykgunlukyemek.mjs';
import { source as kykYemekApi } from './kykYemekApiUnlocked.mjs';
import { source as yurtmenu } from './yurtmenuHtml.mjs';
// ogrenciyemek.com 4 Aralık 2026'da çıkarıldı: menüsü olmayan illerde (Van, Adıyaman, Hakkâri…) başka bir ilin
// (Isparta'nın) akşam yemeğini ve uydurma bir kahvaltıyı gösteriyor. Bu okuyucu o kartları sadece şans eseri
// okumuyordu (farklı bölüm sınıfı). Ayrıştırıcı dosyası, testleri için ek sistem kaldırılana kadar duruyor.
import { source as kykmenu } from './kykmenuSmart.mjs';
import { source as kykyemekNet } from './kykyemekNetFull.mjs';
import { source as kykyemekliste } from './kykyemeklisteTargeted.mjs';
import { source as kykyurtmenu } from './kykyurtmenuArchive.mjs';
// githubDiscovery (GitHub'da "<il>-kyk-menu" adlı depoları kendiliğinden kaynak yapan okuyucu) 4 Aralık 2026'da
// kaldırıldı: herkes sahte bir depo açıp uygulamaya menü sokabiliyordu ve bu depolar "Tokat KYK Menü" adıyla
// gösteriliyordu. Tokat'ı ana toplayıcı zaten okuyor; yeni il depoları elle incelenip eklenir.

export const SOURCES = Object.freeze([
  localArchive,
  kykyemek,
  manisaGithubSource,
  manisaKulaSource,
  ispartaGithub,
  kykgunlukyemek,
  kykYemekApi,
  yurtmenu,
  kykmenu,
  kykyemekNet,
  kykyemekliste,
  kykyurtmenu,
  kepce,
]);

export const SOURCE_CATALOG = new Map([
  ...SOURCES.map((s) => [s.id, s]),
  [
    'ogrenci',
    {
      id: 'ogrenci',
      name: 'Öğrenci gönderimi',
      homepage: null,
      attribution: 'Öğrencilerin gönderdiği yurt panosu fotoğraflarından aktarıldı.',
    },
  ],
  [
    'kykyemekmenu',
    {
      id: 'kykyemekmenu',
      name: 'kykyemekmenu.com',
      homepage: 'https://kykyemekmenu.com',
    },
  ],
]);

// Bütün kaynaklar. Yeni bir kaynak eklemek için: sources/ altına bir okuyucu yaz ve buraya ekle.
// (Mobil uygulama geliştiricileri erişim verirse her biri de tek dosyalık bir okuyucu olarak eklenir.)
import { source as kepce } from './kepce.mjs';
import { source as isparta } from './isparta.mjs';
import { source as kykgunlukyemek } from './kykgunlukyemek.mjs';
import { source as kykmenu } from './kykmenu.mjs';
import { source as ogrenci } from './ogrenci.mjs';
import { source as kykYemekApi } from './kykYemekApi.mjs';
import { source as kykyemek } from './kykyemek.mjs';
import { source as kykyemekliste } from './kykyemekliste.mjs';
import { source as kykyemekmenu } from './kykyemekmenu.mjs';
import { source as kykyemekNet } from './kykyemekNet.mjs';
import { source as kykyurtmenu } from './kykyurtmenu.mjs';
import { kulaSource as manisaKula, source as manisa } from './manisa.mjs';
import { source as tokat } from './tokat.mjs';
import { source as yurtmenu } from './yurtmenu.mjs';

export const SOURCES = Object.freeze([
  kepce,
  kykyurtmenu,
  kykmenu,
  kykyemekNet,
  kykYemekApi,
  tokat,
  kykyemekmenu,
  kykyemekliste,
  kykyemek,
  yurtmenu,
  manisa,
  manisaKula,
  isparta,
  kykgunlukyemek,
  ogrenci,
]);

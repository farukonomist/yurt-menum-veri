# Yurt Menüm — menü toplayıcı

Yurt Menüm uygulaması için KYK yurtlarının kahvaltı ve akşam yemeği menülerini, internetteki farklı kaynaklardan toplayıp karşılaştıran küçük bir program.

Bu resmî bir KYK/GSB projesi değildir. Menüler bilgi amaçlıdır; yemekhanede asılı menü esastır.

## Kaynaklar

| Kaynak | Nasıl okunur | Not |
|---|---|---|
| [kepce.org](https://kepce.org) | Açık JSON API | Veriler FSEK Ek Madde 8 ve TTK Madde 55 uyarınca kaynak belirtilerek kullanılır. |
| [kykyurtmenu.com](https://www.kykyurtmenu.com) | İllerin aylık arşiv sayfaları | |
| [kykmenu.com.tr](https://kykmenu.com.tr/menu/) | Sitenin kendi JSON adresleri | |
| [kykyemek.net](https://kykyemek.net) | "Bugünün menüsü" ve il sayfaları | |
| [kyk-yemek-api](https://github.com/BeratOrkun/kyk-yemek-api) | GitHub'daki JSON dosyaları | Yedek/genel veri (`standart_kyk`, `syrblo_yedek`) alınmaz. |
| [Tokat KYK Menü](https://github.com/cantsdlnn/tokat-kyk-menu) | GitHub'daki aylık JSON dosyaları (MIT) | Tokat GSİM pano fotoğraflarından aktarılmış. |
| [kykyemekmenu.com](https://kykyemekmenu.com) | Öğün sayfaları | Menüler eskiyse tek sayfaya bakılıp geçilir. |
| [kykyemekliste.com](https://kykyemekliste.com) | İl ve öğün sayfalarındaki gömülü veri | |
| kykyemek.com | Sadece yoklanır | Şu an isteklerimizi kabul etmiyor (401); engel aşılmaz. Verisi kepce.org ve kyk-yemek-api üzerinden geliyor. |
| yurtmenu.net | Kullanılmıyor | Menü adresini robots.txt botlara kapatıyor. |

## Sitelere saygı

- Program kendini `YurtMenumBot/1.0` olarak tanıtır.
- Her sitenin `robots.txt` kurallarına uyar; yasaklı adrese istek atmaz.
- Aynı siteye istekleri sırayla atar ve aralarında 1–10 saniye bekler.
- Sayfası çok olan sitelerde bir çalışmada sadece bir kısmını okur; iller çalışmalar arasında sırayla dolaşılır.
- Bir site isteklerimizi reddederse (401/403) ya da "çok istek" derse (429), o çalışmada o siteye başka istek atmaz.

## Kullanım

Node.js 22 veya üzeri gerekir.

```
npm install
npm test
npm run topla
npm run topla -- --kuru     (dosya yazmadan dene)
npm run kapsam
npm run kapsam -- --from 2026-11-01 --to 2026-12-31
npm run kapsam -- --only kepce,tokat
npm run kapsam -- --tam     (sayfa sınırı olmadan)
```

`npm run topla` kaynakları okur, hiç silinmeyen ay arşivine ekler (`data/months/`), aynı gün için kaynakları karşılaştırıp çoğunluğun verdiği menüyü seçer ve uygulamanın indirdiği `data/menus.json` dosyasını yazar. `data/kapsam.md` 81 ilin durumunu, `data/status.json` kaynakların durumunu gösterir.

`npm run kapsam` sadece kaynakları okur ve kaynak başına kapsam tablosu yazar: hangi kaynak kaç il ve kaç gün veriyor, hangi illerde hiçbir kaynakta menü yok. Ham sonuçlar `cache/` klasörüne kaydedilir (git'e girmez).

## Otomatik çalışma

GitHub Actions günde 4 kez (Türkiye saatiyle 06:00, 12:00, 18:00, 24:00) `npm run topla` çalıştırır ve `data/` klasörü değiştiyse kaydeder (`.github/workflows/topla.yml`). Elle başlatmak için: **Actions → Menüleri topla → Run workflow**. Toplama hata verirse çalışma kırmızı biter ve depo sahibine e-posta gelir; ayrıntı `data/status.json`'dadır.

## Klasörler

- `lib/`: ortak parçalar (saygılı istek, robots.txt, 81 il, tarih, kayıt kontrolü)
- `sources/`: her kaynak için bir okuyucu. Yeni kaynak eklemek için buraya bir dosya yazılır ve `sources/index.mjs`'e eklenir.
- `scripts/`: komut satırı araçları
- `test/`: testler; `test/fixtures/` sitelerden alınmış küçük örnekler (sadece menü kısımları)

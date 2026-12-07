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
| [kykyemek.com](https://kykyemek.com) | Ana sayfa, sitenin kendi il seçimi çereziyle | 19 il; her il ve öğün için ayın tamamı. Menü adresi isteklerimizi kabul etmiyor (401), ona gidilmez. |
| [yurtmenu.net](https://yurtmenu.net) | Günlük il sayfaları (robots.txt'nin kapattığı `/api/` adresine gidilmez) | kykyemek.com'un kopyası; yedek olarak okunur, menüler kykyemek.com adına sayılır. |
| [Manisa KYK Menü](https://github.com/Onurkan-Demir/kyk_yemek) | GitHub'daki aylık dosyalar | Sadece Manisa. |
| [GSB Manisa Kula KYK Menü](https://github.com/ArdaaaU/KykYemek) | GitHub'daki sayfaya gömülü veri | Sadece Manisa; menüsü Manisa'nın genel listesiyle aynı. |
| [Isparta KYK Menü](https://github.com/Syrblo/telegram-kyk-menu-botu) | GitHub'daki JSON dosyası | Sadece Isparta akşam yemeği. Tarihlerde yıl olmadığı için gün adı tarihle uyuşmayan günler alınmaz. |
| [kykgunlukyemek](https://github.com/ramazanberatyildiz-create/kykgunlukyemek) | GitHub'daki il dosyaları | kykyemekliste.com'un kopyası; menüler kykyemekliste.com adına sayılır. |
| ogrenciyemek.com | Kullanılmıyor | Menüsü olmayan illerde başka bir ilin menüsünü gösteriyor (4 Aralık 2026'da gözlendi); bu tür veri gerçek il menüsü gibi gösterilmez. |
| Öğrenci gönderimi | Bu depodaki `gonderimler/` klasörü | Öğrencilerin uygulamadan e-postayla gönderdiği yurt panosu fotoğraflarından elle aktarılır, eklenmeden önce kontrol edilir. Fotoğraflar ve gönderen bilgileri depoda tutulmaz. |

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
npm run gonderim -- gonderimler/2026-12/van.json   (öğrenci gönderimini kontrol et)
```

`npm run topla` kaynakları okur, hiç silinmeyen ay arşivine ekler (`data/months/`), aynı gün için kaynakları karşılaştırıp çoğunluğun verdiği menüyü seçer ve uygulamanın indirdiği `data/menus.json` dosyasını yazar. `data/kapsam.md` 81 ilin durumunu, `data/status.json` kaynakların durumunu gösterir.

`npm run kapsam` sadece kaynakları okur ve kaynak başına kapsam tablosu yazar: hangi kaynak kaç il ve kaç gün veriyor, hangi illerde hiçbir kaynakta menü yok. Ham sonuçlar `cache/` klasörüne kaydedilir (git'e girmez).

`npm run gonderim` öğrenci gönderimi dosyalarını kontrol eder ve fotoğrafla karşılaştırmak için gün gün yazar; sorunlu dosya yayına girmez. Yanlış eklenmiş bir menüyü kaldırmak için dosyasını silmek ya da düzeltmek yeter: bu kaynağın okuduğu günlerde dosyada artık olmayan öğün arşivden de kalkar. Sitelerden gelen kayıtlar ise hiç silinmez.

## Otomatik çalışma

GitHub Actions günde 4 kez (Türkiye saatiyle 06:17, 12:17, 18:17, 00:17) `npm run topla` çalıştırır ve `data/` klasörü değiştiyse kaydeder (`.github/workflows/topla.yml`). Elle başlatmak için: **Actions → Menüleri topla → Run workflow**. Toplama hata verirse çalışma kırmızı biter ve depo sahibine e-posta gelir; ayrıntı `data/status.json`'dadır.

## Klasörler

- `lib/`: ortak parçalar (saygılı istek, robots.txt, 81 il, tarih, kayıt kontrolü)
- `sources/`: her kaynak için bir okuyucu. Yeni kaynak eklemek için buraya bir dosya yazılır ve `sources/index.mjs`'e eklenir.
- `scripts/`: komut satırı araçları
- `gonderimler/`: öğrenci gönderimleri, `YYYY-AA/<il>.json` (biçimi `sources/ogrenci.mjs`'nin başında)
- `test/`: testler; `test/fixtures/` sitelerden alınmış küçük örnekler (sadece menü kısımları) ve uydurma bir öğrenci gönderimi örneği
- `acik-veri/urunler-tr/`: Yurt Menüm uygulamasının paketli ürün listesi (aşağıda "Açık veri")

## Açık veri: Türkiye paketli ürünleri

`acik-veri/urunler-tr/products_tr.jsonl`, Yurt Menüm uygulamasının besin bölümündeki paketli ürün listesinin (barkod, ad, marka, kategori, 100 g'daki kalori ve makrolar) aynısıdır. Liste [Open Food Facts](https://world.openfoodfacts.org) veritabanından türetilmiştir ve aynı lisansla, **Open Database License (ODbL) 1.0** ile paylaşılır; tek tek kayıtların içeriği Database Contents License (DbCL) 1.0 altındadır. Kaynak: Open Food Facts katkıcıları. Nasıl hazırlandığı ve lisansın ayrıntıları klasördeki `README.md` dosyasında.

Bu dosya menü toplayıcısının bir parçası değildir: uygulama deposundaki betik (`npm run build:products`, sonra `npm run publish:products`) üretir ve buraya koyar. Ambalaj fotoğrafları ve logolar yoktur.

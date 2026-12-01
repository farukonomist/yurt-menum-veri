# Yurt Menüm — Menü Toplayıcı (Proje Rehberi)

Yurt Menüm uygulamasının (`C:\Users\MSI\projeler\kykyemek`) menü verisini üreten ayrı proje. İnternetteki menü kaynaklarını okur, karşılaştırır ve 81 il için tek bir veri dosyası hazırlar. Uygulama bu dosyayı GitHub'dan indirecek.

## Kullanıcıyla çalışma şekli
Uygulama projesindekiyle aynı: kullanıcı yazılımda yeni, her şey **basit Türkçeyle** anlatılır; önce plan ve onay, sonra küçük adımlar; her adımdan sonra durulur, kullanıcı "tamam" deyince Türkçe commit atılır. GitHub'a gönderme (push) kullanıcının işidir (GitHub Desktop → "Push origin").

## Neden var
1 Aralık 2026'da uygulamada hiç menü görünmüyordu: tek kaynağımız `kyk-yemek-api` geç güncelleniyor, ay değişince eski günleri siliyor ve 32 il veriyordu. Kullanıcının istekleri: mümkün olduğunca çok kaynak, kaynakları karşılaştırma, 81 ilde menüleri görünür kılma, günde birkaç kez çalışma. Hiçbir kaynakta menüsü olmayan ilde uygulama "Bu ilin menüsü henüz yok" der. Kullanıcı bütün kaynaklardan izin aldığını söyledi.

## Kurallar (değiştirmeden önce kullanıcıya sor)
- Siteye saygı: `YurtMenumBot/1.0` adıyla istek, robots.txt'ye uyum, site başına sıralı istek ve bekleme, 401/403/429'da o çalışmada siteyi bırakma. **Engel aşılmaz:** tarayıcı taklidi, gizli anahtar, Cloudflare atlatma yok.
- Mobil uygulamalar ancak geliştiricinin verdiği erişimle eklenir; uygulamayı çözmek (tersine mühendislik) yok.
- Yedek/genel veri (`standart_kyk`, `syrblo_yedek`) gerçek il menüsü sayılmaz.
- kepce.org verisi kullanılırken görünür kaynak ve bağlantı gerekir (uygulamanın Hakkında ekranı ve menü altı).
- İsteklere kullanıcının adı, e-postası ya da depo adresi eklenmez.
- Depo herkese açık olacak: test örneklerinde sitelerin sadece menü kısımları durur (`test/fixtures/README.md`).

## Kaynaklar (1 Aralık 2026 durumu)
| Kimlik | Site | Okuma | Not |
|---|---|---|---|
| `kepce` | kepce.org | Açık API `/api/v1` (`/menus/days`, `/menus/range`, `/public/cities`) | 53 il, güncel 25 il. Alternatifler `order_index` ile gruplanır → "A / B". 1 sn bekleme. |
| `kykyurtmenu` | kykyurtmenu.com | `/{il}/arsiv/{ay}-{yıl}` aylık arşiv | 63 il. 4 sn arayla ~15 sayfadan sonra 429 verdi; ceza uzun sürüyor (13 dk sonra yine 429) → 10 sn bekleme, çalışma başına 8 sayfa. `?date=` ve `/api/` robots yasak. Arşivde "Zeytinli / Peynirli Açma" gibi yemekler kısaltılmış ("Zeytinli"). |
| `kykmenu` | kykmenu.com.tr | `/api/cities`, `/api/cities/{il}/dates`, `/api/menu-week?city=&date=` | 43 il. `/api/cities`'teki tarih özetleri eski, `dates` doğru. Virgüllü yemekleri bölüyor. 2 sn. |
| `kykyemekNet` | kykyemek.net | `/today-menu/` (bütün iller) + `/{il}/` (içinde bulunulan ay) | 41 il. Aralık'ı ilk yayınlayan (1 Aralık: 4 il). 3 sn. |
| `kykYemekApi` | GitHub BeratOrkun/kyk-yemek-api | `kyk_menus.json`, `kyk_today.json` | 32 il; `origin` = kykyemek/kykyurtmenu. |
| `tokat` | GitHub cantsdlnn/tokat-kyk-menu (MIT) | `data/menus/YYYY-MM.json` | Tokat GSİM panosundan; bağımsız kaynak. |
| `kykyemekliste` | kykyemekliste.com | `/{il}/kahvalti`, `/{il}/aksam` sayfalarındaki gömülü `initialMenus` | 61 il. Aynı güne iki satır olabiliyor → yemek yemek birleştirilir. Eskiden 403 veriyordu, 1 Aralık'ta açıldı. 4 sn arayla ~16 sayfadan sonra 429 → 10 sn, çalışma başına 8 sayfa. |
| `kykyemekmenu` | kykyemekmenu.com | `/menu/{il}/sabah|aksam/` | Eylül'den beri güncellenmiyor → tek sayfaya bakıp "stale". |
| `kykyemek` | kykyemek.com | yoklama | 401 (giriş istiyor). Verisi kepce ve kyk-yemek-api'den geliyor. |
| `yurtmenu` | yurtmenu.net | kullanılmıyor | Menüler `/api/`'den, robots yasak. |

Kaynakların çoğu aynı kökten (kykyemek.com) besleniyor; 1 Aralık ön bakışında ortak günlerde %95–100 uyuşuyorlar. Karşılaştırmada aynı kökten gelenler bağımsız oy sayılmamalı (`origin` alanı).

## Kod düzeni
- `lib/http.mjs`: saygılı istek (robots, bekleme, yeniden deneme, engel). `lib/robots.mjs`: RFC 9309 yorumlayıcı.
- `lib/cities.mjs`: 81 il (uygulamadaki kısa adlarla aynı), `toCitySlug` (Hakkari/Hakkâri, Afyon vb.).
- `lib/dates.mjs`: tarih yardımcıları, `parseTurkishDate`, `todayInTurkey`.
- `lib/record.mjs`: kayıt `{ source, citySlug, date, meal, items, calories, url, origin }` ve kontrolü; bir kaynakta il+gün+öğün başına tek kayıt.
- `lib/source.mjs`: okuyucu sonucu (`ok/empty/stale/blocked/disallowed/needs-reader/disabled/error`), `pickForThisRun` (sayfaları 6 saatlik çalışma dilimlerine dağıtır; `full` ise hepsi).
- `lib/nextData.mjs`: Next.js sayfalarına gömülü veriyi metin olarak okur (kod çalıştırmaz).
- `lib/collect.mjs`: bütün okuyucuları paralel çalıştırır; biri çökerse diğerleri devam eder.
- `sources/*.mjs`: her kaynak bir dosya; `sources/index.mjs` listesi. Saf `parse...` fonksiyonları test edilir.
- `scripts/kapsam.mjs`: kaynak başına kapsam raporu; ham sonuç `cache/` (git'e girmez).

## Komutlar
| Ne için | Komut |
|---|---|
| Testler | `npm test` |
| Kapsam raporu (bugün−3 → bugün+10) | `npm run kapsam` |
| Belirli aralık / kaynak | `npm run kapsam -- --from 2026-11-01 --to 2026-12-31 --only kepce,tokat` |
| Sayfa sınırı olmadan (siteleri yorar) | `npm run kapsam -- --tam` |

Kullanıcının PowerShell'inde `npm` yerine `npm.cmd` gerekebilir.

## Adımlar
- [x] V1: Kaynak okuyucuları, test örnekleri, testler, kapsam raporu (1 Aralık 2026)
- [ ] V2: Karşılaştırma motoru (sadeleştirme, benzerlik, çoğunluk, güven puanı; aynı kökten gelenler tek oy), ay dosyaları (`data/months/YYYY-MM.json`, hiç silinmez), `data/menus.json` (81 il, bugün−3 → bugün+10), `data/status.json`, "kötüyse yayımlama" kuralı, **neyi indireceğini bilen planlayıcı** (tam toplanmış günleri tekrar sormaz; isteklerin çoğu böylece kalkar). Sayfa sınırı olan sitelerde (kykyurtmenu, kykyemekliste) önce başka kaynakta menüsü olmayan iller okunmalı: 14 il (Afyonkarahisar, Amasya, Bartın, Bilecik, Bingöl, Edirne, Elazığ, Hatay, Kastamonu, Kırıkkale, Kilis, Tunceli, Yozgat, Zonguldak) sadece bu iki sitede var. 429 alınırsa sonraki çalışmalarda sınır kendiliğinden düşürülmeli.
- [ ] V3: `.github/workflows/topla.yml` (günde 4 kez + elle çalıştırma). Kullanıcı depoyu herkese açık yayınlar. Not: GitHub sunucularından gelen istekleri bazı Cloudflare siteleri engelleyebilir; `status.json`'da görülür.
- [ ] V4: Uygulamayı bağla (`menuSource.ts` yeni adres/biçim, doğrulayan kaynak sayısı, boş gün mesajı, Hakkında'da bütün kaynaklar ve kepce atfı).
- [ ] V5: Mobil uygulama geliştiricilerinden erişim gelirse okuyucu; isteğe bağlı OCR (il müdürlüğü görselleri).

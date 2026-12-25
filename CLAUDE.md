# Yurt Menüm — Menü Toplayıcı (Proje Rehberi)

Yurt Menüm uygulamasının (bilgisayarda bu klasörün yanındaki `kykyemek` projesi) menü verisini üreten ayrı proje. İnternetteki menü kaynaklarını okur, karşılaştırır ve 81 il için tek bir veri dosyası hazırlar. Uygulama bu dosyayı GitHub'dan indirecek.

## Kullanıcıyla çalışma şekli
Uygulama projesindekiyle aynı: kullanıcı yazılımda yeni, her şey **basit Türkçeyle** anlatılır; önce plan ve onay, sonra küçük adımlar; her adımdan sonra durulur, kullanıcı "tamam" deyince Türkçe commit atılır. GitHub'a gönderme (push) kullanıcının işidir (GitHub Desktop → "Push origin").

## Neden var
1 Aralık 2026'da uygulamada hiç menü görünmüyordu: tek kaynağımız `kyk-yemek-api` geç güncelleniyor, ay değişince eski günleri siliyor ve 32 il veriyordu. Kullanıcının istekleri: mümkün olduğunca çok kaynak, kaynakları karşılaştırma, 81 ilde menüleri görünür kılma, günde birkaç kez çalışma. Hiçbir kaynakta menüsü olmayan ilde uygulama "Bu ilin menüsü henüz yok" der. Kullanıcı bütün kaynaklardan izin aldığını söyledi.

## Kurallar (değiştirmeden önce kullanıcıya sor)
- Siteye saygı: `YurtMenumBot/1.0` adıyla istek, robots.txt'ye uyum, site başına sıralı istek ve bekleme, 401/403/429'da o çalışmada siteyi bırakma. **Engel aşılmaz:** tarayıcı taklidi, gizli anahtar, Cloudflare atlatma yok. Sitenin herkese açık sayfasında kendi tercih çerezini göndermek (kykyemek.com'un il seçimi) engel aşmak sayılmaz: giriş ya da anahtar isteyen adrese (kykyemek.com'un 401 veren menü adresi) hiç gidilmez.
- Mobil uygulamalar ancak geliştiricinin verdiği erişimle eklenir; uygulamayı çözmek (tersine mühendislik) yok.
- Yeni kaynak eklemeden önce:
  - **Sahte menü denetimi:** hiçbir kaynakta menüsü olmayan bir ilin (ör. Van) sayfasına bak. Site orada başka bir ilin menüsünü ya da genel bir menü gösteriyorsa o sayfalar asla alınmaz (ogrenciyemek.com örneği).
  - **Kopya denetimi:** sitenin kapsadığı illeri ve menüleri mevcut kaynaklarla karşılaştır. Başka bir sitenin kopyasıysa kayıtlar asıl site adına (`origin`) sayılır (yurtmenu.net → kykyemek).
- Yedek/genel veri (`standart_kyk`, `syrblo_yedek`) gerçek il menüsü sayılmaz.
- Öğrenci gönderimlerinde fotoğraflar (`gelen/`, git'e girmez) ve gönderenin adı/e-postası depoya asla girmez. Kontrol edilmemiş ya da gerçek bir yurt menüsü gibi görünmeyen gönderim eklenmez.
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
| `kykyemek` | kykyemek.com | Ana sayfa, sitenin "şehir seçimi" çereziyle: `city=<İl, UTF-8 kodlu>; mealType=false\|true` (kahvaltı/akşam) | 19 il; sayfa başına ayın 31 günü. Menü adresi (`/Menu/GetDailyMenu`) botumuza 401 veriyor; ana sayfa robots'ta açık, kullanıcı izin aldı (4 Aralık 2026). Listede olmayan il ve ASCII yazılmış ad ("Canakkale") İstanbul'a düşüyor; bu yüzden başlık ("Ankara Kyk Akşam Yemeği Listesi") denetleniyor. Çerezsiz ana sayfa = İstanbul kahvaltısı. Kahvaltılarda "Al Götür Menü" satırı var (süzgeç atıyor). Kalori aralığının üst sınırı. Çalışma başına 16 sayfa, il+öğün başına 12 saatte bir; 3 sn. |
| `yurtmenu` | yurtmenu.net | İl sayfaları `/{il}?date=GÜN` (sunucuda hazırlanıyor, robots'ta açık; `/api/`'ye hiç gidilmez) | **kykyemek.com'un kopyası** (4 Aralık 2026: Aralık'ta aynı 19 il, aynı menüler ve kaloriler; "Veri Detayları" sayfası). Kullanıcı kararıyla yedek olarak okunur, kayıtlar `origin: 'kykyemek'` (ayrı oy sayılmaz, uygulamada kykyemek.com gösterilir). Sayfa başına tek gün. Verisi olan il (bu ay ya da geçen ay): bugün + yarın, günde bir; verisi olmayan il: sadece bugün, haftada bir (yoklama anahtarı tarihsiz: `yurtmenu|<il>|yokla`; 17 Aralık 2026'ya kadar anahtarda tarih vardı, iller her gün yoklanıyor ve bütçe verisi olan illere yetmiyordu). Bütçe önce verisi olan illere, yoklama artan sayfalarla. Verisi olmayan sayfada "Veri yok. Menüye sahipseniz…" yazar. Çalışma başına 12 sayfa, 3 sn. |
| — | ogrenciyemek.com | **kullanılmıyor** (kullanıcı kararı, 4 Aralık 2026) | Menüsü olmayan illerde (Van, Adıyaman, Hakkâri…) sahte menü gösteriyor: Isparta'nın akşam yemeği ve uydurma bir kahvaltı (750/920 kcal). Gerçek verisi olan illerde (sayfada "Aralık 2026 (aylık)" bölümü var) kykyemek.com'un kopyası gibi, ama seçmeli yemekler virgülle düzleştirilmiş. Ek sistemden de çıkarıldı. |
| — | GitHub yYusufAk/yurtnet-menus | **kullanılmıyor** (17 Aralık 2026) | kykyurtmenu.com'un kopyası (README'de yazıyor): 6 il (Adana, Afyonkarahisar, Amasya, Ankara, Antalya, Samsun), haftada bir; lisans yok. kykyurtmenu bize 403 verdiği için yedek olabilir ama ayrı oy sayılmaz, yeni il getirmez. |
| `manisa` | GitHub Onurkan-Demir/kyk_yemek (lisans yok; kullanıcı kararı) | Aylık `aralik-2026.js` (`const KYK_MENU_DATA = {...}`; çalıştırılmaz, parantezlerin arası JSON olarak okunur) | Sadece Manisa, ayın 31 günü, kalorili. Art arda çorbalar ve "Ana yemek" notlular "A / B" birleştirilir; içinde "+" olan tarif parantezleri ve büyük harfli uzun notlar atılır (kaynakta kapanmamış parantez de var). Su/ekmek uygulamanın yazımına çevrilir, çay atlanır. Ay dosyası yoksa (404) hata değil. |
| `manisaKula` | GitHub ArdaaaU/KykYemek (lisans yok; kullanıcı kararı) | `menu.json`: `{ year, month, breakfast, dinner }`, öğünde gün başına alanlar (5 Aralık 2026'ya kadar `index.html`'e gömülü `breakfastData`/`dinnerData`'ydı; depo dosyaları ayırınca 6–17 Aralık okunamadı, `error`; Aralık'ın 62 öğünü arşivde zaten vardı) | Başlıkta "GSB Manisa Kula" yazıyor ama menü Manisa'nın genel listesi: 5 Aralık 2026'da 62 öğünün 62'si `manisa` ile aynı (ayrı aktarım, ayrı oy). Alan adları aydan aya değişiyor (`c a s y e`), `d` (gün adı) ve `k` (kalori) dışında hepsi sırayla alınır; akşamda `a` + `s` seçmeli ana yemek → "A / B"; `e` virgülle bölünür. Gün adı tarihle uyuşmayan satır alınmaz. Yazımı düzgün olduğu için Manisa'da bu gösterilir. |
| `isparta` | GitHub Syrblo/telegram-kyk-menu-botu (lisans yok; kullanıcı kararı) | `kyk_yemek.json`: `{ "12-03": "Perşembe
Çorba…" }` | Sadece Isparta, sadece akşam. **Tarihte yıl yok:** yıl istenen aralıktan bulunur; ilk satırdaki gün adı tarihin gün adı değilse ya da yoksa giriş alınmaz (eski yılın dosyası bu yılın menüsü gibi görünmesin). Hiçbir gün doğrulanamazsa "stale". Kopya değil (yazımı diğerlerinden farklı, menüler aynı). `syrblo_yedek` (bunun başka illere kopyası) hâlâ alınmaz. |
| `kykgunlukyemek` | GitHub ramazanberatyildiz-create/kykgunlukyemek (lisans yok; kullanıcı kararı) | `data/index.json` (il listesi) + `data/{il}.json` | **kykyemekliste.com'un kopyası**: `origin: 'kykyemekliste'` (ayrı oy değil), bağlantı kykyemekliste sayfası. 38 il; kykyemekliste'yi çalışma başına birkaç sayfa okuyabildiğimiz için boşlukları doldurur. Çalışma başına 20 dosya, il başına 12 saatte bir. İlk 3 dosyada istenen günlerden menü yoksa "stale" deyip bırakır (5 Aralık'ta bazı il dosyaları Kasım'da kalmıştı). |
| `ogrenci` | Öğrenci gönderimi (bu depo) | `gonderimler/YYYY-MM/<il>.json`, diskten | Öğrencilerin e-postayla yolladığı pano fotoğraflarından aktarılır (aşağıda "Öğrenci gönderimleri"). Adresi yok; uygulama adını bağlantısız gösterir. "Tam" kaynak: dosyada olmayan öğün arşivden de kalkar. |

Kaynakların çoğu aynı kökten (kykyemek.com) besleniyor; Kasım verisinde ortak günlerde %95–100 uyuşuyorlar. Bilinen hatalar:
- kykmenu.com.tr Sakarya ve Sivas'ta akşam yemeği yerine kahvaltı yazıyor (Kasım); çoğunluk bunu eliyor.
- kykmenu.com.tr bazı günlerde yemek yerine sayfanın başlığını ve düğmelerini veriyor: "←Kars KYK Yemek Listesi", "- Kahvaltı Menüsü", "KahvaltıAkşam". Kasım'da Kars, Malatya, Manisa ve Sinop; 3 Aralık akşamı 34 il. Bu kayıtlar artık alınmıyor (aşağıda "Bozuk satır süzgeci").

## Karar kuralları (V2)
- **Bozuk satır süzgeci** (`lib/normalize.mjs`, 4 Aralık 2026; kalıplar kyk-ek-sistem'den). `makeRecord` her kayıtta uygular:
  - **Satır atılır, öğün kalır** (`isNonDishLine`): harfsiz satır, "850 kcal" gibi kalori satırı, kykyemek.com'un "Al Götür Menü" bağlantı yazısı.
  - **Öğün hiç alınmaz** (`mealProblem`): "menü yok / henüz yayımlanmadı / veri yok" yazısı; sayfadan sızan tek bir satır bile (`looksLikePageText`: `←…`, "KYK Yemek Listesi", "Kahvaltı Menüsü", "KahvaltıAkşam", "Ekim 2026", 28+ harfli yapışık kelime, link, "Şehir seçin", "Giriş yap"); sadece su, ekmek ve çaydan oluşan liste.
  - **Arşivde kalmış eski bozuk gözlemler** (süzgeçten önce girenler) kararda (`decideAll` → `usableItems`) ve planlayıcının özetinde yok sayılır. Bütün gözlemleri bozuk olan öğünün kararı olmaz, yayına girmez.
  - **Ölçüm:** 4 Aralık'ta arşivdeki 9231 gözlemde 47 bozuk kykmenu öğününü yakaladı (hepsi gerçekten sayfa yazısı); gerçek bir yemeğe dokunmadı. Yeni kalıp eklerken arşivde aynı ölçümü yap.
- **Benzerlik** (`lib/normalize.mjs`): her öğün kelime köklerine çevrilir (Türkçe harf sadeleştirme, "çorba/yemek/su/ekmek/çay" gibi genel kelimeler sayılmaz, ek kırpma, ilk 6 harf). İki öğünün benzerliği = küçük kümenin büyükte bulunan oranı. **Eşik 0,7**: Kasım ölçümünde aynı gün farklı kaynaklar kahvaltıda %99, akşamda %95 eşiğin üstünde; bir gün kaymış menüler %0.
- **Karar** (`lib/compare.mjs`): aynı menüyü verenler gruplanır; en çok **bağımsız oy** alan grup kazanır (`origin` varsa oy asıl sitenindir: kyk-yemek-api → kykyemek/kykyurtmenu, yurtmenu → kykyemek, kykgunlukyemek → kykyemekliste). Eşitlikte güven puanı (başlangıç: kykyemek 0,92 · kepce 0,90 · kykyurtmenu/tokat/ogrenci 0,85 · diğerleri 0,80 · kykyemekmenu 0,60), sonra yazım sırası. Kazanan gruptan yazımı en düzgün kaynak gösterilir (`DISPLAY_RANK`: kepce → kykyemek → kykyemekNet → kykyemekliste → tokat → ogrenci → kykYemekApi → kykyurtmenu → kykmenu → kykyemekmenu → yurtmenu → kykgunlukyemek → isparta → manisaKula → manisa); kalori yoksa gruptaki başka kaynaktan.
- **Güven puanı**: en az iki bağımsız oyun olduğu öğünlerde kazanan grupta olma oranı, 10 öğünlük ağırlıkla başlangıç puanına çekilir. Her çalışmada arşivden yeniden hesaplanır (iki tur: önce başlangıç puanlarıyla, sonra hesaplananla).
- **Arşiv** (`lib/merge.mjs`, `data/months/YYYY-MM.json`): kaynak başına gözlem `{ items, kcal?, origin?, seen, changed? }`. Hiçbir şey silinmez; kaynak listeyi değiştirirse güncellenir ve `changed` yazılır. Sadece sıra farkı (liste sırası ya da "A / B" ↔ "B / A") değişiklik sayılmaz, arşivdeki sıra korunur: kepce API'si alternatifleri her istekte farklı sırada verebiliyor (1 Aralık'ta 22 kayıt bu yüzden "değişti" görünmüştü; o işaretler arşivde kaldı). Çalışmadan çalışmaya değişen alan yok: veri değişmedikçe dosya aynı kalır. Tek istisna "tam" kaynaklar (`complete: true` döndüren okuyucu, bugün sadece `ogrenci`): bütün dosyaları sorunsuz okunduğu çalışmada, okunan günlerde artık vermediği öğün arşivden kalkar (`retractMissing`; yanlış eklenen menü geri alınabilsin).
- **Planlayıcı** (`lib/planner.mjs`, `data/state.json`): sayfa sınırı olan sitelerde sıra: yakın 3 günde menüsü olmayan il (+16) → bugün tek öğünü olan ilin eksik öğün sayfası, "yarım öğün" (+8; iki öğünü birden veren sayfa da sayılır) → ayın kalanında (bugün+3 → ay sonu) menüsüz günü olan il (+4; site yeni haftayı koymuş olabilir) → başka kaynağı olmayan il (+2) → hiç bakılmamış sayfa (+1) → en eski bakılan. Puanlar kesin sıra verir: her kural altındakilerin toplamından büyük. Son 12 saatte okunmuş sayfa öne alınmaz (puanı 0). Sitenin bu ay ve geçen ay hiç verisi olmayan ilinin sayfası en fazla 72 saatte bir okunur. (17 Aralık 2026: bu iki kural yokken kykyemekliste'de her çalışmada Kars ve Sinop okunuyor, Bartın, Elazığ, Tekirdağ gibi menüsüz iller günlerce sıra bekliyordu.) kykmenu: geçmiş haftalar bir kez, bu/gelecek haftalar 12 saatte bir. kykyemek.net: menüsü olan il 12 saatte bir, olmayan her çalışmada. 429 ya da 403 alan kaynağın sayfa sınırı yarıya iner (en az 2; `limits.lastBlocked`), sorunsuz çalışmalarda 1'er artar. kykyemekliste 1 Aralık öğleden sonra 7 sayfadan sonra 403 verdi.
- **"Kötüyse yayımlama"** (`lib/output.mjs`): yeni `menus.json` kontrolden geçmezse ya da yayındakiyle ortak günlerde öğün sayısı yarıdan aza düşerse (yayındakinde en az 20 öğün varsa) yazılmaz, çıkış kodu 1 olur (GitHub e-posta atar).

## Kod düzeni
- `lib/http.mjs`: saygılı istek (robots, bekleme, yeniden deneme, engel); okuyucu isterse çerez gönderir (`get(url, { cookie })`, robots isteğinde gitmez). `lib/robots.mjs`: RFC 9309 yorumlayıcı. `sources/_probe.mjs`: sadece yoklayan okuyucu kalıbı (şu an kullanan yok; yeni site denemek için).
- `lib/cities.mjs`: 81 il (uygulamadaki kısa adlarla aynı), `toCitySlug` (Hakkari/Hakkâri, Afyon vb.).
- `lib/dates.mjs`: tarih yardımcıları, `parseTurkishDate`, `todayInTurkey`.
- `lib/record.mjs`: kayıt `{ source, citySlug, date, meal, items, calories, url, origin }` ve kontrolü (bozuk satır süzgeci dahil); bir kaynakta il+gün+öğün başına tek kayıt.
- `lib/source.mjs`: okuyucu sonucu (`ok/empty/stale/blocked/disallowed/needs-reader/disabled/error`), `pickForThisRun` (sayfaları 6 saatlik çalışma dilimlerine dağıtır; `full` ise hepsi).
- `lib/nextData.mjs`: Next.js sayfalarına gömülü veriyi metin olarak okur (kod çalıştırmaz).
- `lib/collect.mjs`: bütün okuyucuları paralel çalıştırır; biri çökerse diğerleri devam eder.
- `sources/*.mjs`: her kaynak bir dosya; `sources/index.mjs` listesi. Saf `parse...` fonksiyonları test edilir. `sources/ogrenci.mjs`: öğrenci gönderimleri (`parseSubmission`, `forbiddenText`: yemeklerde bağlantı/e-posta/telefon olmasın, `readSubmission`: BOM'lu dosyayı da okur; klasör `ctx.submissionsDir` ile değiştirilebilir).
- `lib/normalize.mjs`, `lib/compare.mjs`, `lib/merge.mjs`, `lib/planner.mjs`, `lib/output.mjs`: karar kuralları yukarıda. `lib/cleanItems.mjs`: uygulamadaki `cleanItems`'in aynısı (kyk-yemek-api listeleri için). `lib/json.mjs`: sıralı, okunaklı JSON.
- `index.mjs`: ana komut (`npm run topla`): arşivi ve durumu yükle → oku (planlayıcıyla) → arşive ekle → karar ver → `data/` dosyalarını yaz → 81 il tablosunu ekrana bas.
- `scripts/kapsam.mjs`: kaynak başına kapsam raporu; ham sonuç `cache/` (git'e girmez).
- `scripts/gonderim.mjs`: öğrenci gönderimi dosyalarını kontrol eder, gün gün okunaklı yazar (çıkış kodu 1 = sorunlu dosya).

## Öğrenci gönderimleri (V5)
Menüsü hiçbir sitede olmayan 20 il için tek yol bu: Adıyaman, Ağrı, Aksaray, Ardahan, Artvin, Batman, Bayburt, Bitlis, Çankırı, Gümüşhane, Hakkâri, Iğdır, Kars, Kırşehir, Mardin, Muş, Ordu, Şırnak, Van, Yalova (17 Aralık 2026).
- Çankırı'nın Kasım menüsü kykmenu.com.tr'den geliyordu; Aralık'ta orada sadece sayfa yazısı var (17 Aralık'ta `/api/menu-week` 26 Aralık için il ve ay bağlantılarının yazısını veriyor, süzgeç atıyor). Kars'ın hiçbir kaynakta gerçek menüsü olmadı (Kasım'daki kykmenu kayıtları da sayfa yazısıydı); kykyemekliste ikisini de listeliyor ama menü koymuyor.
- Bu illerin il müdürlüğü sitelerinde (`<il>.gsb.gov.tr`) menü yayını yok; Balıkesir 2020'de PDF koymuştu, o da güncel değil. yurtmenu.net'te de bu illerde "Veri yok".
- 17 Aralık 2026 araştırması: 20 ilin her biri için arama, GitHub'da depo araması (58 depo) ve mağazadaki menü uygulamaları; hiçbirinde bu illerin gerçek menüsü yok, GSB'nin de menü gösteren bir servisi yok. Ayrıntılar ve il müdürlüklerine rica e-postası taslağı uygulama deposunda (`docs/kaynak-arastirmasi-2026-12.md`, `docs/izin-epostalari.md`).
- Menüler yurt panosunda ve yurtların sosyal medya hesaplarında. Sosyal medya otomatik okunmaz.
- Uygulamadaki "Menü gönder" ekranı e-postayı il, yurt ve ay yazılı açıyor; öğrenci pano fotoğrafını ekleyip gönderiyor (17 Aralık 2026'dan beri). Menüsü ayın ortasında biten illerde de ana ekranda "Menü gönder" düğmesi çıkıyor. Yönetmeliğe göre menüyü her yurdun komisyonu aylık hazırlıyor, yani bir il için ayda bir fotoğraf yeter.

**İş akışı.** Kullanıcı fotoğrafı getirir, gerisini Claude yapar:
1. **Fotoğrafı kaydet:** kullanıcı e-postadaki fotoğrafı `gelen/` klasörüne kaydeder (git'e girmez).
2. **Aktar:** Claude fotoğrafı okuyup (Read aracı resmi görür) `gonderimler/<YYYY-MM>/<il>.json` dosyasını yazar. Biçim `sources/ogrenci.mjs`'nin başında. Aşağıdaki durumlarda eklemez, kullanıcıya söyler:
   - fotoğraf okunaksız;
   - ay ya da il belli değil;
   - gerçek bir yurt menüsü gibi görünmüyor.
3. **Kontrol et:** `npm run gonderim -- gonderimler/<ay>/<il>.json`. Sorun yoksa gün gün tablo basar. Claude tabloyu fotoğrafla bir kez daha gün gün karşılaştırır, kullanıcıya birkaç günü gösterip onay ister.
4. **Gönder:** kullanıcı "tamam" deyince commit atılır (ör. "Van Aralık menüsü eklendi (öğrenci gönderimi)") ve gönderilir. `gonderimler/**` değiştiği için GitHub toplamayı hemen çalıştırır (~2 dk). Sonra uygulamada "Kaynak: Öğrenci gönderimi" görünür.
5. **Fotoğraf:** `gelen/`'de kalabilir ya da silinebilir; depoya asla girmez. Gönderenin adı ve e-postası hiçbir dosyaya yazılmaz.

**Aktarma kuralları:**
- **Yemek adları:** panoda yazdığı gibi, ama düzgün büyük/küçük harfle ("MERCİMEK ÇORBA" → "Mercimek Çorba"). Bariz yazım hatası düzeltilir; tahminle yemek uydurulmaz.
- **Seçmeli ve ek yemekler:** seçmeliler tek satırda " / " ile ("Ezogelin Çorba / Brokoli Çorba"); ek yemek "+" ile ("İnegöl Köfte + Piyaz").
- **Su ve ekmek:** "500 ml Su" ve "Çeyrek Ekmek" diye yazılır; uygulama bunları "Yanında:" satırına alır.
- **Her gün aynı olanlar:** panoda ayrı yazıyorsa `sharedBreakfast` / `sharedDinner`'a (çay, su, ekmek gibi).
- **Kalori:** panoda varsa `breakfastKcal` / `dinnerKcal`'a.
- **Eksik günler:** panoda olmayan gün ya da öğün yazılmaz.
- **`dorm`:** menünün geldiği yurdun adı (e-postada ya da fotoğrafta varsa). Kişi adı asla yazılmaz.
- **Aynı ilden ikinci gönderim:** başka bir yurdun menüsü gelirse ilk gelen kalır; değiştirmeden önce kullanıcıya sorulur.

**Geri alma:** dosyayı silmek ya da düzeltmek yeter.
- `ogrenci` "tam" bir kaynaktır: bütün dosyaların sorunsuz okunduğu çalışmada, okunan günlerde dosyada olmayan öğün arşivden de kalkar (`lib/merge.mjs` → `retractMissing`).
- Bozuk bir dosya varsa o çalışmada geri çekme yapılmaz: eski sağlam kayıt korunur, `status.json`'da not çıkar.
- Bugün−3'ten eski günler zaten uygulamada görünmez; onlar arşivde kalır.

**Güven ve gösterim:** başlangıç güven puanı 0,85 (Tokat gibi). Başka kaynak da varsa çoğunluk karar verir. Kaynağın adresi yok: uygulamada "Kaynak: Öğrenci gönderimi" bağlantısız yazar. Hakkında ekranında ilk gerçek gönderimden sonra görünür (`menus.json`'a sadece kullanılan kaynaklar yazılıyor).

## Çıktılar (`data/`)
- `menus.json` (uygulama bunu indirir, tek satır): `{ version: 1, generatedAt, from, to, cities: [81 × {slug, name}], sources: { id: { name, url, attribution? } }, menus: { tarih: { il: { breakfast?, dinner? } } } }`. Öğün: `{ items, calories, source, url, confirmedBy: [kaynak kimlikleri] }`. Aralık: ayın tamamı (`lib/output.mjs` → `publishWindow`, 4 Aralık 2026'dan beri; önceden bugün−3 → bugün+10). Başlangıç bugün−3 ile ay başından erken olanı, bitiş bugün+10 ile ay sonundan geç olanı. Okuyucular da bu aralığı okur. Dosya ~650 KB, sıkıştırılmış ~55 KB iner. Başka siteden aktarılan veri asıl siteyle gösterilir (kyk-yemek-api → `kykyemek`/`kykyurtmenu`). Alternatifler tek satırda `" / "` ile (uygulama V4'ten beri `splitAlternatives` ile bölüp "ya da" satırlarıyla gösteriyor; sadece boşluklu `" / "` bölünür, "Siyah / Yeşil Zeytin" gibi ortak adlı satırlar bölünmez).
- `months/YYYY-MM.json`: arşiv. `status.json`: kaynak durumları, güven puanları, uyuşmazlıklar, site başına istekler. `kapsam.md`: 81 illik tablo. `state.json`: planlayıcının durumu.

## Komutlar
| Ne için | Komut |
|---|---|
| Testler | `npm test` |
| Topla, karşılaştır, `data/`'yı yaz | `npm run topla` |
| Dosya yazmadan dene | `npm run topla -- --kuru` |
| Kaydedilmiş taramayı arşive ekle (internetsiz) | `npm run topla -- --onbellek cache/kapsam-….json` |
| Kapsam raporu (bugün−3 → bugün+10) | `npm run kapsam` |
| Belirli aralık / kaynak | `npm run kapsam -- --from 2026-11-01 --to 2026-12-31 --only kepce,tokat` |
| Sayfa sınırı olmadan (siteleri yorar) | `npm run kapsam -- --tam` |
| Elle yazılan bursların durumu (bütün liste: `-- --hepsi`) | `npm run burslar` |
| Burs sitelerini oku / sadece birleştir | `npm run burslar:topla` / `npm run burslar:birlestir` |
| Öğrenci gönderimini kontrol et (argümansız: hepsi) | `npm run gonderim -- gonderimler/2026-12/van.json` |

Kullanıcının PowerShell'inde `npm` yerine `npm.cmd` gerekebilir.

## Adımlar
- [x] V1: Kaynak okuyucuları, test örnekleri, testler, kapsam raporu (1 Aralık 2026)
- [x] V2: Karşılaştırma motoru, arşiv, planlayıcı, `data/` çıktıları, "kötüyse yayımlama" (1 Aralık 2026). Kasım arşivi V1 taramasından (`--onbellek`) yüklendi. 14 il (Afyonkarahisar, Amasya, Bartın, Bilecik, Bingöl, Edirne, Elazığ, Hatay, Kastamonu, Kırıkkale, Kilis, Tunceli, Yozgat, Zonguldak) sadece kykyurtmenu/kykyemekliste'de var; planlayıcı bunları öne alıyor.
- [x] V3: GitHub Actions ile günde 4 otomatik çalışma (1 Aralık 2026). Depo herkese açık: `github.com/farukonomist/yurt-menum-veri` (GitHub Desktop'tan yayınlandı; commit e-postası GitHub'ın gizli adresi `farukonomist@users.noreply.github.com`, bu depoda yerel `git config` da öyle). İlk çalışma (yayın push'u tetikledi) 2 dk'da yeşil bitti, bot `data/`'yı commit'ledi; bugün 21/81 il. GitHub sunucularından: kykyurtmenu.com 403 veriyor (planlayıcı sınırı 2'ye indi), kykyemekliste.com çalışıyor, diğerleri sorunsuz. `menus.json` raw adresten ~190 KB, sıkıştırılmış ~18 KB iniyor. Ayrıntılar aşağıda "Otomatik çalışma" bölümünde.
- [x] V4: Uygulama bağlandı (1 Aralık 2026, uygulama deposunda): `menuSource.ts` yeni adres/biçim, seçmeli yemekler "ya da" satırlarıyla, "Kaynak: kepce.org · 3 kaynak daha doğruluyor", boş günde son kontrol saati ve "Dünün menüsüne bak", Hakkında'da bütün kaynaklar ve kepce atfı. **`data/menus.json` biçimini değiştirirsen uygulamanın `parseMenuData`'sı da değişmeli** (yeni alan eklemek sorun değil; alan silmek/adını değiştirmek eski uygulamaları bozar → `version`'ı artır).
- [ ] V5: Öğrenci gönderimleri ve isteğe bağlı geliştirici e-postaları (plan 2 Aralık 2026). İlk plandaki "il müdürlüğü görsellerinden OCR" için okunacak kaynak çıkmadı (aşağıda "Öğrenci gönderimleri"); OCR'ı gönderilen fotoğraflarda Claude yapıyor.
  - [x] Adım 1 (2 Aralık 2026): `ogrenci` kaynağı, `npm run gonderim`, geri çekme (`retractMissing`), testler (100), push tetikleyicisine `gonderimler/**`.
  - [x] Adım 2 (17 Aralık 2026, uygulama deposunda 5. Parça Adım 4): hazır dolu e-posta (il, yurt, ay, fotoğraf ipuçları, gizlilik notu), "Nasıl gönderilir?" adımları, menüsü ayın ortasında biten ilde ana ekranda "Menü gönder" düğmesi, Hakkında'daki yazı.
  - [ ] Adım 3: ilk gerçek gönderim (fotoğraf gelince) uçtan uca.
  - [ ] Adım 4 (isteğe bağlı): kykyurtmenu.com, yurtmenu.net, kykyemek.com ve Play Store'daki KYK menü uygulamalarına e-posta taslakları (kullanıcı gönderir); erişim gelirse tek dosyalık okuyucu.
- [x] Ek sistemin ana toplayıcıya taşınması (plan 4 Aralık 2026; Adım 1–6 bitti 5 Aralık 2026). `kyk-ek-sistem/` kullanıcının 3 Aralık'ta başka bir araçla yazdığı modüldü: iş akışında ana toplayıcıdan sonra çalışıp `menus.json`'daki boşları kendi karar motoruyla dolduruyordu. İyi fikirleri ana toplayıcıya taşındı, modül silindi (git geçmişinde `af52a7b`). Kullanıcı kararları:
  - yurtmenu.net, ogrenciyemek.com ve kykyemek.com (ana sayfa) için izin var; bulunan başka siteler de onayla eklenecek.
  - Lisanssız GitHub depoları (Manisa ×2, Isparta/Syrblo, kykgunlukyemek) kullanılacak.
  - `menus.json` bütün ayı içerecek.

  Adımlar:
  - [x] Adım 1: otomatik GitHub depo keşfi kaldırıldı (herkes sahte menü sokabiliyordu), uyarı iki sistemden biri bozulunca da çalışıyor (`ae8e74f`).
  - [x] Adım 2: bozuk satır süzgeci ana toplayıcıda (yukarıda "Karar kuralları").
  - [x] Adım 3: bütün ay (okuma ve yayın ayın tamamı, `publishWindow`) ve planlayıcıda "yarım öğün" önceliği. Ana toplayıcı tek başına bugün 59 ilde menü verdi; kykyemek.net il sayfaları 12 saatte bir okunduğu için ay sonu günleri bir sonraki okumalarda dolar.
  - [x] Adım 4: izinli siteler ana okuyucu olarak, her site ayrı commit:
    - [x] 4a kykyemek.com: ana sayfa + şehir çerezi (yukarıda kaynak tablosu). İlk denemede 16 sayfada 465 öğün, uyuşmazlık 0.
    - [x] 4b yurtmenu.net il sayfaları. İnceleme sonucu: kykyemek.com'un kopyası (aynı 19 il) ve menüsüz 22 ilin hiçbiri orada yok. Kullanıcı yine de yedek olarak okunmasını istedi; kayıtlar kykyemek.com adına (yukarıda kaynak tablosu).
    - [x] 4c ogrenciyemek.com: okunmuyor. İnceleme menüsü olmayan illerde sahte menü gösterdiğini ortaya çıkardı; kullanıcı kararıyla ek sistemden de çıkarıldı (yukarıda kaynak tablosu).
  - [x] Adım 5: GitHub depoları ana okuyucu olarak (5 Aralık 2026): `manisa`, `manisaKula`, `isparta`, `kykgunlukyemek` (yukarıda kaynak tablosu). Isparta'da gün adıyla doğrulanamayan kayıt alınmaz; otomatik depo keşfi taşınmadı. Ek sistemdeki eski Manisa ayrıştırıcısının ArdaaaU'da `s`/`y` alanlarını (ikinci ana yemek, pilav) kaçırdığı görüldü; yenisi bütün alanları okur. Kuru denemede ana toplayıcı tek başına Manisa'yı 31 gün iki kaynakla veriyor, uyuşmazlık 0.
  - [x] Adım 6: ek sistem kaldırıldı (5 Aralık 2026). Önce ana toplayıcı arşivden, internete çıkmadan, tek başına yayın dosyasını üretti: yayındakiyle birebir aynı (2749 öğün, eksik ya da farklı öğün 0, bugün 61 il); yani ek sistem artık hiçbir şey eklemiyordu. İş akışı, `package.json` ve uyarı koşulu ek sistemden önceki hâline döndü; `kyk-ek-sistem/` ve `CLAUDE_BIRLESTIRME.md` silindi. **Ders:** o karşılaştırma hatalıydı (kopyadaki deneme yeni dosya yazmamıştı, yayındaki dosya kendisiyle karşılaştırıldı). Kaldırınca 23 ilde 15–30 Aralık (720 öğün, hepsi kykyemek.net) yayından düştü: site ayın ikinci yarısını sonradan eklemiş, ana okuyucu il sayfasını 12 saatte bir okuduğu için henüz görmemişti; ek sistem bu kuralı atladığı için almıştı. Düzeltme: ayı eksik ilin sayfası 3 saatte bir okunur. Bundan sonra karşılaştırmada üretilen dosyanın gerçekten yeni olduğunu (`generatedAt`) kontrol et.
  - [ ] Adım 7: yeni site araştırması (kullanıcı onayıyla).

## Burs listesi (`burslar/`)
Uygulamanın Yurdum › Burslar ekranı `burslar/burslar.json`'u indirir. Bu dosya iki şeyin birleşimidir, **elle düzenlenmez**:
- `burslar/elle.json` — elle yazılan, kurumun kendi sayfasından doğrulanan burslar (KYK, VGM, TEV ×2, TÜBİTAK 2205, İBB). Hep esastır: `covers`'taki sözler (kurum adları) sitelerdeki bir kayıtta geçerse o kayıt alınmaz. `skip`: alınmayacak site kayıtları, kimlik → neden (öğrenci bursu olmayanlar).
- `burslar/siteler.json` — iki siteden okunanlar (otomatik). **İzin: kullanıcının beyanı, 22 Aralık 2026** (guncel-egitim.org, microfon.co ve benzeri burs siteleri; düzenli çekilecek).
  - **Microfon** (`lib/burs/microfon.mjs`): `/scholarship?level=University&locationId=223&pageSize=200` sayfasına gömülü veri; ad, kurum, tutar, kesin tarihler. İlan sayfasından şartlar, düzey, kurumun başvuru adresi. Yabancı para birimli, İngilizce adlı ve yurt dışı ilanlar alınmaz. "Graduate" sitede yanlışlıkla "Mezun" yazıyor, yüksek lisans demek. "TL/ay" sadece ilan metni aylık olduğunu söylüyorsa.
  - **Güncel Eğitim** (`lib/burs/guncelEgitim.mjs`): kurum listesi; düzey, başvuru **ayları** (`months`; gün yok, tarih gibi gösterilmez), kısa açıklama. Yazısından kurumun kendi adresi ve "yeni başvuru alınmayacak" bilgisi. Yazılar Her Kelimesi Büyük; `metin.mjs` → `sentenceCase` sadece bilinen sıradan kelimeleri küçültür, tanımadığına dokunmaz (özel ad olabilir).
- **Birleştirme** (`lib/burs/birlestir.mjs`): aynı kurumun aynı tutar ve son günlü ilanları tek satır (Sabancı'nın üniversite üniversite ilanları); kurum iki sitede de varsa Microfon'un tarihi, Güncel Eğitim'in kurum adresi. 330 günden eski kapanmış ilan düşer. Bilinmeyen tutar `null`, tarih uydurulmaz.
- **Toplama** (`lib/burs/topla.mjs`): her gün iki liste sayfası; ayrıntı sayfası ilk kez ve 30 günde bir (günde en çok 8 + yeniler). Site okunamazsa ya da listesi yarıya inerse eski kayıt kalır.
- **İş akışı** `.github/workflows/burslar.yml`, "Bursları topla": 3 saatte bir uyanır, günde bir okur; `elle.json` değişince siteye gitmeden birleştirir. Menü toplamasından ayrı: biri bozulursa öteki durmaz. Bu yüzden `npm test` siteden gelen veriyi denetlemez (o testler menü toplamasının kapısı); denetimi `scripts/burslar.mjs` yazmadan önce yapar, sorunlu listeyi yayımlamaz. Bir site 3 günden uzun okunamazsa çalışma kırmızı biter.
- Komutlar: `npm run burslar` (elle yazılanların durumu, 45 günü geçen "ESKİ"), `-- --hepsi` (bütün liste), `npm run burslar:topla`, `npm run burslar:birlestir`.
- Alanlar (`lib/burslar.mjs` denetler): `id` (kalıcı), `name` (kurumun adı içinde olsun, satırda ayrıca yazmaz), `org`, `levels`, `who`, `amount` (yazı ya da `null`), `periods` (`{ from, to, toTime? }`), `when?`, `months?`, `applyUrl`, `termsUrl?`, `checkedAt` ya da `source`.
- **Elle yazılanların aylık kontrolü:** `npm run burslar` → kurumun sayfasına bak → yeni dönemi `periods`'a ekle, `checkedAt` ve `updatedAt`'i güncelle → `npm run burslar:birlestir` → `npm test` → commit → kullanıcı Pull/Push origin. Bilgi sadece kurumun kendi sayfasından. Bakılacak zamanlar: TÜBİTAK 2205 Mart ve Ekim; TEV Eylül; VGM Ekim; KYK öğretim yılı başı.

## Açık veri (`acik-veri/`)
- `acik-veri/urunler-tr/`: uygulamanın paketli ürün veritabanının (`kykyemek/assets/db/products_tr_v<N>.db`) ODbL paylaşım kopyası (`products_tr.jsonl` + lisans notu `README.md`). Open Food Facts'ten türetildiği için (ODbL 1.0, "aynı lisansla paylaş") uygulama yayındayken herkese açık durmalı: **silme, elle düzenleme.**
- Toplayıcıyla ilgisi yok. Uygulama deposunda `npm run build:products` (~12 dk, OFF dökümünden) → `npm run publish:products` (veritabanıyla birebir aynı olduğunu denetleyip buraya kopyalar) → bu depoda commit (kullanıcının "tamam"ından sonra) → kullanıcı GitHub Desktop'ta Pull/Push origin. Kurallar ve ayrıntılar uygulama deposunun `scripts/etl/` klasöründe.
- İş akışı bu klasöre dokunmaz: bot sadece `data/`'yı kaydeder, `push` tetikleyicisinde `acik-veri/` yok.
- İlk yayın: 7 Aralık 2026 (kullanıcı kararı: "hepsini ele al hallet").

## Otomatik çalışma (GitHub Actions)
- `.github/workflows/topla.yml`, "Menüleri topla": saatte bir uyanır (UTC `17 * * * *`; saat başı GitHub'da yoğun, 2 Aralık 00:00 çalışması hiç gelmedi), elle ("Run workflow") ve kod ya da öğrenci gönderimi değişince (`push`: kod dosyaları ve `gonderimler/**`; botun `data/` kayıtları tetiklemez).
- **Toplama kapısı (5 Aralık 2026):** GitHub zamanlanmış çalışmaların yarısından çoğunu hiç başlatmıyor ya da 1–3 saat geciktiriyordu (3–5 Aralık: günde 4 yerine ~2). Bu yüzden iş akışı saatte bir uyanır; ilk adım `scripts/dilim.mjs` (`lib/dates.mjs` → `slotOf`). Zamanlanmış çalışmada, Türkiye saatiyle aynı 6 saatlik dilimde (00–06, 06–12, 12–18, 18–24) zaten çalışılmışsa (`data/status.json` → `generatedAt`) `run=false` yazar ve sonraki adımlar atlanır; sitelere istek gitmez, çalışma ~15 sn'de yeşil biter. Push ve elle çalışma her zaman toplar; durum dosyası yoksa ya da bozuksa da toplanır. Sonuç: günde en fazla 4 tam çalışma (eski plan kadar), ama dilim başına 6 şans. Checkout `ref: main` ile yapılır: sırada bekleyen çalışma bir öncekinin yazdığı en yeni `status.json`'u görür.
- Tam çalışma: Node 24 → `npm ci` → `npm test` → `npm run topla` (hata verse de devam) → `data/` değiştiyse `github-actions[bot]` adıyla commit ("Menüler güncellendi: tarih saat", Türkiye saati Node ile hesaplanır) → `git pull --rebase` + push (3 deneme) → toplama başarısızsa çalışma kırmızı biter (GitHub e-posta atar).
- `permissions: contents: write`, `concurrency: topla` (aynı anda tek çalışma), 30 dk sınır. Testler geçmezse toplama hiç çalışmaz.
- Kaydetme adımı bilgisayarda sahte bir uzak depoyla denendi: aynı anda gelen başka commit'in üstüne doğru ekleniyor, değişiklik yoksa commit atılmıyor.
- `.gitattributes`: bütün metin dosyaları LF; Windows'taki elle çalıştırma ile GitHub'daki çalışma aynı dosyaları "değişmiş" göstermez.
- **Bot her çalışmada commit atar** (`menus.json`/`status.json`/`kapsam.md` içinde zaman var). Bilgisayarda çalışmadan önce GitHub Desktop'ta **"Fetch origin" / "Pull origin"** yapılmalı; yoksa yerel depo geride kalır ve push çakışır. Bilgisayarda `npm run topla` çalıştırmak çoğu zaman gereksiz; GitHub zaten çalıştırıyor (deneme için `--kuru`).
- Uygulamanın indireceği adres: `https://raw.githubusercontent.com/farukonomist/yurt-menum-veri/main/data/menus.json` (depo herkese açık olmalı).

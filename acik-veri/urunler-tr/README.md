# Yurt Menüm: Türkiye paketli ürünleri (Open Food Facts türevi)

Bu klasördeki `products_tr.jsonl` dosyası ve Yurt Menüm uygulamasındaki `products_tr_v4.db`,
**Open Food Facts** veritabanından türetilmiştir.

- Kaynak: Open Food Facts katkıcıları, https://world.openfoodfacts.org
- Veritabanı lisansı: Open Database License (ODbL) 1.0, https://opendatacommons.org/licenses/odbl/1-0/
- Tek tek kayıtların içeriği: Database Contents License (DbCL) 1.0, https://opendatacommons.org/licenses/dbcl/1-0/
- Bu türev veritabanı da **ODbL 1.0** ile paylaşılır. Kullanırken Open Food Facts'e atıf yapın ve
  türettiğiniz veritabanını aynı lisansla paylaşın.

## Yapılan işlemler
- OFF'un resmî toplu JSONL dökümünden (tarih: 2026-12-06T05:31:53Z) ülke etiketi "Türkiye" olan ya da barkodu
  868/869 ile başlayan ürünler alındı. Türkiye etiketi olmayanlardan sadece adı Türkçe (Türkçe ad alanı
  ya da ana dili Türkçe olan ürün) ve markası yazılı olanlar bırakıldı. Adı Türkçe olmayan ürünlerde adın
  dili `extra_json` içindeki `name_lang`'de yazar. Küçük harfle başlayan ad ve markaların ilk harfi
  büyütüldü; başka yazım değişikliği yapılmadı.
- Barkodlar doğrulandı (EAN-13/EAN-8 kontrol hanesi; UPC-A ve UPC-E EAN-13'e çevrildi); mağaza içi ve
  kupon numaraları alınmadı.
- Kalite süzgeci: ad, kalori, protein, karbonhidrat ve yağ zorunlu; eksi değer, 100 g'da 900 kcal'den
  fazla, tutarsız makro ve kalori (Atwater) gibi hatalı kayıtlar alınmadı. Değerler düzeltilmedi ya da
  tahmin edilmedi; OFF'un içindekiler listesinden tahmin ettiği değerler de alınmadı (sadece ambalaj ve
  üretici bilgisi). Sadece birim çevrildi (kJ → kcal, tuz → sodyum mg). kcal kutusuna kJ değeri
  yazılmış ürünlerde kcal, kJ'den çevrildi (notu: `kcal_tutarsizdi`).
- Aynı barkodun kopyalarından en dolu olanı bırakıldı; kategori ve porsiyon yazısı eklendi.
- Yurt Menüm'ün ayrı tuttuğu etiket verisinde de bulunan barkodlar bu dosyaya alınmadı.
- Ambalaj fotoğrafları ve logolar alınmadı.

## Dosya
`products_tr.jsonl`: her satır bir ürün (uygulamadaki veritabanının `foods` tablosunun aynısı).
Ürün sayısı: 6770. Oluşturma: 2026-12-25T14:04:12Z.

---

This dataset is derived from Open Food Facts (https://world.openfoodfacts.org) and is made available
under the Open Database License (ODbL) 1.0. Individual contents are under the Database Contents License
(DbCL) 1.0. Product photos and logos are not included.

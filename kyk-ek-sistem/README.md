# KYK Ek Sistem (`kyk-ek-sistem`)

Bu klasör, mevcut `yurt-menum-veri` toplayıcısına ve `kykyemek` mobil uygulamasına **hiçbir şekilde dokunmadan** eksik, yarım kalan, eski ayda takılan veya bozuk yazı sızan illerin menülerini arka planda otomatik tamamlayan bağımsız yan modüldür.

## Temel İlkeler
1. **Tam İzolasyon:** Tüm kodlar yalnızca `kyk-ek-sistem/` içindedir; dış paket (`npm install`) gerektirmez, doğrudan Node.js (22+) ile çalışır.
2. **Sağlam Veriye Dokunmama (Altın Kural):** Mevcut `data/menus.json` içinde bir ilin ilgili gün ve öğününde geçerli bir yemek listesi zaten varsa, bu modül o kayda **asla dokunmaz**.
3. **Tam Ay (1–30/31 Gün) ve Nokta Atışı Tamamlama:**
   - Mevcut `data/menus.json` dosyasındaki 14 günlük kesintiyi kaldırıp çıktıyı **aktif ayın tamamına (1–30/31 gün sabah + akşam)** genişletir.
   - Yalnızca menüsü boş olan, eski ayda takılı kalan, tek öğünü eksik kalan, ayın kalan günleri kesilmiş olan veya yemek adı yerine bozuk arayüz metni sızmış kayıtlarda otomatik devreye girer; uydurma/yedek veri eklemez.
4. **Birebir Şema Uyumu:** Üretilen çıktı, mobil uygulamanın (`src/data/menuSource.ts`) beklediği `version: 1` `menus.json` biçimiyle birebir aynıdır; şema doğrulamasından geçmeyen hiçbir veri yazılmaz.

## Komutlar

```bash
# Birim ve güvenlik testlerini çalıştır
node --test kyk-ek-sistem/test/ek-sistem.test.mjs

# Mevcut data/menus.json'a dokunmadan çalıştır, sonucu kyk-ek-sistem/cikti/ altına yaz ve 81 il raporunu göster
node kyk-ek-sistem/index.mjs

# Tamamlanmış ve doğrulanmış veriyi doğrudan data/menus.json üzerine güvenle uygula (üretim/GitHub Actions için)
node kyk-ek-sistem/index.mjs --uygula
```

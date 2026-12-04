# CLAUDE_BIRLESTIRME.md — `kyk-ek-sistem` Tek Noktadan Bağlama Kılavuzu

Bu belge, `yurt-menum-veri` projesinin içine tamamen izole şekilde eklenen **`kyk-ek-sistem/`** yan modülünü mevcut çalışan sisteme ve mobil uygulamaya (`kykyemek`) hiçbir zarar vermeden **tek noktadan** bağlamak için hazırlanmıştır.

---

## 1. `kyk-ek-sistem/` Nedir ve Ne Yapar?

- **Tam İzole Yan Modül:** Tüm kodlar yalnızca `kyk-ek-sistem/` klasöründedir. Dış paket (`npm install`) gerektirmez; saf Node.js (22+) ile doğrudan çalışır. Mevcut `index.mjs`, `lib/`, `sources/`, `data/months/` veya mobil uygulama (`kykyemek`) dosyalarının **hiçbirine dokunmaz**.
- **Tam Ay (1–30/31 Gün Sabah + Akşam) ve Nokta Atışı Devreye Girme:**
  - Mevcut toplayıcının `bugün + 10 gün` ile kestiği `data/menus.json` dosyasını okur, tarih penceresini **aktif ayın tamamına (ayın 1'inden 30/31'ine kadar tüm günler, sabah + akşam)** genişletir, `data/months/` arşivinde kesilmiş tam ay kayıtlarını geri yükler ve yalnızca:
    1. Menüsü tamamen **boş** olan illerde,
    2. Ayın kalan günleri (**13–31. günler**) kesilmiş veya eksik olan illerde,
    3. Sadece **eski ayın (ör. Kasım sonu)** menüsü kalıp aktif ayın menüsü gelmeyen illerde,
    4. Tek öğünü gelip diğer öğünü **eksik (yarım)** kalan günlerde (ör. Adana'da kahvaltı var, akşam yok),
    5. Yemek adı yerine kaynak sitenin **bozuk arayüz/düğme metni** sızmış kayıtlarda (ör. Kars, Manisa, Sinop'taki `"←Kars KYK Yemek Listesi"`, `"KahvaltıAkşam"`)
    otomatik devreye girer.
- **14 Kaynaklı Tamamlama:** Yerel aylık arşivi (`data/months/`), izinli kaynakların hafta/sayfa kilitsiz uç noktalarını (`kykmenu.com.tr`, `kykyemek.net`, `kykyemekliste.com`, `kykyurtmenu.com`, `kepce.org`, `kyk-yemek-api`), önceden kapalı sanılan açık HTML sayfalarını (`kykyemek.com` ana sayfa görünümü, `yurtmenu.net` açık şehir sayfaları), `ogrenciyemek.com` açık sayfalarını ve GitHub üzerindeki il bazlı açık veri depolarını (`Onurkan-Demir/kyk_yemek` Manisa 31 gün, `ArdaaaU/KykYemek`, `Syrblo/telegram-kyk-menu-botu` Isparta 31 gün, `ramazanberatyildiz-create/kykgunlukyemek` 38+ il aynası, `cantsdlnn/tokat-kyk-menu` ana toplayıcıda; otomatik GitHub il deposu keşfi 4 Aralık 2026'da güvenlik nedeniyle kaldırıldı) paralel ve `robots.txt` uyumlu olarak tarar.
- **Altın Kural (Sağlam Veriyi %100 Koruma):**
  - `data/menus.json` içindeki mevcut sağlam öğünlerin (`items`, `calories`, `source`, `url`, `confirmedBy`) **tek bir karakterine bile dokunmaz**.
  - Yazmadan önce `verifyProtectedMealsIntact()` ile mevcut sağlam öğünlerin %100 korunduğunu, `validateMenusSchema()` ile de çıktının mobil uygulamanın (`kykyemek/src/data/menuSource.ts`) beklediği `version: 1` formatıyla birebir aynı olduğunu matematiksel olarak doğrular. Herhangi bir sorun veya öğün sayısında düşüş görürse dosyaya **asla yazmaz**.

---

## 2. Mevcut Sisteme Tek Noktadan Bağlama Adımları (Claude Code İçin)

Mevcut kaynak kodlarda veya mobil uygulamada **hiçbir değişiklik yapma**. Yalnızca aşağıdaki 2 küçük bağlantıyı ekle:

### Adım A — `.github/workflows/topla.yml` Güncellemesi (Tek Bağlantı Noktası)

1. `on.push.paths` listesine `'kyk-ek-sistem/**'` satırını ekle:
   ```yaml
       paths:
         - '.github/workflows/topla.yml'
         - 'index.mjs'
         - 'lib/**'
         - 'sources/**'
         - 'kyk-ek-sistem/**'
         - 'gonderimler/**'
         - 'package.json'
         - 'package-lock.json'
   ```

2. `Menüleri topla` (`npm run topla`) adımının **hemen altına**, `Değişen verileri kaydet` adımından **hemen önce** şu tek adımı ekle (ve en alttaki uyarı adımının koşulunu yalnızca her iki adım da başarısızsa uyaracak şekilde `steps.topla.outcome == 'failure' && steps.ek_topla.outcome == 'failure'` yap):
   ```yaml
         - name: Eksik ve yarım illeri tamamla (Ek Sistem)
           id: ek_topla
           if: ${{ !cancelled() }}
           continue-on-error: true
           run: node kyk-ek-sistem/index.mjs --uygula
   ```
   > **Neden güvenli ve her ay otomatik yenilenir?** Günde 4 kez çalışan zamanlayıcıda (`06:17`, `12:17`, `18:17`, `00:17`) ana `npm run topla` çalışıp `data/months/` arşivini ve `data/menus.json` dosyasını ürettikten hemen sonra `kyk-ek-sistem` çalışır; sağlam verilere hiç dokunmadan sadece eksik/yarım/bozuk illeri tamamlar ve ay değiştiğinde (ör. 1 Ocak, 1 Şubat...) yeni ayın 1–28/29/30/31 günlük penceresine otomatik geçer. Ek sistemde bir hata olsa bile `continue-on-error: true` sayesinde ana sistem hiç aksamaz.

### Adım B — `package.json` Güncellemesi (İsteğe Bağlı Kısayol)

`package.json` içindeki `"scripts"` bölümüne kolay çalıştırma ve test için şu iki satırı ekleyebilirsin:
```json
    "ek:test": "node --test kyk-ek-sistem/test/ek-sistem.test.mjs",
    "ek:topla": "node kyk-ek-sistem/index.mjs --uygula"
```

---

## 3. Adım Adım Test Etme

Birleştirmeden önce ve sonra sırasıyla şu komutları çalıştırarak her şeyin kusursuz olduğunu doğrula:

```bash
# 1) Mevcut ana toplayıcının kendi testleri (100/100 geçmeli)
npm test

# 2) Ek sistemin birim, yeni ay geçişi ve Altın Kural güvenlik testleri (7/7 geçmeli)
node --test kyk-ek-sistem/test/ek-sistem.test.mjs

# 3) Mevcut data/menus.json dosyasına dokunmadan deneme (çıktıyı kyk-ek-sistem/cikti/ altına yazar)
node kyk-ek-sistem/index.mjs

# 4) Doğrudan data/menus.json üzerine güvenli tamamlama uygulaması
node kyk-ek-sistem/index.mjs --uygula
```

Mobil uygulama (`../kykyemek`) tarafında uyumluluğu teyit etmek istersen:
```bash
cd ../kykyemek
npm test
```
*(Mobil uygulama `data/menus.json` dosyasını GitHub üzerinden aynı adresten ve aynı `version: 1` şemasıyla okuduğu için uygulama kodunda hiçbir değişiklik gerekmez.)*

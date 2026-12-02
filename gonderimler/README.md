# Öğrenci gönderimleri

Bu klasördeki menüler, Yurt Menüm uygulamasındaki "Menü gönder" ile öğrencilerin e-postayla gönderdiği yurt panosu fotoğraflarından aktarılır ve eklenmeden önce elle kontrol edilir. Uygulamada kaynak olarak "Öğrenci gönderimi" yazar.

- Fotoğraflar ve gönderenlerin adı ya da e-postası burada tutulmaz.
- Dosya: `YYYY-AA/<il>.json` (ör. `2026-12/van.json`). Biçimi `sources/ogrenci.mjs` dosyasının başında anlatılıyor.
- Kontrol: `npm run gonderim -- gonderimler/2026-12/van.json` (sorunlu dosya yayına girmez).
- Yanlış eklenmiş bir menüyü kaldırmak için dosyayı silmek ya da düzeltmek yeter; bir sonraki çalışmada yayından da kalkar.

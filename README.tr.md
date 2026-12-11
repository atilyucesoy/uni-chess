# UniChess (Türkçe)

[English](README.md) · **Türkçe** · [Mimari ve Kararlar](docs/architecture.md) · [Yayınlama Rehberi](YAYINLAMA.md)

**UniChess**, ilk olarak **İstanbul Teknik Üniversitesi (İTÜ) Satranç Kulübü** için geliştirilen, ardından birden fazla üniversite satranç kulübünü (ilk pilot **Hacettepe Üniversitesi**) tek bir sıfır bütçeli altyapıda birbirinden tamamen izole biçimde barındıracak şekilde genişletilen turnuva yönetimi ve kulüp Elo platformudur.

## Öne Çıkan Özellikler

- **Çoklu Üniversite (Multi-Tenant) Yapısı:** Her kulübün kendi doğrudan bağlantısı (`/itu`, `/hacettepe`, `/bogazici`), kendi renk teması (`brown`, `crimson`, `navy`, `forest`), kendi logosu, izole oyuncu havuzu ve kulüp Elo sistemi bulunur. Arayüzde kulüp değiştirici yoktur; kök sayfa (`/`) yalnızca platform bilgisini gösterir.
- **Sunucu Taraflı Yönetici İzolasyonu:** Her üniversitenin kendi kulüp yöneticisi (`owner`) kendi organizatörlerini ekleyebilir, Elo politikasını ve dönemlerini düzenleyebilir, ancak başka bir üniversitenin verisine yazamaz. Platform yöneticisi (superadmin) SQL yazmadan arayüzden yeni üniversiteler oluşturabilir.
- **Üç Turnuva Formatı:**
  - **İsviçre Sistemi:** Gerçek FIDE Dutch 2026 C++ motoru (**bbpPairings 6.0.0**).
  - **Kupa (Eleme):** Tek veya çift elemeli FIDE Dünya Kupası ağacı ($N+1-x$), 1 veya 2 oyun + Armageddon, üçüncülük maçı ve Büyük Final rövanşı.
  - **Döner (Round-Robin):** FIDE Berger tablosu, tek/çift devre ve canlı çapraz tablo.
- **Misafir Oyuncular (`M` Rozeti):** Başka üniversitelerden gelen oyuncular misafir olarak işaretlenebilir. Listelerde `M` rozeti (üzerine gelindiğinde tam kurum bilgisi) ile görünürler; kulüp Elo'su kazanabilirler ancak dönem Grand Prix sıralamasına otomatik olarak dahil edilmezler.
- **Salon Projeksiyonu ve Deneme Alanı:** 20 masayı tek 1080p ekrana sığdıran salt okunur projeksiyon görünümü (`#projection/:id`) ve gerçek kayıtları etkilemeden yeni yöneticilerin pratik yapabileceği bellek içi deneme alanı (`#sandbox`).

## Yerel Kurulum

```bash
git clone https://github.com/atilyucesoy/uni-chess.git
cd uni-chess
npm ci
npm run setup
npm run engine:install
npm run dev
```

- Karşılama sayfası: **http://127.0.0.1:5173/**
- İTÜ kulüp sayfası: **http://127.0.0.1:5173/itu**
- Platform yöneticisi girişiyle (`.env` içindeki `atil` hesabı) arayüzden tek tıkla **Hacettepe** veya **Boğaziçi** şablonlarıyla yeni kulüpler oluşturabilirsiniz.

## Testler

```bash
npm test           # Birim, motor, Elo, misafir GP ve çoklu kulüp güvenlik testleri
npm run build      # TypeScript ve üretim derlemesi
npm run test:e2e   # Playwright tarayıcı testleri
```

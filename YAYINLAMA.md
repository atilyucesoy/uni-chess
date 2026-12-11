# UniChess Yayınlama ve Çoklu Üniversite Rehberi

Bu rehber **UniChess** uygulamasının ücretsiz **Supabase + Render** üzerinde kurulumunu, mevcut İTÜ verisinin kayıpsız yükseltilmesini ve yeni üniversite kulüplerinin (ör. Hacettepe, Boğaziçi) eklenmesini açıklar.

## 1. Mevcut İTÜ Veritabanını UniChess'e Yükseltme (Kayıpsız)

> **Önemli:** Canlı Supabase veritabanını asla sıfırlamayın.

1. [Supabase Dashboard](https://supabase.com/dashboard) → **SQL Editor** ekranını açın.
2. Repodaki [`supabase/migrations/20261211000000_multi_club.sql`](supabase/migrations/20261211000000_multi_club.sql) dosyasının tamamını kopyalayıp çalıştırın.
3. Bu migration:
   - Yeni `public.clubs` ve geleceğe dönük `public.member_identities` tablolarını RLS korumalı olarak oluşturur.
   - Mevcut `public.club_state (id = 1)` satırını **silmeden** birebir `public.clubs (slug = 'itu')` satırına kopyalar (tüm oyuncular, turnuvalar, Elo geçmişi ve yönetici hesapları aynen korunur).
   - Kulüp bazlı atomik kayıt RPC'si `save_club_state_by_slug`'ı ekler.

*(Sıfırdan yeni bir veritabanı kuruyorsanız doğrudan [`supabase/schema.sql`](supabase/schema.sql) dosyasını çalıştırın.)*

## 2. Render Web Service Ayarları

Render panelinde **Web Service** (Node, **Free** plan) kullanılır. (Düzenli pingleyici kullanıldığı için ayrı bir Static Site servisine gerek yoktur.)

| Alan | Değer |
| --- | --- |
| Build Command | `npm ci && npm run engine:install && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

Gerekli Environment Variables:

| Key | Açıklama |
| --- | --- |
| `NODE_VERSION` | `22.23.1` |
| `NODE_ENV` | `production` |
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase gizli `service_role` anahtarı (asla `VITE_` yapmayın) |
| `SESSION_SECRET` | En az 32 karakter rastgele gizli değer |
| `ADMIN_USERNAME` | İlk kurulum için platform yöneticisi kullanıcı adı (örn. `atil`) |
| `ADMIN_NAME` | Platform yöneticisi görünen adı |
| `ADMIN_PASSWORD` | En az 12 karakter güçlü başlangıç şifresi |
| `APP_ORIGIN` | Canlı adres (örn. `https://uni-chess.onrender.com`, sonunda `/` olmadan) |

## 3. Yeni Üniversite Ekleme (Örn. Hacettepe)

SQL yazmanıza gerek yoktur:

1. Canlı adrese (veya `/itu` adresine) Platform Yöneticisi (`superadmin`) hesabınızla giriş yapın.
2. Kök sayfada **Platform yönetimi** veya `/itu#settings` içinde **Platform üniversiteleri** düğmesine tıklayın.
3. **Hacettepe şablonu** (veya **Boğaziçi şablonu** / özel kulüp) seçin; Hacettepe kulüp yöneticisi (`owner`) için kullanıcı adı ve en az 12 karakterlik başlangıç şifresi belirleyip oluşturun.
4. Hacettepe'ye yalnızca şu iki bilgiyi paylaşın:
   - Kulüp bağlantısı: `https://<alan-adiniz>/hacettepe`
   - Hacettepe yöneticisi kullanıcı adı ve şifresi

Hacettepe yöneticisi yalnızca `/hacettepe` üzerinde tam yetkiye (turnuva, oyuncu, alt yönetici, Elo politikası, tema, yedek) sahip olur; `/itu` veya diğer üniversitelerin verilerine yazma yetkisi sunucu tarafından engellenir.

## 4. Turnuva Gecesi Kontrol Listesi

1. Turnuvadan 15 dakika önce kulüp adresinin (`/itu`, `/hacettepe`) ve Supabase projesinin aktif olduğunu doğrulayın.
2. Tur sonlarında **Kulüp ayarları → Tam yedek indir** ile JSON yedeği alın (yönetici şifre hashleri içerir; GitHub'a koymayın).
3. Geri yükleme gerekirse sunucuyu durdurup `npm run backup:restore -- <yedek.json> --club <slug> --confirm-replace` komutunu kullanın.

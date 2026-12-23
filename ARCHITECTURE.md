# MG Takip Mobil Mimarisi (Android)

Bu belge Android uygulamasının mimarisini, alınan kararları ve uygulama sırasını tanımlar.
Web ve iOS mevcut sunucu/PWA yapısında kalır; Android bu depoda ayrı ve yerel-öncelikli
çalışır.

## Alınan kararlar

1. **Çift mod**
   - **Telefon-yerel mod:** Kullanıcı iSmart hesabını doğrudan telefondan bağlar. Araç verileri,
     ayarlar, planlar, otomasyonlar, komut kuyruğu ve grafikler yalnızca telefonda tutulur.
     Sunucuya araç telemetrisi yazılmaz.
   - **Sunucu bağlantılı mod:** Mevcut MG Takip hesabı ve sunucu polling/otomasyon kullanılır.
     Telefon veriyi tek bir senkron uç noktasından delta olarak çeker ve yerel veritabanına yazar.
2. **Hesap ve abonelik**
   - Telefon-yerel modda MG Takip hesabı ve sunucu aboneliği gerekmez; kullanıcı doğrudan
     iSmart hesabıyla başlar. Sunucuya telemetri veya lisans isteği gönderilmez.
   - Sunucuda hesap, oturum, abonelik/ruhsat ve Play satın alma doğrulaması tutulur; bu
     özellikler yalnızca sunucu bağlantılı modda kullanılır.
   - Sunucu bağlantılı modda MG Takip hesabıyla giriş/kayıt yapılır; telefon verileri delta
     senkron ile alır. Yerel mod internet olmadan (iSmart erişimi hariç) çalışır.
3. **Sayfa kapsamı**
   - Panel, Kontrol, Klima, Şarj, Sürüş, Grafikler, Planlama, Otomasyonlar, Ayarlar, Kurulum,
     Gizlilik, Hesap Silme ve Yönetim/Üyelik dahil tüm sayfalar mobil arayüzle yerelleştirilir.
   - Yönetim ve üyelik işlemleri doğası gereği sunucu gerektirir; bu sayfalar yerel arayüzle
     çalışır ancak işlem için sunucu bağlantılı mod gerekir. Telefon-yerel modda kullanıcıya
     açıklayıcı yönlendirme gösterilir.
4. **Arayüz**
   - Yerleşim ve bileşenler web ile birebir aynı olacak: aynı React görünüm bileşenleri, aynı
     CSS sınıfları ve aynı sayfa düzeni.
   - Fark yalnızca mobil kabukta olacak: splash, uygulama ikonu, sistem çubukları, safe-area,
     Android geri tuşu, otomatik doldurma, dokunma geri bildirimi, pull-to-refresh.
   - Sayfa geçişinde ağ isteği ve yükleme ekranı olmayacak.

## Veri akışı

### Telefon-yerel mod

```
iSmart API (SAIC)  <──>  SAIC istemcisi (telefonda, CapacitorHttp/fetch)
                                │
                                ▼
                        Yerel SQLite (Android)
                                │
                                ▼
                        Bellek içi store
                                │
                                ▼
                     Web ile aynı sayfa bileşenleri
```

- Uygulama açılışında yerel veritabanı belleğe yüklenir; ilk kare beklemeden çizilir.
- Aynı anda arka planda sessiz iSmart güncellemesi başlar; gelen veri ekranda anlık güncellenir.
- Periyodik polling ayarlardaki sıklığa göre çalışır; uygulama öne gelince anlık güncelleme yapılır.
- Komutlar telefon içi kuyrukta yürütülür ve doğrulanır.
- Otomasyonlar ve hızlı başlat telefon içinde değerlendirilir.
- Grafik, şarj oturumu, sürüş ve tüketim hesapları telefonda yapılır.

### Sunucu bağlantılı mod

- Sunucu polling, otomasyon ve komut kuyruğunu işletmeye devam eder.
- Telefon sadece tek bir `/api/mobile/sync` isteğiyle:
  - profil/abonelik durumu,
  - araçlar,
  - ayarlar,
  - otomasyonlar ve kısayol,
  - komut durumları,
  - cursor/since sonrası yeni ölçümleri
  tek pakette alır.
- Telefon bu paketi yerel veritabanına yazar; bütün sayfalar ve grafikler yine yerel veriden çizilir.
- Sayfa başına `/api/mobile/snapshot?screen=...` gibi istekler kaldırılır.

## Yerel depolama

Android yerel SQLite veritabanı (native plugin):

- `vehicles`, `samples`, `poll_state`, `settings`, `meta`, `automations`, `automation_events`,
  `command_jobs`, `events`, `location_events`, `sync_cursor`, `local_account`.
- iSmart kullanıcı adı/şifresi ve token'lar **Android Keystore** ile şifreli saklanır.
- WebView `localStorage` yalnızca küçük tercihler için kullanılır; telemetri/önbellek orada tutulmaz.

## Çekirdek kod paylaşımı

Sunucudaki `lib/` altındaki Node/Next bağımlı kod ile saf hesaplama kodunu ayırıyoruz:

- `shared/lib` ve `src/core` (taşınabilir): SAIC istemcisi ve şifreleme, bölgeler, komut
  tanımları, metrics/grafik hesapları, şarj/sürüş oturumları, planlama, otomasyon eşleme,
  formatlama.
- Sunucu tarafı (`C:\mgtakip-server`): SQLite (`better-sqlite3`), Next action'ları, auth,
  Telegram, Play doğrulaması.
- Android tarafı: aynı çekirdek modülleri Vite/Capacitor içinde kullanır; veri erişimi için
  yerel SQLite adaptörünü (`MgtLocalDb`) sağlar.
- Sunucu ve Android aynı örnek veri setlerinde aynı sonuçları üretmeli; ortak altın testler.

## Android arka plan

- Uygulama öndeyken anlık güncelleme.
- Periyodik arka plan: WorkManager (Android en az 15 dk) veya kullanıcı izniyle bildirimli
  foreground service / AlarmManager.
- Kullanıcıya pil optimizasyonu ve bildirim izni seçenekleri açıkça gösterilir.
- Otomasyonlar telefon-yerel modda yalnızca uygulama/servis çalışırken değerlendirilir.

## Sunucu uçları (hedef)

- Korunacak: `/api/mobile/login`, `/api/billing/play`, hesap/abonelik uçları.
- Sunucu bağlantılı mod: `GET /api/mobile/sync?since=...` (tek paket/delta).
- Telefon-yerel modda sunucu uçları kullanılmaz; sunucuda araç verisi oluşmaz.

## Uygulama sırası

### Faz 0 — Sözleşme ve iskelet
- [x] Mimari kararların netleştirilmesi
- [x] SAIC istemcisinin taşınabilir hale getirilmesi (Buffer/Telegram bağımlılıkları ayrıldı)
- [x] Yerel SQLite şeması ve JS veri erişim arayüzü (`MgtLocalDb`, `src/local/store.ts`)
- [x] Sync paketi ve `/api/mobile/sync` sözleşmesi (sunucu + Android istemcisi)
- [x] Ruhsat kontrolü için `/api/mobile/entitlement` (yalnız VIN lisans kaydı, telemetri yok)

### Faz 1 — Çekirdek ve yerel depolama
- [x] Android SQLite plugin'i + Keystore güvenli saklama plugin'i
- [x] Taşınabilir hesaplama modüllerinin ayrılması (`src/core`)
- [x] Yerel iSmart bağlantısı: giriş, araç listesi, ölçüm okuma, komut kuyruğu
- [~] Sunucu ile karşılaştırmalı altın testler (temel akışlar mock iSmart ve dev sunucu ile doğrulandı)

### Faz 2 — Telefon içi veri motoru
- [x] Açılışta anlık güncelleme + periyodik zamanlayıcı (uygulama/ön planda)
- [x] Yerel komut kuyruğu ve otomasyon değerlendirmesi
- [x] Sunucu modu için tek sync ucu ve delta aktarım
- [x] Sayfa başına snapshot isteklerinin kaldırılması
- [x] Android arka plan foreground service (`MgtPollService` + `MgtBackground`) entegrasyonu

### Faz 3 — Ortak arayüz
- [x] Mobil router + bellek içi store; yükleme ekranlarının kaldırılması
- [x] Ana araç ekranları, Ayarlar, Planlama/Otomasyon, Kurulum, Üyelik, Gizlilik, Hesap Silme
- [x] Yönetim ve Üyelik yönetimi (sunucu bağlantılı mod)
- [x] Mobil kabuk, splash, geri tuşu, otomatik doldurma, Play Billing
- [ ] İleri düzey deneysel yönetim ekranları (untested/everything) için tam yerel port

### Faz 4 — Cihaz doğrulaması ve temizlik
- [~] Uçuş modu, arka plan izinleri, pil testleri (cihaz bağlantısı kesildiğinde kalanlar)
- [x] Eski mobil snapshot/önbellek kodunun kaldırılması
- [ ] Sürüm ve changelog (kullanıcı onayıyla)

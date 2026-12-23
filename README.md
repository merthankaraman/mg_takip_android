# MG Takip Android

**MG Takip**, MG iSmart hesabınızdaki aracınızın şarj, sürüş ve durum verilerini telefonunuzda
gösteren bağımsız bir Android uygulamasıdır. İsteğe bağlı olarak bir MG Takip sunucusuna
bağlanabilir; ancak **sunucu olmadan da yalnızca iSmart hesabınızla çalışabilir**.

> **Bağımsız proje:** MG Takip, MG veya SAIC ile bağlantılı, onlar tarafından yetkilendirilmiş
> ya da resmi bir uygulama değildir. MG ve iSmart, ilgili hak sahiplerinin tescilli
> markalarıdır. Uygulama yalnızca kullanıcının kendi iSmart hesabı ve aracı için veri gösterir.

Proje **MIT lisanslıdır**; isteyen herkes kullanabilir, değiştirebilir ve dağıtabilir.

## Ekran görüntüleri

<p>
  <img src="docs/screenshot-home.png" width="250" alt="Ana panel" />
  <img src="docs/screenshot-charge.png" width="250" alt="Şarj ekranı" />
  <img src="docs/screenshot-widget.png" width="250" alt="Ana ekran widget'ı" />
</p>

![MG Takip](docs/feature-graphic.png)

## Özellikler

- **İki kullanım modu**
  - **Telefon-yerel mod:** MG Takip hesabı oluşturmadan yalnızca iSmart hesabınızla çalışır.
    Veriler, ayarlar, otomasyonlar, komut geçmişi ve grafikler yalnızca telefonda (SQLite)
    saklanır. Araç telemetrisi MG Takip sunucusuna gönderilmez.
  - **Sunucu bağlantılı mod:** MG Takip hesabıyla giriş yapılır. Sunucu polling, otomasyon ve
    komut kuyruğunu yönetir; telefon tek bir delta senkron isteğiyle verileri alır.
- **Araç ekranları:** Ana panel, kontrol (kilit/kapı/cam/bagaj/korna), klima, şarj, sürüş,
  grafikler, planlama ve otomasyonlar. Arayüz web panelle ortak React bileşenlerini kullanır.
- **Ana ekran widget'ı:** Kilit, klima ve şarj için hızlı kontroller; batarya, menzil ve şarj
  gücü bilgisi.
- **Araç görünümü:** Gövde rengi seçimi ve ana ekran/widget için isteğe bağlı özel araç
  fotoğrafı (şeffaf arka planlı PNG/WebP desteklenir).
- **Demo modu:** Hesap açmadan örnek MG4 verileriyle uygulamayı deneme.
- **Google Play Billing altyapısı:** Tek seferlik `mgt_local_2y`, `mgt_server_1y` ve
  `mgt_lifetime` paketleri için hazır kod (gerçek satın alma için uygulamanın Google Play’de
  yayınlanması ve sunucu doğrulaması gerekir).
- **Güvenlik:** iSmart şifresi ve oturum token’ları Android Keystore + AES-GCM ile şifreli
  saklanır. Release build’de JS paketi otomatik olarak obfuscate edilir; `allowBackup` ve
  cleartext trafik kapalıdır.
- **Reklamsız:** Reklam ağı, üçüncü taraf analitik veya izleme SDK’sı yoktur.

## İndirme ve kurulum (APK)

1. GitHub’daki **Releases** sayfasını açın.
2. Son sürümdeki `app-release.apk` dosyasını indirin.
3. Telefonda **Bilinmeyen kaynaklardan uygulama yükleme** iznini verin; Play Protect
   “bilinmeyen geliştirici” uyarısı gösterebilir.
4. APK’yı açıp kurun.

Gereksinimler:

- **Android 8.0 (API 26) veya üzeri**
- İnternet bağlantısı (iSmart erişimi için)
- Widget için Android ana ekran widget destekli bir launcher

Notlar:

- Google Play dışından kurulumda otomatik güncelleme yoktur; yeni sürümleri Releases’tan
  tekrar indirmeniz gerekir. Yeni APK’lar aynı imza anahtarıyla imzalandığı için mevcut
  kurulumun üzerine güncellenebilir.
- Uygulama telefonda **telefon düzeni** için tasarlanmıştır; tabletlerde de açılır ancak
  tablet optimizasyonu yoktur.
- Play Store’dan kurulmadığı için Google Play Integrity doğrulaması isteyen sunucularda
  (`MGT_PLAY_INTEGRITY_REQUIRED=1`) çalışmaz. Varsayılan sunucu ayarında bu zorunluluk kapalıdır.

## İlk kullanım

Uygulama açıldığında üç seçenek vardır:

1. **Kayıt olmadan demoyu gör:** Hesap açmadan örnek araç verileriyle tüm arayüzü inceler.
   Komutlar gerçek araca gitmez.
2. **MG Takip hesabıyla giriş / kayıt (üst bölüm):** Sunucu bağlantılı moddur. Hesap
   oluşturulur, giriş yapılır ve iSmart hesabı bağlanır. Veriler sunucu üzerinden senkronlanır.
3. **Yerel devam et (alt bölüm):** MG Takip hesabı açmadan yalnızca iSmart e-posta/telefon ve
   iSmart şifresiyle devam edilir. Veriler yalnızca telefonda saklanır; sunucuya hesap veya
   telemetri gönderilmez.

> **Not:** Araç sahibinin ana iSmart hesabı bağlanamaz. Lütfen iSmart uygulamasında aracı
> paylaştığınız **ikinci kullanıcı** hesabını kullanın.

### Telefon-yerel mod nasıl kullanılır?

1. Giriş ekranının altındaki **Yerel devam et** butonuna basın.
2. Bölgeyi seçin, iSmart e-posta/telefon numaranızı ve iSmart şifrenizi girin.
3. **Bağlan** deyin; araç verileri iSmart’tan doğrudan telefona çekilir.
4. Veriler cihazda SQLite içinde tutulur; uygulama yalnızca iSmart/SAIC servislerine ve
   (kullanırsanız) ABRP entegrasyonuna istek atar.

Bu modda MG Takip sunucusu kapalı olsa bile uygulama çalışır. Sunucu bağlantılı moda geçmek
isterseniz çıkış yapıp giriş ekranından MG Takip hesabınızla giriş yapabilirsiniz. Çıkış yapmak
telefondaki yerel verileri siler.

### Sunucu bağlantılı mod nasıl kullanılır?

1. Giriş ekranından MG Takip hesabınıza giriş yapın veya **Kayıt ol** ile hesap oluşturun.
   Hesap onayı yönetici tarafından yapılır.
2. Kurulum ekranında **Sunucu bağlantılı** modu seçin.
3. Sunucudaki iSmart hesabınızı bağlayın veya demo modunu deneyin.
4. Uygulama `https://mgtakip.online` adresindeki sunucuyla senkronlanır. Kendi sunucunuzu
   kullanmak için aşağıdaki **Sunucu adresi** bölümüne bakın.

### Ayarlar ve özellikler

- **Araç ve görünüm:** Araç rengi seçimi, özel araç fotoğrafı yükleme, basınç birimi.
  Fotoğraf seçerken telefonunuzun sistem seçicisi açılır; bazı telefonlarda fotoğrafa
  dokunduktan sonra **Seç / Aç / Ekle** düğmesine basmanız gerekir. JPEG, PNG ve WebP
  önerilir; şeffaf PNG/WebP arka planı korunur. Çok büyük (30 MB üzeri) veya HEIC/HEIF
  fotoğraflar desteklenmeyebilir.
- **Veri toplama ve depolama:** Polling sıklığı, konum kaydı, arka plan servisi/bildirim izni,
  pil optimizasyonu durumu, veri toplamayı durdurma/başlatma.
- **Komut izinleri:** Yazma izni ve kilit açma/korna gibi hassas komutlar için ayrı izin.
- **Entegrasyonlar:** ABRP canlı telemetri, sesli komut/Siri kısayolları.
- **Widget:** Ana ekranınıza uzun basıp **Widget’lar → MG Takip** seçeneğiyle ekleyin.
  Android 13+ için bildirim izni, arka plan senkronunun kesilmemesi için pil optimizasyonu
  istisnası önerilir.
- **Hesabımı sil:** Sunucu bağlantılı hesabınızı ve bağlı verilerini uygulama içinden kalıcı
  olarak siler (web’de `/account/delete` sayfası da vardır).

## İzinler

| İzin | Neden |
| --- | --- |
| `INTERNET` | iSmart/SAIC ve (sunucu modunda) MG Takip sunucusu bağlantısı |
| `POST_NOTIFICATIONS` | Android 13+ arka plan senkronu bildirimi |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC` | Arka planda periyodik veri senkronu |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Kullanıcı isterse pil optimizasyonu istisnası |
| `WAKE_LOCK` | Ekran kapalıyken senkronun tamamlanabilmesi |

Uygulama konum, kişiler, fotoğraflar, mikrofon veya kamera izni istemez. Fotoğraf seçimi
sistem dosya seçici üzerinden yapılır.

## Geliştirme

Gereksinimler:

- Node.js 22+
- JDK 21 (Android Studio JBR)
- Android SDK (API 37, minSdk 26)

```powershell
npm install
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
npm run build:web
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

Debug APK: `android\app\build\outputs\apk\debug\app-debug.apk`

İkon/splash üretimi:

```powershell
python tools\make-icons.py
```

### Release derleme

Release imzası `android/key.properties` dosyasından okunur. Bu dosya ve keystore **repoya
eklenmez**; kendi anahtarınızı oluşturun:

```properties
storeFile=upload-keystore.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

```powershell
npm run build:web
npx cap sync android
cd android
.\gradlew.bat assembleRelease bundleRelease
```

Çıktılar:
- `android\app\build\outputs\apk\release\app-release.apk`
- `android\app\build\outputs\bundle\release\app-release.aab`

`npm run build:web` sırasında JS paketi otomatik obfuscate edilir. Hata ayıklama için:
`MGT_SKIP_OBFUSCATE=1 npm run build:web`.

### Sunucu adresi

Varsayılan sunucu `https://mgtakip.online` adresidir. Kendi sunucunuz için build sırasında:

```powershell
$env:VITE_MGT_SERVER = 'https://sizin-sunucunuz.example'
npm run build:web
```

Sunucu/web tarafı bu depoda yer almaz. Telefon-yerel mod sunucu gerektirmez.

## Proje yapısı

- `src/`: Android uygulamasının React/Vite kaynakları.
  - `src/local/` — yerel SQLite deposu, senkron, komut kuyruğu, widget ve iSmart bağlantısı
  - `src/core/saic/` — iSmart/SAIC istemcisi ve istek imzalama
  - `src/MobileSettings.tsx`, `src/SetupScreen.tsx`, `src/App.tsx` — mobil ekranlar ve yönlendirme
- `shared/`: Web panelle ortak React bileşenleri, CSS ve statik görseller.
- `android/`: Capacitor Android projesi ve native eklentiler:
  - `MgtBillingPlugin` — Google Play Billing köprüsü
  - `MgtLocalDbPlugin` — yerel SQLite köprüsü
  - `MgtSecureStorePlugin` — Android Keystore ile şifreli saklama
  - `MgtBackgroundPlugin` / `MgtPollService` — isteğe bağlı arka plan senkronu
  - `MgtWidgetProvider` / `MgtWidgetPlugin` — ana ekran widget’ı
  - `MgtIntegrityPlugin` — Google Play Integrity köprüsü
  - `MgtExternalPlugin`, `MgtVoicePlugin` — harici bağlantı ve sesli komut köprüleri
- `tools/make-icons.py`: launcher ikonu ve splash üretimi.
- `ARCHITECTURE.md`: mimari kararlar ve veri akışı.
- `THIRD_PARTY_NOTICES.md`: üçüncü taraf lisans bildirimleri.

## Gizlilik ve güvenlik

- **Telefon-yerel mod:** iSmart verileri ve ayarlar yalnızca cihazda SQLite’ta tutulur.
  iSmart şifresi ve token’lar Android Keystore + AES-GCM ile şifrelenir.
- **Sunucu bağlantılı mod:** Hesap, araç ve senkron verileri MG Takip sunucusunda tutulur.
  Gizlilik politikası: https://mgtakip.online/privacy
- **Depoda gizli bilgi yoktur:** keystore, `key.properties`, `.env`, servis hesabı JSON’ları,
  sunucu özel anahtarları ve Telegram token’ları bu repoda bulunmaz. `src/local/lease-key.ts`
  yalnızca açık anahtar içerir.
- **Sorumluluk:** Uygulama “olduğu gibi” sunulur. Araç komutları ve iSmart hesabınızla
  yapılan işlemler sizin sorumluluğunuzdadır. Ayrıntılar için `LICENSE` ve
  `THIRD_PARTY_NOTICES.md` dosyalarına bakın.

## Sorun giderme

- **Fotoğraf değişmiyor:** Telefonun sistem fotoğraf seçicisinde fotoğrafa dokunduktan sonra
  **Seç / Aç / Ekle / Bitti** düğmesine basın. Dosyalar yerine Galeri/Fotoğraflar’dan seçin.
  JPEG/PNG/WebP kullanın; HEIC/HEIF veya 30 MB üzeri dosyalar desteklenmeyebilir.
- **Widget güncellenmiyor:** Android 13+ bildirim iznini verin ve pil optimizasyonundan
  çıkarın; widget’ı kaldırıp yeniden ekleyin.
- **Sunucu bağlantısı kurulamıyor:** `https://mgtakip.online` erişilebilir mi kontrol edin;
  hesabınızın yönetici tarafından onaylandığından emin olun. Yerel mod sunucu gerektirmez.
- **Kayıt sonrası giriş yapılamıyor:** Yeni hesaplar yönetici onayı bekler.
- **Arka plan senkronu duruyor:** Bildirim izni, pil optimizasyonu istisnası ve (bazı
  üreticilerde) otomatik başlatma ayarlarını kontrol edin.
- **Play faturalandırma:** GitHub APK’sında Google Play satın alma akışı yalnızca Play’de
  yayınlanmış aynı paket/imza ile çalışır.

## Lisans

Bu proje **MIT Lisansı** ile lisanslanmıştır. İstediğiniz gibi kullanabilir, değiştirebilir,
kopyalayabilir ve dağıtabilirsiniz. Ayrıntılar için `LICENSE` dosyasına bakın.

Üçüncü taraf bileşenler ve lisansları için `THIRD_PARTY_NOTICES.md` dosyasına bakın.

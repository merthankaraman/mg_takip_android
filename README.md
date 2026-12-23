# MG Takip Android

MG Takip Android, MG iSmart hesabınızdaki aracınızın şarj, sürüş ve durum verilerini
telefonunuzda gösteren bağımsız bir Android uygulamasıdır. Capacitor + React + yerel
SQLite ile çalışır; isteğe bağlı olarak MG Takip sunucusuna bağlanabilir.

> MG Takip bağımsız bir uygulamadır. MG ve iSmart, ilgili hak sahiplerinin tescilli
> markalarıdır; bu uygulama resmi bir MG/SAIC uygulaması değildir.

## Özellikler

- **Telefon-yerel mod:** MG Takip hesabı açmadan yalnızca iSmart hesabınızla çalışır.
  Veriler, ayarlar, otomasyonlar ve geçmiş telefonunuzda SQLite içinde saklanır; araç
  telemetrisi sunucuya gönderilmez.
- **Sunucu bağlantılı mod:** MG Takip hesabıyla giriş yapılır; sunucu polling, otomasyon
  ve komut kuyruğunu yönetir, telefon tek bir delta senkron isteğiyle verileri alır.
- **İsteğe bağlı hesap:** Sunucu bağlantılı mod için giriş ekranından hesap oluşturulabilir.
- **Araç ekranları:** Ana panel, kontrol, klima, şarj, sürüş, grafikler, planlama ve
  otomasyonlar; web arayüzüyle aynı bileşenler kullanılır.
- **Ana ekran widget'ı:** Kilit, klima ve şarj için hızlı kontroller; batarya/menzil bilgisi.
- **Araç görünümü:** Gövde rengi seçimi ve ana ekran/widget için isteğe bağlı özel araç
  fotoğrafı (şeffaf PNG/WebP desteklenir).
- **Google Play Billing:** Tek seferlik `mgt_local_2y`, `mgt_server_1y` ve
  `mgt_lifetime` paketleri (Play abonelik değildir; sunucu doğrulaması gerekir).
- **Güvenlik:** iSmart bilgileri Android Keystore ile şifreli saklanır; release build'de
  JS paketi obfuscate edilir.

## Yapı

- `src/`: Android uygulamasının React/Vite kaynakları.
- `shared/`: Web ile ortak arayüz bileşenleri, CSS ve statik görseller.
- `src/core/saic/`: iSmart/SAIC istemcisi (bölge sabitleri açık kaynak
  `mg-saic-ha` projesinden alınmıştır).
- `android/`: Capacitor Android projesi ve native eklentiler:
  - `MgtBillingPlugin`: Google Play Billing köprüsü
  - `MgtExternalPlugin`: harici sayfaları cihaz tarayıcısında açma
  - `MgtLocalDbPlugin`: yerel SQLite köprüsü
  - `MgtSecureStorePlugin`: Android Keystore ile şifreli saklama
  - `MgtBackgroundPlugin` / `MgtPollService`: isteğe bağlı arka plan senkronu
  - `MgtWidgetProvider` / `MgtWidgetPlugin`: ana ekran widget'ı
  - `MgtIntegrityPlugin`: Google Play Integrity köprüsü
- `tools/make-icons.py`: launcher ikonu ve splash üretimi.

## Geliştirme

Gereksinimler: Node 22+, JDK 21 (Android Studio JBR), Android SDK (API 37).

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

## Release derleme

Release imzası `android/key.properties` dosyasından okunur; bu dosya ve keystore
**repoya eklenmez**:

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

`npm run build:web` release JS paketini otomatik olarak obfuscate eder. Hata ayıklama
için `MGT_SKIP_OBFUSCATE=1 npm run build:web` kullanılabilir.

## Sunucu bağlantısı

Varsayılan sunucu adresi `https://mgtakip.online`; farklı ortam için derleme sırasında:

```powershell
$env:VITE_MGT_SERVER = 'https://...'
npm run build:web
```

Telefon-yerel mod sunucu gerektirmez. Sunucu bağlantılı mod, Google Play satın alma
doğrulaması ve hesap işlemleri MG Takip sunucusunu kullanır.

## Güvenlik notları

- `upload-keystore.jks`, `key.properties`, `google-services.json`, `.env` ve sunucu
  gizli anahtarları bu depoda bulunmamalıdır.
- `src/local/lease-key.ts` yalnızca sunucunun yerel lisans imzalarını doğrulamak için
  kullanılan **açık anahtardır**; özel anahtar sunucuda tutulur.
- `.gitignore` keystore, APK/AAB, `node_modules`, `www` ve Android build çıktılarını dışlar.

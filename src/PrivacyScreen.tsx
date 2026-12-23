import Link from 'next/link';

const sectionStyle = {
  fontSize: 13.5,
  lineHeight: 1.65,
  color: 'var(--text-dim)',
} as const;

const headingStyle = {
  marginTop: 20,
  marginBottom: 6,
  fontSize: 16,
  color: 'var(--text)',
} as const;

function BackIcon() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m14.5 5-7 7 7 7" />
    </svg>
  );
}

export function PrivacyScreen() {
  return (
    <div className="tv">
      <div className="tv-shell tv-settings">
        <header className="tv-head tv-head-center">
          <Link
            className="tv-icon-btn"
            href="/settings"
            aria-label="Ayarlara dön"
            title="Ayarlara dön"
          >
            <BackIcon />
          </Link>
          <div className="tv-title tv-title-center">Gizlilik Politikası</div>
          <span className="tv-head-spacer" />
        </header>

        <div className="muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
          MG Takip · Son güncelleme: 20 Aralık 2026
        </div>

        <div style={sectionStyle}>
          <p>
            Bu Gizlilik Politikası, <b>MG Takip</b> web paneli ve Android uygulamasında
            (birlikte “Hizmet”) kişisel ve araç verilerinin nasıl işlendiğini açıklar. Hizmeti
            kullanarak bu politikada anlatılan veri işleme faaliyetlerini okuduğunuzu kabul
            etmiş olursunuz.
          </p>

            <h2 style={headingStyle}>1. Veri sorumlusu ve iletişim</h2>
            <p>
              Veri sorumlusu MG Takip’tir. Gizlilik, veri erişimi veya silme talepleriniz için
              uygulama içindeki <b>Ayarlar → İstek / geri bildirim</b> bölümünü kullanabilir ya da{' '}
              <a href="mailto:destek@mgtakip.online">destek@mgtakip.online</a> adresine yazabilirsiniz.
              Web sitemiz: <a href="https://mgtakip.online">mgtakip.online</a>.
            </p>

            <h2 style={headingStyle}>2. İşlediğimiz veriler</h2>
            <ul>
              <li>
                <b>Hesap bilgileri:</b> e-posta adresi, şifrenizin güvenli özeti (düz metin olarak
                saklanmaz), hesap onay durumu, oturum çerezleri, cihaz/telefon eşleme token’ları,
                giriş denemelerine ait IP özeti ve tarayıcı/uygulama bilgisi.
              </li>
              <li>
                <b>iSmart hesabı bilgileri:</b> bağladığınız iSmart kullanıcı adı (e-posta veya
                telefon), şifreniz (şifrelenerek saklanır), bölge bilgisi ve iSmart oturum
                token’ları. Bu bilgiler yalnızca sizin adınıza araç verilerini okumak ve sizin
                başlattığınız araç komutlarını iletmek için kullanılır.
              </li>
              <li>
                <b>Araç verileri:</b> VIN, marka/model/yıl/renk/seri/donanım bilgileri; batarya
                yüzdesi, menzil, şarj verileri, sürüş ve duruş kayıtları, hız, kilometre, konum
                (yalnızca aşağıdaki isteğe bağlı konum kaydı açıksa), sıcaklık, lastik basıncı,
                kapı/cam/kilit/klima durumu ve bunlara bağlı türetilmiş grafik/istatistikler.
              </li>
              <li>
                <b>Konum verileri (isteğe bağlı):</b> “Konum verilerini kaydet” ayarını siz
                açmadıkça araç konumu kaydedilmez. Açtığınızda aracın çalışmaya başladığı,
                durduğu ve şarjın başladığı anlardaki konum kaydedilir; ayarı istediğiniz an
                kapatabilirsiniz.
              </li>
              <li>
                <b>Komut ve otomasyon kayıtları:</b> panelden gönderdiğiniz kilit, klima, şarj
                gibi araç komutları, bunların durumları, otomasyon kuralları ve kısayollar.
              </li>
              <li>
                <b>Google Play satın alma bilgileri:</b> paket/ürün, sipariş numarası,
                satın alma token'ının tek yönlü özeti, paket bitiş tarihi ve hesap e-postanız.
                Ödeme kartı/banka bilgileriniz MG Takip’e ulaşmaz; ödeme işlemleri Google Play
                tarafından yürütülür.
              </li>
              <li>
                <b>Destek/geri bildirim içerikleri:</b> gönderdiğiniz mesaj ve eklediğiniz
                seçenekler (ör. son 24 saatlik sunucu istek/veri kayıtları).
              </li>
              <li>
                <b>Teknik kayıtlar:</b> kullanım sayaçları, olay kayıtları, IP özeti, hata
                günlükleri ve güvenlik/limit kayıtları.
              </li>
            </ul>

            <h2 style={headingStyle}>3. Kullanım amaçları</h2>
            <p>
              Veriler; üyelik hesabınızı oluşturmak ve yönetmek, iSmart hesabınıza bağlanarak
              araç verilerini panelinize getirmek, araç durumunu/şarj ve sürüş geçmişini
              göstermek, sizin başlattığınız komutları iletmek, otomasyonları çalıştırmak, paket
              durumunuzu doğrulamak, güvenlik ve kötüye kullanım limitlerini uygulamak, destek
              taleplerine cevap vermek ve yasal yükümlülükleri yerine getirmek için kullanılır.
            </p>

            <h2 style={headingStyle}>4. Hukuki dayanak ve KVKK</h2>
            <p>
              Verileriniz sözleşmenin kurulması/ifası, hukuki yükümlülüklerin yerine getirilmesi,
              hizmetin güvenliği için meşru menfaat ve gerekli durumlarda açık rızanız (ör.
              konum kaydı, yönetici izlemesi) hukuki sebeplerine dayanılarak işlenir. 6698 sayılı
              KVKK kapsamındaki haklarınız için iletişim bölümünden başvurabilirsiniz.
            </p>

            <h2 style={headingStyle}>5. Yönetici erişimi ve izleme</h2>
            <p>
              Ayarlar’daki <b>Yöneticiler verilerimi görebilsin</b> seçeneğini siz açmadıkça
              yöneticiler araç verilerinizi göremez. Açtığınızda yönetici yalnızca salt okunur
              olarak verilerinizi ve API günlüğünüzü görebilir; komut gönderemez, ayar
              değiştiremez. İzni kapattığınızda erişim derhal kesilir. iSmart şifreniz yönetici
              panelinde gösterilmez.
            </p>

            <h2 style={headingStyle}>6. Paylaşım</h2>
            <p>
              Verileriniz satılmaz. Hizmeti sunabilmek için yalnızca gerekli olduğu ölçüde şu
              taraflarla işlenir/paylaşılır:
            </p>
            <ul>
              <li>Bağladığınız iSmart/SAIC servisleri (araç verileri, oturum, komut iletimi);</li>
              <li>Etkinleştirdiğiniz ABRP (Iternio) canlı telemetri entegrasyonu (yalnızca siz açarsanız; canlı konum ve araç verileri);</li>
              <li>Google Play ve Google Play Developer API (paket satın alma ve doğrulama);</li>
              <li>sunucu/barındırma ve yedekleme altyapısı sağlayıcıları;</li>
              <li>yönetici bildirimleri için Telegram (yalnızca e-posta, olay/ödeme özeti gibi bildirim içeriği);</li>
              <li>kanunen yetkili kamu kurumlarının açık talepleri.</li>
            </ul>
            <p>
              Yurt dışında sunucu/Google/Telegram altyapısı kullanılması hâlinde aktarım, ilgili
              mevzuatın öngördüğü güvencelerle yapılır.
            </p>

            <h2 style={headingStyle}>7. Saklama ve silme</h2>
            <p>
              Hesap bilgileriniz hesabınız açık kaldıkça, araç ölçümleri ayarladığınız saklama
              süresi boyunca (varsayılan 365 gün), destek kayıtları ve işlem günlükleri ise amaç
              için gerekli süre boyunca saklanır. Ayarlar’dan iSmart hesabını kaldırdığınızda
              araçlar, ölçümler, konum kayıtları, otomasyonlar ve bekleyen komutlar silinir;
              deneme hakkının kötüye kullanılmasını önlemek için VIN’e bağlı deneme süresi kaydı
              sınırlı olarak korunabilir. Hesabınızın tamamen silinmesini istediğinizde yönetici
              veya iletişim kanalı üzerinden talepte bulunabilirsiniz; hesap ve bağlı veriler
              silinir. Ayrıca giriş yaptığınız web panelinde veya Android uygulamasının Ayarlar
              bölümünden <b>Hesabımı sil</b> ekranını açarak hesabınızı ve bağlı tüm verilerinizi
              kendiniz de kalıcı olarak silebilirsiniz.
            </p>

            <h2 style={headingStyle}>8. Güvenlik</h2>
            <p>
              Bağlantılar HTTPS ile şifrelenir; panel şifreleri güçlü tek yönlü özetleme
              yöntemiyle, iSmart bilgileri ise şifreli olarak saklanır. Yetkisiz erişime karşı
              idari ve teknik önlemler uygulanır. Hiçbir sistemin %100 güvenli olmadığını
              hatırlatırız; hesap bilgilerinizi kimseyle paylaşmayın.
            </p>

            <h2 style={headingStyle}>9. Haklarınız</h2>
            <p>
              Kişisel verilerinize erişme, düzeltme, silme, işlenmesine itiraz etme, rızanızı
              geri alma ve KVKK kapsamındaki diğer haklarınızı kullanabilirsiniz. Ayarlar
              bölümünden hesap/e-posta/izin/konum tercihlerinizi yönetebilir, veri silme
              talebiniz için iletişim bölümünden bize ulaşabilirsiniz.
            </p>

            <h2 style={headingStyle}>10. Çocuklar</h2>
            <p>
              Hizmet 18 yaş altındaki kişilere yönelik değildir ve çocuklardan bilerek kişisel
              veri toplanmaz. Böyle bir veri işlendiğini fark edersek silmek için gerekli adımları
              atarız.
            </p>

            <h2 style={headingStyle}>11. Değişiklikler</h2>
            <p>
              Bu politika gerektiğinde güncellenebilir. Önemli değişikliklerde güncel tarih bu
              sayfada yayımlanır; hizmeti kullanmaya devam etmeniz güncel politikayı kabul
              anlamına gelir.
            </p>

            <h2 style={headingStyle}>12. İletişim</h2>
            <p>
              Soru ve talepleriniz için: <a href="mailto:destek@mgtakip.online">destek@mgtakip.online</a>{' '}
              veya <a href="https://mgtakip.online">mgtakip.online</a> üzerindeki panel/uygulama
              içi geri bildirim formu.
            </p>
        </div>
      </div>
    </div>
  );
}

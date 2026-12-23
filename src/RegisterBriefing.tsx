import { useEffect, useState } from 'react';

const INTRO_SECONDS = 10;

/**
 * Registration briefing copied from the web register page so mobile users see
 * the same warnings about iSmart/session behavior before creating an account.
 */
export function RegisterBriefing({
  open,
  onClose,
  firstUser = false,
}: {
  open: boolean;
  onClose: () => void;
  firstUser?: boolean;
}) {
  const [left, setLeft] = useState(INTRO_SECONDS);

  useEffect(() => {
    if (!open) return;
    setLeft(INTRO_SECONDS);
    const id = window.setInterval(() => {
      setLeft((value) => (value <= 1 ? 0 : value - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const close = () => {
    if (left > 0) return;
    onClose();
  };

  return (
    <div className="modal-overlay" role="presentation" onClick={close}>
      <div
        className="modal-card modal-card-wide"
        role="dialog"
        aria-modal="true"
        aria-label="Kayıt öncesi tanıtım"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <div className="modal-title">MG Takip nedir?</div>
            <div className="modal-sub">
              Kayıt olmadan önce kısa bir özet — sayaç bitince kapatabilirsiniz.
            </div>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={close}
            disabled={left > 0}
            aria-label="Kapat"
          >
            ×
          </button>
        </div>

        <ol className="modal-steps">
          <li className="modal-step">
            <span className="modal-step-num">1</span>
            <div className="modal-step-body">
              <b>Bu uygulama ne işe yarıyor?</b> iSmart uygulaması aracın o andaki durumunu
              gösterir, ama geçmişi saklamaz. MG Takip o bilgileri belirli aralıklarla alıp
              kaydeder. Böylece şarj ve sürüş geçmişini, grafikleri görürsün; saat veya koşul
              vererek aracın kendi kendine komut almasını sağlarsın. Panelden bastığın düğmeler
              de araca buradan iletilir.
            </div>
          </li>
          <li className="modal-step">
            <span className="modal-step-num">2</span>
            <div className="modal-step-body">
              <b>Buradaki hesap ayrıdır.</b> Burada açacağın hesap yalnızca MG Takip’e ait.
              iSmart şifreni burada girmiyorsun; onu bir sonraki adımda{' '}
              <b>Kullanım modu</b> bölümünde gireceksin.
            </div>
          </li>
          <li className="modal-step">
            <span className="modal-step-num">3</span>
            <div className="modal-step-body">
              <b>Bağlanan hesap uygulamadan çıkarır.</b>{' '}
              <b>
                Bu uygulamaya bağlanan iSmart hesabı, iSmart uygulamasında oturumu kapatır (çıkış
                yapar).
              </b>{' '}
              iSmart böyle çalışıyor: aynı hesap hem uygulamada hem burada aynı anda açık
              olamıyor. Bu yüzden ikinci hesap önerilir.
            </div>
          </li>
          <li className="modal-step">
            <span className="modal-step-num">4</span>
            <div className="modal-step-body">
              <b>İkinci hesap açman önerilir.</b> iSmart uygulamasından <b>yeni bir hesap</b>{' '}
              açıp, ana hesabından bu yeni hesaba <b>ikinci hesap yetkisi</b> vermen iyi olur.
              Böylece ana hesabın telefonunda çalışmaya devam eder.
            </div>
          </li>
          <li className="modal-step">
            <span className="modal-step-num">5</span>
            <div className="modal-step-body">
              <b>iSmart’tan ne gerekiyor?</b> iSmart (MG) uygulamasına kayıtlı e-posta veya
              telefon numarası ve o hesabın şifresi. Araçlar bağlanınca kendiliğinden listelenir;
              VIN yazman gerekmez.
            </div>
          </li>
          <li className="modal-step">
            <span className="modal-step-num">6</span>
            <div className="modal-step-body">
              <b>Sonrası.</b>{' '}
              {firstUser ? (
                <>Bu sunucudaki ilk hesap yönetici olur ve hemen onaylanır.</>
              ) : (
                <>Kayıttan sonra hesabın yönetici onayı bekler.</>
              )}{' '}
              Onaylanınca giriş yapıp aracını bağlarsın; panel, geçmiş, grafikler, otomasyon ve
              sesli komutlar açılır.
            </div>
          </li>
        </ol>

        <div className="modal-note">
          Bilgilerin yalnızca sende görünür, başka kullanıcılar göremez. iSmart şifren de
          kimsenin okuyamayacağı biçimde saklanır.
        </div>

        <div className="modal-foot">
          {left > 0 ? <span className="modal-count">Kapatmak için {left} sn</span> : null}
          <button type="button" className="btn" onClick={close} disabled={left > 0}>
            Anladım, devam et
          </button>
        </div>
      </div>
    </div>
  );
}

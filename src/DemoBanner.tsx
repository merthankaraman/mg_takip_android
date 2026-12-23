export function DemoBanner({
  anonymous,
  onLogin,
  onUsageMode,
}: {
  anonymous: boolean;
  onLogin: () => void;
  onUsageMode?: () => void;
}) {
  return (
    <div className="tv-demo-banner" role="status">
      <div className="tv-demo-banner-copy">
        <b>
          {anonymous
            ? 'Demo modu — kayıt olmadan deniyorsunuz'
            : 'Demo modu etkin — hesabınız korunuyor'}
        </b>
        <span>
          {anonymous
            ? 'Veriler yalnızca bu telefonda ve geçici. Komutlar gerçek araca gitmez. Gerçek kullanım için giriş yapın veya hesap oluşturun.'
            : 'Veriler bu telefonda üretilir, komutlar gerçek araca gitmez. Kullanım modundan değiştirebilirsiniz.'}
        </span>
      </div>
      {anonymous ? (
        <button className="tv-demo-banner-btn" type="button" onClick={onLogin}>
          Giriş / Kayıt
        </button>
      ) : onUsageMode ? (
        <button className="tv-demo-banner-btn" type="button" onClick={onUsageMode}>
          Kullanım modu
        </button>
      ) : null}
    </div>
  );
}

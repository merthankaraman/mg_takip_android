import { useEffect, useState } from 'react';
import { verifyPlayPurchase } from './api';
import type { BillingMember } from './local/admin-types';
import { cachedPlayProducts, loadPlayProducts } from './local/play-products';
import type { PlayProduct } from '@/lib/play-products';

function dateLabel(ts: number): string {
  return new Date(ts).toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function MembershipPanel({
  token,
  userId,
  membership,
  frozen = false,
  statusTitle = 'Üyelik durumu',
}: {
  token: string;
  userId: string;
  membership: BillingMember | null;
  frozen?: boolean;
  statusTitle?: string | null;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [products, setProducts] = useState<PlayProduct[]>(() => cachedPlayProducts());
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [productsError, setProductsError] = useState(false);
  const [playDetails, setPlayDetails] = useState<
    Record<string, { title?: string; description?: string; price?: string }>
  >({});

  useEffect(() => {
    let active = true;
    void loadPlayProducts().then((result) => {
      if (!active) return;
      setProducts(result.products);
      setProductsError(Boolean(result.error) && result.products.length === 0);
      setProductsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const plugin = window.Capacitor?.Plugins?.MgtBilling;
    if (!plugin?.getProducts || products.length === 0) return;
    let active = true;
    void plugin
      .getProducts({ productIds: products.map((product) => product.id) })
      .then((result) => {
        if (!active) return;
        const map: Record<string, { title?: string; description?: string; price?: string }> = {};
        for (const item of result.products ?? []) {
          if (!item.productId) continue;
          map[item.productId] = {
            title: item.title,
            description: item.description,
            price: item.price,
          };
        }
        setPlayDetails(map);
      })
      .catch(() => {
        // Fall back to server catalog labels when Play product details are unavailable.
      });
    return () => {
      active = false;
    };
  }, [products]);

  const buy = async (productId: string) => {
    const plugin = window.Capacitor?.Plugins?.MgtBilling;
    if (!plugin?.purchase) {
      setMessage({ tone: 'error', text: 'Google Play ödeme bağlantısı bulunamadı.' });
      return;
    }
    if (!token) {
      setMessage({
        tone: 'error',
        text: 'Google Play doğrulaması için MG Takip hesabıyla giriş yapın.',
      });
      return;
    }
    setPending(productId);
    setMessage(null);
    try {
      const result = await plugin.purchase({ productId, obfuscatedAccountId: userId });
      if (!result || result.cancelled) {
        setMessage({ tone: 'info', text: 'Satın alma iptal edildi.' });
        return;
      }
      const resultResponse = await verifyPlayPurchase(token, {
        productId: result.productId || productId,
        purchaseToken: result.purchaseToken,
        orderId: result.orderId ?? null,
      });
      if (!resultResponse.ok) {
        setMessage({ tone: 'error', text: resultResponse.message || 'Ödeme doğrulanamadı.' });
        return;
      }
      setMessage({
        tone: 'success',
        text: 'Ödemeniz Google Play tarafından doğrulandı. Yönetici onayından sonra hesabınız açılacak.',
      });
    } catch (err) {
      setMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Satın alma başarısız.',
      });
    } finally {
      setPending(null);
    }
  };

  const hasVehicles = (membership?.vehicles.length ?? 0) > 0;

  return (
    <>
      <div className="alert">
        {frozen
          ? 'Hesabınız şu an donuk. Ödeme yaptıktan sonra yönetici onayıyla yeniden açılır.'
          : !hasVehicles
            ? 'Bağlı gerçek araç yok. iSmart hesabınızı bağladığınızda VIN başına ücretsiz deneme başlar.'
            : 'Üyeliğiniz etkin görünüyor. Süresi dolduğunda Google Play üzerinden yeni bir paket satın alabilirsiniz.'}
      </div>

      {statusTitle ? <div className="section-title">{statusTitle}</div> : null}
      <section className="card">
        {hasVehicles ? (
          membership!.vehicles.map((vehicle) => (
            <div className="kv" key={vehicle.vin}>
              <span>{vehicle.title}</span>
              <span>
                {vehicle.unlimited ? (
                  <span className="badge ok">SINIRSIZ</span>
                ) : vehicle.status === 'expired' ? (
                  <span className="badge danger">SÜRESİ DOLDU</span>
                ) : vehicle.status === 'active' ? (
                  <>
                    <span className="badge ok">ÖDENMİŞ</span>
                    {vehicle.effectiveUntil !== null ? (
                      <span className="muted" style={{ marginLeft: 6, fontWeight: 500 }}>
                        {dateLabel(vehicle.effectiveUntil)}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="badge warn">
                    DENEME
                    {vehicle.effectiveUntil !== null
                      ? ` · ${dateLabel(vehicle.effectiveUntil)}`
                      : ''}
                  </span>
                )}
              </span>
            </div>
          ))
        ) : (
          <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
            Henüz bağlı gerçek araç yok.
          </div>
        )}
      </section>

      <div className="section-title">Google Play ile paket satın al</div>
      <section className="card">
        <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
          Ödeme tek seferliktir ve doğrudan Google Play üzerinden alınır; yönetici onayından sonra hesabınız açılır.
        </div>
      </section>
      <div className="settings-action-list" style={{ marginTop: 8, borderTop: 0 }}>
        {products.length === 0 ? (
          <div className="muted" style={{ padding: '10px 0', fontSize: 12.5 }}>
            {!productsLoaded && !productsError
              ? 'Paketler yükleniyor…'
              : productsError
                ? 'Paket listesi sunucudan alınamadı.'
                : 'Şu an etkin ödeme paketi bulunmuyor.'}
          </div>
        ) : (
          products.map((product) => {
            const detail = playDetails[product.id];
            const title = detail?.title || product.label;
            const price = detail?.price || product.priceLabel;
            const description = detail?.description || product.description;
            return (
              <button
                key={product.id}
                className="settings-action-row"
                type="button"
                disabled={pending !== null}
                onClick={() => void buy(product.id)}
              >
                <span className="package-copy">
                  <span className="package-title">
                    {pending === product.id
                      ? 'Google Play açılıyor…'
                      : `${title} · ${price}`}
                  </span>
                  <span className="package-meta">
                    {product.periodLabel}
                    {description ? ` · ${description}` : ''}
                  </span>
                </span>
                <span className="account-link-arrow" aria-hidden>
                  ›
                </span>
              </button>
            );
          })
        )}
      </div>

      {message ? (
        <div
          className={`alert ${
            message.tone === 'error' ? 'error' : message.tone === 'success' ? 'success' : ''
          }`}
          style={{ marginTop: 12 }}
        >
          {message.text}
        </div>
      ) : null}
    </>
  );
}

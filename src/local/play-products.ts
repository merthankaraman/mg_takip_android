import type { PlayProduct } from '@/lib/play-products';
import { requestJson } from '../api';
import { metaGet, metaSet } from './store';

const CACHE_KEY = 'play.products';

export function cachedPlayProducts(): PlayProduct[] {
  const cached = metaGet<PlayProduct[] | null>(CACHE_KEY, null);
  return Array.isArray(cached) ? cached : [];
}

/** Fetches the active package catalog from the server; falls back to the last cache. */
export async function loadPlayProducts(): Promise<{
  products: PlayProduct[];
  error?: string;
}> {
  try {
    const response = await requestJson<{ ok?: boolean; products?: PlayProduct[] }>(
      '/api/billing/play/products',
    );
    if (response.ok && response.data.ok && Array.isArray(response.data.products)) {
      metaSet(CACHE_KEY, response.data.products);
      return { products: response.data.products };
    }
  } catch {
    // Offline: use the last cached catalog below.
  }
  const cached = cachedPlayProducts();
  return {
    products: cached,
    error: cached.length > 0 ? undefined : 'Paket listesi sunucudan alınamadı.',
  };
}

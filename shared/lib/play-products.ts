export type PlayProductPlan = 'local' | 'server' | 'lifetime';
export type PlayProductType = 'inapp' | 'subs';

export interface PlayProduct {
  id: string;
  label: string;
  description: string;
  /** Fallback price shown before Google Play product details load. */
  priceLabel: string;
  periodLabel: string;
  plan: PlayProductPlan;
  /** Membership length granted for one-time products; null means lifetime. */
  months: number | null;
  productType: PlayProductType;
}

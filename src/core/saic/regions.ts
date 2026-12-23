export type RegionKey = 'TR' | 'EU' | 'AU' | 'BR' | 'IL' | 'TH' | 'CN' | 'CUSTOM';

export interface RegionSpec {
  key: RegionKey;
  label: string;
  baseUri: string;
  regionCode: string;
  tenantId: string;
}

/** Values copied from the mg-saic-ha integration (MIT), const.py. */
export const REGIONS: RegionSpec[] = [
  {
    key: 'TR',
    label: 'Türkiye',
    baseUri: 'https://gateway-mg-tr.soimt.com/api.app/v1/',
    regionCode: 'tr',
    tenantId: '459771',
  },
  {
    key: 'EU',
    label: 'Avrupa',
    baseUri: 'https://gateway-mg-eu.soimt.com/api.app/v1/',
    regionCode: 'eu',
    tenantId: '459771',
  },
  {
    key: 'AU',
    label: 'Avustralya',
    baseUri: 'https://gateway-mg-au.soimt.com/api.app/v1/',
    regionCode: 'au',
    tenantId: '459771',
  },
  {
    key: 'BR',
    label: 'Brezilya',
    baseUri: 'https://gateway-mg-br.soimt.com/api.app/v1/',
    regionCode: 'br',
    tenantId: '459771',
  },
  {
    key: 'IL',
    label: 'İsrail',
    baseUri: 'https://gateway-mg-il.soimt.com/api.app/v1/',
    regionCode: 'il',
    tenantId: '459771',
  },
  {
    key: 'TH',
    label: 'Tayland',
    baseUri: 'https://gateway-mg-th.soimt.com/api.app/v1/',
    regionCode: 'th',
    tenantId: '459771',
  },
  {
    key: 'CN',
    label: 'Çin',
    baseUri: 'https://tap-cn.soimt.com/api.app/v1/',
    regionCode: 'cn',
    tenantId: '459771',
  },
];

export function regionByKey(key: RegionKey): RegionSpec {
  return REGIONS.find((region) => region.key === key) ?? REGIONS[0];
}

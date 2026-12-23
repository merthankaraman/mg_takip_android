/**
 * Parses SAIC's per-vehicle model configuration into capability flags.
 *
 * Two shapes exist in the wild:
 *  - OTA v2: `vehicleModelConfiguration: [{ itemCode, itemName, itemValue }]`
 *  - OTA v1.1: `modelConfigurationJsonStr: "name:Sun Roof,code:S35,value:0;..."`
 *
 * Only `HeatedSeat` is mapped for now. A value of 0 is deliberately ignored:
 * the list also carries live status entries, so `0` may mean "currently off"
 * rather than "not equipped". Only a positive value counts as proof.
 */

export type ModelConfigItem = {
  itemCode?: string | null;
  itemName?: string | null;
  itemValue?: string | number | boolean | null;
  code?: string | null;
  name?: string | null;
  value?: string | number | boolean | null;
};

export type ModelFeatures = {
  frontSeatHeat?: 'yes' | 'no' | 'unknown';
};

const HEATED_SEAT = 'heatedseat';

function normalized(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

function isOn(value: unknown): boolean {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  return text === '1' || text === 'true' || text === 'yes' || text === 'on';
}

export function modelFeaturesFromConfig(
  items?: ModelConfigItem[] | null,
  rawJson?: string | null,
): ModelFeatures {
  const out: ModelFeatures = {};

  const apply = (code: unknown, value: unknown): void => {
    if (normalized(code) !== HEATED_SEAT) return;
    if (isOn(value)) out.frontSeatHeat = 'yes';
  };

  for (const item of items ?? []) {
    const value = item.itemValue ?? item.value;
    // Either field may carry the marker; check both.
    apply(item.itemCode ?? item.code, value);
    apply(item.itemName ?? item.name, value);
  }

  if (rawJson) {
    for (const part of rawJson.split(';')) {
      const fields = new Map<string, string>();
      for (const pair of part.split(',')) {
        const index = pair.indexOf(':');
        if (index <= 0) continue;
        fields.set(pair.slice(0, index).trim().toLowerCase(), pair.slice(index + 1).trim());
      }
      const value = fields.get('value');
      apply(fields.get('code'), value);
      apply(fields.get('name'), value);
    }
  }

  return out;
}

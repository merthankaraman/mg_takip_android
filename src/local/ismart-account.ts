import type { VinInfo } from '../core/saic/client';

export const MAIN_ISMART_ACCOUNT_MESSAGE =
  'Ana iSmart hesabını bağlamayın. Lütfen iSmart uygulamasında aracınıza erişimi olan ikinci kullanıcı hesabını bağlayın.';

export class MainIsmartAccountError extends Error {
  constructor() {
    super(MAIN_ISMART_ACCOUNT_MESSAGE);
    this.name = 'MainIsmartAccountError';
  }
}

export type IsmartAccountKind = 'main' | 'secondary' | 'empty' | 'unknown';

export interface IsmartAccountClassification {
  kind: IsmartAccountKind;
  mainVehicles: number;
  secondaryVehicles: number;
  unknownVehicles: number;
}

function subaccountFlag(raw: unknown): boolean | null {
  if (raw === true || raw === 1 || raw === '1' || raw === 'true') return true;
  if (raw === false || raw === 0 || raw === '0' || raw === 'false') return false;
  return null;
}

/**
 * SAIC /vehicle/list reports isSubaccount=false when the vehicle is owned by
 * the signed-in account (main account) and true when it is shared into a
 * secondary account. A mixed list contains an owned vehicle and is still main.
 */
export function classifyIsmartAccount(
  vehicles: Array<Pick<VinInfo, 'isSubaccount'>>,
): IsmartAccountClassification {
  let mainVehicles = 0;
  let secondaryVehicles = 0;
  let unknownVehicles = 0;
  for (const vehicle of vehicles) {
    const flag = subaccountFlag((vehicle as { isSubaccount?: unknown }).isSubaccount);
    if (flag === false) mainVehicles += 1;
    else if (flag === true) secondaryVehicles += 1;
    else unknownVehicles += 1;
  }
  const kind: IsmartAccountKind =
    vehicles.length === 0
      ? 'empty'
      : mainVehicles > 0
        ? 'main'
        : unknownVehicles > 0
          ? 'unknown'
          : 'secondary';
  return { kind, mainVehicles, secondaryVehicles, unknownVehicles };
}

/** Throws only when the list proves the login is a main (owner) account. */
export function assertSecondaryIsmartAccount(
  vehicles: Array<Pick<VinInfo, 'isSubaccount'>>,
): void {
  if (classifyIsmartAccount(vehicles).kind === 'main') {
    throw new MainIsmartAccountError();
  }
}

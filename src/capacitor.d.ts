interface NativeBillingPlugin {
  getProducts?: (options: {
    productIds: string[];
  }) => Promise<{
    products?: Array<{ productId?: string; title?: string; description?: string; price?: string }>;
  }>;
  purchase?: (options: {
    productId: string;
    obfuscatedAccountId?: string;
  }) => Promise<{
    cancelled?: boolean;
    productId?: string;
    purchaseToken?: string;
    orderId?: string | null;
  }>;
}

interface NativeExternalPlugin {
  openUrl?: (options: { url: string }) => Promise<void>;
}

interface NativeLocalDbPlugin {
  execute?: (options: { sql: string; params?: Array<string | number | null> }) => Promise<void>;
  query?: <T = Record<string, unknown>>(options: {
    sql: string;
    params?: Array<string | number | null>;
  }) => Promise<{ rows: T[] }>;
  batch?: (options: {
    statements: Array<{ sql: string; params?: Array<string | number | null> }>;
  }) => Promise<void>;
}

interface NativeSecureStorePlugin {
  set?: (options: { key: string; value: string }) => Promise<void>;
  get?: (options: { key: string }) => Promise<{ value: string | null }>;
  remove?: (options: { key: string }) => Promise<void>;
  clear?: () => Promise<void>;
}

interface NativeBackgroundPlugin {
  start?: (options: { intervalMs: number }) => Promise<void>;
  stop?: () => Promise<void>;
  status?: () => Promise<{
    notificationsGranted?: boolean;
    notificationsPermission?: string;
    ignoringBatteryOptimizations?: boolean;
    serviceRunning?: boolean;
    sdkInt?: number;
  }>;
  requestNotifications?: () => Promise<{
    notificationsGranted?: boolean;
    notificationsPermission?: string;
    ignoringBatteryOptimizations?: boolean;
    serviceRunning?: boolean;
    sdkInt?: number;
  }>;
  requestBatteryExemption?: () => Promise<{
    notificationsGranted?: boolean;
    notificationsPermission?: string;
    ignoringBatteryOptimizations?: boolean;
    serviceRunning?: boolean;
    sdkInt?: number;
  }>;
  openNotificationSettings?: () => Promise<void>;
}

interface NativeWidgetPlugin {
  update?: (options: { snapshot: string }) => Promise<void>;
  requestPin?: () => Promise<void>;
  clearSending?: () => Promise<void>;
}

interface NativeVoicePlugin {
  speak?: (options: { text: string }) => Promise<void>;
}

interface Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    isNative?: boolean;
    Plugins?: {
      MgtBilling?: NativeBillingPlugin;
      MgtExternal?: NativeExternalPlugin;
      MgtLocalDb?: NativeLocalDbPlugin;
      MgtSecureStore?: NativeSecureStorePlugin;
      MgtBackground?: NativeBackgroundPlugin;
      MgtWidget?: NativeWidgetPlugin;
      MgtVoice?: NativeVoicePlugin;
    };
  };
  mgtBackgroundTick?: () => void;
  mgtWidgetCommand?: (vin: string, command: string) => Promise<void>;
  mgtVoiceCommand?: (text: string) => Promise<string>;
  mgtVoiceLastResult?: string;
  __mgtPendingVoice?: string;
  mgtHandleBack?: () => boolean;
}

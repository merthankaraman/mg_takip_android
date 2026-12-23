import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mgtakip.app',
  appName: 'MG Takip',
  webDir: 'www',
  server: {
    // Local assets are served from the real site origin so Android autofill /
    // password managers match the saved mgtakip.online login. API fetch calls
    // are routed through CapacitorHttp (native network) to the real server.
    hostname: 'mgtakip.online',
    androidScheme: 'https',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;

import type { CapacitorConfig } from '@capacitor/cli';

const useOffline = process.env.CAP_OFFLINE_BUNDLE === '1';
const liveUrl = process.env.CAP_LIVE_URL || 'https://rocketwheel-vendor.onrender.com';

const config: CapacitorConfig = {
  appId: 'in.rocketwheel.vendor',
  appName: 'RocketWheel Vendor',
  webDir: 'dist',
  server: useOffline
    ? {
        androidScheme: 'http',
        cleartext: true,
      }
    : {
        url: liveUrl,
        cleartext: false,
      },
  android: {
    allowMixedContent: true,
  },
};

export default config;

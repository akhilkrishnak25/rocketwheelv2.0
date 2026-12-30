import type { CapacitorConfig } from '@capacitor/cli';

const useOffline = process.env.CAP_OFFLINE_BUNDLE === '1';
const liveUrl = process.env.CAP_LIVE_URL || 'https://rocketwheel-delivery.onrender.com';

const config: CapacitorConfig = {
  appId: 'in.rocketwheel.delivery',
  appName: 'RocketWheel Delivery',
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

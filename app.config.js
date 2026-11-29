// Build-time settings layered on top of app.json.
// EAS sets EAS_BUILD_PROFILE (development / preview / production, see eas.json).
// Locally you can mimic a profile with APP_VARIANT=preview|production.
const profile = process.env.EAS_BUILD_PROFILE || process.env.APP_VARIANT || 'development';
const apiUrl = (process.env.EXPO_PUBLIC_API_URL || '').trim();
const release = profile === 'preview' || profile === 'production';

export default ({ config }) => {
  if (release && process.env.EAS_BUILD && !apiUrl)
    throw new Error(
      `[${profile}] EXPO_PUBLIC_API_URL is empty. A release build cannot guess the PC address: ` +
        'set it in eas.json (env) or as an EAS environment variable.',
    );
  if (profile === 'production' && apiUrl && !apiUrl.startsWith('https://'))
    throw new Error('[production] EXPO_PUBLIC_API_URL must be an https:// address.');
  if (release && process.env.EAS_BUILD && /example\.com|192\.168\.0\.10(?::|$)/.test(apiUrl))
    console.warn(
      `[${profile}] EXPO_PUBLIC_API_URL is still the sample value (${apiUrl}). ` +
        'Replace it in eas.json with your real address.',
    );

  // Test builds talk to the Spring Boot server on the PC over plain HTTP (http://192.168.x.x:3000).
  // Android release builds and iOS block plain HTTP unless it is allowed explicitly.
  // Production stays HTTPS-only.
  const allowHttp = profile !== 'production';
  return {
    ...config,
    name: profile === 'production' ? config.name : `${config.name} (테스트)`,
    ios: {
      ...config.ios,
      bundleIdentifier:
        profile === 'production'
          ? config.ios.bundleIdentifier
          : `${config.ios.bundleIdentifier}.dev`,
      infoPlist: {
        ...config.ios?.infoPlist,
        ...(allowHttp ? { NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } } : {}),
      },
    },
    android: {
      ...config.android,
      package: profile === 'production' ? config.android.package : `${config.android.package}.dev`,
    },
    plugins: [
      ...(config.plugins || []),
      ['expo-build-properties', { android: { usesCleartextTraffic: allowHttp } }],
    ],
    extra: { ...config.extra, buildProfile: profile },
  };
};

// The dynamic part of the Expo config; app.json holds the rest.
module.exports = ({ config }) => {
  // The backend address comes from EAS environment variables for builds and updates
  // (`eas env:list`), and from .env.local for `expo start`.
  const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? "";

  // Release Android builds block plain HTTP. A backend on the home network (http://192.168.…)
  // needs it; an HTTPS server doesn't. Deciding from the address (not the build profile) keeps
  // builds and `eas update` on the same native config, so their runtime fingerprints match.
  const allowHttp = !apiUrl.startsWith("https://");

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ["expo-build-properties", { android: { usesCleartextTraffic: allowHttp } }],
    ],
  };
};

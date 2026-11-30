// The dynamic part of the Expo config; app.json holds the rest.
module.exports = ({ config }) => {
  // EAS sets this during cloud builds (preview, production, …); it is undefined for `expo start`.
  const profile = process.env.EAS_BUILD_PROFILE;

  // Release Android builds block plain HTTP. The preview build talks to the backend on the home
  // network (http://192.168.…), so it may use HTTP; production must talk to an HTTPS server.
  const allowHttp = profile !== "production";

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ["expo-build-properties", { android: { usesCleartextTraffic: allowHttp } }],
    ],
  };
};

# Builds and updates

The app is built with EAS Build and updated over the air with EAS Update. Run the commands in
`english-vocab-app/`, logged in with `eas login`.

**Automatic:** every push to `master` that changes `english-vocab-app/` publishes an update to the
`preview` channel from GitHub Actions (`.github/workflows/app.yml`), and a new APK build can be started
there too (Actions > App > Run workflow > **build**). The commands below are for doing it by hand.

## Backend address

The app reads the backend address from `EXPO_PUBLIC_API_URL`, which is baked into the JavaScript:

- **Builds and updates** take it from the EAS environment of their profile (`preview`, `production`):
  `eas env:list --environment preview`
- **`expo start`** takes it from `.env.local` (see `.env.example`).

Change it (no reinstall needed, it goes out with the next update):

```sh
eas env:set --name EXPO_PUBLIC_API_URL --value http://192.168.0.32:3000/graphql --environment preview --visibility plaintext --force
eas update --platform android --channel preview --environment preview --message "New backend address"
```

An `http://` address makes the build allow plain HTTP (needed for a backend on the home network);
an `https://` address doesn't (see `app.config.js`).

## Updating the installed app (no reinstall)

```sh
eas update --platform android --channel preview --environment preview --message "What changed"
```

The app checks on start and when it comes back to the foreground, downloads the update and shows
"Update ready – tap to restart" (otherwise it applies on the next launch).

Updates carry JavaScript and assets only. They reach only builds with the same native code
(`runtimeVersion` policy `fingerprint`), so an update that needs new native code can't break an
older install – it just doesn't get it.

## When a new build is needed

New native libraries (`npx expo install …` of a module with native code), native settings in
`app.json` / `app.config.js` (permissions, plugins, plain HTTP), the app icon or splash screen:

```sh
eas build -p android --profile preview
```

Install the APK from the link. It is signed with the same key, so it installs over the old version
and keeps the data. Not sure? `npx expo-updates fingerprint:generate --platform android` changes
exactly when a new build is needed.

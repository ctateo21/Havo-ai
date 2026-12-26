# Havo for iPhone

Native Expo / React Native client for [havofl.com](https://havofl.com). It calls the same Havo APIs as the website. It is not a WebView wrapper.

## Run in Expo Go

```bash
cd mobile
npm install
npx expo start
```

1. Install **Expo Go** from the App Store.
2. Scan the QR code from the terminal.
3. Allow location when you tap **Homes near me**.
4. The first estimate uses `https://havofl.com` and does not require an account.

The sample address on the Estimate tab is a Tampa home used for smoke checks.

### Hosted web preview

The preview build talks to `/api` on the same host. `scripts/preview-server.mjs` serves `dist/` and forwards those requests to havofl.com, rewriting the first-quote cookie so mobile Safari can complete the guest check.

```bash
cd mobile
npm run export:web
npm run preview
```

### Expo web (this Linux environment)

Browsers send an `Origin` header that production CORS rejects. Native iPhone requests do not send `Origin`. For web screenshots:

```bash
# terminal 1
node scripts/web-proxy.mjs
# terminal 2
EXPO_PUBLIC_API_URL=http://127.0.0.1:8787 npx expo start --web
```

## Tests

```bash
cd mobile
npm test
npm run smoke
```

`npm run smoke` calls public Havo estimate APIs for one Florida address. It does not sign in, does not write saved homes, and does not call QuoteRush.

## TestFlight (owner credentials required)

This environment does not have an Apple Developer account or Expo account, so no build was submitted.

You need:

1. Apple Developer Program membership
2. An Expo account (`npx eas-cli login`)
3. App Store Connect app with bundle id `com.havofl.app` and name **Havo**
4. An EAS project id, pasted into `app.json` → `expo.extra.eas.projectId`

Then:

```bash
cd mobile
npm install
npx eas-cli login
npx eas-cli init
npx eas-cli build --platform ios --profile production
npx eas-cli submit --platform ios --profile production
```

Fill `eas.json` submit fields (`appleId`, `ascAppId`, `appleTeamId`) or let EAS prompt.

Until the backend pull request is deployed, the app still works against production by sending the `havo_first_quote` cookie. After deploy, it also sends `X-Havo-Guest-Quote`.

## Branding

Havo only: teal `#007f77`, coral CTAs, navy, cream, Plus Jakarta Sans and DM Sans. Insurance quotes keep “Real-time carrier rates via Tateo & Co”. Mortgage screens show the NMLS disclosure and that numbers are estimates.

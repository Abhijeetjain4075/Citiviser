# Citiviser Android

Native Android application for Citiviser, kept inside the canonical
`AbhijeetJain4075/Citiviser` repository.

## Architecture

- Expo SDK 58 / React Native 0.88 / React 19.3.
- Expo Router for native navigation.
- Supabase Auth for the same identity system used by the Citiviser web app.
- The Next.js application remains the trusted backend and booking-policy owner.
- Mobile mutations call the versioned API under `/api/mobile/v1`; mobile code
  never writes directly to booking, lead, venue, or notification tables.
- SecureStore is used for persisted auth state. The adapter chunks large
  session strings to avoid platform limits on a single secure-store value.

## Configure

Copy `.env.example` to `.env` and set the real Citiviser Supabase project URL
and publishable key. Set the same values in the EAS environment used to build
the APK/AAB. Use only the public/publishable key; never use a service-role or
secret key in the application.

Add `citiviser://auth/callback` to the Supabase Auth redirect URL allowlist.
The Google OAuth provider must also be enabled in the Supabase project before
the OAuth button can succeed.

The mobile API base URL defaults to `https://citiviser.vercel.app`; override it
only when testing against a deliberate non-production deployment.

## Install and run

Use Node.js 22.13 or newer.

```bash
npm install
npx expo install --fix
npx expo-doctor
npm run typecheck
npx expo start
```

## Build Android artifacts

```bash
eas build --platform android --profile preview
eas build --platform android --profile production
```

The preview profile produces an installable APK. The production profile
produces an Android App Bundle (AAB) for Play Console upload. EAS credentials
and an authenticated Expo account are required for cloud builds.

## Product invariants

- Public discovery and inquiry submission do not require sign-in.
- Guest PII is returned only to the verified guest or current host.
- An inquiry is not a booking and a quote is not availability confirmation.
- The guest pays the host directly through UPI; Citiviser does not process or
  hold payment funds and charges no booking commission.
- A 20% advance is calculated from the host's final quote.
- UTR submission moves the booking to `utr_submitted`, never `confirmed`.
- Only the host can confirm after checking their own bank account.
- Missing price, rating, verification, or capacity data stays unknown; the app
  must not fabricate values.

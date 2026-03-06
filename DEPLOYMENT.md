# Citiviser — Deployment Guide

## Step 1: GitHub Setup

1. Go to github.com → New Repository → name it `citiviser`
2. Unzip the downloaded file
3. Upload ALL files from the `citiviser/` folder to your GitHub repo root
4. **IMPORTANT:** Do NOT upload `.env.local` — it's in `.gitignore` automatically

Your repo structure should look like:
```
citiviser/          ← your GitHub repo root
├── app/
├── components/
├── lib/
├── types/
├── middleware.ts
├── package.json
├── next.config.ts
├── tailwind.config.ts
├── tsconfig.json
├── postcss.config.js
├── firestore.rules
├── firestore.indexes.json
├── .env.example
├── .gitignore
└── ...
```

---

## Step 2: Vercel Environment Variables

Go to: **vercel.com → Your Project → Settings → Environment Variables**

Add each of these (set to Production + Preview + Development):

| Variable Name | Value |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | `AIzaSyA-KKpSA5SkzT2AuShdNKHHfE8wNnk1Xsc` |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `citiviser-e3c4d.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `citiviser-e3c4d` |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | `citiviser-e3c4d.firebasestorage.app` |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | `737637288772` |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | `1:737637288772:web:cec860ab110827819b2511` |
| `FIREBASE_ADMIN_PROJECT_ID` | `citiviser-e3c4d` |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | `firebase-adminsdk-fbsvc@citiviser-e3c4d.iam.gserviceaccount.com` |
| `FIREBASE_ADMIN_PRIVATE_KEY` | *(paste full private key including -----BEGIN and -----END lines)* |
| `GROQ_API_KEY` | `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` |
| `ADMIN_EMAIL` | `therealabhijeetjain@gmail.com` |
| `NEXT_PUBLIC_APP_URL` | `https://citiviser.vercel.app` |

---

## Step 3: Firebase Console Setup

### Enable Authentication
1. Firebase Console → Authentication → Sign-in method
2. Enable **Google** provider
3. Add `citiviser.vercel.app` to Authorized domains

### Deploy Firestore Security Rules
1. Firebase Console → Firestore → Rules tab
2. Copy contents of `firestore.rules` and paste → Publish

### Deploy Firestore Indexes
1. Firebase Console → Firestore → Indexes tab
2. Create each composite index from `firestore.indexes.json`
   OR use Firebase CLI: `firebase deploy --only firestore:indexes`

### Enable Firebase Storage
1. Firebase Console → Storage → Get Started
2. Set rules to allow authenticated reads/writes for `/venues/**`

---

## Step 4: Deploy

1. Push any file to GitHub → Vercel auto-deploys
2. OR go to Vercel → Deployments → Redeploy

Build takes ~2 minutes. Your site will be live at `citiviser.vercel.app`.

---

## What Each Page Does

| URL | What users see |
|---|---|
| `/` | Homepage with featured venues, stats, city explorer, blogs |
| `/venues` | Browse + filter all venues |
| `/venues/[slug]` | Full venue detail, photos, reviews, book CTA |
| `/booking/[venueId]` | 5-step booking: details → review → pay → UTR → confirmed |
| `/blog` | Blog listing + write article form (AI verified) |
| `/blog/[slug]` | Full article with AI scores |
| `/guest` | My bookings — track status, cancel |
| `/host` | List new property (AI enhanced) + my listings |
| `/host/listings` | Edit listings, upload photos |
| `/host/bookings` | View all bookings for your venues |
| `/admin` | AI-driven CRM (only therealabhijeetjain@gmail.com) |
| `/terms` | Terms of Service |
| `/privacy` | Privacy Policy |

---

## Admin Panel

Only accessible when signed in as `therealabhijeetjain@gmail.com`.
- Approve/reject pending venue listings
- Confirm bookings after UTR verification
- Delete blog posts
- View all platform data

---

## Questions?

Contact: therealabhijeetjain@gmail.com

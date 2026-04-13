# Citiviser

> India's AI-verified marketplace for booking event venues and premium stays — zero commission, direct UPI payments to hosts.

**Live:** [citiviser.vercel.app](https://citiviser.vercel.app)

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Available Scripts](#available-scripts)
- [Routes](#routes)
- [Architecture](#architecture)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [License](#license)
- [Contact](#contact)

---

## Overview

Citiviser is a booking platform that helps users discover and book event venues (banquet halls, farmhouses, resorts, marriage gardens, rooftops, etc.) and premium stays across India — without going through multiple calls or middlemen.

Key differentiators:

- **Zero commission** — guests pay hosts directly via UPI
- **AI-verified listings** — venue data, photos, and content are scored and validated using AI
- **Instant discovery** — filter by city, capacity, budget, and venue type
- **Host-friendly** — lightweight onboarding with AI-assisted listing creation

---

## Features

### For Guests
- Browse and filter verified venues by city, type, capacity, and budget
- View detailed venue pages with photos, AI scores, and amenities
- 5-step booking flow: details → review → pay → UTR → confirmed
- Personalized feed based on city and venue-type preferences
- Recently viewed venues, share bar, and PWA install support
- "My Bookings" dashboard to track status and cancel

### For Hosts
- AI-enhanced venue listing creation
- Photo upload via Cloudinary with AI image analysis
- Edit listings, manage bookings, and view guest enquiries

### For Admins
- AI-driven CRM at `/admin` (restricted to admin email)
- Approve/reject pending venue listings
- Confirm bookings after UTR verification
- Moderate blog posts and platform data

### Platform-wide
- Blog/journal with AI-scored articles
- Realtime toast notifications and notification bell
- Global error boundary + error monitoring
- SEO: schema.org markup, sitemap, RSS feed (`/feed.xml`), robots.txt, IndexNow
- PWA support with service worker and install banner
- Email (Resend) and SMS (Fast2SMS) notifications

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | [Next.js 16](https://nextjs.org) (App Router) |
| Language | TypeScript |
| UI | React 19, Tailwind CSS 3, Lucide icons |
| Auth | Firebase Auth (Google sign-in) |
| Database | Cloud Firestore |
| Storage | Firebase Storage + Cloudinary (images) |
| AI | Groq SDK (LLM inference) |
| Forms | React Hook Form + Zod |
| Email | Resend + Nodemailer |
| SMS | Fast2SMS (India) |
| Analytics | Vercel Analytics, Speed Insights, Microsoft Clarity |
| Deployment | Vercel |

---

## Project Structure

```
citiviser/
├── app/                     # Next.js App Router pages & API routes
│   ├── [city]/              # Dynamic city landing pages
│   ├── actions/             # Server actions
│   ├── admin/               # Admin CRM (restricted)
│   ├── api/                 # API routes
│   ├── blog/                # Blog listing + write/read
│   ├── booking/             # 5-step booking flow
│   ├── guest/               # My bookings dashboard
│   ├── host/                # Host listings & bookings
│   ├── venues/              # Browse + detail pages
│   ├── feed.xml/            # RSS feed
│   ├── robots.ts            # robots.txt generator
│   ├── sitemap.ts           # sitemap.xml generator
│   ├── layout.tsx           # Root layout
│   └── page.tsx             # Homepage
├── components/              # Shared React components
│   ├── AIAssistant.tsx
│   ├── AuthProvider.tsx
│   ├── HeroSection.tsx
│   ├── PersonalizedFeed.tsx
│   ├── VenueCard.tsx
│   └── ...
├── hooks/                   # Custom React hooks
│   ├── useRealtime.ts
│   ├── useRecentlyViewed.ts
│   └── useUserPreferences.ts
├── lib/                     # Core libraries & integrations
│   ├── auth.ts              # Auth helpers
│   ├── firebase.ts          # Firebase client SDK
│   ├── firebaseAdmin.ts     # Firebase Admin SDK
│   ├── groq.ts              # Groq AI client
│   ├── email.ts             # Resend integration
│   ├── sms.ts               # Fast2SMS integration
│   ├── notifications.ts     # In-app notifications
│   ├── rankEngine.ts        # Venue ranking logic
│   ├── schema.ts            # SEO schema builders
│   ├── indexnow.ts          # IndexNow submission
│   ├── errorMonitor.ts      # Error tracking
│   └── utils.ts
├── automation/              # Standalone automation scripts
│   ├── discoverVenues.ts
│   ├── extractContacts.ts
│   └── saveToSheets.ts
├── types/                   # Shared TypeScript types
├── public/                  # Static assets, PWA manifest, icons
├── firestore.rules          # Firestore security rules
├── firestore.indexes.json   # Composite indexes
├── storage.rules            # Firebase Storage rules
├── proxy.ts                 # Proxy config
├── vercel.json              # Vercel config
├── next.config.mjs          # Next.js config
├── tailwind.config.ts       # Tailwind config
├── README.md                # This file
└── docs/                    # Additional documentation
    └── DEPLOYMENT.md        # Deployment guide
```

---

## Getting Started

### Prerequisites

- **Node.js** ≥ 20
- **npm** (or pnpm/yarn)
- A **Firebase** project (Auth + Firestore + Storage enabled)
- A **Groq** API key
- A **Cloudinary** account (for image uploads)
- *(Optional)* Resend + Fast2SMS keys for notifications

### Setup

1. **Clone the repo**
   ```bash
   git clone https://github.com/Abhijeetjain4075/Citiviser.git
   cd Citiviser
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment**
   ```bash
   cp .env.example .env.local
   ```
   Fill in your Firebase, Groq, and Cloudinary credentials (see [Environment Variables](#environment-variables) below).

4. **Run the dev server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in the values.

### Firebase Client (frontend-safe)
| Variable | Description |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase Web API key |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Auth domain |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Project ID |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Storage bucket |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Sender ID |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | App ID |

### Firebase Admin (server-only — keep secret)
| Variable | Description |
|---|---|
| `FIREBASE_ADMIN_PROJECT_ID` | Project ID |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | Service account email |
| `FIREBASE_ADMIN_PRIVATE_KEY` | Service account private key (full PEM) |

### AI & Media
| Variable | Description |
|---|---|
| `GROQ_API_KEY` | Groq API key (server-only) |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Unsigned upload preset |

### App & Notifications
| Variable | Description |
|---|---|
| `NEXT_PUBLIC_APP_URL` | Public site URL (e.g. `http://localhost:3000`) |
| `ADMIN_EMAIL` | Admin email address |
| `RESEND_API_KEY` | Resend API key (email) |
| `EMAIL_FROM` | "From" address for outbound emails |
| `FAST2SMS_API_KEY` | Fast2SMS API key (India SMS) |

> **Never commit `.env.local` or production secrets.** They are gitignored by default.

---

## Available Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start dev server at `localhost:3000` |
| `npm run build` | Production build |
| `npm run start` | Start production server (after build) |
| `npm run lint` | Run ESLint |
| `npm run type-check` | Run TypeScript compiler (no emit) |

---

## Routes

| Route | Description |
|---|---|
| `/` | Homepage — featured venues, stats, city explorer, blogs |
| `/venues` | Browse + filter all venues |
| `/venues/[slug]` | Venue detail with photos, reviews, book CTA |
| `/[city]` | City landing page |
| `/booking/[venueId]` | 5-step booking flow |
| `/blog` | Blog listing + AI-verified write form |
| `/blog/[slug]` | Full blog article |
| `/guest` | Guest dashboard — my bookings |
| `/host` | List a property + my listings |
| `/host/listings` | Edit listings, manage photos |
| `/host/bookings` | Bookings on your venues |
| `/admin` | Admin CRM (restricted to `ADMIN_EMAIL`) |
| `/preferences` | User preferences (city, venue type) |
| `/notification` | Notification center |
| `/contact`, `/help-center`, `/announcements` | Support pages |
| `/terms`, `/privacy` | Legal pages |
| `/feed.xml`, `/sitemap.xml`, `/robots.txt` | SEO endpoints |

---

## Architecture

### High-level data flow

```
 ┌──────────────┐    Auth (Google)    ┌─────────────┐
 │   Browser    │ ───────────────────▶│  Firebase   │
 │ (Next.js UI) │◀─── Realtime feed ──│  Auth+Store │
 └──────┬───────┘                      └─────────────┘
        │
        │ Server Actions / API routes
        ▼
 ┌──────────────────┐   AI verify   ┌──────────┐
 │  Next.js Server  │──────────────▶│   Groq   │
 │  (App Router)    │◀──────────────│   LLM    │
 └────┬─────┬───────┘               └──────────┘
      │     │
      │     └──── Email (Resend) / SMS (Fast2SMS)
      ▼
 ┌──────────────┐
 │  Cloudinary  │ ← image uploads
 └──────────────┘
```

### Notable modules
- **`lib/rankEngine.ts`** — venue ranking & AI scoring logic
- **`lib/groq.ts`** — Groq LLM client used for listing verification, blog scoring, AI assistant
- **`lib/schema.ts`** — schema.org JSON-LD generators for SEO
- **`lib/notifications.ts`** — unified in-app + email + SMS notification dispatch
- **`firestore.rules`** — security rules enforcing host/guest/admin access
- **`automation/`** — standalone scripts for venue discovery, contact extraction, and Sheets export

---

## Deployment

The app deploys automatically to Vercel on push to `main`.

For full deployment instructions (Vercel env vars, Firebase Console setup, security rules, indexes, Storage), see **[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)**.

---

## Contributing

Contributions are welcome! Whether it's bug fixes, new features, docs, or tests:

1. Fork the repo
2. Create a feature branch (`git checkout -b feat/your-feature`)
3. Commit using clear messages (e.g. `feat: add map view to venues`)
4. Run `npm run lint` and `npm run type-check` before pushing
5. Open a Pull Request describing the change and motivation

### Good first issues
- Add empty-state messaging for cities with zero venues
- Add text search on `/venues`
- Add a map view for venue browsing
- Improve mobile responsiveness on booking flow
- Expand test coverage (none currently exists)
- Add a CI workflow (lint + type-check + build)

---

## License

This project does not currently declare a license. All rights reserved by the author. If you'd like to use or contribute, please contact the maintainer.

---

## Contact

- **Founder:** Abhijeet Jain
- **Email:** [therealabhijeetjain@gmail.com](mailto:therealabhijeetjain@gmail.com) · [citiviser@gmail.com](mailto:citiviser@gmail.com)
- **Twitter/X:** [@AbhijeetJain108](https://twitter.com/AbhijeetJain108)
- **LinkedIn:** [in/citiviser](https://www.linkedin.com/in/citiviser)
- **Instagram:** [@citiviser](https://instagram.com/citiviser)

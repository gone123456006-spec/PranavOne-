# BizVyapar

Waitlist webinar app (React + Vite frontend, Express API).

## Project structure

```
bizvyapar/
├── frontend/     # React + Vite
├── backend/      # Express API (local + Render)
├── vercel.json
└── package.json
```

## Local setup

```bash
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
# fill in real values in both .env files
npm run dev
```

- Frontend: http://localhost:5173  
- API: http://localhost:5000/api  
- Health: http://localhost:5000/api/health  

Frontend `/api` is proxied to the backend in development.

## Production build (local check)

```bash
npm run build
npm run preview
```

## Deploy backend on Render (recommended for API)

1. Push this repo to GitHub.
2. In [Render](https://render.com) → **New** → **Blueprint** (uses [`render.yaml`](./render.yaml))  
   **or** **Web Service** with:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/health`
3. Create a MongoDB database and set `MONGODB_URI` (and optionally `MONGODB_DB`).
4. Add env vars from [`backend/.env.example`](./backend/.env.example)  
   (required: `CORS_ORIGIN`, `MONGODB_URI`, `AUTH_JWT_SECRET`).
5. Keep-alive (prevent free-tier sleep):
   - Set GitHub secret `KEEPALIVE_URL=https://pranavone-api.onrender.com/health`  
     (workflow runs every minute), **or**
   - Set Render cron `KEEPALIVE_URL` to the same `/health` URL, **or**
   - Run `KEEPALIVE_URL=... npm run keepalive` on any always-on machine.
6. Verify:
   - `GET /health` → lightweight `{ status: "ok" }`
   - `GET /api/health` → `ready: true` + `database: "mongodb"`

### Connect frontend to Render API

The Vercel rewrite in [`vercel.json`](./vercel.json) proxies same-origin `/api`
requests to Render. Keep `VITE_API_BASE_URL` unset in production so the
HttpOnly refresh cookie remains first-party. If deploying elsewhere, configure
an HTTPS same-origin `/api` reverse proxy rather than calling the Render host
directly.

### Enable Google sign-in with Firebase

1. In Firebase Console, create/select a project, add a Web app, and enable
   **Authentication → Sign-in method → Google**.
2. Add the deployed site and local development hostnames under
   **Authentication → Settings → Authorized domains**.
3. Set `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
   `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` in the frontend
   environment, then rebuild/redeploy the frontend.
4. Create a Firebase service account and configure `FIREBASE_PROJECT_ID` (the
   same project ID used by `VITE_FIREBASE_PROJECT_ID`) and
   `FIREBASE_SERVICE_ACCOUNT_JSON` on the backend. The latter is the
   service-account JSON stored as a single environment-variable value; keep it
   server-only. Re-deploy the backend.

All account sign-in requires a verified Google identity. Google sign-in verifies
the Firebase ID token on the backend, then creates or links the MongoDB account
by verified email. Existing accounts must sign in with the same verified Google
email; email and phone values alone are no longer accepted as proof of identity.
Access tokens stay in memory and rotating refresh tokens use an HttpOnly,
Secure, SameSite cookie, and refreshes are bound to a verified Firebase Google
ID token. Users with an older browser session will need to sign in again after
deployment. The Firebase client settings are public web-app configuration;
service-account credentials are secret.

### Enable paid job applications

1. Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` on the backend using the
   credentials for the desired Razorpay mode (test or live).
2. Deploy the backend after configuring these server-only variables. No
   recurring plan or webhook is needed; the server creates ₹299 INR payment
   orders and verifies captured payments before unlocking access.

The first three jobs on the first results page are free to apply to. Remaining
application options are returned only to signed-in users who have completed
the one-time ₹299 payment. This unlock is permanent for the user's account.

On-site applications require an employer email on the job and SMTP settings
(`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and
`SMTP_FROM`) on the backend. Set the employer email when adding a managed job;
imported feeds use an email only when they provide an application-specific
address. Listings without a recipient or SMTP configuration keep their original
application link. Submissions are emailed to the configured employer and are
not listed in TredsDash. Personal details are removed from the delivery record
after a successful send; delivery records expire after 90 days.

Signed-in users can save active listings to their account's Bucket; saved job
IDs are stored in MongoDB and expired or removed listings no longer appear there.

## Deploy on Vercel (frontend only)

1. Push this repo to GitHub.
2. Import the repo in [Vercel](https://vercel.com) (root directory = repo root).
3. Vercel will use `vercel.json` (`build` → `frontend/dist`, `/api/*` → proxied to the Render API).
4. The API runs only on Render, so backend secrets (`ADMIN_PASSWORD`, `MONGODB_URI`, …) belong in Render, not Vercel.
5. Deploy.

### After deploy

- Site: `https://www.pranavone.in`
- Health (Render API): `https://pranavone-api.onrender.com/api/health`  
  (`https://www.pranavone.in/api/health` proxies to the same server)

### Notes

- All data (users, subscriptions, profiles, registrations, settings) lives in MongoDB (`MONGODB_URI`).
- Visitor analytics (`backend/src/db/analyticsStore.js`) are stubs until a storage backend is implemented.
- Own profile APIs: `GET /api/profile/me`, `GET /api/auth/me` (Bearer access token) — returns **only that user's** data.
- Course payment confirmation checks Razorpay's captured payment, order, amount, and currency on the server; order creation and verification are rate-limited.
- Keep `MONGODB_URI`, `AUTH_JWT_SECRET`, `ADMIN_PASSWORD`, `SUBADMIN_PASSWORD`, `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` **server-only** (no `VITE_` prefix).
- Course admission (home **Admission** button) charges **₹8,000** via Razorpay and appears under TredsDash → **Admissions**.
- `SUBADMIN_USERNAME` / `SUBADMIN_PASSWORD` create a sales-team login that only sees the Sales section of `/tredsdash` (cannot delete leads or payments).
- Free Render services may sleep when idle; first request after sleep can take ~30–60s.

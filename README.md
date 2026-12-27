# Felis Catus 🐾

A simple, warm, private 1-on-1 chat app made for just two people.

- **Hard-capped at 2 members** per room (enforced atomically on the server)
- **End-to-end encrypted (E2EE)** — AES-256-CBC + HMAC-SHA256 using `expo-crypto` CSPRNG; the encryption key stays inside your invite code on your two devices and is **never sent to the server**
- **No email, phone number, or public discovery**
- **Cozy couple UX** — live mood pills, typing indicator, online/last-seen status, message reactions, reply quotes, playful paw nudges with haptics, disappearing messages (Off / 24h / 7d), days-together counter, and light/dark themes
- **Device privacy** — 4-digit PIN app lock, auto-lock on background, privacy cover in Android recents, one-tap clear chat for both, and permanent room destruction
- **Expo Go ready + Android `.apk`** build config included

---

## Project Structure

```
FelisCatus/
├── backend/       # Node.js + Express + Socket.IO server (PostgreSQL or local JSON fallback)
├── mobile/        # Expo (React Native) app + E2EE + EAS APK config
└── render.yaml    # One-click Render Blueprint (web service + free Postgres)
```

---

## 1. Deploy Backend on Render

### Option A: One-Click Blueprint (Recommended)
1. Push this folder to a GitHub repository.
2. Go to [render.com](https://render.com) → **New +** → **Blueprint**.
3. Select your repository — Render detects `render.yaml` and automatically provisions:
   - `felis-catus-backend` (Node.js Web Service, free plan)
   - `felis-catus-db` (PostgreSQL database, free plan)
   - Auto-generated `JWT_SECRET`
4. Copy your deployed backend URL, e.g.:
   `https://felis-catus-backend.onrender.com`
5. Verify it works by opening `https://felis-catus-backend.onrender.com/health` in a browser.

> **Note:** Render free-tier web services sleep after 15 minutes of inactivity. The app automatically shows a friendly *"Waking up private server & reconnecting..."* pill and reconnects within ~20–30 seconds.

### Option B: Run Backend Locally
```bash
cd backend
npm install
npm run dev
```
Without `DATABASE_URL`, data is stored locally in `backend/data/felis-catus.json`.

---

## 2. Run Mobile App in Expo Go

1. Install dependencies:
   ```bash
   cd mobile
   npm install
   ```
2. Set your backend URL (either edit `mobile/app.json` → `expo.extra.apiUrl`, create `mobile/.env` from `.env.example`, **or** tap **Server settings** right inside the app's welcome screen):
   ```env
   EXPO_PUBLIC_API_URL=https://felis-catus-backend.onrender.com
   ```
3. Start Expo:
   ```bash
   npx expo start
   ```
4. Scan the QR code with **Expo Go** on Android (or iOS).

---

## 3. Build an Installable Android `.apk`

`mobile/eas.json` is already configured with `buildType: "apk"` for both `preview` and `production` profiles.

1. Install EAS CLI and sign in:
   ```bash
   npm install -g eas-cli
   eas login
   ```
2. Make sure `mobile/app.json` → `expo.extra.apiUrl` points to your live Render URL.
3. Build the `.apk`:
   ```bash
   cd mobile
   eas build -p android --profile preview
   ```
4. Download the generated `.apk` link from EAS and install it directly on both phones.

---

## How Privacy & Invite Codes Work

When Person A creates a room, the app generates:
- A **6-character room code** (sent to Render to route messages)
- A **random 12-character secret key** (never sent to Render)

They are combined into one invite string:
```
FC-ABC123-xxxxxxxxxxxx
```
When Person B pastes that string to join:
- Only `ABC123` is sent to the server to join the room.
- `xxxxxxxxxxxx` stays strictly on both phones to encrypt and decrypt messages.
- Once both members are inside, the server permanently rejects any 3rd join attempt with HTTP `403`.

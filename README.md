# smartphoneguardian-web
GitHub Pages web app for the Smartphone Guardian dashboard.

## GitHub Pages

The `Deploy GitHub Pages` workflow publishes `index.html`, `app.js`, and `styles.css` from `main` to https://nischithadkh-ctrl.github.io/smartphoneguardian-web/.

## Emergency and Practice SOS

Emergency SOS sends an emergency text after its 10-second countdown unless canceled. Practice SOS sends a test-only text after confirmation. The browser app uses simulated movement readings and cannot detect real emergencies in the background. Without a backend, the app offers prefilled SMS drafts.

GitHub Pages hosts only static files and cannot run `api/send-practice-sos.js`. To enable automatic SMS without Vercel, port and host the API on a separate backend and point the frontend at that endpoint. Keep `FAST2SMS_API_KEY`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN` on the backend only. Set `APP_ORIGIN` to `https://nischithadkh-ctrl.github.io`.

Fast2SMS Quick SMS accepts Indian mobile numbers only, so add trusted contacts in `+91` format. Provider review or account settings can delay or reject messages; provider acceptance does not guarantee handset delivery. The API limits each request to 10 contacts, rate-limits each IP, and prevents request replay. Contacts are stored in this browser only.

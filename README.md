# smartphoneguardian-web
Public web preview for the Smartphone Guardian dashboard.

## Practice SOS text messages

On a Vercel deployment with the SMS service configured, confirming a Practice SOS sends a clearly labeled test SMS to each saved trusted contact. The app only reports that the SMS provider accepted a message; carrier delivery is not guaranteed. If the service is unavailable, the page offers prefilled SMS drafts instead. The GitHub HTML preview is static and cannot send automatically.

### Configure automatic SMS

1. Import this repository into a Vercel project. Vercel serves the static `index.html` and the server function under `api/`.
2. Create a Twilio account with an SMS-capable sender number. SMS charges and regional sender rules may apply.
3. Create an Upstash Redis database for the server-side rate limiter.
4. Add these values as Vercel environment variables. Keep the credentials out of this repository:
   - `APP_ORIGIN`: the exact deployed app origin, such as `https://your-project.vercel.app`
   - `TWILIO_ACCOUNT_SID`
   - `TWILIO_AUTH_TOKEN`
   - `TWILIO_FROM_NUMBER`: your Twilio sender number in E.164 format. The server also accepts the legacy `TWILIO_PHONE_NUMBER` name.
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
5. Redeploy after setting the variables. Add trusted contacts using international E.164 numbers (for example, `+14155550123`) on the Vercel app domain.

The endpoint rejects requests from other origins, caps each request at 10 contacts, rate-limits each IP to 3 requests per hour, and prevents replay of the same request ID. Contact data and optional location are sent to Twilio only when the user confirms a practice alert. Contacts remain in the browser's local storage; they are not migrated between the GitHub HTML preview and a Vercel domain.

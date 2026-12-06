# smartphoneguardian-web
Public web preview for the Smartphone Guardian dashboard.

## Emergency and Practice SOS text messages

On a Vercel deployment with Fast2SMS and Upstash configured, Emergency SOS sends a clearly labeled emergency SMS to each saved trusted contact after its 10-second countdown unless canceled. The user can also send immediately. Practice SOS sends a test-only SMS after confirmation. The app only reports that Fast2SMS accepted a message; handset delivery is not guaranteed. Fast2SMS Quick SMS accepts Indian mobile numbers only, so save contacts in +91 format. The browser preview uses simulated movement readings and does not detect or send alerts for real sensor events in the background. The GitHub HTML preview is static and cannot send automatically.

### Configure automatic SMS

1. Import this repository into a Vercel project. Vercel serves the static `index.html` and the server function under `api/`.
2. Create a Fast2SMS account, enable API Access and Quick API Access, complete the required cumulative ₹100 recharge for the Quick route, and keep enough wallet balance for messages. Quick SMS is charged per SMS and may be held for provider review.
3. Create an Upstash Redis database for the server-side rate limiter.
4. Add these values as Vercel environment variables. Keep the credentials out of this repository:
   - `APP_ORIGIN`: the exact deployed app origin, such as `https://your-project.vercel.app`
   - `FAST2SMS_API_KEY`
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
5. Redeploy after setting the variables. Add trusted contacts as Indian mobile numbers in `+91` format (for example, `+919876543210`) on the Vercel app domain.

The endpoint rejects requests from other origins, caps each request at 10 contacts, rate-limits each IP to 3 requests per hour, and prevents replay of the same request ID. Contact data and optional location are sent to Fast2SMS only after an emergency countdown completes or the user confirms a practice alert. Keep the Fast2SMS API key in Vercel environment variables and never commit it. Contacts remain in the browser's local storage; they are not migrated between the GitHub HTML preview and a Vercel domain.

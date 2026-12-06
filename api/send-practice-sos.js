const twilio = require('twilio');
const { Ratelimit } = require('@upstash/ratelimit');
const { Redis } = require('@upstash/redis');

const MAX_CONTACTS = 10;
const PHONE_PATTERN = /^\+[1-9]\d{7,14}$/;
let redis;
let rateLimiter;

function respond(res, status, payload) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.status(status).json(payload);
}

function getLimiter() {
  if (!redis) redis = Redis.fromEnv();
  if (!rateLimiter) {
    rateLimiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(3, '1 h'),
      prefix: 'smartphone-guardian:practice-sos',
      analytics: false
    });
  }
  return { redis, rateLimiter };
}

function parseBody(body) {
  if (typeof body === 'string') return JSON.parse(body);
  if (Buffer.isBuffer(body)) return JSON.parse(body.toString('utf8'));
  return body;
}

function makeTestMessage(senderName, location) {
  const greeting = senderName ? `This is a practice alert from ${senderName}.` : 'This is a practice alert.';
  const locationLine = location
    ? `Current location: https://maps.google.com/?q=${location.latitude},${location.longitude}`
    : 'Current location is unavailable.';
  return `SMARTPHONE GUARDIAN PRACTICE SOS - TEST MESSAGE\n${greeting} This is only a test; no emergency assistance is needed.\n${locationLine}`;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return respond(res, 405, { error: 'Method not allowed.' });
  }

  const configuredOrigin = process.env.APP_ORIGIN;
  const requestOrigin = req.headers.origin;
  if (!configuredOrigin || !requestOrigin) {
    return respond(res, 503, { error: 'The SMS service is not configured.' });
  }
  try {
    if (new URL(requestOrigin).origin !== new URL(configuredOrigin).origin) {
      return respond(res, 403, { error: 'This app is not allowed to send messages.' });
    }
  } catch {
    return respond(res, 403, { error: 'This app is not allowed to send messages.' });
  }

  const requiredSettings = [
    process.env.TWILIO_ACCOUNT_SID,
    process.env.TWILIO_AUTH_TOKEN,
    process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_PHONE_NUMBER,
    process.env.UPSTASH_REDIS_REST_URL,
    process.env.UPSTASH_REDIS_REST_TOKEN
  ];
  if (requiredSettings.some((setting) => !setting)) {
    return respond(res, 503, { error: 'The SMS service is not configured.' });
  }

  let body;
  try {
    body = parseBody(req.body);
  } catch {
    return respond(res, 400, { error: 'Invalid request body.' });
  }

  if (!body || body.confirmed !== true || typeof body.requestId !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(body.requestId)) {
    return respond(res, 400, { error: 'Confirm the practice alert before sending.' });
  }
  if (!Array.isArray(body.contacts) || body.contacts.length < 1 || body.contacts.length > MAX_CONTACTS) {
    return respond(res, 400, { error: `Add between 1 and ${MAX_CONTACTS} trusted contacts.` });
  }

  const contacts = body.contacts.map((contact) => ({
    id: typeof contact?.id === 'string' ? contact.id.slice(0, 80) : '',
    name: typeof contact?.name === 'string' ? contact.name.trim().slice(0, 60) : 'Trusted contact',
    phone: typeof contact?.phone === 'string' ? contact.phone.trim() : ''
  }));
  if (contacts.some((contact) => !PHONE_PATTERN.test(contact.phone))) {
    return respond(res, 400, { error: 'Use international phone numbers in E.164 format, such as +14155550123.' });
  }
  if (new Set(contacts.map((contact) => contact.phone)).size !== contacts.length) {
    return respond(res, 400, { error: 'Remove duplicate trusted-contact numbers before sending.' });
  }

  const senderName = typeof body.senderName === 'string'
    ? body.senderName.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60)
    : '';
  let location = null;
  if (body.location && Number.isFinite(body.location.latitude) && Number.isFinite(body.location.longitude)
      && body.location.latitude >= -90 && body.location.latitude <= 90
      && body.location.longitude >= -180 && body.location.longitude <= 180) {
    location = { latitude: body.location.latitude, longitude: body.location.longitude };
  }

  const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '')
    .split(',')[0].trim();
  if (!ip) return respond(res, 400, { error: 'Could not verify the request source.' });

  let limiterState;
  try {
    limiterState = getLimiter();
    const limit = await limiterState.rateLimiter.limit(`ip:${ip}`);
    if (!limit.success) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((limit.reset - Date.now()) / 1000))));
      return respond(res, 429, { error: 'Practice text limit reached. Try again later.' });
    }
  } catch (error) {
    console.error('Practice SOS rate limiter unavailable.');
    return respond(res, 503, { error: 'The SMS service is temporarily unavailable.' });
  }

  const idempotencyKey = `smartphone-guardian:practice-sos:request:${body.requestId}`;
  try {
    const claimed = await limiterState.redis.set(idempotencyKey, 'processing', { nx: true, ex: 3600 });
    if (claimed !== 'OK') return respond(res, 409, { error: 'This practice alert was already submitted.' });
  } catch {
    return respond(res, 503, { error: 'The SMS service is temporarily unavailable.' });
  }

  const sms = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const fromNumber = process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_PHONE_NUMBER;
  const message = makeTestMessage(senderName, location);
  const results = await Promise.all(contacts.map(async (contact) => {
    try {
      await sms.messages.create({ from: fromNumber, to: contact.phone, body: message });
      return { id: contact.id, name: contact.name, accepted: true };
    } catch (error) {
      console.error('Practice SOS SMS was rejected by the provider.', error?.code || 'unknown');
      return { id: contact.id, name: contact.name, accepted: false };
    }
  }));

  const accepted = results.filter((result) => result.accepted).length;
  return respond(res, accepted ? 200 : 502, {
    accepted,
    total: contacts.length,
    results
  });
};

import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Did this message really come from our own WhatsApp gateway (WAHA)?
 * WAHA signs the raw body with a shared secret (its WHATSAPP_HOOK_HMAC_KEY
 * setting) and sends the result in X-Webhook-Hmac as SHA-512 hex.
 * No secret set here = nobody gets in, not everybody.
 */
export function isSignedByWaha(rawBody: string, signature: string | null, secret: string | undefined): boolean {
  if (!secret || !signature) return false
  const expected = createHmac('sha512', secret).update(rawBody, 'utf8').digest()
  const given = Buffer.from(signature.trim(), 'hex')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

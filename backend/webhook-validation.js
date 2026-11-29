import { createHmac, timingSafeEqual } from 'node:crypto';
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validSignature(secret, raw, header) {
  if (!Buffer.isBuffer(raw) || typeof header !== 'string' || !/^sha256=[a-f0-9]{64}$/i.test(header)) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(header.slice(7), 'hex'));
}
export function matchesPush(payload, config) {
  return payload?.deleted === false && payload?.ref === `refs/heads/${config.branch}` &&
    typeof payload.after === 'string' && /^[0-9a-f]{40}$/.test(payload.after) && !/^0{40}$/.test(payload.after) &&
    String(payload.installation?.id) === config.installationId &&
    Number.isSafeInteger(payload.repository?.id) && payload.repository.id > 0 && payload.repository.private === false &&
    typeof payload.repository.html_url === 'string' && payload.repository.html_url.toLowerCase() === config.repository.toLowerCase();
}

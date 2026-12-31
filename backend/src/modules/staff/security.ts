import {
  argon2,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
  timingSafeEqual,
} from 'node:crypto';
import { Secret, TOTP } from 'otpauth';
import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';

export const opaque = () => randomBytes(32).toString('base64url');
export const digest = (s: string) =>
  createHash('sha256').update(s).digest('hex');
export function normalize(input: string) {
  const value = input.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(value))
    throw new BadRequestException();
  return value;
}
function derive(message: string, nonce: Buffer) {
  return new Promise<Buffer>((resolve, reject) =>
    argon2(
      'argon2id',
      {
        message,
        nonce,
        memory: 65536,
        passes: 3,
        parallelism: 1,
        tagLength: 32,
      },
      (e, b) => (e ? reject(e) : resolve(b)),
    ),
  );
}
export async function hashPassword(password: string) {
  if (
    Array.from(password.trim()).length < 15 ||
    password.length > 512 ||
    Buffer.from(password).toString() !== password
  )
    throw new BadRequestException();
  const salt = randomBytes(16);
  return [
    'argon2id-v1',
    salt.toString('hex'),
    (await derive(password, salt)).toString('hex'),
  ].join('$');
}
export async function matches(password: string, hash?: string) {
  const [v, s, h] = hash?.split('$') ?? [];
  const result = await derive(
    password,
    s ? Buffer.from(s, 'hex') : randomBytes(16),
  );
  return v === 'argon2id-v1' && timingSafeEqual(result, Buffer.from(h, 'hex'));
}

function key() {
  const value = process.env.STAFF_TOTP_KEY ?? '';
  if (!/^[a-f0-9]{64}$/i.test(value)) throw new ServiceUnavailableException();
  return Buffer.from(value, 'hex');
}
export function seal(secret: Secret, id: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(id));
  return Buffer.concat([
    iv,
    cipher.update(secret.bytes),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
}
export function openSecret(value: Uint8Array, id: string) {
  const cipher = createDecipheriv('aes-256-gcm', key(), value.slice(0, 12));
  cipher.setAAD(Buffer.from(id));
  cipher.setAuthTag(value.slice(-16));
  return new Secret({
    buffer: Uint8Array.from(
      Buffer.concat([cipher.update(value.slice(12, -16)), cipher.final()]),
    ).buffer,
  });
}
export function factor(secret: Secret, label: string) {
  return new TOTP({
    issuer: 'PiDental',
    label,
    secret,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
  });
}
export function step(
  secret: Secret,
  code: string,
  last: bigint | null,
  timestamp = Date.now(),
) {
  if (!/^\d{6}$/.test(code)) return null;
  const delta = factor(secret, 'verify').validate({
    token: code,
    window: 1,
    timestamp,
  });
  if (delta === null) return null;
  const current = BigInt(Math.floor(timestamp / 30000) + delta);
  return last === null || current > last ? current : null;
}

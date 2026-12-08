import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function resolveKeyMaterial({ keyMaterial, keyFilePath }) {
  const envOrArg = keyMaterial || process.env.DB_ENCRYPTION_KEY;
  if (envOrArg && String(envOrArg).trim().length >= 8) {
    return Buffer.from(String(envOrArg).trim(), 'utf8');
  }

  if (keyFilePath && keyFilePath !== ':memory:') {
    try {
      if (fs.existsSync(keyFilePath)) {
        const stored = fs.readFileSync(keyFilePath, 'utf8').trim();
        if (stored.length >= 32) {
          return Buffer.from(stored, 'hex');
        }
      }
      fs.mkdirSync(path.dirname(keyFilePath), { recursive: true });
      const generated = crypto.randomBytes(32);
      fs.writeFileSync(keyFilePath, generated.toString('hex'), {
        encoding: 'utf8',
        mode: 0o600,
      });
      return generated;
    } catch {
      // Fallback to deterministic dev key only if key file cannot be written
    }
  }

  // Deterministic fallback for ephemeral :memory: tests when no keyMaterial is provided
  return crypto.createHash('sha256').update('noel-memory-dev-key-v2').digest();
}

export function createCryptoContext(options = {}) {
  const master = resolveKeyMaterial(options);
  const salt = Buffer.from('noel-secret-santa-salt-v2', 'utf8');

  const encKey = Buffer.from(
    crypto.hkdfSync('sha256', master, salt, Buffer.from('aes-256-gcm', 'utf8'), 32)
  );
  const hmacKey = Buffer.from(
    crypto.hkdfSync('sha256', master, salt, Buffer.from('blind-index', 'utf8'), 32)
  );

  function encryptJson(obj) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
    const plaintext = Buffer.from(JSON.stringify(obj), 'utf8');
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();
    return [
      'v1',
      iv.toString('base64'),
      tag.toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  }

  function decryptJson(blob) {
    if (typeof blob !== 'string' || !blob.startsWith('v1:')) {
      throw new Error('Định dạng dữ liệu mã hóa không hợp lệ.');
    }
    const parts = blob.split(':');
    if (parts.length !== 4) {
      throw new Error('Dữ liệu mã hóa bị hỏng.');
    }
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const ciphertext = Buffer.from(parts[3], 'base64');

    const decipher = crypto.createDecipheriv('aes-256-gcm', encKey, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return JSON.parse(plaintext.toString('utf8'));
  }

  function blindIndex(namespace, value) {
    const normalized =
      namespace === 'giftCode'
        ? String(value || '').trim().toUpperCase()
        : String(value);
    return crypto
      .createHmac('sha256', hmacKey)
      .update(`${namespace}:${normalized}`)
      .digest('hex');
  }

  function generateGiftCode() {
    let suffix = '';
    for (let i = 0; i < 4; i++) {
      suffix += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    }
    return `NOEL-${suffix}`;
  }

  return {
    encryptJson,
    decryptJson,
    blindIndex,
    generateGiftCode,
  };
}

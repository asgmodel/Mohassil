
import crypto from 'crypto';

// Master secret for encryption. In production, this should be in process.env
// We derive a 32-byte key from a secret string for AES-256-GCM
const MASTER_SECRET = process.env.LAHJA_SECRET || 'lahja_master_secret_change_this_in_prod_123';
const ALGORITHM = 'aes-256-gcm';

// Derive a 32-byte key
const KEY = crypto.createHash('sha256').update(MASTER_SECRET).digest();

export interface TokenPayload {
  id: string;
  name: string;
  plan: 'free' | 'pro' | 'enterprise';
  created: number;
  geminiKey?: string; // Optional embedded key
}

export const KeyService = {
  /**
   * Generates a secure, encrypted API Key.
   * Format: lahja_v1.<iv>.<auth_tag>.<encrypted_content>
   */
  generateKey: (payload: TokenPayload): string => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
    
    const data = JSON.stringify(payload);
    let encrypted = cipher.update(data, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    
    const authTag = cipher.getAuthTag().toString('hex');
    
    // Format: lahja_v1.<iv_hex>.<tag_hex>.<content_hex>
    return `lahja_v1.${iv.toString('hex')}.${authTag}.${encrypted}`;
  },

  /**
   * Decrypts and verifies an API Key.
   * Returns the payload (including embedded Gemini key if present) or null if invalid.
   */
  verifyKey: (apiKey: string): TokenPayload | null => {
    try {
      if (!apiKey.startsWith('lahja_v1.')) return null;

      const parts = apiKey.split('.');
      if (parts.length !== 4) return null;

      const [_, ivHex, authTagHex, contentHex] = parts;

      const decipher = crypto.createDecipheriv(
        ALGORITHM, 
        KEY, 
        Buffer.from(ivHex, 'hex')
      );
      
      decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));

      let decrypted = decipher.update(contentHex, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return JSON.parse(decrypted) as TokenPayload;
    } catch (error) {
      // Decryption failed (tampered or invalid key)
      return null;
    }
  }
};

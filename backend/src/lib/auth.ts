import bcrypt from 'bcryptjs'
import jwt, { JwtPayload, Secret, SignOptions, VerifyOptions } from 'jsonwebtoken'

const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production'
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d'

export interface TokenPayload extends JwtPayload {
  userId: string
  email: string
  role: string
}

/** Hash a plaintext password with bcrypt (salt rounds = 12). */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12)
}

/** Compare a plaintext password against a bcrypt hash. */
export async function comparePassword(
  plain: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plain, hash)
}

/** Sign a JWT access token. */
export function signToken(payload: TokenPayload): string {
  const options: SignOptions = {
    expiresIn: JWT_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: 'hireflow',
    audience: 'hireflow',
  }
  return jwt.sign(payload, JWT_SECRET as Secret, options)
}

/** Verify a JWT access token and return its payload. */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const options: VerifyOptions = {
      issuer: 'hireflow',
      audience: 'hireflow',
    }
    const decoded = jwt.verify(token, JWT_SECRET as Secret, options)
    return decoded as TokenPayload
  } catch {
    return null
  }
}

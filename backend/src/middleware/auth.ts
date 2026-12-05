import { NextFunction, Request, Response } from 'express'
import { verifyToken, TokenPayload } from '../lib/auth'

export interface AuthRequest extends Request {
  user?: TokenPayload
}

/**
 * Authenticate middleware: reads the JWT from the httpOnly cookie and
 * attaches the decoded payload to req.user. Returns 401 if no valid token.
 */
export function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  const token = req.cookies?.token

  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
    })
    return
  }

  const payload = verifyToken(token)
  if (!payload) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token.' },
    })
    return
  }

  req.user = payload
  next()
}

/**
 * Optional auth: attaches req.user if a valid token exists, otherwise continues.
 */
export function optionalAuthenticate(req: AuthRequest, _res: Response, next: NextFunction): void {
  const token = req.cookies?.token
  if (token) {
    const payload = verifyToken(token)
    if (payload) req.user = payload
  }
  next()
}

/**
 * Role-based authorization middleware. Usage: requireRole('RECRUITER') or
 * requireRole('CANDIDATE', 'RECRUITER').
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
      })
      return
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Insufficient role for this resource.',
        },
      })
      return
    }

    next()
  }
}

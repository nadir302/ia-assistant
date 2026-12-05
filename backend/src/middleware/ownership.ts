import { Response } from 'express'

/**
 * Ownership helper. Returns a 403 if the authenticated user's id does not
 * match the resource owner id (or if the user is not authenticated).
 *
 * Usage in a route handler:
 *   if (!assertOwnership(req, resourceUserId, res)) return
 */
export function assertOwnership(
  userId: string | undefined,
  resourceUserId: string,
  res: Response
): boolean {
  if (!userId || userId !== resourceUserId) {
    res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: 'You do not own this resource.',
      },
    })
    return false
  }
  return true
}

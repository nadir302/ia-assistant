import { NextFunction, Request, Response } from 'express'

export interface AppError extends Error {
  statusCode?: number
  isOperational?: boolean
  code?: string
  fields?: Record<string, string>
}

export const errorHandler = (
  err: AppError & { type?: string; body?: unknown },
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Malformed JSON body
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && 'body' in err)) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON in request body.',
      },
    })
    return
  }

  const statusCode = err.statusCode || 500
  const isProduction = process.env.NODE_ENV === 'production'

  // eslint-disable-next-line no-console
  console.error(
    JSON.stringify({
      level: 'error',
      message: err.message,
      statusCode,
      stack: isProduction ? undefined : err.stack,
    })
  )

  const code = err.code || (err.isOperational ? err.message : 'INTERNAL_SERVER_ERROR')
  const message =
    isProduction && !err.isOperational && statusCode === 500
      ? 'Something went wrong'
      : err.message

  const payload: Record<string, unknown> = {
    code,
    message,
  }
  if (err.fields) payload.fields = err.fields

  // Never include stack in production
  if (!isProduction && err.stack) {
    payload.stack = err.stack
  }

  res.status(statusCode).json({ error: payload })
}

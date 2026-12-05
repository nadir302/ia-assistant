import { NextFunction, Request, Response } from 'express'

export interface AppError extends Error {
  statusCode?: number
  isOperational?: boolean
}

export const errorHandler = (
  err: AppError,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  const statusCode = err.statusCode || 500

  // Structured log (keep message safe — no stack leaks to client in prod)
  // eslint-disable-next-line no-console
  console.error(
    JSON.stringify({
      level: 'error',
      message: err.message,
      statusCode,
      stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
    })
  )

  const isProduction = process.env.NODE_ENV === 'production'

  res.status(statusCode).json({
    error: {
      code: err.isOperational ? err.message : 'INTERNAL_SERVER_ERROR',
      message: isProduction && !err.isOperational ? 'Something went wrong' : err.message,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    },
  })
}

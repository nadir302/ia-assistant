import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { prisma } from './prisma'

export interface FileStorage {
  save(buffer: Buffer, dir: string, ext: string): Promise<{ filePath: string; fileName: string }>
  read(filePath: string): Promise<Buffer>
  exists(filePath: string): Promise<boolean>
  remove(filePath: string): Promise<void>
}

/**
 * Legacy-compatibility shim (full-implementation pass): pre-existing files may
 * live in the *other* backend (absolute disk paths written under the disk
 * driver, DB keys written under the postgres driver). Reads/exists/remove
 * therefore try the primary backend first, then the other one, instead of
 * failing on a driver switch. Writes always use the configured driver.
 */
function isDiskPath(p: string): boolean {
  return p.startsWith('/') || /^[A-Za-z]:[\\/]/.test(p)
}

/**
 * Disk-backed storage (default for local development). Files live under
 * backend/uploads/<dir>. Not safe for ephemeral-disk platforms.
 */
class LocalFileStorage implements FileStorage {
  async save(buffer: Buffer, dir: string, ext: string) {
    fs.mkdirSync(dir, { recursive: true })
    const fileName = `${crypto.randomUUID()}${ext.startsWith('.') ? ext : '.' + ext}`
    const filePath = path.join(dir, fileName)
    fs.writeFileSync(filePath, buffer)
    return { filePath, fileName }
  }
  async read(filePath: string) {
    if (fs.existsSync(filePath)) return fs.readFileSync(filePath)
    const record = await prisma.fileStore.findUnique({ where: { key: filePath }, select: { bytes: true } })
    if (!record) throw new Error(`File not found in storage: ${filePath}`)
    return Buffer.from(record.bytes)
  }
  async exists(filePath: string) {
    if (fs.existsSync(filePath)) return true
    const record = await prisma.fileStore.findUnique({ where: { key: filePath }, select: { id: true } })
    return !!record
  }
  async remove(filePath: string) {
    try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath) } catch { /* ignore */ }
    try { await prisma.fileStore.deleteMany({ where: { key: filePath } }) } catch { /* ignore */ }
  }
}

/**
 * PostgreSQL-backed storage (for ephemeral-disk platforms such as Render).
 * Stores PDF bytes in the `FileStore` table (bytea) behind the same
 * FileStorage interface. Keys are scoped like "cvs/<uuid>.pdf" or
 * "snapshots/<uuid>.pdf". Snapshots remain immutable: once stored under a
 * key, they are never overwritten.
 */
class PostgresFileStorage implements FileStorage {
  async save(buffer: Buffer, dir: string, ext: string) {
    const key = `${dir.replace(/\\/g, '/').replace(/^\/+/, '')}/${crypto.randomUUID()}${ext.startsWith('.') ? ext : '.' + ext}`
    const fileName = `${crypto.randomUUID()}${ext.startsWith('.') ? ext : '.' + ext}`
    const sha = crypto.createHash('sha256').update(buffer).digest('hex')
    await prisma.fileStore.create({
      data: {
        key,
        fileName,
        contentType: 'application/pdf',
        size: buffer.length,
        sha256: sha,
        bytes: buffer,
      },
    })
    return { filePath: key, fileName }
  }
  async read(filePath: string) {
    const record = await prisma.fileStore.findUnique({ where: { key: filePath }, select: { bytes: true } })
    if (record) return Buffer.from(record.bytes)
    if (isDiskPath(filePath) && fs.existsSync(filePath)) return fs.readFileSync(filePath)
    throw new Error(`File not found in storage: ${filePath}`)
  }
  async exists(filePath: string) {
    const record = await prisma.fileStore.findUnique({ where: { key: filePath }, select: { id: true } })
    if (record) return true
    return isDiskPath(filePath) && fs.existsSync(filePath)
  }
  async remove(filePath: string) {
    await prisma.fileStore.deleteMany({ where: { key: filePath } })
    try { if (isDiskPath(filePath) && fs.existsSync(filePath)) fs.unlinkSync(filePath) } catch { /* ignore */ }
  }
}

function getStorageDriver(): 'postgres' | 'disk' {
  const raw = (process.env.STORAGE_DRIVER || 'disk').toLowerCase()
  return raw === 'postgres' ? 'postgres' : 'disk'
}

export const storage: FileStorage =
  getStorageDriver() === 'postgres' ? new PostgresFileStorage() : new LocalFileStorage()

export function sha256(buffer: Buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

export const uploadsRoot = path.join(process.cwd(), 'uploads')
export const cvUploadDir = path.join(uploadsRoot, 'cvs')
export const cvSnapshotDir = path.join(uploadsRoot, 'cv-snapshots')

export { LocalFileStorage, PostgresFileStorage }

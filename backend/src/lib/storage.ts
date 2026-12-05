import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

export interface FileStorage {
  save(buffer: Buffer, dir: string, ext: string): Promise<{ filePath: string; fileName: string }>
  read(filePath: string): Promise<Buffer>
  exists(filePath: string): Promise<boolean>
  remove(filePath: string): Promise<void>
}

class LocalFileStorage implements FileStorage {
  async save(buffer: Buffer, dir: string, ext: string) {
    fs.mkdirSync(dir, { recursive: true })
    const fileName = `${crypto.randomUUID()}${ext.startsWith('.') ? ext : '.' + ext}`
    const filePath = path.join(dir, fileName)
    fs.writeFileSync(filePath, buffer)
    return { filePath, fileName }
  }
  async read(filePath: string) {
    return fs.readFileSync(filePath)
  }
  async exists(filePath: string) {
    return fs.existsSync(filePath)
  }
  async remove(filePath: string) {
    try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath) } catch { /* ignore */ }
  }
}

export const storage: FileStorage = new LocalFileStorage()

export function sha256(buffer: Buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

export const uploadsRoot = path.join(process.cwd(), 'uploads')
export const cvUploadDir = path.join(uploadsRoot, 'cvs')
export const cvSnapshotDir = path.join(uploadsRoot, 'cv-snapshots')

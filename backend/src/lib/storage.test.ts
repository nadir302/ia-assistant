// Storage driver tests: LocalFileStorage (disk, default) and PostgresFileStorage.
// Instantiates both classes directly so STORAGE_DRIVER env doesn't need module reloading.
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.DATABASE_URL_TEST || 'postgresql://postgres:postgres@localhost:5432/hireflow_test?schema=public'

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import { LocalFileStorage, PostgresFileStorage, sha256 } from '../lib/storage'
import { cleanupDb, disconnectPrisma, ensureTestDb } from '../test/setup'
import { prisma } from '../lib/prisma'

const TEST_BUFFER = Buffer.from('fake-pdf-content-for-storage-tests')
const TEST_BUFFER2 = Buffer.from('second-fake-pdf-content')

function makeStorage(driver: 'disk' | 'postgres') {
  return driver === 'postgres' ? new PostgresFileStorage() : new LocalFileStorage()
}

describe('Storage drivers (disk + postgres)', () => {
  beforeAll(async () => { await ensureTestDb() })
  beforeEach(async () => { await cleanupDb() })
  afterAll(async () => { await disconnectPrisma() })

  for (const driver of ['disk', 'postgres'] as const) {
    describe(driver, () => {
      const dir = `storage-test-${driver}`

      it('save + read roundtrip', async () => {
        const storage = makeStorage(driver)
        const result = await storage.save(TEST_BUFFER, dir, '.pdf')
        expect(result.filePath).toBeDefined()
        expect(result.fileName).toMatch(/\.pdf$/)

        const readBack = await storage.read(result.filePath)
        expect(readBack).toEqual(TEST_BUFFER)
      })

      it('exists returns true after save and false for missing', async () => {
        const storage = makeStorage(driver)
        const result = await storage.save(TEST_BUFFER, dir, '.pdf')
        expect(await storage.exists(result.filePath)).toBe(true)
        expect(await storage.exists(`${dir}/nonexistent.pdf`)).toBe(false)
        await storage.remove(result.filePath)
      })

      it('sha256 + size stored correctly (postgres only)', async () => {
        if (driver === 'postgres') {
          const storage = makeStorage(driver)
          const result = await storage.save(TEST_BUFFER, dir, '.pdf')
          const record = await prisma.fileStore.findUnique({
            where: { key: result.filePath },
            select: { sha256: true, size: true },
          })
          expect(record?.sha256).toBe(sha256(TEST_BUFFER))
          expect(record?.size).toBe(TEST_BUFFER.length)
          await storage.remove(result.filePath)
        }
      })

      it('remove deletes the file; double-remove does not throw', async () => {
        const storage = makeStorage(driver)
        const result = await storage.save(TEST_BUFFER, dir, '.pdf')
        expect(await storage.exists(result.filePath)).toBe(true)
        await storage.remove(result.filePath)
        expect(await storage.exists(result.filePath)).toBe(false)
        await storage.remove(result.filePath) // should not throw
      })

      it('second distinct buffer under a new key', async () => {
        const storage = makeStorage(driver)
        const result2 = await storage.save(TEST_BUFFER2, dir, '.pdf')
        const readBack = await storage.read(result2.filePath)
        expect(readBack).toEqual(TEST_BUFFER2)
        await storage.remove(result2.filePath)
      })
    })
  }
})

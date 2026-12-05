import { PrismaClient, UserRole, JobStatus, ApplicationStatus } from '@prisma/client'

const prisma = new PrismaClient()

/**
 * Seed script skeleton — full demo data is implemented in P12.
 *
 * This file is a placeholder that establishes the seed entry point and
 * structure. Running it in its current state creates no demo records;
 * it only verifies the seed path is wired up correctly.
 *
 * To run:  npx prisma db seed
 */
async function main() {
  // eslint-disable-next-line no-console
  console.log('Seed skeleton: no demo data created yet (full demo data in P12).')

  // Example structure (commented out — do not uncomment until P12):
  //
  // const recruiter = await prisma.user.create({
  //   data: {
  //     email: 'recruiter@demo.test',
  //     password: '$2b$10$...', // hashed
  //     role: UserRole.RECRUITER,
  //   },
  // })
  //
  // await prisma.company.create({
  //   data: {
  //     name: 'Demo Company',
  //     slug: 'demo-company',
  //     ...
  //     recruiter: { create: { userId: recruiter.id, name: 'Demo Recruiter' } },
  //   },
  // })
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

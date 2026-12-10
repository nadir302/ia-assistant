/**
 * HireFlow demo data seed script.
 *
 * Idempotent: safe to re-run; it deletes existing demo data (by demo email
 * / slug) before recreating. Never writes demo data unless the explicit flag
 * is provided:  SEED_DEMO=1  or  --demo.
 *
 * Demo accounts are clearly labeled and passwords come from env/seed output.
 * Demo-only: never use these credentials in production.
 *
 * CVs are SYNTHETIC text PDFs generated programmatically (never based on real
 * people or on any private CV).
 *
 * AI analyses are NOT pre-generated: analysis is run live in the demo via the
 * /api/applications/:id/analyze endpoint.
 *
 * To run:
 *   SEED_DEMO=1 npx tsx prisma/seed.demo.ts
 *   # or
 *   npm run seed:demo
 *
 * To reset (delete all demo data):
 *   SEED_DEMO=1 npx tsx prisma/seed.demo.ts --reset
 */

import { PrismaClient, UserRole, JobStatus, ApplicationStatus } from '@prisma/client'
import bcrypt from 'bcryptjs'
import fs from 'fs'
import path from 'path'

const prisma = new PrismaClient()

const DEMO_RECRUITER_EMAIL = 'demo.recruiter@hireflow.demo'
const DEMO_COMPANY_SLUG = 'demo-labs-inc'

const RECRUITER_PASSWORD =
  process.env.DEMO_RECRUITER_PASSWORD || `DemoRecruiter!${Date.now().toString(36).slice(-6)}`

const CANDIDATE_PASSWORD =
  process.env.DEMO_CANDIDATE_PASSWORD || `DemoCandidate!${Date.now().toString(36).slice(-6)}`

function isDemoRequested(): boolean {
  return process.env.SEED_DEMO === '1' || process.argv.includes('--demo')
}

function isResetRequested(): boolean {
  return process.argv.includes('--reset')
}

// Minimal synthetic text PDF generator (same approach as tests).
function makeTextPdf(text: string): Buffer {
  const safe = text.replace(/[()\\]/g, ' ').slice(0, 600)
  const lines = safe.split(/\n/).filter(Boolean).slice(0, 25)
  let content = 'BT /F1 10 Tf 50 750 Td 14 TL '
  for (const line of lines) { content += '(' + line.slice(0, 90) + ') Tj T* ' }
  content += 'ET'
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${content.length} >> stream\n${content}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) { offsets.push(Buffer.byteLength(pdf, 'utf8')); pdf += obj + '\n' }
  const xrefPos = Buffer.byteLength(pdf, 'utf8')
  pdf += 'xref\n0 6\n0000000000 65535 f \n'
  for (let i = 1; i <= 5; i++) pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n'
  pdf += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`
  return Buffer.from(pdf, 'utf8')
}

async function hash(password: string): Promise<string> {
  return bcrypt.hash(password, 12)
}

async function deleteDemoData(): Promise<void> {
  const demoUsers = await prisma.user.findMany({
    where: { email: { contains: '@hireflow.demo' } },
  })
  const userIds = demoUsers.map((u) => u.id)
  if (userIds.length === 0) return

  const candidateProfiles = await prisma.candidateProfile.findMany({
    where: { userId: { in: userIds } },
  })
  const candidateProfileIds = candidateProfiles.map((p) => p.id)

  const recruiterProfiles = await prisma.recruiterProfile.findMany({
    where: { userId: { in: userIds } },
  })
  const recruiterProfileIds = recruiterProfiles.map((p) => p.id)

  const companies = await prisma.company.findMany({
    where: { recruiters: { some: { userId: { in: userIds } } } },
  })
  const companyIds = companies.map((c) => c.id)

  const jobs = await prisma.job.findMany({ where: { companyId: { in: companyIds } } })
  const jobIds = jobs.map((j) => j.id)

  const demoApplications = await prisma.application.findMany({
    where: {
      OR: [{ candidateId: { in: candidateProfileIds } }, { jobId: { in: jobIds } }],
    },
  })
  const applicationIds = demoApplications.map((a) => a.id)

  // Delete in dependency order
  await prisma.applicationStatusHistory.deleteMany({
    where: { applicationId: { in: applicationIds } },
  })
  await prisma.aIAnalysis.deleteMany({
    where: { applicationId: { in: applicationIds } },
  })
  await prisma.application.deleteMany({ where: { id: { in: applicationIds } } })
  await prisma.cV.deleteMany({ where: { candidateId: { in: candidateProfileIds } } })
  await prisma.experience.deleteMany({ where: { candidateId: { in: candidateProfileIds } } })
  await prisma.education.deleteMany({ where: { candidateId: { in: candidateProfileIds } } })
  await prisma.candidateSkill.deleteMany({ where: { candidateId: { in: candidateProfileIds } } })
  await prisma.candidateProfile.deleteMany({ where: { id: { in: candidateProfileIds } } })
  await prisma.recruiterProfile.deleteMany({ where: { id: { in: recruiterProfileIds } } })
  await prisma.job.deleteMany({ where: { id: { in: jobIds } } })
  await prisma.company.deleteMany({ where: { id: { in: companyIds } } })
  await prisma.user.deleteMany({ where: { id: { in: userIds } } })
}

async function main() {
  if (!isDemoRequested()) {
    // eslint-disable-next-line no-console
    console.error(
      'Refusing to write demo data without explicit flag. Run with SEED_DEMO=1 or --demo.'
    )
    process.exit(1)
  }

  const reset = isResetRequested()
  if (reset) {
    await deleteDemoData()
    // eslint-disable-next-line no-console
    console.log('Demo data reset complete.')
    return
  }

  // Idempotent: remove any existing demo data first, then create fresh.
  await deleteDemoData()

  // ---- Recruiter + company ----
  const recruiterUser = await prisma.user.create({
    data: {
      email: DEMO_RECRUITER_EMAIL,
      password: await hash(RECRUITER_PASSWORD),
      role: UserRole.RECRUITER,
    },
  })
  const company = await prisma.company.create({
    data: {
      name: 'Demo Labs Inc.',
      slug: DEMO_COMPANY_SLUG,
      ice: '123456789012345', // clearly fake demo ICE
      email: DEMO_RECRUITER_EMAIL,
      description: 'Demo company for HireFlow demonstrations.',
      location: 'Paris',
    },
  })
  const recruiterProfile = await prisma.recruiterProfile.create({
    data: {
      userId: recruiterUser.id,
      companyId: company.id,
      name: 'Demo Recruiter',
      title: 'Hiring Manager',
    },
  })

  // ---- Jobs ----
  const backendJob = await prisma.job.create({
    data: {
      companyId: company.id,
      recruiterId: recruiterProfile.id,
      title: 'Backend Developer - Python / Flask / PostgreSQL',
      description:
        'Design and maintain REST APIs with Python and Flask. Work with PostgreSQL, Docker and Git.',
      responsibilities: ['Build REST APIs', 'Design database schemas', 'Deploy with Docker'],
      requirements: ['Python experience', 'PostgreSQL knowledge'],
      requiredSkills: ['Python', 'Flask', 'PostgreSQL', 'Docker'],
      preferredSkills: ['Git', 'CI/CD'],
      location: 'Paris',
      employmentType: 'Full-time',
      experienceLevel: 'Mid',
      educationRequirement: "Bachelor's degree in Computer Science",
      status: JobStatus.PUBLISHED,
    },
  })
  const frontendJob = await prisma.job.create({
    data: {
      companyId: company.id,
      recruiterId: recruiterProfile.id,
      title: 'Frontend Developer - React / TypeScript / Next.js',
      description:
        'Build responsive user interfaces with React, TypeScript and Next.js.',
      responsibilities: ['Develop UI components', 'Optimize web performance'],
      requirements: ['React experience', 'TypeScript knowledge'],
      requiredSkills: ['React', 'TypeScript', 'Next.js', 'CSS'],
      preferredSkills: ['Tailwind', 'Node.js'],
      location: 'Paris',
      employmentType: 'Full-time',
      experienceLevel: 'Mid',
      educationRequirement: "Bachelor's degree",
      status: JobStatus.PUBLISHED,
    },
  })
  const draftJob = await prisma.job.create({
    data: {
      companyId: company.id,
      recruiterId: recruiterProfile.id,
      title: 'DevOps Engineer (Draft)',
      description: 'Manage CI/CD pipelines and cloud infrastructure.',
      responsibilities: ['Maintain pipelines'],
      requirements: [],
      requiredSkills: ['Docker', 'AWS', 'Terraform'],
      preferredSkills: ['Kubernetes'],
      location: 'Remote',
      employmentType: 'Full-time',
      experienceLevel: 'Mid',
      status: JobStatus.DRAFT,
    },
  })

  // ---- Candidates + synthetic CVs ----
  const strongBackendCvText = [
    'Alice Backend',
    'Backend Developer',
    'Skills',
    'Python, Flask, PostgreSQL, Docker, Git, REST API',
    'Experience',
    'Senior Backend Developer - TechCorp (2020 - 2024)',
    '- Built REST APIs with Python and Flask',
    '- Designed PostgreSQL schemas and optimized SQL queries',
    '- Deployed containerized services with Docker and Git',
    'Education',
    "Bachelor of Science in Computer Science - State University (2016 - 2020)",
  ].join('\n')

  const partialMatchCvText = [
    'Bob Frontend Related',
    'Frontend Developer',
    'Skills',
    'Vue, TypeScript, CSS, MySQL, Node.js, Git',
    'Experience',
    'Frontend Developer - WebStudio (2021 - 2024)',
    '- Built UIs with Vue and TypeScript',
    '- Wrote SQL queries against MySQL databases',
  ].join('\n')

  const careerChangerCvText = [
    'Charlie Career Changer',
    'Aspiring Developer',
    'Skills',
    'Python, SQL, HTML, CSS',
    'Experience',
    'Maintenance Technician - FactoryCo (2019 - 2021)',
    '- Performed mechanical maintenance on production equipment',
    'Operator - PlantCo (2022 - 2023)',
    '- Operated assembly line machinery',
    'Education',
    'Web Development Bootcamp (in progress) - CodeAcademy (2025 - present)',
    'Bachelor of Mechanical Engineering - Tech Institute (2015 - 2019)',
  ].join('\n')

  async function createCandidate(name: string, email: string, cvText: string) {
    const user = await prisma.user.create({
      data: {
        email,
        password: await hash(CANDIDATE_PASSWORD),
        role: UserRole.CANDIDATE,
      },
    })
    const profile = await prisma.candidateProfile.create({
      data: {
        userId: user.id,
        name,
        headline: 'Demo candidate',
        location: 'Paris',
      },
    })
    const cvBuffer = makeTextPdf(cvText)
    const cv = await prisma.cV.create({
      data: {
        candidateId: profile.id,
        fileName: `${name.toLowerCase().replace(/\s+/g, '-')}-cv.pdf`,
        originalName: `${name} CV.pdf`,
        filePath: `cvs/${name.toLowerCase().replace(/\s+/g, '-')}-cv.pdf`,
        mimeType: 'application/pdf',
        size: cvBuffer.length,
        isDefault: true,
      },
    })
    return { user, profile, cv }
  }

  const alice = await createCandidate(
    'Alice Backend',
    'demo.candidate.alice@hireflow.demo',
    strongBackendCvText
  )
  const bob = await createCandidate(
    'Bob Frontend Related',
    'demo.candidate.bob@hireflow.demo',
    partialMatchCvText
  )
  const charlie = await createCandidate(
    'Charlie Career Changer',
    'demo.candidate.charlie@hireflow.demo',
    careerChangerCvText
  )

  // ---- Applications with statuses and history ----
  async function applyWithHistory(
    candidateId: string,
    jobId: string,
    cvId: string,
    status: ApplicationStatus,
    message: string,
    note?: string
  ) {
    const cvRecord = await prisma.cV.findUnique({ where: { id: cvId } })
    const app = await prisma.application.create({
      data: {
        candidateId,
        jobId,
        cvId,
        cvSnapshot: cvRecord ? `snapshots/${path.basename(cvRecord.filePath)}` : 'snapshots/unknown.pdf',
        cvSnapshotName: cvRecord?.originalName ?? 'CV.pdf',
        message,
        reference: `HF-DEMO-${Date.now().toString(36).slice(-6)}`,
        status,
      },
    })
    await prisma.applicationStatusHistory.create({
      data: {
        applicationId: app.id,
        previous: null,
        new: status,
        changedBy: recruiterUser.id,
        note: note || 'Application submitted.',
      },
    })
    return app
  }

  await applyWithHistory(alice.profile.id, backendJob.id, alice.cv.id, ApplicationStatus.UNDER_REVIEW, 'Strong backend profile.', 'Reviewed: strong Python/Flask match.')
  await applyWithHistory(bob.profile.id, backendJob.id, bob.cv.id, ApplicationStatus.REJECTED, 'Related tech but not a direct match.', 'Partial match: Vue/MySQL not equivalent to React/PostgreSQL.')
  await applyWithHistory(charlie.profile.id, backendJob.id, charlie.cv.id, ApplicationStatus.APPLIED, 'Career changer with bootcamp in progress.', 'Unrelated experience; bootcamp in progress.')
  await applyWithHistory(alice.profile.id, frontendJob.id, alice.cv.id, ApplicationStatus.SHORTLISTED, 'Python experience transfers well.', 'Shortlisted for frontend round.')
  await applyWithHistory(bob.profile.id, frontendJob.id, bob.cv.id, ApplicationStatus.UNDER_REVIEW, 'Solid frontend fundamentals.', 'Under review.')

  // eslint-disable-next-line no-console
  console.log('Demo data created successfully.')
  console.log(`Recruiter: ${DEMO_RECRUITER_EMAIL} / password: ${RECRUITER_PASSWORD}`)
  console.log(`Candidates (all): password: ${CANDIDATE_PASSWORD}`)
  console.log(`  - Alice Backend: demo.candidate.alice@hireflow.demo`)
  console.log(`  - Bob Frontend Related: demo.candidate.bob@hireflow.demo`)
  console.log(`  - Charlie Career Changer: demo.candidate.charlie@hireflow.demo`)
  console.log(`Jobs: Backend (published), Frontend (published), DevOps (draft)`)
  console.log('AI analyses are NOT pre-generated; run live via /api/applications/:id/analyze.')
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

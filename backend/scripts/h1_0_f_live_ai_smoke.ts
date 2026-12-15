/**
 * H1.0-F — Controlled Backend -> AI smoke test (synthetic data only).
 *
 * Scope:
 *  - local backend process (real src/index.ts) against DATABASE_URL_TEST
 *  - one POST /api/applications/:id/analyze towards the live AI service
 *  - synthetic candidate/recruiter/job/CV, cleaned up afterwards
 *
 * Safety guards (fatal before any write):
 *  - DATABASE_URL_TEST must be a local host
 *  - AI_SERVICE_URL must be exactly https://ia-assistant-2.onrender.com
 *  - INTERNAL_API_KEY must be present and >= 16 chars (value never printed)
 *
 * Output: JSON summary in %TEMP%/opencode/h1_0_f/result.json (no secrets).
 */
import { spawn, execSync, ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { URL } from 'node:url'
import { PrismaClient, UserRole } from '@prisma/client'
import { hashPassword } from '../src/lib/auth'

const AI_URL = 'https://ia-assistant-2.onrender.com'
const LOCAL_PORT = 4010
const LOCAL_BASE = `http://127.0.0.1:${LOCAL_PORT}`
const AI_WARMUP_BUDGET_MS = 90_000
const AI_WARMUP_TARGET_MS = 3_000
const BACKEND_WARMUP_BUDGET_MS = 60_000
const BACKEND_WARMUP_TARGET_MS = 1_000
const ANALYZE_CLIENT_TIMEOUT_MS = 120_000
const RUN_ID = `h1f_${Date.now()}`
const OUT_DIR = path.join(process.env.TEMP || '.', 'opencode', 'h1_0_f')

type Step = { step: string; status: string; ms?: number; detail?: string }
const steps: Step[] = []
const result: Record<string, any> = {
  runId: RUN_ID,
  startedAt: new Date().toISOString(),
  steps,
  warnings: [] as string[],
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function record(step: string, status: string, ms?: number, detail?: string) {
  steps.push({ step, status, ms, detail })
  console.log(`[${status}] ${step}${ms !== undefined ? ` (${ms} ms)` : ''}${detail ? ` — ${detail}` : ''}`)
}

function classifyHost(hostname: string) {
  const h = hostname.toLowerCase()
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return 'local'
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return 'private'
  return 'remote'
}

async function health(url: string, timeoutMs: number) {
  const started = Date.now()
  const controller = new AbortController()
  const t = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${url}/health`, { signal: controller.signal })
    await res.text()
    return { ok: res.ok, status: res.status, ms: Date.now() - started }
  } catch (e: any) {
    return { ok: false, status: 0, ms: Date.now() - started, reason: String(e?.name || 'error') }
  } finally {
    clearTimeout(t)
  }
}

async function warmUp(label: string, url: string, budgetMs: number, targetMs: number) {
  const started = Date.now()
  const attempts: Array<{ ms: number; status: number }> = []
  while (Date.now() - started < budgetMs) {
    const r = await health(url, Math.min(20_000, budgetMs))
    attempts.push({ ms: r.ms, status: r.status })
    record(`warmup:${label}`, r.ok ? 'HTTP_OK' : 'HTTP_FAIL', r.ms, `status=${r.status}`)
    if (r.ok && r.ms <= targetMs) {
      return { ready: true, attempts, totalMs: Date.now() - started }
    }
    await sleep(3_000)
  }
  return { ready: false, attempts, totalMs: Date.now() - started }
}

function cookieFrom(res: Response): string {
  const raw = res.headers.getSetCookie?.() ?? []
  const token = raw.find((c) => c.startsWith('token='))
  if (!token) throw new Error('No session cookie returned')
  return token.split(';')[0]
}

async function api(
  method: string,
  url: string,
  opts: { cookie?: string; json?: any; form?: FormData; timeoutMs?: number } = {}
) {
  const controller = new AbortController()
  const t = setTimeout(() => controller.abort(), opts.timeoutMs ?? 30_000)
  const headers: Record<string, string> = {}
  if (opts.cookie) headers['cookie'] = opts.cookie
  let body: any
  if (opts.form) body = opts.form
  else if (opts.json !== undefined) {
    headers['content-type'] = 'application/json'
    body = JSON.stringify(opts.json)
  }
  try {
    const res = await fetch(`${LOCAL_BASE}${url}`, { method, headers, body, signal: controller.signal })
    const text = await res.text()
    let json: any = null
    try { json = text ? JSON.parse(text) : null } catch { json = null }
    return { status: res.status, json, text, cookie: res.status < 400 ? safeCookie(res) : undefined }
  } finally {
    clearTimeout(t)
  }
}

function safeCookie(res: Response): string | undefined {
  try { return cookieFrom(res) } catch { return undefined }
}

function buildPdf(lines: string[]): Buffer {
  const safeLines = lines.map((l) => l.replace(/[()\\]/g, ' ').slice(0, 90)).slice(0, 25)
  let content = 'BT /F1 10 Tf 50 750 Td 14 TL '
  for (const line of safeLines) content += `(${line}) Tj T* `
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
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'))
    pdf += obj + '\n'
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8')
  pdf += 'xref\n0 6\n0000000000 65535 f \n'
  for (let i = 1; i <= 5; i++) pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n'
  pdf += `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`
  return Buffer.from(pdf, 'utf8')
}

async function main() {
  // ---------- Preconditions ----------
  const testUrl = process.env.DATABASE_URL_TEST || ''
  if (!testUrl) throw new Error('DATABASE_URL_TEST is missing')
  const parsed = new URL(testUrl)
  if (classifyHost(parsed.hostname) !== 'local') {
    throw new Error('DATABASE_URL_TEST is not a local host; refusing to run')
  }
  record('guard:database_url_test_local', 'PASS')

  if ((process.env.AI_SERVICE_URL || '').replace(/\/$/, '') !== AI_URL) {
    throw new Error('AI_SERVICE_URL does not match the expected live AI host; refusing to run')
  }
  record('guard:ai_service_url', 'PASS', undefined, AI_URL)

  const key = process.env.INTERNAL_API_KEY || ''
  if (!key || key.length < 16) throw new Error('INTERNAL_API_KEY missing or too short')
  record('guard:internal_api_key_present', 'PASS', undefined, `length>=16=${key.length >= 16}`)

  const prisma = new PrismaClient({ datasources: { db: { url: testUrl } } })
  let child: ChildProcess | null = null
  const created: any = {}
  const filesToDelete: string[] = []

  try {
    // ---------- Warm up live AI ----------
    const aiWarm = await warmUp('ai_live', AI_URL, AI_WARMUP_BUDGET_MS, AI_WARMUP_TARGET_MS)
    result.aiWarmup = aiWarm
    if (!aiWarm.ready) {
      record('ai_warmup', 'FAIL', aiWarm.totalMs, 'no fast healthy response within budget')
      return
    }
    record('ai_warmup', 'READY', aiWarm.totalMs)

    // ---------- Start local backend ----------
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(LOCAL_PORT),
      DATABASE_URL: testUrl,
      DIRECT_URL: testUrl,
      AI_SERVICE_URL: AI_URL,
      AI_SERVICE_TIMEOUT_MS: '90000',
      EMAIL_DRIVER: 'test',
      COOKIE_SECURE: 'false',
      CORS_ORIGIN: 'http://localhost:3000',
    }
    const startedAt = Date.now()
    child = spawn('npx.cmd tsx src/index.ts', {
      cwd: path.resolve(process.cwd()),
      env: childEnv,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const logLines: string[] = []
    child.stdout?.on('data', (d) => logLines.push(String(d)))
    child.stderr?.on('data', (d) => logLines.push(String(d)))
    result.backendLogLines = logLines

    const beWarm = await warmUp('backend_local', LOCAL_BASE, BACKEND_WARMUP_BUDGET_MS, BACKEND_WARMUP_TARGET_MS)
    result.backendWarmup = beWarm
    if (!beWarm.ready) {
      record('backend_warmup', 'FAIL', beWarm.totalMs, 'local backend did not become fast/healthy')
      return
    }
    record('backend_warmup', 'READY', Date.now() - startedAt)

    // ---------- Seed synthetic identities ----------
    const password = 'H1f-Synthetic-Passw0rd!'
    const passwordHash = await hashPassword(password)
    const recruiterEmail = `${RUN_ID}_recruiter@example.invalid`
    const candidateEmail = `${RUN_ID}_candidate@example.invalid`

    const recruiterUser = await prisma.user.create({
      data: { email: recruiterEmail, password: passwordHash, role: UserRole.RECRUITER },
    })
    const candidateUser = await prisma.user.create({
      data: { email: candidateEmail, password: passwordHash, role: UserRole.CANDIDATE },
    })
    const company = await prisma.company.create({
      data: {
        name: `${RUN_ID} Synthetic Co`,
        slug: `${RUN_ID}-co`,
        ice: `H1F${Date.now()}`,
        email: recruiterEmail,
      },
    })
    await prisma.recruiterProfile.create({
      data: { userId: recruiterUser.id, companyId: company.id, name: 'Synthetic Recruiter' },
    })
    await prisma.candidateProfile.create({
      data: { userId: candidateUser.id, name: 'Synthetic Candidate' },
    })
    created.userIds = [recruiterUser.id, candidateUser.id]
    created.companyId = company.id
    record('seed:synthetic_identities', 'CREATED')

    // ---------- Logins ----------
    const loginRec = await api('POST', '/api/auth/login', {
      json: { email: recruiterEmail, password },
    })
    if (loginRec.status !== 200 || !loginRec.cookie) throw new Error(`Recruiter login failed: ${loginRec.status}`)
    const loginCand = await api('POST', '/api/auth/login', {
      json: { email: candidateEmail, password },
    })
    if (loginCand.status !== 200 || !loginCand.cookie) throw new Error(`Candidate login failed: ${loginCand.status}`)
    record('login:both_roles', 'OK')

    // ---------- Job ----------
    const jobRes = await api('POST', '/api/jobs', {
      cookie: loginRec.cookie,
      json: {
        title: 'Backend Developer',
        description: 'Build backend APIs with Python and Flask. Synthetic H1.0-F job.',
        responsibilities: [],
        requirements: [],
        requiredSkills: ['Python', 'Flask', 'PostgreSQL'],
        preferredSkills: ['Docker'],
        location: 'Paris',
        employmentType: 'Full-time',
        experienceLevel: 'Mid',
        educationRequirement: 'Bachelor degree',
        salaryMin: null,
        salaryMax: null,
        salaryCurrency: 'EUR',
        applicationDeadline: null,
      },
    })
    if (jobRes.status !== 201) throw new Error(`Job creation failed: ${jobRes.status} ${jobRes.text.slice(0, 200)}`)
    const jobId = jobRes.json?.job?.id
    if (!jobId) throw new Error('Job id missing')
    created.jobId = jobId
    const pub = await api('POST', `/api/jobs/${jobId}/publish`, { cookie: loginRec.cookie })
    if (pub.status !== 200 && pub.status !== 201) throw new Error(`Publish failed: ${pub.status}`)
    record('job:create_publish', 'OK')

    // ---------- CV upload ----------
    const pdf = buildPdf([
      'Synthetic Candidate',
      'Backend Developer',
      'Summary',
      'Backend developer with 4 years of experience building APIs.',
      'Skills',
      'Python, Flask, PostgreSQL, Docker, REST API, Git',
      'Experience',
      'Backend Developer - Synthetic Corp (2020 - 2024)',
      '- Built REST APIs with Python and Flask',
      'Education',
      'Bachelor of Science in Computer Science',
    ])
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 'synthetic-cv.pdf')
    const up = await api('POST', '/api/candidates/me/cvs', { cookie: loginCand.cookie, form })
    if (up.status !== 201) throw new Error(`CV upload failed: ${up.status} ${up.text.slice(0, 200)}`)
    const cvId = up.json?.cv?.id
    if (!cvId) throw new Error('CV id missing')
    created.cvId = cvId
    record('cv:upload', 'OK')

    // ---------- Application ----------
    const appRes = await api('POST', '/api/applications', {
      cookie: loginCand.cookie,
      json: { jobId, cvId, motivationMessage: 'Synthetic H1.0-F application.' },
    })
    if (appRes.status !== 201) throw new Error(`Application failed: ${appRes.status} ${appRes.text.slice(0, 200)}`)
    const applicationId = appRes.json?.application?.id
    if (!applicationId) throw new Error('Application id missing')
    created.applicationId = applicationId
    record('application:create', 'OK')

    // ---------- Single analyze call ----------
    const analyzeStarted = Date.now()
    const analyze = await api('POST', `/api/applications/${applicationId}/analyze`, {
      cookie: loginRec.cookie,
      timeoutMs: ANALYZE_CLIENT_TIMEOUT_MS,
    })
    const analyzeMs = Date.now() - analyzeStarted
    result.analyze = {
      status: analyze.status,
      ms: analyzeMs,
      errorCode: analyze.json?.error?.code ?? null,
      errorMessage: analyze.json?.error?.message ?? null,
      matchScore: analyze.json?.analysis?.matchScore ?? null,
      analysisVersion: analyze.json?.analysis?.analysisVersion ?? null,
      scoreBreakdown: analyze.json?.analysis?.score_breakdown ?? null,
    }
    record('analyze:call', analyze.status === 200 ? 'HTTP_200' : 'HTTP_ERROR', analyzeMs, `status=${analyze.status}`)

    // ---------- Persistence check ----------
    const row = await prisma.aIAnalysis.findFirst({ where: { applicationId }, orderBy: { createdAt: 'desc' } })
    result.persistence = { rowExists: Boolean(row), matchScore: row?.matchScore ?? null }
    if (row) {
      const read = await api('GET', `/api/applications/${applicationId}/analysis`, { cookie: loginRec.cookie })
      result.readback = { status: read.status, matchScore: read.json?.analysis?.matchScore ?? null }
      record('persistence:readback', read.status === 200 ? 'HTTP_200' : 'HTTP_ERROR', undefined, `status=${read.status}`)
    } else {
      record('persistence:row', 'ABSENT')
    }

    // Collect file paths before cleanup
    const cvRow = await prisma.cV.findUnique({ where: { id: cvId } })
    if (cvRow?.filePath) filesToDelete.push(cvRow.filePath)
    const appRow = await prisma.application.findUnique({ where: { id: applicationId } })
    const snapshot = (appRow as any)?.cvSnapshot
    if (snapshot) filesToDelete.push(snapshot)
  } finally {
    // ---------- Cleanup ----------
    try {
      if (created.applicationId) {
        await prisma.applicationStatusHistory.deleteMany({ where: { applicationId: created.applicationId } })
        await prisma.aIAnalysis.deleteMany({ where: { applicationId: created.applicationId } })
        await prisma.application.deleteMany({ where: { id: created.applicationId } })
      }
      if (created.cvId) await prisma.cV.deleteMany({ where: { id: created.cvId } })
      if (created.jobId) {
        await prisma.jobSkill.deleteMany({ where: { jobId: created.jobId } })
        await prisma.job.deleteMany({ where: { id: created.jobId } })
      }
      if (created.userIds) {
        await prisma.recruiterProfile.deleteMany({ where: { userId: { in: created.userIds } } })
        await prisma.candidateProfile.deleteMany({ where: { userId: { in: created.userIds } } })
        await prisma.user.deleteMany({ where: { id: { in: created.userIds } } })
      }
      if (created.companyId) await prisma.company.deleteMany({ where: { id: created.companyId } })

      for (const f of filesToDelete) {
        try { if (fs.existsSync(f)) fs.unlinkSync(f) } catch { /* ignore */ }
      }

      const leftoverUsers = await prisma.user.count({ where: { email: { contains: RUN_ID } } })
      const leftoverApps = created.applicationId
        ? await prisma.application.count({ where: { id: created.applicationId } })
        : 0
      result.cleanup = { leftoverUsers, leftoverApplications: leftoverApps, filesRemoved: filesToDelete.length }
      record('cleanup', leftoverUsers === 0 && leftoverApps === 0 ? 'CLEAN' : 'LEFTOVER')

      await prisma.$disconnect()
    } catch (e: any) {
      result.cleanup = { error: String(e?.message || e) }
      record('cleanup', 'ERROR')
    }

    if (child?.pid) {
      try { execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' }) } catch { /* ignore */ }
      record('backend:stop', 'OK')
    }
  }
}

main()
  .catch((e) => {
    result.fatal = String(e?.message || e)
    console.error(`[FATAL] ${result.fatal}`)
  })
  .finally(() => {
    result.finishedAt = new Date().toISOString()
    fs.mkdirSync(OUT_DIR, { recursive: true })
    const outFile = path.join(OUT_DIR, 'result.json')
    fs.writeFileSync(outFile, JSON.stringify(result, null, 2), 'utf8')
    console.log(`result.json -> ${outFile}`)
    process.exit(0)
  })

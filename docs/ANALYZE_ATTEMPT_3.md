# Controlled `/analyze` attempt #3 — 2026-12-14 (local backend → live AI)

Executed under the continuation authorization ("continue with the remaining
phases"), following `docs/ANALYZE_TEST_PLAN.md` exactly once. No retry was
made after the result below (plan §4 stop criterion).

## Protocol followed

- Guards passed: `DATABASE_URL_TEST` local host only; `AI_SERVICE_URL`
  exactly the live host; internal key present (value never printed).
- Live AI warmup: first probe 18,754 ms (cold), ready in 22,020 ms total.
- Local backend (current branch code) on the **test** database only,
  `AI_SERVICE_TIMEOUT_MS=90000` for the test process.
- Synthetic identities/job/CV/application created, **one** nominal
  `POST /api/applications/:id/analyze` call, then full cleanup.

## Result (HTTP-verified)

| Observation | Value |
|---|---|
| Analyze response | **HTTP 500**, code `AI_SERVICE_ERROR`, **567 ms** |
| Persistence | No `AIAnalysis` row created |
| Cleanup | CLEAN — 0 leftover users/applications, 2 test files removed, local backend stopped |

## Conclusion

Identical signature to attempts H1.0-F (480 ms) and #2 (398 ms): the
**local backend's internal key is still not aligned with the live AI
service** (upstream 401 mapped to 500). The deployed pair was previously
reported `MATCH` by the operator; the local pair measures `MISMATCH`
(boolean only) and was unchanged since the last attempt.

Nothing in the application code is implicated: the same code path passes
end-to-end in `ai.integration.test.ts` against a real local Flask service
with an aligned test key pair.

## Required operator action before any further attempt

1. In the operator's private environment only (never transmit the value):
   set the local backend `INTERNAL_API_KEY` (in `backend/.env`, and the
   matching local AI service if used) to the same value configured on the
   live AI service.
2. Verify locally that the comparison returns `MATCH` (boolean only).
3. Give a **new distinct authorization** for attempt #4 — per plan §4,
   repeated attempts without the alignment are not useful.

Degraded-document (422) branch remains untested in runtime against the live
service; it activates only after a 200 (plan §3 step 5).

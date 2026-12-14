"""Configuration for HireFlow AI engine (Phase 8)."""

import os

ANALYSIS_VERSION = "1.0"
# Scoring semantics version (H2.1b 0/0-null + H2.2 bonus-visible + calibration
# support). Recorded per analysis; analysis_version stays "1.0" for compat.
SCORING_VERSION = "2.0"

# Scoring weights (must sum to 1.0). Documented in docs/AI_SCORING.md.
WEIGHTS = {
    "required_skills": 0.60,
    "experience": 0.25,
    "education": 0.15,
}

# Preferred skills bonus: small additive bonus on top of the weighted score.
# Capped so the final score never exceeds 100.
PREFERRED_BONUS_MAX = 5  # points
PREFERRED_BONUS_PER_MATCH = 1  # point per matched preferred skill (up to max)

# Limits / safety
MAX_PDF_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_TEXT_CHARS = 200_000  # guard against absurd extraction
MIN_TEXT_CHARS = 80  # below this we treat as unreadable/scanned/empty

# Internal API key (required on all endpoints except /health)
INTERNAL_API_KEY = os.getenv("INTERNAL_API_KEY", "")

# Flask
PORT = int(os.getenv("PORT", "5000"))

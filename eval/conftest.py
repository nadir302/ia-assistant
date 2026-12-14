import os
import sys

EVAL_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(EVAL_DIR)
AI_DIR = os.path.join(REPO_ROOT, "ai-service")

for path in (EVAL_DIR, AI_DIR, os.path.join(EVAL_DIR, "corpus")):
    if path not in sys.path:
        sys.path.insert(0, path)

# The AI service reads INTERNAL_API_KEY at import time; tests never call HTTP.
os.environ.setdefault("INTERNAL_API_KEY", "eval-harness-key-not-used")

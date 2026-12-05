import os
import sys

# Ensure ai-service root is on sys.path
ROOT = os.path.dirname(os.path.dirname(__file__))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

os.environ.setdefault("INTERNAL_API_KEY", "test-internal-key")

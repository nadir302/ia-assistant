#!/usr/bin/env python
"""Thin CLI entry point for the evaluation harness.

    python eval/run_eval.py [flags]

See ``eval/harness.py`` for the implementation and ``eval/README.md`` for the
metric definitions.
"""

from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

from harness import main  # noqa: E402

if __name__ == "__main__":
    raise SystemExit(main())

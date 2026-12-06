"""Gunicorn config for the HireFlow AI service."""

import os
import spacy

bind = f"0.0.0.0:{os.getenv('PORT', '5000')}"
workers = int(os.getenv('WEB_CONCURRENCY', '2'))
timeout = int(os.getenv('WEB_TIMEOUT', '120'))
worker_class = 'sync'

# Pre-load the spaCy model in each worker after fork to reduce first-request
# cold start (especially on free-tier platforms that spin down after idle).
def post_worker_init(worker):
    try:
        spacy.load('en_core_web_sm')
        worker.log.info('spaCy en_core_web_sm model warmed up in worker')
    except Exception as exc:  # pragma: no cover - best-effort warm-up
        worker.log.warning(f'spaCy warm-up skipped: {exc}')

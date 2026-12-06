# HireFlow AI service - Flask (private, called only by Express).
# Build: docker build -t hireflow-ai ./ai-service
# Run:   docker run -p 5000:5000 -e PORT=5000 -e INTERNAL_API_KEY=... hireflow-ai
FROM python:3.12-slim

WORKDIR /app

# System deps (minimal)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -r requirements.txt

# spaCy small English model (Python 3.12 compatible wheel)
RUN pip install --no-cache-dir \
    https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.7.1/en_core_web_sm-3.7.1-py3-none-any.whl

# Application code
COPY app.py config.py scorer.py ./
COPY analyzer ./analyzer
COPY data ./data
COPY gunicorn.conf.py ./

# Runtime config
ENV PORT=5000
ENV FLASK_ENV=production
ENV PYTHONUNBUFFERED=1

EXPOSE 5000

# gunicorn with 2 workers; post_worker_init pre-loads the spaCy model in each
# worker to reduce first-request cold start on free-tier platforms.
CMD exec gunicorn -c gunicorn.conf.py -b 0.0.0.0:${PORT} app:app

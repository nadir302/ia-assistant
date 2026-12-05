"""HireFlow AI service — Flask (private, called only by Express)."""

import os
from flask import Flask, jsonify, request

app = Flask(__name__)

INTERNAL_API_KEY = os.getenv('INTERNAL_API_KEY', '')

def require_internal_key():
    """Reject any request without the shared INTERNAL_API_KEY header."""
    key = request.headers.get('X-Internal-Api-Key', '')
    if not INTERNAL_API_KEY or key != INTERNAL_API_KEY:
        return jsonify({'error': {'code': 'UNAUTHORIZED', 'message': 'Internal API key required.'}}), 401
    return None


@app.get('/health')
def health():
    return jsonify({'service': 'hireflow-ai', 'status': 'ok'})


@app.post('/analyze')
def analyze():
    # Placeholder — real AI engine implemented in Phase 8.
    auth_err = require_internal_key()
    if auth_err:
        return auth_err
    return jsonify({'error': {'code': 'NOT_IMPLEMENTED', 'message': 'AI engine not yet implemented.'}}), 501


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=int(os.getenv('PORT', '5000')))

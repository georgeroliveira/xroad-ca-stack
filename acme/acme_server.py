#!/usr/bin/env python3
"""
Simplified ACME Server for X-Road CA
Provides ACME protocol support for automated certificate issuance
"""
from flask import Flask, request, jsonify, Response
import json
import os
from datetime import datetime
import subprocess
import tempfile

app = Flask(__name__)

# Configuration
ACME_CONFIG_FILE = '/app/acme_config.json'

def load_config():
    """Load ACME configuration"""
    with open(ACME_CONFIG_FILE, 'r') as f:
        return json.load(f)

def log_request(endpoint, client_ip, status):
    """Log ACME request"""
    log_msg = f"[{datetime.utcnow().isoformat()}] ACME {endpoint} from {client_ip} - {status}\n"
    with open('/var/log/ca/acme.log', 'a') as f:
        f.write(log_msg)

@app.route('/directory', methods=['GET'])
def directory():
    """ACME directory endpoint"""
    base_url = request.host_url.rstrip('/')
    
    directory_data = {
        "newNonce": f"{base_url}/acme/new-nonce",
        "newAccount": f"{base_url}/acme/new-account",
        "newOrder": f"{base_url}/acme/new-order",
        "revokeCert": f"{base_url}/acme/revoke-cert",
        "keyChange": f"{base_url}/acme/key-change",
        "meta": {
            "termsOfService": f"{base_url}/tos",
            "website": "https://github.com/nordic-institute/X-Road",
            "caaIdentities": ["ca.example.com"]
        }
    }
    
    log_request('/directory', request.remote_addr, 'OK')
    return jsonify(directory_data)

@app.route('/acme/new-nonce', methods=['HEAD', 'GET'])
def new_nonce():
    """Generate a new nonce"""
    import secrets
    nonce = secrets.token_urlsafe(32)
    
    response = Response('')
    response.headers['Replay-Nonce'] = nonce
    response.headers['Cache-Control'] = 'no-store'
    
    log_request('/acme/new-nonce', request.remote_addr, 'OK')
    return response

@app.route('/acme/new-account', methods=['POST'])
def new_account():
    """Create new ACME account"""
    # Simplified implementation - in production, implement full ACME account management
    account_id = f"acct_{datetime.utcnow().timestamp()}"
    
    account_url = f"{request.host_url}acme/account/{account_id}"
    
    response = jsonify({
        "status": "valid",
        "contact": request.json.get('contact', []),
        "orders": f"{account_url}/orders"
    })
    response.headers['Location'] = account_url
    response.status_code = 201
    
    log_request('/acme/new-account', request.remote_addr, 'OK')
    return response

@app.route('/acme/new-order', methods=['POST'])
def new_order():
    """Create new certificate order"""
    # Simplified implementation
    order_id = f"order_{datetime.utcnow().timestamp()}"
    order_url = f"{request.host_url}acme/order/{order_id}"
    
    identifiers = request.json.get('identifiers', [])
    
    response = jsonify({
        "status": "pending",
        "expires": "2025-12-31T23:59:59Z",
        "identifiers": identifiers,
        "authorizations": [f"{order_url}/authz/{i}" for i in range(len(identifiers))],
        "finalize": f"{order_url}/finalize"
    })
    response.headers['Location'] = order_url
    response.status_code = 201
    
    log_request('/acme/new-order', request.remote_addr, 'OK')
    return response

@app.route('/health')
def health():
    """Health check"""
    return jsonify({"status": "healthy"})

@app.route('/tos')
def terms_of_service():
    """Terms of Service"""
    return """
    <html>
    <head><title>Terms of Service</title></head>
    <body>
    <h1>X-Road CA Test - Terms of Service</h1>
    <p>This is a TEST CA for development and testing purposes only.</p>
    <p>NOT FOR PRODUCTION USE.</p>
    </body>
    </html>
    """

if __name__ == '__main__':
    # Create log file if it doesn't exist
    os.makedirs('/var/log/ca', exist_ok=True)
    if not os.path.exists('/var/log/ca/acme.log'):
        open('/var/log/ca/acme.log', 'a').close()
    
    # Create default config if not exists
    if not os.path.exists(ACME_CONFIG_FILE):
        default_config = {
            "profiles": {
                "auth": "extensions_auth",
                "sign": "extensions_sign"
            }
        }
        with open(ACME_CONFIG_FILE, 'w') as f:
            json.dump(default_config, f, indent=2)
    
    app.run(host='0.0.0.0', port=8887, debug=False)

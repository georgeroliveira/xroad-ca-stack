#!/usr/bin/env python3
"""
OCSP Responder for X-Road CA
Responds to OCSP certificate status requests
"""
from flask import Flask, request, Response
import subprocess
import os
from datetime import datetime

app = Flask(__name__)

# Paths
CA_CERT = '/home/ca/CA/certs/ca.cert.pem'
OCSP_CERT = '/home/ca/CA/certs/ocsp.cert.pem'
OCSP_KEY = '/home/ca/CA/private/ocsp.key.pem'
CA_INDEX = '/home/ca/CA/index.txt'

def log_request(client_ip, status):
    """Log OCSP request"""
    log_msg = f"[{datetime.utcnow().isoformat()}] OCSP request from {client_ip} - {status}\n"
    with open('/var/log/ca/ocsp.log', 'a') as f:
        f.write(log_msg)

@app.route('/', methods=['GET', 'POST'])
@app.route('/ocsp', methods=['GET', 'POST'])
def ocsp_responder():
    """Handle OCSP requests"""
    
    if request.method == 'POST':
        ocsp_request = request.data
    elif request.method == 'GET':
        # GET requests have the OCSP request in the URL path
        # Not commonly used but supported by spec
        return Response("Use POST for OCSP requests", status=400)
    else:
        return Response("Method not allowed", status=405)
    
    try:
        # Use OpenSSL's OCSP responder
        result = subprocess.run([
            'openssl', 'ocsp',
            '-index', CA_INDEX,
            '-CA', CA_CERT,
            '-rsigner', OCSP_CERT,
            '-rkey', OCSP_KEY,
            '-nmin', '60',  # Update interval
            '-reqin', '-',  # Read request from stdin
            '-respout', '-'  # Write response to stdout
        ], input=ocsp_request, capture_output=True, timeout=10)
        
        if result.returncode != 0:
            log_request(request.remote_addr, 'ERROR')
            return Response("OCSP error", status=500)
        
        log_request(request.remote_addr, 'OK')
        
        return Response(result.stdout, mimetype='application/ocsp-response')
        
    except subprocess.TimeoutExpired:
        log_request(request.remote_addr, 'TIMEOUT')
        return Response("OCSP timeout", status=500)
    except Exception as e:
        log_request(request.remote_addr, f'EXCEPTION: {str(e)}')
        return Response(f"OCSP error: {str(e)}", status=500)

@app.route('/health')
def health():
    """Health check"""
    return Response("OK", status=200)

if __name__ == '__main__':
    # Create log file if it doesn't exist
    os.makedirs('/var/log/ca', exist_ok=True)
    if not os.path.exists('/var/log/ca/ocsp.log'):
        open('/var/log/ca/ocsp.log', 'a').close()
    
    app.run(host='0.0.0.0', port=2560, debug=False)

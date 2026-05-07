#!/usr/bin/env python3
"""
Time Stamping Authority (TSA) Server for X-Road CA
Provides RFC 3161 timestamping services
"""
from flask import Flask, request, Response
import subprocess
import os
from datetime import datetime

app = Flask(__name__)

# Paths
TSA_CERT = '/home/ca/CA/certs/tsa.cert.pem'
TSA_KEY = '/home/ca/CA/private/tsa.key.pem'
TSA_CONFIG = '/app/tsa.cnf'
TSA_SERIAL = '/app/tsa/tsa.serial'

def log_request(client_ip, status):
    """Log TSA request"""
    log_msg = f"[{datetime.utcnow().isoformat()}] TSA request from {client_ip} - {status}\n"
    with open('/var/log/ca/tsa.log', 'a') as f:
        f.write(log_msg)

@app.route('/', methods=['POST'])
@app.route('/tsa', methods=['POST'])
def tsa_responder():
    """Handle TSA timestamp requests"""
    
    if request.method != 'POST':
        return Response("Method not allowed", status=405)
    
    tsa_request = request.data
    
    try:
        # Initialize serial file if it doesn't exist
        if not os.path.exists(TSA_SERIAL):
            os.makedirs(os.path.dirname(TSA_SERIAL), exist_ok=True)
            with open(TSA_SERIAL, 'w') as f:
                f.write('01\n')
        
        # Use OpenSSL's TSA responder
        result = subprocess.run([
            'openssl', 'ts',
            '-reply',
            '-config', TSA_CONFIG,
            '-queryfile', '-',  # Read query from stdin
            '-out', '-'  # Write response to stdout
        ], input=tsa_request, capture_output=True, timeout=10)
        
        if result.returncode != 0:
            log_request(request.remote_addr, f'ERROR: {result.stderr.decode()}')
            return Response("TSA error", status=500)
        
        log_request(request.remote_addr, 'OK')
        
        return Response(result.stdout, mimetype='application/timestamp-reply')
        
    except subprocess.TimeoutExpired:
        log_request(request.remote_addr, 'TIMEOUT')
        return Response("TSA timeout", status=500)
    except Exception as e:
        log_request(request.remote_addr, f'EXCEPTION: {str(e)}')
        return Response(f"TSA error: {str(e)}", status=500)

@app.route('/health')
def health():
    """Health check"""
    return Response("OK", status=200)

if __name__ == '__main__':
    # Create log file if it doesn't exist
    os.makedirs('/var/log/ca', exist_ok=True)
    if not os.path.exists('/var/log/ca/tsa.log'):
        open('/var/log/ca/tsa.log', 'a').close()
    
    app.run(host='0.0.0.0', port=9999, debug=False)

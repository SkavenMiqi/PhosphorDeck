"""Local Maven download bridge for networks where Java TLS is interrupted.

Uses curl with the existing local proxy and stores downloads on the project disk.
"""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import hashlib
import subprocess
import threading

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / '.cache' / 'maven-bridge'
CACHE.mkdir(parents=True, exist_ok=True)
HOSTS = {'google': 'https://maven.aliyun.com/repository/google/',
         'central': 'https://maven.aliyun.com/repository/central/',
         'plugins': 'https://maven.aliyun.com/repository/gradle-plugin/', 'jitpack': 'https://jitpack.io/'}
LOCK = threading.Lock()
LOCKS = {}
DOWNLOADS = threading.Semaphore(6)

class Handler(BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.serve(False)

    def do_GET(self):
        self.serve(True)

    def serve(self, body):
        channel, _, path = self.path.lstrip('/').partition('/')
        if channel not in HOSTS:
            self.send_error(404)
            return
        url = HOSTS[channel] + path
        target = CACHE / hashlib.sha256(url.encode()).hexdigest()
        with LOCK:
            guard = LOCKS.setdefault(url, threading.Lock())
        with guard:
            if not target.exists():
                partial = target.with_suffix('.part')
                with DOWNLOADS:
                    response = subprocess.run(['curl.exe', '--silent', '--show-error', '--fail',
                        '--location', '--retry', '2', '--retry-all-errors', '--max-time', '60',
                        '--ssl-revoke-best-effort', '--noproxy', '*', '--output', str(partial), url],
                        capture_output=True)
                if response.returncode:
                    self.send_error(404 if b'404' in response.stderr else 502)
                    return
                partial.replace(target)
        self.send_response(200)
        self.send_header('Content-Length', str(target.stat().st_size))
        self.end_headers()
        if body:
            try:
                with target.open('rb') as file:
                    while chunk := file.read(1024 * 1024):
                        self.wfile.write(chunk)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def log_message(self, *args):
        pass

if __name__ == '__main__':
    ThreadingHTTPServer(('127.0.0.1', 18791), Handler).serve_forever()

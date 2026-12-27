"""خدمة صوت صغيرة: يوتيوب → mp3. endpoint واحد محمي بمفتاح."""
import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs

KEY = os.environ.get("AUDIO_KEY", "")
MAX_BYTES = 20 * 1024 * 1024  # حد تليجرام
TIMEOUT = 60


class Handler(BaseHTTPRequestHandler):
    def _fail(self, code, msg):
        body = msg.encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path != "/audio":
            return self._fail(404, "not found")
        if KEY and self.headers.get("X-Audio-Key") != KEY:
            return self._fail(401, "bad key")
        q = (parse_qs(url.query).get("q") or [""])[0].strip()
        if not q:
            return self._fail(400, "q required")
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "a.%(ext)s")
            target = f"ytsearch1:{q}" if not q.startswith("http") else q
            cmd = [
                "yt-dlp", "-x", "--audio-format", "mp3", "--audio-quality", "5",
                "--no-playlist", "--max-filesize", str(MAX_BYTES),
                "-o", out, target,
            ]
            try:
                subprocess.run(cmd, check=True, timeout=TIMEOUT, capture_output=True)
            except subprocess.TimeoutExpired:
                return self._fail(504, "timeout")
            except subprocess.CalledProcessError as e:
                return self._fail(502, "yt-dlp failed: " + e.stderr.decode()[:200])
            files = [f for f in os.listdir(tmp) if f.endswith(".mp3")]
            if not files:
                return self._fail(502, "no audio produced")
            path = os.path.join(tmp, files[0])
            size = os.path.getsize(path)
            if size > MAX_BYTES:
                return self._fail(413, "too big for telegram (20MB)")
            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("Content-Length", str(size))
            self.send_header("Content-Disposition", 'inline; filename="audio.mp3"')
            self.end_headers()
            with open(path, "rb") as fh:
                while True:
                    chunk = fh.read(64 * 1024)
                    if not chunk:
                        break
                    self.wfile.write(chunk)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    HTTPServer(("0.0.0.0", port), Handler).serve_forever()

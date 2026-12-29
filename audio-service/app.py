#!/usr/bin/env python3
"""خدمة «يوت» الدائمة: يوتيوب → تليجرام في ثواني.

بدل ما الطلب يستنى GitHub Actions (٤٠-٦٠ ثانية يبدأ)، الخدمة دي شغالة على طول
وبتنزّل بنفس وصفة الوركر اللي أثبتت نفسها: كوكيز حساب مسجّل + web_safari،
وmissing_pot كـfallback لو يوتيوب فرض SABR.

POST /download   {query, chatId, replyToMessageId}   + هيدر X-Auth
                 بينزّل الصوت وبيبعته تيليجرام بـsendAudio، ويرجّع {ok, seconds, bytes}
GET  /health     حالة الخدمة والكوكيز (من غير أي سر)
POST /admin/cookies  {"cookies": "...", "google": "..."}  + X-Auth — من GitHub Actions
"""
import base64
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", "8080"))
AUTH = os.environ.get("SHARED_SECRET", "").strip()
TG_TOKEN = os.environ.get("TELEGRAM_TOKEN", "").strip()
DATA_DIR = os.environ.get("DATA_DIR", "/data")
BASE_DIR = DATA_DIR if os.path.isdir(DATA_DIR) else "/tmp"
COOKIES = os.path.join(BASE_DIR, "cookies.txt")
MAX_BYTES = 20 * 1024 * 1024  # حد تيليجرام للـsendAudio
DL_TIMEOUT = int(os.environ.get("DL_TIMEOUT", "90"))
MAX_CONCURRENT = int(os.environ.get("MAX_CONCURRENT", "3"))
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
SEM = threading.Semaphore(MAX_CONCURRENT)
STARTED = time.time()
STATE = {"cookies_entries": 0, "logged_in": None, "checked_at": None}
BUILD = "2026-12-29-tv"


# ---------------------------------------------------------------- cookies

def _normalize(raw):
    """نفس مُطبّع الوركر: بيسيب مكان للـbase64، وبيرتّب الأعمدة السبعة."""
    if not raw or not raw.strip():
        return []
    txt = raw.replace("\r\n", "\n").replace("\r", "\n")
    for ch in ("\ufeff", "\u200b", "\u2060"):
        txt = txt.replace(ch, "")
    txt = txt.replace("\xa0", " ")
    out = []
    for line in txt.split("\n"):
        if not line.strip():
            continue
        if line.startswith("#"):
            out.append(line)
            continue
        if line.count("\t") == 6:
            out.append(line)
            continue
        parts = line.split()
        if len(parts) >= 7:
            out.append("\t".join(parts[:6] + [" ".join(parts[6:])]))
        elif out and not out[-1].startswith("#"):
            merged = out[-1] + line.strip()
            mp = merged.split()
            out[-1] = "\t".join(mp[:6] + [" ".join(mp[6:])]) if len(mp) >= 7 else merged
    return out


def _decode(raw):
    s = (raw or "").strip()
    if not s:
        return []
    if not (s.startswith("#") or "\t" in s):
        try:
            s = base64.b64decode(s.replace("\n", ""), validate=True).decode("utf-8", "replace")
        except Exception:
            pass
    return _normalize(s)


def _entries(lines):
    out = []
    for line in lines:
        if line.startswith("#"):
            stripped = line.replace("#HttpOnly_", "", 1)
            if stripped.count("\t") == 6:
                out.append(stripped)
        elif line.count("\t") == 6:
            out.append(line)
    return out


def _merge(yt_raw, gg_raw):
    """كوكيز يوتيوب + كوكيز جوجل، مع نسخة من كوكيز جوجل على .youtube.com."""
    merged = {}

    def dom(entry):
        return entry.split("\t")[0]

    def name(entry):
        return entry.split("\t")[5]

    for entry in _entries(_decode(yt_raw)):
        d = dom(entry)
        if "youtube.com" in d or "google.com" in d:
            merged[(d, name(entry))] = entry
    for entry in _entries(_decode(gg_raw)):
        if "google.com" not in dom(entry):
            continue
        merged[(dom(entry), name(entry))] = entry
        parts = entry.split("\t")
        parts[0] = ".youtube.com"
        merged[(".youtube.com", parts[5])] = "\t".join(parts)
    keys = sorted(merged)
    return [merged[k] for k in keys]


def _cookie_header(text):
    """هيدر Cookie من ملف نتسكيب — لفحص الدخول بس."""
    pairs = []
    for entry in _entries(text.split("\n")):
        parts = entry.split("\t")
        if len(parts) < 7:
            continue
        domain = parts[0].lstrip(".")
        if domain.endswith("youtube.com") or domain.endswith("google.com"):
            pairs.append("%s=%s" % (parts[5], parts[6]))
    return "; ".join(pairs)


def _logged_in(text):
    header = _cookie_header(text)
    if not header:
        return False
    req = urllib.request.Request(
        "https://www.youtube.com/",
        headers={"cookie": header, "user-agent": UA, "accept-language": "ar,en"},
    )
    try:
        with urllib.request.urlopen(req, timeout=25) as res:
            body = res.read().decode("utf-8", "replace")
    except Exception:
        return None
    hit = re.search(r'"LOGGED_IN":(true|false)', body)
    return bool(hit and hit.group(1) == "true")


def save_cookies(yt_raw, gg_raw):
    entries = _merge(yt_raw, gg_raw)
    if not entries:
        return 0
    text = "# Netscape HTTP Cookie File\n" + "\n".join(entries) + "\n"
    os.makedirs(os.path.dirname(COOKIES) or "/tmp", exist_ok=True)
    with open(COOKIES, "w", encoding="utf-8") as fh:
        fh.write(text)
    try:
        os.chmod(COOKIES, 0o600)
    except OSError:
        pass
    STATE["cookies_entries"] = len(entries)
    STATE["logged_in"] = _logged_in(text)
    STATE["checked_at"] = int(time.time())
    return len(entries)


def bootstrap_cookies():
    """أول تشغيل: لو الكوكيز جاية كمتغير بيئة، اكتبها على القرص."""
    raw = os.environ.get("YT_COOKIES", "")
    if raw.strip() and not os.path.exists(COOKIES):
        try:
            save_cookies(raw, os.environ.get("YT_COOKIES_GOOGLE", ""))
        except Exception:
            pass


# ---------------------------------------------------------------- yt-dlp

def fetch_audio(query, workdir):
    """ينزّل الصوت ويرجّع (مسار الملف, آخر خطأ)."""
    target = query if re.match(r"^https?://", query, re.I) else "ytsearch1:" + query
    out = os.path.join(workdir, "audio.%(ext)s")
    base = ["yt-dlp", "--no-playlist", "--no-progress", "--no-warnings",
            "-f", "bestaudio[ext=m4a]/bestaudio", "--max-filesize", "40M",
            "--concurrent-fragments", "4",
            "-o", out]
    if os.path.exists(COOKIES):
        base += ["--cookies", COOKIES]
    if shutil.which("deno"):
        base += ["--js-runtimes", "deno"]
    # الترتيب مبني على قياس: missing_pot أسرع (~٦ ثواني) من web_safari (~١٠)،
    # وweb_safari بيفضل احتياطي لو missing_pot رجع فاضي.
    attempts = [
        ["--extractor-args", "youtube:formats=missing_pot", "--no-check-formats"],
        ["--extractor-args", "youtube:player_client=web_safari,default"],
        # لما يوتيوب يبطّل يرجّع player URL للـIP (بعد كمية تنزيل)، الـtv client بيرجّعه.
        ["--extractor-args", "youtube:player_client=tv,web_embedded"],
    ]
    last = ""
    trace = []
    for extra in attempts:
        attempt_started = time.time()
        try:
            run = subprocess.run(base + [target] + extra, capture_output=True,
                                 text=True, timeout=DL_TIMEOUT)
        except subprocess.TimeoutExpired:
            trace.append({"args": " ".join(extra)[-60:], "rc": "timeout", "s": round(time.time() - attempt_started, 1)})
            last = "timeout"
            continue
        trace.append({"args": " ".join(extra)[-60:], "rc": run.returncode, "s": round(time.time() - attempt_started, 1)})
        if run.returncode == 0:
            files = [os.path.join(workdir, f) for f in os.listdir(workdir)
                     if f.startswith("audio.") and not f.endswith(".part")]
            if files:
                return files[0], "", trace
        produced = ",".join(os.listdir(workdir)) or "-"
        # stderr فيه سطر الخطأ الحقيقي — بنحتفظ بيه كامل قبل stdout.
        last = "files=" + produced + " ERR:" + (run.stderr or "")[-700:]
        time.sleep(1)
    return None, last, trace


# ---------------------------------------------------------------- telegram

def tg_send_audio(path, chat_id, reply_to, title, token):
    boundary = "----hamy" + uuid.uuid4().hex
    buf = io.BytesIO()

    def field(name, value):
        buf.write(("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n"
                   % (boundary, name, value)).encode("utf-8"))

    field("chat_id", str(chat_id))
    if reply_to:
        field("reply_to_message_id", str(reply_to))
        field("allow_sending_without_reply", "true")
    if title:
        field("title", title)
        field("caption", title)
        field("parse_mode", "HTML")
    ext = os.path.splitext(path)[1].lower()
    mime = "audio/mp4" if ext in (".m4a", ".mp4") else "audio/mpeg"
    buf.write(("--%s\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"hamy%s\"\r\n"
               "Content-Type: %s\r\n\r\n" % (boundary, ext or ".m4a", mime)).encode("utf-8"))
    with open(path, "rb") as fh:
        buf.write(fh.read())
    buf.write(("\r\n--%s--\r\n" % boundary).encode("utf-8"))
    req = urllib.request.Request(
        "https://api.telegram.org/bot%s/sendAudio" % token,
        data=buf.getvalue(),
        headers={"content-type": "multipart/form-data; boundary=" + boundary},
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as res:
            return json.loads(res.read() or b"{}")
    except Exception as exc:
        body = getattr(exc, "read", lambda: b"")()
        try:
            return json.loads(body or b"{}")
        except Exception:
            return {"ok": False, "description": type(exc).__name__}


# ---------------------------------------------------------------- http

class Handler(BaseHTTPRequestHandler):
    server_version = "hamy-audio"
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # مفيش أي سر في اللوج
        print("%s %s" % (self.command, self.path), flush=True)

    def _json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authed(self):
        if not AUTH:
            return False
        return self.headers.get("x-auth", "") == AUTH

    def _body(self):
        length = int(self.headers.get("content-length") or 0)
        return self.rfile.read(length) if length else b""

    def do_GET(self):
        if self.path.split("?")[0] == "/health":
            return self._json(200, {
                "ok": True,
                "uptime_s": int(time.time() - STARTED),
                "cookies_entries": STATE["cookies_entries"],
                "logged_in": STATE["logged_in"],
                "cookies_checked_at": STATE["checked_at"],
                "ytdlp": (subprocess.run(["yt-dlp", "--version"], capture_output=True,
                                         text=True).stdout or "").strip(),
                "ffmpeg": bool(shutil.which("ffmpeg")),
                "deno": bool(shutil.which("deno")),
                "telegram_token": bool(TG_TOKEN),
                "build": BUILD,
            })
        return self._json(404, {"ok": False, "error": "not_found"})

    def do_POST(self):
        path = self.path.split("?")[0]
        if path not in ("/download", "/admin/cookies"):
            return self._json(404, {"ok": False, "error": "not_found"})
        if not self._authed():
            return self._json(401, {"ok": False, "error": "bad_auth"})
        raw = self._body()
        if path == "/admin/cookies":
            try:
                data = json.loads(raw or b"{}")
            except Exception:
                return self._json(400, {"ok": False, "error": "bad_json"})
            entries = save_cookies(data.get("cookies", ""), data.get("google", ""))
            if not entries:
                return self._json(400, {"ok": False, "error": "no_cookies"})
            return self._json(200, {"ok": True, "entries": entries,
                                    "logged_in": STATE["logged_in"]})

        try:
            data = json.loads(raw or b"{}")
        except Exception:
            return self._json(400, {"ok": False, "error": "bad_json"})
        query = str(data.get("query") or "").strip()[:200]
        url = str(data.get("url") or "").strip()[:300]
        chat_id = data.get("chatId")
        reply_to = data.get("replyToMessageId")
        if not (query or url) or chat_id is None:
            return self._json(400, {"ok": False, "error": "query_and_chat_required"})
        # التوكن: من env لو موجود، وإلا اللي الوركر بيبعته (توكن البوت سر في Cloudflare ومش مقروء).
        token = TG_TOKEN or (self.headers.get("x-telegram-token") or "").strip()
        # dry: قياس التنزيل بس من غير إرسال — للاختبار من برّه.
        dry = bool(data.get("dry"))
        if not token and not dry:
            return self._json(500, {"ok": False, "error": "no_telegram_token"})
        started = time.time()
        with SEM:
            workdir = tempfile.mkdtemp(prefix="hamy-")
            try:
                # لينك جاهز من الوركر = مفيش خطوة بحث، أسرع بحوالي ثانية.
                target = url if re.match(r"^https?://", url or "", re.I) else query
                dl_started = time.time()
                path_file, err, trace = fetch_audio(target, workdir)
                dl_seconds = round(time.time() - dl_started, 1)
                if not path_file:
                    return self._json(502, {"ok": False, "error": "download_failed",
                                            "log": err, "trace": trace,
                                            "seconds": round(time.time() - started, 1)})
                size = os.path.getsize(path_file)
                if size > MAX_BYTES:
                    # مقاطع طويلة (ألبوم/ميكس) بتعدي حد تيليجرام: بنضغطها بدل ما نرفضها.
                    small = os.path.join(workdir, "small.m4a")
                    try:
                        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", path_file,
                                        "-vn", "-c:a", "aac", "-b:a", "64k", "-ac", "1", small],
                                       check=True, capture_output=True, timeout=120)
                        path_file = small
                        size = os.path.getsize(small)
                    except Exception:
                        pass
                if size > MAX_BYTES:
                    return self._json(413, {"ok": False, "error": "too_big", "bytes": size})
                if dry:
                    return self._json(200, {"ok": True, "dry": True,
                                            "seconds": round(time.time() - started, 1),
                                            "dl_seconds": dl_seconds, "bytes": size, "trace": trace})
                send_started = time.time()
                sent = tg_send_audio(path_file, chat_id, reply_to, "🎧 " + (query or ""), token)
                send_seconds = round(time.time() - send_started, 1)
                if not sent.get("ok"):
                    return self._json(502, {"ok": False, "error": "telegram_failed",
                                            "description": str(sent.get("description"))[:200],
                                            "seconds": round(time.time() - started, 1)})
                return self._json(200, {"ok": True, "seconds": round(time.time() - started, 1),
                                        "dl_seconds": dl_seconds, "send_seconds": send_seconds,
                                        "bytes": size, "trace": trace,
                                        "message_id": sent.get("result", {}).get("message_id")})
            finally:
                shutil.rmtree(workdir, ignore_errors=True)


if __name__ == "__main__":
    bootstrap_cookies()
    if os.path.exists(COOKIES):
        try:
            STATE["cookies_entries"] = len(_entries(open(COOKIES, encoding="utf-8").read().split("\n")))
            STATE["logged_in"] = _logged_in(open(COOKIES, encoding="utf-8").read())
            STATE["checked_at"] = int(time.time())
        except Exception:
            pass
    print("hamy-audio on :%d (cookies=%s, entries=%d, logged_in=%s)"
          % (PORT, os.path.exists(COOKIES), STATE["cookies_entries"], STATE["logged_in"]), flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()

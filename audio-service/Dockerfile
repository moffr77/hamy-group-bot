FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 \
    PORT=8080
# ffmpeg: تحويل الصوت، curl/unzip: تنزيل deno، deno: الـJS runtime اللي yt-dlp بيحتاجه
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates curl unzip \
 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir -U --pre "yt-dlp[default]" yt-dlp-ejs
RUN curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh -s -- -y \
 && /usr/local/bin/deno --version
WORKDIR /app
COPY app.py .
EXPOSE 8080
CMD ["python", "app.py"]

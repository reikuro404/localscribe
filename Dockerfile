FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app.py index.html extra.js manifest.webmanifest icon-192.png icon-512.png ./
RUN useradd -m scribe
USER scribe
ENV PUBLIC=1
CMD ["python", "app.py"]

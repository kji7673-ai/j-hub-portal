FROM python:3.11-slim-bookworm

WORKDIR /app

COPY requirements.txt ./
RUN apt-get update && apt-get install -y \
    libcairo2 \
    libpango-1.0-0 \
    libpangocairo-1.0-0 \
    libgdk-pixbuf2.0-0 \
    libffi-dev \
    shared-mime-info \
    fonts-nanum \
    fonts-nanum-coding \
    && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir -r requirements.txt
RUN pip install --no-cache-dir gunicorn

COPY . .

RUN mkdir -p /app/reports/weekly/uploads /app/data && \
    echo "[]" > /app/data/comments.json && \
    chmod -R 755 /app/reports /app/data

ENV PORT 8080

CMD ["./start.sh"]

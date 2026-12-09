FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app/ ./app/
COPY workflows/ ./workflows/
COPY frontend/ ./frontend/

ENV OUTPUT_DIR=/app/output
RUN mkdir -p /app/output

EXPOSE 8080

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]

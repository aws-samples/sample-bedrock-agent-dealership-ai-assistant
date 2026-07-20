# Amazon Bedrock AgentCore Runtime requires linux/arm64 images
FROM --platform=linux/arm64 public.ecr.aws/docker/library/python:3.13-slim

RUN adduser --disabled-password --gecos "" appuser

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY agent.py .

USER appuser

# AgentCore Runtime containers must serve HTTP on port 8080
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8080/health')"]

CMD ["python", "agent.py"]

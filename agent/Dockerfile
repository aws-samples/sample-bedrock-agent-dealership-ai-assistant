# Amazon Bedrock AgentCore Runtime requires linux/arm64 images
FROM --platform=linux/arm64 public.ecr.aws/docker/library/python:3.13-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY agent.py .

# AgentCore Runtime containers must serve HTTP on port 8080
EXPOSE 8080

CMD ["python", "agent.py"]

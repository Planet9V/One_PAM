FROM python:3.14-alpine

WORKDIR /app
COPY docker/lab-simulators/traffic_generator.py /app/traffic_generator.py

CMD ["python3", "/app/traffic_generator.py"]

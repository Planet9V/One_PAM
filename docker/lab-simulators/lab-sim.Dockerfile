FROM python:3.14-alpine

WORKDIR /app
COPY serial_relay_sim.py /app/serial_relay_sim.py
COPY hmi_portal_sim.py /app/hmi_portal_sim.py

CMD ["python3", "/app/serial_relay_sim.py"]

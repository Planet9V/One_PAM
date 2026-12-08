FROM python:3.14-alpine

WORKDIR /app
COPY serial_relay_sim.py /app/serial_relay_sim.py
COPY hmi_portal_sim.py /app/hmi_portal_sim.py
COPY coop_grid_plc_sim.py /app/coop_grid_plc_sim.py
COPY traffic_generator.py /app/traffic_generator.py

CMD ["python3", "/app/serial_relay_sim.py"]

FROM python:3.14-alpine

RUN apk add --no-cache iproute2

WORKDIR /app
COPY serial_relay_sim.py /app/serial_relay_sim.py
COPY hmi_portal_sim.py /app/hmi_portal_sim.py
COPY coop_grid_plc_sim.py /app/coop_grid_plc_sim.py
COPY grfics_chemical_sim.py /app/grfics_chemical_sim.py
COPY energy_ems_sim.py /app/energy_ems_sim.py
COPY water_wtp_sim.py /app/water_wtp_sim.py
COPY transit_rail_sim.py /app/transit_rail_sim.py
COPY traffic_generator.py /app/traffic_generator.py

CMD ["python3", "/app/serial_relay_sim.py"]

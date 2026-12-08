FROM python:3.14-alpine

WORKDIR /app
COPY docker/lab-simulators/ /app/

ENV LAB_RUN_SERIAL_RELAY=true \
    LAB_HTTP_PORT=8080 \
    LAB_MODBUS_PORT=5020 \
    LAB_DNP3_PORT=20000 \
    LAB_OPCUA_PORT=4840 \
    LAB_IEC61850_PORT=10200 \
    LAB_SERIAL_PORT=2217

EXPOSE 8080 5020 20000 4840 10200 2217

CMD ["python3", "/app/coop_grid_plc_sim.py"]

FROM alpine:3.21

RUN apk add --no-cache openssh-server bash \
    && adduser -D -s /bin/sh airlock-ops \
    && ssh-keygen -A \
    && mkdir -p /opt/substation \
    && printf '%s\n' \
        '=== Valley Electric Co-op · Substation North RTAC-3555 (Monitored by Eigenia Airlock) ===' \
        'Use /opt/substation/ to inspect SEL-451 relay CID, feeder schedules, and CIP-010 hashes.' \
        > /etc/motd \
    && printf '%s\n' \
        'station=Valley-Electric-Coop-Substation-North' \
        'voltage_primary_kv=69.0' \
        'voltage_distribution_kv=13.8' \
        'dnp3_outstation=10.20.4.12:20000' \
        'modbus_rtu_tcp=10.20.4.12:5020' \
        'nerc_cip_impact=low-with-external-routable-connectivity' \
        > /opt/substation/substation.conf \
    && printf '<SCL><Header id="SEL-451-COOP-01" version="2.5"/></SCL>\n' \
        > /opt/substation/sel451_relay.cid \
    && printf 'feeder,breaker,normal_state,limit_mw\nF01-NorthValley,52B,CLOSED,15.0\nF02-GrainCoop,52C,CLOSED,12.5\n' \
        > /opt/substation/feeder_schedule.csv \
    && sha256sum /opt/substation/substation.conf /opt/substation/sel451_relay.cid \
        > /opt/substation/nerc_cip_baseline.sha256

ARG DEMO_TARGET_SSH_PASSWORD=DemoTarget!2026
RUN echo "airlock-ops:${DEMO_TARGET_SSH_PASSWORD}" | chpasswd \
    && chown -R airlock-ops:airlock-ops /opt/substation

RUN sed -i 's/^#PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config \
    && sed -i 's/^#PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config

EXPOSE 2222
CMD ["/usr/sbin/sshd", "-D", "-e", "-p", "2222"]

FROM alpine:3.21

RUN apk add --no-cache openssh-server bash \
    && adduser -D -s /bin/sh airlock-ops \
    && ssh-keygen -A

ARG DEMO_TARGET_SSH_PASSWORD=DemoTarget!2026
RUN echo "airlock-ops:${DEMO_TARGET_SSH_PASSWORD}" | chpasswd

RUN sed -i 's/^#PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config \
    && sed -i 's/^#PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config

EXPOSE 2222
CMD ["/usr/sbin/sshd", "-D", "-e", "-p", "2222"]

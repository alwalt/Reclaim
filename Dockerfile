FROM debian:13-slim
LABEL org.opencontainers.image.source="https://github.com/alwalt/Reclaim" \
      org.opencontainers.image.licenses="MIT"
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates iproute2 openssl python3 python3-fastapi python3-pydantic python3-uvicorn python3-yaml tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -m 700 -o 10001 -g 10001 /var/lib/reclaim /etc/reclaim \
    && install -d -m 755 -o 10001 -g 10001 /var/lib/reclaim-network /var/cache/reclaim-display /var/cache/reclaim-weather
WORKDIR /app
COPY configure.py config.example.yaml CHANGELOG.md LICENSE ./
COPY server/*.py server/*.html server/*.sh server/reclaim.service server/
COPY server/systemd/ server/systemd/
COPY browser/Reclaim.user.js.template browser/
COPY rules/*.txt rules/
COPY docker/entrypoint.py ./
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER 10001:10001
ENTRYPOINT ["python3","/app/entrypoint.py"]
CMD ["dashboard"]

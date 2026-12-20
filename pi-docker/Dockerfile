# Fuel Tracker en la Raspberry Pi. Solo biblioteca estándar de Python: imagen pequeña.
FROM python:3.12-alpine
WORKDIR /app
COPY server.py ./
COPY public ./public
# Los archivos pueden llegar con permisos 600 desde el Mac: que el usuario del contenedor los pueda leer
RUN chmod -R a+rX /app && adduser -D -H -u 1000 fuel && mkdir -p /data && chown fuel:fuel /data
USER fuel
ENV PORT=8080 DATA_DIR=/data PYTHONUNBUFFERED=1 TZ=Europe/Madrid
EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/healthz', timeout=4)" || exit 1
CMD ["python", "server.py"]

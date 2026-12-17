# AtlasFlow backend (FastAPI + spark-submit client).
#
# Java comes from the official Eclipse Temurin JRE image instead of apt, and every Python
# dependency installs from a prebuilt wheel, so the only OS package is git (used by the
# Git folders feature). Pinned to bookworm so it matches ../spark (same Python minor
# version on driver and executors is required by PySpark).
FROM eclipse-temurin:17-jre AS jre

FROM python:3.11-slim-bookworm

ARG INSTALL_GIT=true
RUN if [ "$INSTALL_GIT" = "true" ]; then \
      apt-get update && apt-get install -y --no-install-recommends git \
      && rm -rf /var/lib/apt/lists/*; \
    fi

COPY --from=jre /opt/java/openjdk /opt/java/openjdk
# spark-submit needs JAVA_HOME set explicitly; without it pyspark's launcher fails,
# sometimes silently.
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="${JAVA_HOME}/bin:${PATH}"

WORKDIR /app

COPY requirements.txt constraints.txt ./
RUN pip install --no-cache-dir -r requirements.txt -c constraints.txt

COPY app ./app

# The MySQL JDBC driver (GPLv2 + Universal FOSS Exception) is deliberately NOT baked into
# the image; it is downloaded from Maven Central the first time someone ingests from MySQL.
# See LICENSES/THIRD_PARTY_NOTICES.md.
# Pre-resolve Spark/Delta Lake's Maven packages at build time instead of on every
# request - makes the first real query/upload fast instead of a multi-minute (or
# network-blocked) download. Prints a clear warning instead of failing the build if
# Maven Central is unreachable at build time.
RUN mkdir -p /jobs /root/.ivy2 && \
    echo "pass" > /tmp/warm.py && \
    (spark-submit --master local[1] \
      --packages io.delta:delta-spark_2.12:3.2.0,org.postgresql:postgresql:42.7.3 \
      /tmp/warm.py || echo "WARNING: could not pre-warm Spark packages at build time - first real query will download them instead, check network access to repo1.maven.org")

ENV PYTHONUNBUFFERED=1
EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD python -c "import urllib.request,sys; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)" || exit 1

# --proxy-headers: trust X-Forwarded-For from the bundled nginx so per-client rate limits
# work. FORWARDED_ALLOW_IPS defaults to "*" for docker networking; do not publish port
# 8000 to untrusted networks (see SECURITY.md), or set it to your proxy's address.
ENV FORWARDED_ALLOW_IPS="*"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]

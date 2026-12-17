# AtlasFlow Spark runtime image.
#
# Why a custom image: the previous `bitnami/spark:3.5` image was removed from Docker Hub
# when Bitnami retired its free catalog (2025), so `docker compose up` could no longer
# start Spark. This image uses the official Apache Spark distribution (Apache-2.0) and
# the same Python minor version as the backend (3.11), because PySpark requires the
# driver (backend container / notebooks) and executors (workers) to run the same Python
# version for UDFs and RDD code.
ARG SPARK_VERSION=3.5.7
FROM apache/spark:${SPARK_VERSION} AS dist

FROM eclipse-temurin:17-jre AS jre

FROM python:3.11-slim-bookworm AS spark
COPY --from=dist /opt/spark /opt/spark
COPY --from=jre /opt/java/openjdk /opt/java/openjdk
ENV SPARK_HOME=/opt/spark \
    JAVA_HOME=/opt/java/openjdk \
    PYSPARK_PYTHON=python3 \
    PATH="/opt/java/openjdk/bin:/opt/spark/bin:/opt/spark/sbin:${PATH}"
RUN pip install --no-cache-dir pandas==2.2.2 pyarrow==16.1.0 numpy==1.26.4
# Delta Lake + Postgres JDBC jars baked into $SPARK_HOME/jars (checksum-verified), so no
# Spark app downloads from Maven at run time. See fetch_jars.py for why.
ARG MAVEN_REPO_URL=https://repo1.maven.org/maven2
COPY fetch_jars.py /tmp/fetch_jars.py
RUN python3 /tmp/fetch_jars.py /opt/spark/jars && rm /tmp/fetch_jars.py
COPY entrypoint.sh /usr/local/bin/atlasflow-spark
RUN chmod +x /usr/local/bin/atlasflow-spark
WORKDIR /opt/spark/work-dir
# Run with `init: true` in compose so signals reach the JVM and zombies are reaped.
ENTRYPOINT ["/usr/local/bin/atlasflow-spark"]

# Jupyter, on exactly the same Spark + Python as the cluster.
FROM spark AS notebook
RUN pip install --no-cache-dir jupyterlab==4.2.5 mlflow-skinny==2.14.1 deltalake==0.18.2
ENV SPARK_MODE=notebook
EXPOSE 8888

#!/bin/bash
# Starts one Spark role in the foreground, chosen by SPARK_MODE (so the backend's
# autoscaler can clone a worker by copying its environment).
set -euo pipefail
MASTER_URL="${SPARK_MASTER_URL:-spark://spark-master:7077}"
# Delta Lake jars are baked into $SPARK_HOME/jars. SPARK_EXTRA_PACKAGES (comma-separated
# Maven coordinates) is an optional escape hatch for adding more at startup.
PKG_ARGS=()
if [ -n "${SPARK_EXTRA_PACKAGES:-}" ]; then PKG_ARGS=(--packages "$SPARK_EXTRA_PACKAGES"); fi

case "${SPARK_MODE:-}" in
  master)
    # Apps that don't set spark.cores.max get this many cores instead of the whole cluster.
    export SPARK_MASTER_OPTS="${SPARK_MASTER_OPTS:-} -Dspark.deploy.defaultCores=${SPARK_DEFAULT_APP_CORES:-2}"
    exec spark-class org.apache.spark.deploy.master.Master \
      --host "$(hostname)" --port 7077 --webui-port 8080 "$@" ;;
  worker)
    exec spark-class org.apache.spark.deploy.worker.Worker \
      --cores "${SPARK_WORKER_CORES:-2}" --memory "${SPARK_WORKER_MEMORY:-2G}" \
      --webui-port 8081 "$MASTER_URL" "$@" ;;
  thrift)
    exec spark-submit --class org.apache.spark.sql.hive.thriftserver.HiveThriftServer2 \
      --name "AtlasFlow Thrift Server" --master "$MASTER_URL" \
      "${PKG_ARGS[@]}" \
      --conf spark.sql.extensions=io.delta.sql.DeltaSparkSessionExtension \
      --conf spark.sql.catalog.spark_catalog=org.apache.spark.sql.delta.catalog.DeltaCatalog \
      --conf spark.sql.warehouse.dir=/data/warehouse \
      --conf spark.cores.max="${THRIFT_MAX_CORES:-1}" \
      --conf spark.executor.memory="${THRIFT_EXECUTOR_MEMORY:-512m}" \
      --hiveconf hive.server2.thrift.port=10000 \
      --hiveconf hive.server2.thrift.bind.host=0.0.0.0 \
      spark-internal "$@" ;;
  notebook)
    exec jupyter lab --ip=0.0.0.0 --port=8888 --no-browser --allow-root \
      --ServerApp.root_dir=/home/jovyan/work \
      --IdentityProvider.token="${JUPYTER_TOKEN:-}" "$@" ;;
  *)
    exec "$@" ;;
esac

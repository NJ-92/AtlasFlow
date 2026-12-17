"""
Ingests data from a JDBC source (Postgres or MySQL) via Spark's real JDBC connector -
distributed reads, not a single-connection pull. Used by both the ingestion wizard's
"preview" step (--preview, small LIMIT, no write) and its full ingest step (writes to
a Delta table).

Usage:
  spark-submit ingest_jdbc.py --driver postgres --host db.example.com --port 5432 \
    --database mydb --user reader --password '***' --query "SELECT * FROM orders" \
    --output /data/tables/orders_ingested [--preview]
"""
import argparse
import json

from pyspark.sql import SparkSession

DRIVER_CLASSES = {
    "postgres": "org.postgresql.Driver",
    "mysql": "com.mysql.cj.jdbc.Driver",
}
JDBC_URL_TEMPLATES = {
    "postgres": "jdbc:postgresql://{host}:{port}/{database}",
    "mysql": "jdbc:mysql://{host}:{port}/{database}",
}

parser = argparse.ArgumentParser()
parser.add_argument("--driver", required=True, choices=["postgres", "mysql"])
parser.add_argument("--host", required=True)
parser.add_argument("--port", required=True)
parser.add_argument("--database", required=True)
parser.add_argument("--user", required=True)
parser.add_argument("--password", required=True)
parser.add_argument("--query", required=True, help="A table name, or a SELECT query wrapped in parens with an alias, e.g. '(SELECT * FROM orders WHERE created_at > NOW() - INTERVAL 1 DAY) t'")
parser.add_argument("--output", required=False, help="Delta output path - omit with --preview")
parser.add_argument("--preview", action="store_true", help="Read a small sample and print it, don't write anywhere")
parser.add_argument("--append", action="store_true", help="Append to an existing Delta table instead of overwriting it - used for incremental sync runs after the first")
parser.add_argument("--watermark-column", required=False, help="If set, report back the max value seen in this column so the caller can track where the next incremental run should resume")
args = parser.parse_args()

spark = SparkSession.builder.appName("jdbc_ingest").getOrCreate()

jdbc_url = JDBC_URL_TEMPLATES[args.driver].format(host=args.host, port=args.port, database=args.database)

reader = (
    spark.read.format("jdbc")
    .option("url", jdbc_url)
    .option("dbtable", args.query)
    .option("user", args.user)
    .option("password", args.password)
    .option("driver", DRIVER_CLASSES[args.driver])
)

if args.preview:
    df = reader.load().limit(20)
    rows = [row.asDict(recursive=True) for row in df.collect()]
    columns = df.columns
    print("ATLASFLOW_OUTPUT_JSON:" + json.dumps({"columns": columns, "rows": rows, "row_count": len(rows)}, default=str))
else:
    df = reader.load()
    write_mode = "append" if args.append else "overwrite"
    df.write.format("delta").mode(write_mode).save(args.output)
    row_count = df.count()
    columns = [{"name": f.name, "type": f.dataType.simpleString()} for f in df.schema.fields]

    new_watermark = None
    if args.watermark_column and row_count > 0:
        from pyspark.sql import functions as F
        max_row = df.agg(F.max(args.watermark_column).alias("max_val")).collect()[0]
        new_watermark = str(max_row["max_val"]) if max_row["max_val"] is not None else None

    print(f"Ingested {row_count} rows to {args.output} (mode={write_mode})")
    print("ATLASFLOW_OUTPUT_JSON:" + json.dumps({"row_count": row_count, "columns": columns, "new_watermark": new_watermark}))

spark.stop()

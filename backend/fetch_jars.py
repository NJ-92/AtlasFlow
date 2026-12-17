#!/usr/bin/env python3
"""Downloads the Spark add-on jars AtlasFlow always needs into a Spark jars directory,
at image build time, and checks each one against Maven Central's published SHA-1.

Why at build time: resolving them with `spark-submit --packages` at run time meant every
job, query and the Thrift server downloaded from Maven Central through a shared Ivy
cache. That is slow, breaks on networks without Maven access, and fails when several
Spark apps resolve into the same cache at once (seen in CI as UNRESOLVED DEPENDENCIES).
Jars in $SPARK_HOME/jars are on every driver and executor classpath with no download.

The MySQL driver is deliberately NOT listed (GPLv2 + FOSS exception, see
LICENSES/THIRD_PARTY_NOTICES.md); it is still fetched on first use with --packages.

Kept identical in spark/ and backend/ (each is its own Docker build context).
Usage: python3 fetch_jars.py <jars-dir>   |   python3 fetch_jars.py --pyspark
"""
import hashlib
import os
import sys
import time
import urllib.request

MAVEN = os.environ.get("MAVEN_REPO_URL", "https://repo1.maven.org/maven2").rstrip("/")

# (group path, artifact, version, sha1). antlr4-runtime 4.9.3, Delta's only other runtime
# dependency, already ships with Spark 3.5.
JARS = [
    ("io/delta", "delta-spark_2.12", "3.2.0", "0e648d893d3e6cda312d0a6dc4c8f64f3dbe0fb5"),
    ("io/delta", "delta-storage", "3.2.0", "66d3ddd36fc062707109cb8023fcfab89293fcea"),
    ("org/postgresql", "postgresql", "42.7.3", "24f3e9f7231428cd20eb4dde00dd3fce44e05464"),
]


def fetch(url: str) -> bytes:
    last = None
    for attempt in range(5):
        try:
            with urllib.request.urlopen(url, timeout=60) as r:
                return r.read()
        except Exception as e:  # network hiccup: retry with backoff
            last = e
            time.sleep(2 ** attempt)
    raise SystemExit(f"could not download {url}: {last}")


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    if sys.argv[1] == "--pyspark":
        import pyspark
        dest = os.path.join(os.path.dirname(pyspark.__file__), "jars")
    else:
        dest = sys.argv[1]
    if not os.path.isdir(dest):
        raise SystemExit(f"jars directory not found: {dest}")
    for group, artifact, version, sha1 in JARS:
        name = f"{artifact}-{version}.jar"
        data = fetch(f"{MAVEN}/{group}/{artifact}/{version}/{name}")
        got = hashlib.sha1(data).hexdigest()
        if got != sha1:
            raise SystemExit(f"checksum mismatch for {name}: expected {sha1}, got {got}")
        with open(os.path.join(dest, name), "wb") as f:
            f.write(data)
        print(f"added {name} ({len(data)} bytes) to {dest}")


if __name__ == "__main__":
    main()

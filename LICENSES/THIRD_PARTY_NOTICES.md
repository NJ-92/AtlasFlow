# Third-Party Software Notices and License Audit

**Audit date:** 2026-12-03 · **Scope:** everything AtlasFlow ships or pulls into its containers
(`docker compose build`), at the exact versions pinned in `backend/constraints.txt`,
`frontend-new/package-lock.json` and the image tags in `docker-compose.yml` / Dockerfiles.

Method: license metadata was read from every installed Python distribution inside the built
backend image (PEP 639 `License-Expression`, then trove classifiers, then the `License` field),
from every package in the frontend lockfile, and from the upstream projects for container
images and JVM packages. Re-run it after any dependency change (see "Re-running this audit").

> This is an engineering audit, not legal advice. Have counsel review it before signing a
> customer contract that includes an IP/licensing warranty.

## Result

| Check | Result |
|---|---|
| AGPL / SSPL / BUSL / Commons Clause anywhere in the shipped stack | **None.** MinIO (AGPLv3) was removed on 2026-12-03. |
| Strong copyleft (GPL) linked into AtlasFlow's own code | **None.** |
| GPL components present as separate programs in images | `git` (GPLv2, separate binary, backend image) and the OpenJDK runtime (GPLv2 **with Classpath Exception**). Both are mere aggregation / exception-covered; ship their license texts with the images (done by the base images). |
| Weak copyleft (LGPL / MPL) used unmodified | `psycopg2-binary` (LGPL, dynamically used as a library), `certifi`, `tqdm`, `orjson` (MPL-2.0 portions). Allowed in proprietary products when unmodified; keep them unmodified. |
| Content licenses | Inter and IBM Plex Mono fonts: SIL Open Font License 1.1 (bundled in the UI build). `caniuse-lite` (CC-BY-4.0) is build-time only, not shipped. |
| Not bundled, fetched on demand | MySQL Connector/J (GPLv2 + Universal FOSS Exception). Deliberately **not** baked into any image; Spark downloads it from Maven Central only when a user configures a MySQL ingestion source. Customers with strict policies can disable MySQL ingestion. |

**Conclusion:** the stack is compatible with distributing AtlasFlow under a permissive open-source
license for the Community edition and with selling a commercially licensed edition on top,
provided AtlasFlow's own code does not copy code from the copyleft components above.

## Container images and runtime components

| Component | Version | License | Where it runs |
|---|---|---|---|
| Apache Spark (from `apache/spark` image) | 3.5.7 | Apache-2.0 (bundled jars: see Spark's `LICENSE-binary`) | spark-master/workers/thrift, notebook |
| Delta Lake (`io.delta:delta-spark_2.12`) | 3.2.0 | Apache-2.0 | Baked into backend + Spark images |
| PostgreSQL JDBC driver | 42.7.3 | BSD-2-Clause | Baked into backend + Spark images |
| MySQL Connector/J | 8.3.0 | GPLv2 + Universal FOSS Exception | **Downloaded on demand only** |
| Eclipse Temurin JRE (OpenJDK) | 17 | GPLv2 with Classpath Exception | backend, Spark images |
| Python (`python:3.11-slim-bookworm`) | 3.11 | PSF-2.0; Debian base packages under their own licenses | backend, Spark images |
| PostgreSQL (`postgres:16-alpine`) | 16 | PostgreSQL License | postgres |
| MLflow (`ghcr.io/mlflow/mlflow`) | 2.14.1 | Apache-2.0 | mlflow |
| nginx (`nginx:alpine`) | stable | BSD-2-Clause | frontend |
| Node.js (`node:20-alpine`) | 20 | MIT | frontend **build stage only** |
| JupyterLab | 4.2.5 | BSD-3-Clause | notebook |
| git | Debian bookworm | GPLv2 (separate program) | backend (Git folders feature) |

## Python packages (backend image)

| Package | Version | License |
|---|---|---|
| alembic | 1.20.1 | MIT |
| annotated-doc | 0.0.7 | MIT |
| annotated-types | 0.8.0 | MIT |
| ansicolors | 1.1.8 | ISC |
| anthropic | 0.34.2 | MIT |
| anyio | 4.16.0 | MIT |
| APScheduler | 3.10.4 | MIT |
| asttokens | 3.0.2 | Apache-2.0 |
| attrs | 26.1.0 | MIT |
| bcrypt | 4.0.1 | Apache-2.0 |
| blinker | 1.9.0 | MIT |
| cachetools | 5.5.2 | MIT |
| certifi | 2026.11.20 | MPL-2.0 |
| cffi | 2.1.1 | MIT-0 |
| charset-normalizer | 3.5.3 | MIT |
| click | 8.5.1 | BSD-3-Clause |
| cloudpickle | 3.1.3 | BSD-3-Clause |
| comm | 0.2.3 | BSD |
| contourpy | 1.3.3 | BSD |
| croniter | 2.0.5 | MIT |
| cryptography | 42.0.8 | Apache-2.0; BSD |
| cycler | 0.12.1 | BSD |
| debugpy | 1.8.22 | MIT |
| deltalake | 0.18.2 | Apache-2.0 |
| Deprecated | 1.3.1 | MIT |
| distro | 1.9.0 | Apache-2.0 |
| dnspython | 2.9.2 | ISC |
| docker | 7.1.0 | Apache-2.0 |
| ecdsa | 0.19.2 | MIT |
| email-validator | 2.4.0 | Unlicense |
| entrypoints | 0.4.2 | MIT |
| executing | 2.3.0 | MIT |
| fastapi | 0.111.0 | MIT |
| fastapi-cli | 0.0.34 | MIT |
| fastjsonschema | 2.22.3 | BSD |
| filelock | 4.3.2 | MIT |
| Flask | 3.1.3 | BSD-3-Clause |
| fonttools | 4.69.1 | MIT |
| fsspec | 2026.9.0 | BSD-3-Clause |
| gitdb | 4.0.12 | BSD |
| GitPython | 3.2.1 | BSD-3-Clause |
| graphene | 3.4.3 | MIT |
| graphql-core | 3.2.14 | MIT |
| graphql-relay | 3.2.0 | MIT |
| greenlet | 3.5.6 | MIT AND PSF-2.0 |
| gunicorn | 22.0.0 | MIT |
| h11 | 0.16.0 | MIT |
| hf-xet | 1.8.0 | Apache-2.0 |
| httpcore | 1.0.9 | BSD-3-Clause |
| httpcore2 | 2.17.1 | BSD-3-Clause |
| httptools | 0.9.0 | MIT |
| httpx | 0.29.0 | BSD-3-Clause |
| httpx2 | 2.17.1 | BSD-3-Clause |
| huggingface_hub | 2.5.0 | Apache-2.0 |
| idna | 3.20 | BSD-3-Clause |
| importlib_metadata | 7.2.1 | Apache-2.0 |
| ipykernel | 6.29.4 | BSD |
| ipython | 9.19.1 | BSD-3-Clause |
| ipython_pygments_lexers | 1.2.0 | BSD-3-Clause |
| isodate | 0.7.2 | BSD |
| itsdangerous | 2.2.0 | BSD |
| jedi | 0.20.1 | MIT |
| Jinja2 | 3.1.6 | BSD |
| jiter | 0.19.0 | MIT |
| joblib | 1.6.0 | BSD-3-Clause |
| jsonschema | 4.26.0 | MIT |
| jsonschema-specifications | 2025.9.1 | MIT |
| jupyter_client | 8.10.0 | BSD |
| jupyter_core | 5.9.1 | BSD-3-Clause |
| kiwisolver | 1.5.1 | BSD |
| limits | 5.8.0 | MIT |
| lxml | 5.2.2 | BSD |
| Mako | 1.4.3 | MIT |
| Markdown | 3.11.4 | BSD-3-Clause |
| markdown-it-py | 4.3.0 | MIT |
| MarkupSafe | 3.0.4 | BSD-3-Clause |
| matplotlib | 3.11.2 | PSF-2.0 |
| matplotlib-inline | 0.2.2 | BSD-3-Clause |
| mdurl | 0.1.2 | MIT |
| mlflow | 2.14.1 | Apache-2.0 |
| nbclient | 0.11.0 | BSD |
| nbformat | 5.11.1 | BSD |
| nest-asyncio | 1.6.0 | BSD |
| numpy | 1.26.4 | BSD |
| openai | 1.35.0 | Apache-2.0 |
| opentelemetry-api | 1.45.3 | Apache-2.0 |
| opentelemetry-sdk | 1.45.3 | Apache-2.0 |
| opentelemetry-semantic-conventions | 0.66b3 | Apache-2.0 |
| orjson | 3.13.0 | MPL-2.0 AND (Apache-2.0 OR MIT) |
| packaging | 24.2 | Apache-2.0; BSD |
| pandas | 2.2.2 | BSD |
| papermill | 2.6.0 | BSD |
| parso | 0.8.7 | MIT |
| passlib | 1.7.4 | BSD |
| pexpect | 4.9.0 | ISC |
| pillow | 13.0.0 | MIT-CMU |
| platformdirs | 4.14.9 | MIT |
| prompt_toolkit | 3.0.53 | BSD |
| protobuf | 4.25.9 | BSD-3-Clause |
| psutil | 7.2.2 | BSD-3-Clause |
| psycopg2-binary | 2.9.9 | LGPL-3.0-or-later (with OpenSSL exception) |
| ptyprocess | 0.7.0 | ISC |
| pure_eval | 0.2.4 | MIT |
| py4j | 0.10.9.7 | BSD |
| pyarrow | 15.0.2 | Apache-2.0 |
| pyarrow-hotfix | 0.7 | Apache-2.0 |
| pyasn1 | 0.6.5 | BSD-2-Clause |
| pycparser | 3.12 | BSD-3-Clause |
| pydantic | 2.7.4 | MIT |
| pydantic_core | 2.18.4 | MIT |
| Pygments | 2.21.0 | BSD-2-Clause |
| pyparsing | 3.3.3 | MIT |
| pyspark | 3.5.7 | Apache-2.0 |
| python-dateutil | 2.9.0.post0 | BSD; Apache-2.0 |
| python-dotenv | 1.2.4 | BSD-3-Clause |
| python-jose | 3.3.0 | MIT |
| python-multipart | 0.0.9 | Apache-2.0 |
| python3-saml | 1.16.0 | MIT |
| pytz | 2024.2 | MIT |
| PyYAML | 6.0.4 | MIT |
| pyzmq | 27.3.0 | BSD-3-Clause |
| querystring-parser | 1.2.4 | MIT |
| referencing | 0.37.0 | MIT |
| requests | 2.34.2 | Apache-2.0 |
| rich | 15.0.0 | MIT |
| rich-toolkit | 0.20.6 | MIT |
| rpds-py | 2026.9.1 | MIT |
| rsa | 4.9.1 | Apache-2.0 |
| scikit-learn | 1.5.0 | BSD |
| scipy | 1.17.1 | BSD |
| setuptools / pip / wheel | (bundled with Python) | MIT |
| shellingham | 1.5.4 | ISC |
| six | 1.17.0 | MIT |
| slowapi | 0.1.9 | MIT |
| smmap | 5.0.3 | BSD |
| sniffio | 1.3.1 | MIT; Apache-2.0 |
| SQLAlchemy | 2.0.30 | MIT |
| sqlparse | 0.6.1 | BSD |
| stack-data | 0.6.3 | MIT |
| starlette | 0.37.2 | BSD-3-Clause |
| stripe | 9.12.0 | MIT |
| tenacity | 9.2.1 | Apache-2.0 |
| threadpoolctl | 3.8.0 | BSD-3-Clause |
| tokenizers | 0.23.3 | Apache-2.0 |
| tornado | 6.6.2 | Apache-2.0 |
| tqdm | 4.70.1 | MPL-2.0 AND MIT |
| traitlets | 5.16.1 | BSD |
| truststore | 0.10.5 | MIT |
| typer | 0.29.3 | MIT |
| typing_extensions | 4.16.0 | PSF-2.0 |
| tzdata | 2026.6 | Apache-2.0 |
| tzlocal | 5.4.5 | MIT |
| ujson | 6.1.0 | BSD-3-Clause AND TCL |
| urllib3 | 2.8.0 | MIT |
| uvicorn | 0.30.1 | BSD-3-Clause |
| uvloop | 0.23.0 | Apache-2.0; MIT |
| watchfiles | 1.3.0 | MIT |
| websockets | 17.4 | BSD-3-Clause |
| Werkzeug | 3.1.9 | BSD-3-Clause |
| wrapt | 2.5.2 | BSD-2-Clause |
| xmlsec | 1.3.14 | MIT |
| zipp | 4.1.2 | MIT |

## Frontend packages shipped in the browser bundle

| Package | Version | License |
|---|---|---|
| @remix-run/router | 1.23.4 | MIT |
| js-tokens | 4.0.0 | MIT |
| loose-envify | 1.4.0 | MIT |
| react | 18.3.1 | MIT |
| react-dom | 18.3.1 | MIT |
| react-router | 6.30.6 | MIT |
| react-router-dom | 6.30.6 | MIT |
| scheduler | 0.23.2 | MIT |
| @fontsource/inter, @fontsource/ibm-plex-mono (font files) | 5.x | OFL-1.1 (fonts), MIT (packaging) |

## Frontend build-time tooling (not shipped)

105 packages (Vite, esbuild, Babel, Rollup and their dependencies): MIT ×97, ISC ×5, Apache-2.0 ×1, CC-BY-4.0 ×1, BSD-3-Clause ×1.

## Re-running this audit

```bash
# Python: inside the built backend image
docker compose run --rm --no-deps --entrypoint sh backend -c \
  "pip install -q pip-licenses && pip-licenses --from=mixed --format=markdown"
# Frontend
cd frontend-new && npx --yes license-checker-rseidelmann --production --summary
```
Fail the review if anything new shows up as AGPL, SSPL, BUSL, Commons Clause, or GPL linked
into AtlasFlow code.

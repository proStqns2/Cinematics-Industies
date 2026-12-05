# Cinematics Industries — Apache Spark™ / PySpark Engine

Official Python module integrated with **Cinematics Industries Studio v2** following [Apache Spark™ (`spark.apache.org`)](https://spark.apache.org/).

## Quick Start

```bash
pip install -r pyspark_engine/requirements.txt

# 1) Interactive shell via official Docker image
docker run -it --rm spark:python3 /opt/spark/bin/pyspark

# 2) Run distributed 4R Grashof parametric sweep
spark-submit pyspark_engine/cli.py grashof-sweep --ground 140 --out ./spark_warehouse/grashof

# 3) Run Medallion (Bronze -> Silver -> Gold) kinematic telemetry ETL
spark-submit pyspark_engine/cli.py telemetry --input telemetry.json --format json

# 4) Run System Design OLTP -> OLAP star-schema Data Warehouse ETL
spark-submit pyspark_engine/cli.py dwh-etl --input traces.json --sla-p99 250

# 5) Analyze any custom mechanism exported from the web studio
spark-submit pyspark_engine/cli.py inspect-project --input my_mechanism.json
```

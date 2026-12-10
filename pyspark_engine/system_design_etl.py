"""
System Design Distributed Trace Analytics & OLTP → OLAP Data Warehouse ETL (PySpark).

Companion backend pipeline to the System Design Studio 2D & 3D (Sim 2 OLTP→OLAP,
Sim 4 Web Scalable, Sim 5 Operational Data Warehouse).
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from .schemas import get_struct_type


@dataclass
class DataWarehouseETLConfig:
    """Configuration for OLTP → Staging → Core DWH → Data Marts PySpark job."""

    traces_input_path: str
    warehouse_dir: str = "./spark_warehouse/dwh"
    sla_p99_ms: float = 250.0
    error_rate_threshold: float = 0.01
    skew_ratio_threshold: float = 3.0


def run_dwh_star_schema_etl(spark, cfg: DataWarehouseETLConfig) -> dict:
    """
    Build star-schema fact & dimension tables + Data Marts matching Sim 5:
      - ``dim_service`` (node metadata & protocol)
      - ``dim_time`` (hourly calendar rollup)
      - ``fact_requests`` (partitioned by blueprint_id, event_date)
      - ``mart_sla_latency`` (p50/p95/p99, cache hit rate, error %, SLA flag)
      - ``mart_shard_skew`` (hot-key / partition skew detection for DB sharding)
    """
    from pyspark.sql import functions as F
    from pyspark.sql.window import Window

    schema = get_struct_type("system_design_traces")
    root = Path(cfg.warehouse_dir)

    raw_df = spark.read.schema(schema).option("multiLine", "true").json(cfg.traces_input_path)

    staging_df = (
        raw_df.dropDuplicates(["trace_id", "span_id"])
        .withColumn("event_date", F.to_date("event_time"))
        .withColumn("event_hour", F.date_trunc("hour", "event_time"))
        .withColumn("is_error", F.col("status_code") >= 500)
        .withColumn("is_client_err", (F.col("status_code") >= 400) & (F.col("status_code") < 500))
        .withColumn("cache_hit_num", F.when(F.col("cache_hit") == True, 1).otherwise(0))  # noqa: E712
        .cache()
    )

    dim_service = (
        staging_df.select("blueprint_id", "target_node", "node_kind", "protocol")
        .dropDuplicates()
        .withColumn("service_sk", F.monotonically_increasing_id())
    )
    dim_service.write.mode("overwrite").parquet(str(root / "dim_service"))

    dim_time = (
        staging_df.select("event_hour", "event_date")
        .dropDuplicates()
        .withColumn("hour_of_day", F.hour("event_hour"))
        .withColumn("day_of_week", F.dayofweek("event_date"))
    )
    dim_time.write.mode("overwrite").parquet(str(root / "dim_time"))

    fact_requests = staging_df.join(
        F.broadcast(dim_service),
        on=["blueprint_id", "target_node", "node_kind", "protocol"],
        how="left",
    )
    (
        fact_requests.write.mode("overwrite")
        .partitionBy("blueprint_id", "event_date")
        .parquet(str(root / "fact_requests"))
    )

    # Data Mart 1: SLA & Latency percentiles
    mart_sla = (
        staging_df.groupBy("blueprint_id", "target_node", "node_kind", "event_hour")
        .agg(
            F.count("*").alias("request_count"),
            F.round(F.sum("payload_bytes") / F.lit(1024.0 * 1024.0), 3).alias("traffic_mb"),
            F.round(F.avg("latency_ms"), 2).alias("avg_ms"),
            F.round(F.expr("percentile_approx(latency_ms, 0.50)"), 2).alias("p50_ms"),
            F.round(F.expr("percentile_approx(latency_ms, 0.95)"), 2).alias("p95_ms"),
            F.round(F.expr("percentile_approx(latency_ms, 0.99)"), 2).alias("p99_ms"),
            F.round(F.avg("cache_hit_num") * F.lit(100.0), 2).alias("cache_hit_pct"),
            F.round(
                F.sum(F.when(F.col("is_error"), 1).otherwise(0)) / F.count("*") * F.lit(100.0), 3
            ).alias("error_5xx_pct"),
        )
        .withColumn(
            "sla_breach",
            (F.col("p99_ms") > F.lit(cfg.sla_p99_ms))
            | (F.col("error_5xx_pct") > F.lit(cfg.error_rate_threshold * 100.0)),
        )
    )
    mart_sla.write.mode("overwrite").parquet(str(root / "mart_sla_latency"))

    # Data Mart 2: Shard Skew Detection
    shard_counts = (
        staging_df.filter(F.col("shard_key").isNotNull())
        .groupBy("blueprint_id", "target_node", "shard_key")
        .agg(F.count("*").alias("shard_rows"), F.sum("payload_bytes").alias("shard_bytes"))
    )
    w_node = Window.partitionBy("blueprint_id", "target_node")
    mart_skew = (
        shard_counts.withColumn("median_rows", F.expr("percentile_approx(shard_rows, 0.5)").over(w_node))
        .withColumn(
            "skew_ratio",
            F.round(F.col("shard_rows") / F.greatest(F.col("median_rows"), F.lit(1)), 2),
        )
        .withColumn("hot_shard_alert", F.col("skew_ratio") >= F.lit(cfg.skew_ratio_threshold))
        .orderBy(F.col("skew_ratio").desc())
    )
    mart_skew.write.mode("overwrite").parquet(str(root / "mart_shard_skew"))

    total = staging_df.count()
    breaches = mart_sla.filter(F.col("sla_breach")).count()
    hot_shards = mart_skew.filter(F.col("hot_shard_alert")).count()
    staging_df.unpersist()

    return {
        "total_spans": total,
        "sla_breach_windows": breaches,
        "hot_shards_detected": hot_shards,
        "warehouse_dir": str(root),
    }

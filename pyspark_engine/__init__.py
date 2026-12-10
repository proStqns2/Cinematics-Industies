"""
Cinematics Industries — Official Apache Spark™ / PySpark Engine Package.
https://spark.apache.org/

Provides production-ready PySpark pipelines for:
  1. Bronze → Silver → Gold kinematic & IoT telemetry ETL (batch + Structured Streaming)
  2. Distributed parametric sweeps & Monte-Carlo tolerance analysis on ISO 3952 mechanisms
  3. System Design distributed trace analytics & OLTP → OLAP Data Warehouse star-schema ETL
  4. MLlib predictive wear & latency anomaly detection pipelines
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Optional

__version__ = "2.0.0"
__all__ = [
    "SparkClusterConfig",
    "build_spark_session",
    "__version__",
]


@dataclass(frozen=True)
class SparkClusterConfig:
    """Declarative Apache Spark session configuration with AQE & Arrow tuning."""

    app_name: str = "CinematicsIndustries-PySpark"
    master: str = "local[*]"
    shuffle_partitions: int = 16
    executor_memory: str = "4g"
    driver_memory: str = "2g"
    executor_cores: int = 2
    enable_aqe: bool = True
    enable_skew_join: bool = True
    enable_arrow: bool = True
    auto_broadcast_join_bytes: int = 10 * 1024 * 1024  # 10 MB
    parquet_compression: str = "zstd"
    extra_conf: Optional[Dict[str, str]] = None


def build_spark_session(config: Optional[SparkClusterConfig] = None):
    """
    Create or retrieve a configured PySpark SparkSession.

    Requires ``pyspark>=3.5.0`` (``pip install -r pyspark_engine/requirements.txt``).
    Official documentation: https://spark.apache.org/docs/latest/api/python/
    """
    try:
        from pyspark.sql import SparkSession
    except ImportError as exc:
        raise ImportError(
            "PySpark is not installed. Run `pip install pyspark>=3.5.0` or use the "
            "official Docker image `docker run -it --rm spark:python3 /opt/spark/bin/pyspark`."
        ) from exc

    cfg = config or SparkClusterConfig()
    builder = (
        SparkSession.builder.appName(cfg.app_name)
        .master(cfg.master)
        .config("spark.sql.shuffle.partitions", str(cfg.shuffle_partitions))
        .config("spark.executor.memory", cfg.executor_memory)
        .config("spark.driver.memory", cfg.driver_memory)
        .config("spark.executor.cores", str(cfg.executor_cores))
        .config("spark.sql.adaptive.enabled", str(cfg.enable_aqe).lower())
        .config("spark.sql.adaptive.coalescePartitions.enabled", str(cfg.enable_aqe).lower())
        .config("spark.sql.adaptive.skewJoin.enabled", str(cfg.enable_skew_join).lower())
        .config("spark.sql.execution.arrow.pyspark.enabled", str(cfg.enable_arrow).lower())
        .config("spark.sql.autoBroadcastJoinThreshold", str(cfg.auto_broadcast_join_bytes))
        .config("spark.sql.parquet.compression.codec", cfg.parquet_compression)
        .config("spark.sql.ansi.enabled", "true")
        .config("spark.serializer", "org.apache.spark.serializer.KryoSerializer")
    )
    if cfg.extra_conf:
        for key, value in cfg.extra_conf.items():
            builder = builder.config(key, value)

    session = builder.getOrCreate()
    session.sparkContext.setLogLevel("WARN")
    return session

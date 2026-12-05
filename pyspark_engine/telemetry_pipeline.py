"""
Medallion Telemetry Pipeline (Bronze → Silver → Gold) using Apache Spark / PySpark.

Supports both batch processing (CSV/JSON/Parquet exported from Cinematics Industries)
and Structured Streaming with event-time watermarks & sliding windows.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from .schemas import get_struct_type


@dataclass
class TelemetryPipelineConfig:
    """I/O paths and signal-processing parameters for kinematic telemetry ETL."""

    input_path: str
    input_format: str = "json"  # json | csv | parquet
    output_base_dir: str = "./spark_warehouse/telemetry"
    output_format: str = "parquet"  # parquet | delta | orc
    dt_seconds: float = 0.02
    default_mass_kg: float = 1.25
    default_inertia_kg_m2: float = 0.0085
    speed_alert_mm_s: float = 850.0
    temp_alert_c: float = 85.0
    watermark_delay: str = "10 seconds"
    window_duration: str = "5 seconds"
    slide_duration: str = "1 second"


def run_batch_telemetry_medallion(spark, cfg: TelemetryPipelineConfig) -> dict:
    """
    Execute a full Bronze → Silver → Gold Medallion pipeline on kinematic telemetry.

    Bronze:
        Raw ingestion with strict schema validation and ingestion timestamp.
    Silver:
        Deduplication, finite-difference velocity/acceleration when missing,
        mechanical power P = |C * omega|, kinetic energy E_c, and quality flags.
    Gold:
        Per-joint KPI aggregations (peak velocity, RMS acceleration, duty factor,
        thermal peak, p95 force, wear index) partitioned by ``project_id``.
    """
    from pyspark.sql import functions as F
    from pyspark.sql.window import Window

    schema = get_struct_type("kinematic_telemetry")
    out_root = Path(cfg.output_base_dir)
    bronze_dir = str(out_root / "bronze")
    silver_dir = str(out_root / "silver")
    gold_dir = str(out_root / "gold")

    # ── 1. BRONZE ────────────────────────────────────────────────────────────
    reader = spark.read.schema(schema)
    if cfg.input_format == "csv":
        raw_df = reader.option("header", "true").csv(cfg.input_path)
    elif cfg.input_format == "parquet":
        raw_df = spark.read.parquet(cfg.input_path)
    else:
        raw_df = reader.option("multiLine", "true").json(cfg.input_path)

    bronze_df = (
        raw_df.withColumn("_ingested_at", F.current_timestamp())
        .withColumn("_source_file", F.input_file_name())
        .withColumn("event_time", F.to_timestamp(F.col("timestamp_ms") / F.lit(1000.0)))
    )
    bronze_count = bronze_df.count()
    (
        bronze_df.write.mode("overwrite")
        .format(cfg.output_format)
        .partitionBy("project_id")
        .save(bronze_dir)
    )

    # ── 2. SILVER ────────────────────────────────────────────────────────────
    w_joint = Window.partitionBy("project_id", "joint_id").orderBy("step_index")
    w_roll5 = w_joint.rowsBetween(-2, 2)

    dx = F.col("pos_x_mm") - F.lag("pos_x_mm", 1).over(w_joint)
    dy = F.col("pos_y_mm") - F.lag("pos_y_mm", 1).over(w_joint)
    dz = F.col("pos_z_mm") - F.lag("pos_z_mm", 1).over(w_joint)
    dt_col = F.coalesce(
        (F.col("timestamp_ms") - F.lag("timestamp_ms", 1).over(w_joint)) / F.lit(1000.0),
        F.lit(cfg.dt_seconds),
    )
    safe_dt = F.when(dt_col > F.lit(1e-6), dt_col).otherwise(F.lit(cfg.dt_seconds))
    derived_vel = F.sqrt(dx * dx + dy * dy + dz * dz) / safe_dt

    silver_step1 = (
        bronze_df.dropDuplicates(["project_id", "joint_id", "step_index"])
        .filter(F.col("pos_x_mm").isNotNull() & F.col("pos_y_mm").isNotNull())
        .withColumn("vel_calc_mm_s", F.coalesce(F.col("vel_mm_s"), derived_vel, F.lit(0.0)))
        .withColumn("vel_smooth_mm_s", F.avg("vel_calc_mm_s").over(w_roll5))
    )

    derived_acc = (F.col("vel_calc_mm_s") - F.lag("vel_calc_mm_s", 1).over(w_joint)) / safe_dt
    vel_m_s = F.col("vel_calc_mm_s") / F.lit(1000.0)
    omega = F.coalesce(F.col("omega_rad_s"), F.lit(0.0))
    torque = F.coalesce(F.col("torque_nm"), F.lit(0.0))
    force = F.coalesce(F.col("reaction_force_n"), F.lit(0.0))
    temp = F.coalesce(F.col("temperature_c"), F.lit(25.0))

    silver_df = (
        silver_step1.withColumn("acc_calc_mm_s2", F.coalesce(F.col("acc_mm_s2"), derived_acc, F.lit(0.0)))
        .withColumn("power_watts", F.abs(torque * omega) + F.abs(force * vel_m_s))
        .withColumn(
            "kinetic_energy_j",
            F.lit(0.5 * cfg.default_mass_kg) * vel_m_s * vel_m_s
            + F.lit(0.5 * cfg.default_inertia_kg_m2) * omega * omega,
        )
        .withColumn("pv_wear_factor", F.abs(force) * F.abs(vel_m_s))
        .withColumn(
            "alert_flag",
            (F.col("vel_calc_mm_s") > F.lit(cfg.speed_alert_mm_s))
            | (temp > F.lit(cfg.temp_alert_c)),
        )
        .cache()
    )
    silver_count = silver_df.count()
    (
        silver_df.write.mode("overwrite")
        .format(cfg.output_format)
        .partitionBy("project_id", "joint_type")
        .save(silver_dir)
    )

    # ── 3. GOLD ──────────────────────────────────────────────────────────────
    gold_df = (
        silver_df.groupBy("project_id", "joint_id", "joint_type", "solid_1", "solid_2")
        .agg(
            F.count("*").alias("samples"),
            F.round(F.avg("vel_calc_mm_s"), 3).alias("avg_vel_mm_s"),
            F.round(F.max("vel_calc_mm_s"), 3).alias("peak_vel_mm_s"),
            F.round(F.sqrt(F.avg(F.pow(F.col("acc_calc_mm_s2"), 2))), 3).alias("rms_acc_mm_s2"),
            F.round(F.max(F.abs(F.col("acc_calc_mm_s2"))), 3).alias("peak_acc_mm_s2"),
            F.round(F.avg("power_watts"), 3).alias("avg_power_w"),
            F.round(F.max("power_watts"), 3).alias("peak_power_w"),
            F.round(F.expr("percentile_approx(reaction_force_n, 0.95)"), 2).alias("p95_force_n"),
            F.round(F.max("temperature_c"), 2).alias("max_temp_c"),
            F.round(F.sum("pv_wear_factor") * F.lit(cfg.dt_seconds), 4).alias("cumulative_pv_j"),
            F.sum(F.when(F.col("alert_flag"), 1).otherwise(0)).alias("alert_count"),
        )
        .withColumn(
            "health_status",
            F.when(F.col("alert_count") == 0, F.lit("NOMINAL"))
            .when(F.col("alert_count") <= 3, F.lit("WATCH"))
            .otherwise(F.lit("CRITICAL")),
        )
        .orderBy(F.col("peak_power_w").desc())
    )
    gold_count = gold_df.count()
    (
        gold_df.write.mode("overwrite")
        .format(cfg.output_format)
        .partitionBy("project_id")
        .save(gold_dir)
    )
    silver_df.unpersist()

    return {
        "bronze_rows": bronze_count,
        "silver_rows": silver_count,
        "gold_rows": gold_count,
        "bronze_path": bronze_dir,
        "silver_path": silver_dir,
        "gold_path": gold_dir,
    }


def build_kafka_streaming_query(
    spark,
    bootstrap_servers: str,
    topic: str,
    checkpoint_dir: str,
    sink_path: Optional[str] = None,
    cfg: Optional[TelemetryPipelineConfig] = None,
):
    """
    Configure an Apache Spark Structured Streaming query ingesting JSON kinematic
    telemetry from Apache Kafka with event-time watermarking & sliding windows.
    """
    from pyspark.sql import functions as F

    c = cfg or TelemetryPipelineConfig(input_path=topic)
    schema = get_struct_type("kinematic_telemetry")

    kafka_df = (
        spark.readStream.format("kafka")
        .option("kafka.bootstrap.servers", bootstrap_servers)
        .option("subscribe", topic)
        .option("startingOffsets", "latest")
        .option("failOnDataLoss", "false")
        .load()
    )

    parsed_df = (
        kafka_df.select(F.from_json(F.col("value").cast("string"), schema).alias("d"))
        .select("d.*")
        .withColumn("event_time", F.to_timestamp(F.col("timestamp_ms") / F.lit(1000.0)))
        .withWatermark("event_time", c.watermark_delay)
    )

    windowed_df = (
        parsed_df.groupBy(
            F.window(F.col("event_time"), c.window_duration, c.slide_duration),
            F.col("project_id"),
            F.col("joint_id"),
        )
        .agg(
            F.count("*").alias("sample_count"),
            F.avg("vel_mm_s").alias("avg_vel_mm_s"),
            F.max("vel_mm_s").alias("max_vel_mm_s"),
            F.max("temperature_c").alias("max_temp_c"),
            F.avg("torque_nm").alias("avg_torque_nm"),
        )
        .select(
            F.col("window.start").alias("window_start"),
            F.col("window.end").alias("window_end"),
            "project_id",
            "joint_id",
            "sample_count",
            "avg_vel_mm_s",
            "max_vel_mm_s",
            "max_temp_c",
            "avg_torque_nm",
        )
    )

    if sink_path:
        return (
            windowed_df.writeStream.format("parquet")
            .outputMode("append")
            .option("path", sink_path)
            .option("checkpointLocation", checkpoint_dir)
            .trigger(processingTime="2 seconds")
            .start()
        )
    return (
        windowed_df.writeStream.format("console")
        .outputMode("update")
        .option("truncate", "false")
        .option("checkpointLocation", checkpoint_dir)
        .start()
    )

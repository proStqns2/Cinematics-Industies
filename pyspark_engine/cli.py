"""
CLI entrypoint for running Cinematics Industries PySpark jobs locally or on a cluster.

Usage:
    spark-submit pyspark_engine/cli.py telemetry --input telemetry.json --format json
    spark-submit pyspark_engine/cli.py grashof-sweep --ground 140 --out ./out/grashof
    spark-submit pyspark_engine/cli.py dwh-etl --input traces.json --out ./out/dwh
    spark-submit pyspark_engine/cli.py inspect-project --input my_mechanism.json
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import SparkClusterConfig, build_spark_session
from .mechanism_analyzer import analyze_exported_project_json, run_four_bar_grashof_sweep
from .system_design_etl import DataWarehouseETLConfig, run_dwh_star_schema_etl
from .telemetry_pipeline import TelemetryPipelineConfig, run_batch_telemetry_medallion


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="cinematics-pyspark",
        description="Cinematics Industries — Apache Spark / PySpark Engineering Runner",
    )
    parser.add_argument("--master", default="local[*]", help="Spark master URL (default: local[*])")
    parser.add_argument("--partitions", type=int, default=16, help="Shuffle partitions")
    parser.add_argument("--no-aqe", action="store_true", help="Disable Adaptive Query Execution")

    sub = parser.add_subparsers(dest="command", required=True)

    p_tel = sub.add_parser("telemetry", help="Run Bronze→Silver→Gold kinematic telemetry ETL")
    p_tel.add_argument("--input", required=True, help="Path to CSV/JSON/Parquet telemetry")
    p_tel.add_argument("--format", default="json", choices=["json", "csv", "parquet"])
    p_tel.add_argument("--out", default="./spark_warehouse/telemetry")

    p_gra = sub.add_parser("grashof-sweep", help="Distributed 4R Grashof parametric sweep")
    p_gra.add_argument("--ground", type=float, default=140.0)
    p_gra.add_argument("--out", default="./spark_warehouse/grashof")
    p_gra.add_argument("--top", type=int, default=15)

    p_dwh = sub.add_parser("dwh-etl", help="System Design OLTP→OLAP Data Warehouse ETL")
    p_dwh.add_argument("--input", required=True, help="Path to distributed trace JSON")
    p_dwh.add_argument("--out", default="./spark_warehouse/dwh")
    p_dwh.add_argument("--sla-p99", type=float, default=250.0)

    p_prj = sub.add_parser("inspect-project", help="Analyze exported MechaProject JSON")
    p_prj.add_argument("--input", required=True, help="Path to exported .json mechanism")

    return parser.parse_args()


def main() -> None:
    args = parse_args()
    cfg = SparkClusterConfig(
        master=args.master,
        shuffle_partitions=args.partitions,
        enable_aqe=not args.no_aqe,
    )
    spark = build_spark_session(cfg)
    try:
        if args.command == "telemetry":
            res = run_batch_telemetry_medallion(
                spark,
                TelemetryPipelineConfig(
                    input_path=args.input,
                    input_format=args.format,
                    output_base_dir=args.out,
                ),
            )
            print(json.dumps(res, indent=2))
        elif args.command == "grashof-sweep":
            df = run_four_bar_grashof_sweep(spark, ground_mm=args.ground)
            df.write.mode("overwrite").parquet(args.out)
            df.orderBy("rank_in_class", "grashof_class").show(args.top, truncate=False)
        elif args.command == "dwh-etl":
            res = run_dwh_star_schema_etl(
                spark,
                DataWarehouseETLConfig(
                    traces_input_path=args.input,
                    warehouse_dir=args.out,
                    sla_p99_ms=args.sla_p99,
                ),
            )
            print(json.dumps(res, indent=2))
        elif args.command == "inspect-project":
            payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
            res = analyze_exported_project_json(spark, payload)
            print(json.dumps(res, indent=2, ensure_ascii=False))
    finally:
        spark.stop()


if __name__ == "__main__":
    main()

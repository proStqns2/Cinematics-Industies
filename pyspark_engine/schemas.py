"""
Strict PySpark SQL StructType schemas matching Cinematics Industries Studio v2 exports.

Compatible with JSON / Parquet / CSV / Kafka sources generated from:
  - ISO 3952 Kinematic Workshop (solids, joints, live trajectory telemetry)
  - SysML Workshops (req, bdd, ibd)
  - System Design Studio 2D & 3D (distributed service traces & OLTP/OLAP events)
"""

from __future__ import annotations

from typing import Any, Dict, List


SCHEMA_REGISTRY_META: Dict[str, List[Dict[str, Any]]] = {
    "kinematic_telemetry": [
        {"name": "project_id", "type": "string", "nullable": False},
        {"name": "timestamp_ms", "type": "long", "nullable": False},
        {"name": "step_index", "type": "integer", "nullable": False},
        {"name": "input_param", "type": "double", "nullable": False},
        {"name": "joint_id", "type": "string", "nullable": False},
        {"name": "joint_type", "type": "string", "nullable": False},
        {"name": "solid_1", "type": "string", "nullable": False},
        {"name": "solid_2", "type": "string", "nullable": False},
        {"name": "pos_x_mm", "type": "double", "nullable": False},
        {"name": "pos_y_mm", "type": "double", "nullable": False},
        {"name": "pos_z_mm", "type": "double", "nullable": False},
        {"name": "vel_mm_s", "type": "double", "nullable": True},
        {"name": "acc_mm_s2", "type": "double", "nullable": True},
        {"name": "omega_rad_s", "type": "double", "nullable": True},
        {"name": "torque_nm", "type": "double", "nullable": True},
        {"name": "reaction_force_n", "type": "double", "nullable": True},
        {"name": "temperature_c", "type": "double", "nullable": True},
    ],
    "iso_joints": [
        {"name": "project_id", "type": "string", "nullable": False},
        {"name": "joint_id", "type": "string", "nullable": False},
        {"name": "name", "type": "string", "nullable": False},
        {"name": "joint_type", "type": "string", "nullable": False},
        {"name": "solid_1", "type": "string", "nullable": False},
        {"name": "solid_2", "type": "string", "nullable": False},
        {"name": "axis", "type": "string", "nullable": False},
        {"name": "ddl", "type": "integer", "nullable": False},
        {"name": "static_unknowns", "type": "integer", "nullable": False},
        {"name": "pitch_mm", "type": "double", "nullable": True},
        {"name": "gear_ratio", "type": "double", "nullable": True},
        {"name": "confidence", "type": "double", "nullable": True},
    ],
    "system_design_traces": [
        {"name": "trace_id", "type": "string", "nullable": False},
        {"name": "span_id", "type": "string", "nullable": False},
        {"name": "event_time", "type": "timestamp", "nullable": False},
        {"name": "blueprint_id", "type": "string", "nullable": False},
        {"name": "source_node", "type": "string", "nullable": False},
        {"name": "target_node", "type": "string", "nullable": False},
        {"name": "node_kind", "type": "string", "nullable": False},
        {"name": "protocol", "type": "string", "nullable": False},
        {"name": "shard_key", "type": "string", "nullable": True},
        {"name": "latency_ms", "type": "double", "nullable": False},
        {"name": "payload_bytes", "type": "long", "nullable": False},
        {"name": "status_code", "type": "integer", "nullable": False},
        {"name": "cache_hit", "type": "boolean", "nullable": True},
        {"name": "region", "type": "string", "nullable": True},
    ],
    "sysml_requirements": [
        {"name": "project_id", "type": "string", "nullable": False},
        {"name": "req_id", "type": "string", "nullable": False},
        {"name": "title", "type": "string", "nullable": False},
        {"name": "category", "type": "string", "nullable": False},
        {"name": "priority", "type": "string", "nullable": False},
        {"name": "target_value", "type": "double", "nullable": True},
        {"name": "measured_value", "type": "double", "nullable": True},
        {"name": "unit", "type": "string", "nullable": True},
        {"name": "verified", "type": "boolean", "nullable": False},
    ],
}


def get_struct_type(schema_name: str):
    """Build a real ``pyspark.sql.types.StructType`` for a registered schema."""
    from pyspark.sql.types import (
        BooleanType,
        DoubleType,
        IntegerType,
        LongType,
        StringType,
        StructField,
        StructType,
        TimestampType,
    )

    type_map = {
        "string": StringType(),
        "integer": IntegerType(),
        "long": LongType(),
        "double": DoubleType(),
        "boolean": BooleanType(),
        "timestamp": TimestampType(),
    }
    if schema_name not in SCHEMA_REGISTRY_META:
        available = ", ".join(sorted(SCHEMA_REGISTRY_META))
        raise KeyError(f"Unknown schema '{schema_name}'. Available: {available}")

    fields = [
        StructField(col["name"], type_map[col["type"]], bool(col["nullable"]))
        for col in SCHEMA_REGISTRY_META[schema_name]
    ]
    return StructType(fields)


def to_ddl_string(schema_name: str) -> str:
    """Return an ANSI Spark SQL DDL string for use in CREATE TABLE / from_json."""
    if schema_name not in SCHEMA_REGISTRY_META:
        raise KeyError(f"Unknown schema '{schema_name}'")
    parts = []
    for col in SCHEMA_REGISTRY_META[schema_name]:
        null_sql = "" if col["nullable"] else " NOT NULL"
        parts.append(f"`{col['name']}` {col['type'].upper()}{null_sql}")
    return ", ".join(parts)

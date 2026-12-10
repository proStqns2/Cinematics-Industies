"""
Apache Spark MLlib Predictive Wear & Anomaly Detection Pipeline.

Uses official ``pyspark.ml`` estimators & evaluators:
  - VectorAssembler + StandardScaler
  - KMeans clustering for operating-regime discovery
  - RandomForestRegressor for torque / latency prediction (aligned with spark.apache.org example)
  - Z-score & cluster-distance anomaly scoring
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List


@dataclass
class MLAnomalyConfig:
    """Hyperparameters for MLlib KMeans + RandomForestRegressor training."""

    feature_cols: List[str] = field(
        default_factory=lambda: [
            "vel_calc_mm_s",
            "acc_calc_mm_s2",
            "power_watts",
            "reaction_force_n",
            "temperature_c",
        ]
    )
    label_col: str = "torque_nm"
    kmeans_k: int = 4
    rf_num_trees: int = 80
    rf_max_depth: int = 8
    train_ratio: float = 0.8
    seed: int = 42
    z_threshold: float = 3.0


def train_and_score_anomalies(spark, df, cfg: MLAnomalyConfig | None = None) -> Dict[str, object]:
    """
    Fit an unsupervised KMeans regime model and a supervised RandomForestRegressor
    using official ``pyspark.ml.Pipeline``, returning metrics and scored DataFrame.
    """
    from pyspark.ml import Pipeline
    from pyspark.ml.clustering import KMeans
    from pyspark.ml.evaluation import ClusteringEvaluator, RegressionEvaluator
    from pyspark.ml.feature import StandardScaler, VectorAssembler
    from pyspark.ml.regression import RandomForestRegressor
    from pyspark.sql import functions as F

    c = cfg or MLAnomalyConfig()
    clean_df = df.na.fill(0.0, subset=c.feature_cols + [c.label_col])

    assembler = VectorAssembler(
        inputCols=c.feature_cols, outputCol="raw_features", handleInvalid="skip"
    )
    scaler = StandardScaler(
        inputCol="raw_features", outputCol="features", withMean=True, withStd=True
    )
    kmeans = KMeans(k=c.kmeans_k, seed=c.seed, featuresCol="features", predictionCol="regime_id")
    rf = RandomForestRegressor(
        featuresCol="features",
        labelCol=c.label_col,
        predictionCol="predicted_label",
        numTrees=c.rf_num_trees,
        maxDepth=c.rf_max_depth,
        seed=c.seed,
    )

    train_df, test_df = clean_df.randomSplit([c.train_ratio, 1.0 - c.train_ratio], seed=c.seed)
    pipeline = Pipeline(stages=[assembler, scaler, kmeans, rf])
    model = pipeline.fit(train_df)

    scored = model.transform(test_df)
    reg_eval_rmse = RegressionEvaluator(
        labelCol=c.label_col, predictionCol="predicted_label", metricName="rmse"
    )
    reg_eval_r2 = RegressionEvaluator(
        labelCol=c.label_col, predictionCol="predicted_label", metricName="r2"
    )
    clu_eval = ClusteringEvaluator(
        featuresCol="features", predictionCol="regime_id", metricName="silhouette"
    )

    residual_df = scored.withColumn("residual", F.abs(F.col(c.label_col) - F.col("predicted_label")))
    stats = residual_df.agg(
        F.avg("residual").alias("mu"), F.stddev_pop("residual").alias("sigma")
    ).collect()[0]
    mu = float(stats["mu"] or 0.0)
    sigma = max(float(stats["sigma"] or 0.0), 1e-6)

    flagged_df = residual_df.withColumn(
        "anomaly_zscore", F.round((F.col("residual") - F.lit(mu)) / F.lit(sigma), 3)
    ).withColumn("is_anomaly", F.col("anomaly_zscore") >= F.lit(c.z_threshold))

    return {
        "rmse": round(float(reg_eval_rmse.evaluate(scored)), 4),
        "r2": round(float(reg_eval_r2.evaluate(scored)), 4),
        "silhouette": round(float(clu_eval.evaluate(scored)), 4),
        "anomaly_count": int(flagged_df.filter(F.col("is_anomaly")).count()),
        "test_rows": int(scored.count()),
        "model": model,
        "scored_df": flagged_df,
    }

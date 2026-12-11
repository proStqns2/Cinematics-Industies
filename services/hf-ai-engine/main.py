"""Authenticated SI-Studio inference worker.

GraphPFN is implemented against the public `yandex-research/graphpfn` Python API.
TRELLIS.2 and WorldDiT are deliberately not reported as available here until their
upstream runtime adapters can be installed and exercised; this service never returns
fabricated model output for either capability.
"""
from __future__ import annotations

import hmac
import os
from typing import Literal

import numpy as np
import torch
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, model_validator
from starlette.concurrency import run_in_threadpool

app = FastAPI(title="SI-Studio HF AI Engine", version="0.1.0", docs_url=None, redoc_url=None)


class NodeInput(BaseModel):
    id: str = Field(min_length=1, max_length=128)
    features: list[float] = Field(min_length=1, max_length=128)


class EdgeInput(BaseModel):
    source: str = Field(min_length=1, max_length=128)
    target: str = Field(min_length=1, max_length=128)


class GraphPfnInput(BaseModel):
    taskType: Literal["binclass", "multiclass", "regression"]
    nodes: list[NodeInput] = Field(min_length=2, max_length=5000)
    edges: list[EdgeInput] = Field(max_length=50000)
    targets: list[float | None] = Field(min_length=2, max_length=5000)
    trainIndices: list[int] = Field(min_length=1, max_length=5000)

    @model_validator(mode="after")
    def validate_graph(self):
        if len(self.targets) != len(self.nodes):
            raise ValueError("targets doit contenir une entrée par nœud.")
        ids = [node.id for node in self.nodes]
        if len(set(ids)) != len(ids):
            raise ValueError("Les identifiants de nœuds doivent être uniques.")
        width = len(self.nodes[0].features)
        if any(len(node.features) != width for node in self.nodes):
            raise ValueError("Toutes les features doivent avoir la même dimension.")
        known = set(ids)
        if any(edge.source not in known or edge.target not in known for edge in self.edges):
            raise ValueError("Une arête référence un nœud inconnu.")
        if len(set(self.trainIndices)) != len(self.trainIndices):
            raise ValueError("trainIndices ne peut pas contenir de doublons.")
        for index in self.trainIndices:
            if index < 0 or index >= len(self.nodes) or self.targets[index] is None:
                raise ValueError("Chaque index d’entraînement doit viser une cible étiquetée.")
        if self.taskType == "binclass":
            labels = {self.targets[index] for index in self.trainIndices}
            if not labels.issubset({0, 1}) or len(labels) < 2:
                raise ValueError("binclass exige des cibles d’entraînement 0 et 1.")
        if self.taskType == "multiclass":
            labels = {self.targets[index] for index in self.trainIndices}
            if len(labels) < 2:
                raise ValueError("multiclass exige au moins deux classes d’entraînement.")
        return self


async def require_worker_token(authorization: str | None = Header(default=None)) -> None:
    configured = os.environ.get("HF_WORKER_API_TOKEN", "").strip()
    if not configured:
        raise HTTPException(status_code=503, detail="HF_WORKER_API_TOKEN is not configured; inference is disabled.")
    supplied = authorization or ""
    expected = f"Bearer {configured}"
    if not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Worker authentication failed.")


@app.get("/health")
def health():
    try:
        import graphpfn  # noqa: F401
        graphpfn_available = True
    except Exception:
        graphpfn_available = False
    return {
        "ok": True,
        "service": "si-studio-hf-ai-engine",
        "graphpfnAvailable": graphpfn_available,
        "cudaAvailable": bool(torch.cuda.is_available()),
        "supportedOperations": ["graphpfn"] if graphpfn_available else [],
        "unsupportedOperations": ["trellis2", "worlddit"],
        "authConfigured": bool(os.environ.get("HF_WORKER_API_TOKEN", "").strip()),
        "graphModelReference": "https://github.com/yandex-research/graphpfn",
    }


def _predict_graphpfn(payload: GraphPfnInput) -> dict:
    if not torch.cuda.is_available():
        raise HTTPException(status_code=503, detail="GraphPFN nécessite ici un runtime CUDA; aucune sortie heuristique n’est substituée.")

    try:
        import dgl
        from graphpfn import GraphDataset, predict_icl
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Dépendances GraphPFN indisponibles: {type(exc).__name__}.") from exc

    node_index = {node.id: index for index, node in enumerate(payload.nodes)}
    source = [node_index[edge.source] for edge in payload.edges]
    target = [node_index[edge.target] for edge in payload.edges]
    graph = dgl.graph((torch.tensor(source, dtype=torch.int64), torch.tensor(target, dtype=torch.int64)), num_nodes=len(payload.nodes))
    feature_matrix = np.asarray([node.features for node in payload.nodes], dtype=np.float32)
    target_values = np.asarray([np.nan if value is None else value for value in payload.targets], dtype=np.float32)
    train_mask = np.zeros(len(payload.nodes), dtype=bool)
    train_mask[payload.trainIndices] = True
    empty_mask = np.zeros(len(payload.nodes), dtype=bool)

    dataset = GraphDataset(
        name="si-studio-engineering-graph",
        graph=graph,
        features={"num": feature_matrix},
        targets=target_values,
        masks={"train": train_mask, "val": empty_mask.copy(), "test": ~train_mask},
        task_type=payload.taskType,
    )
    device = os.environ.get("HF_GRAPH_DEVICE", "cuda:0").strip() or "cuda:0"
    try:
        predictions = predict_icl(dataset=dataset, device=device)
    except Exception as exc:
        # The inference exception is surfaced without serializing inputs, tokens, or traces.
        raise HTTPException(status_code=502, detail=f"GraphPFN inference failed: {type(exc).__name__}.") from exc

    prediction_array = np.asarray(predictions)
    if prediction_array.shape[0] != len(payload.nodes):
        raise HTTPException(status_code=502, detail="GraphPFN returned an unexpected node count.")
    def json_safe(value):
        if isinstance(value, list):
            return [json_safe(item) for item in value]
        scalar = float(value)
        return scalar if np.isfinite(scalar) else None

    safe_predictions = json_safe(prediction_array.tolist())
    return {
        "ok": True,
        "engine": "GraphPFN",
        "modelReference": "https://github.com/yandex-research/graphpfn",
        "taskType": payload.taskType,
        "nodeIds": [node.id for node in payload.nodes],
        "predictions": safe_predictions,
        "trainingNodeCount": int(train_mask.sum()),
        "note": "Predictions are task-specific model outputs, not engineering failure probabilities unless the training labels encode that target.",
    }


@app.post("/graphpfn", dependencies=[Depends(require_worker_token)])
async def graphpfn_inference(payload: GraphPfnInput):
    return await run_in_threadpool(_predict_graphpfn, payload)


@app.post("/trellis2", dependencies=[Depends(require_worker_token)])
def trellis_unavailable():
    raise HTTPException(status_code=501, detail="TRELLIS.2 adapter is not installed in this worker; no 3D result was fabricated.")


@app.post("/worlddit", dependencies=[Depends(require_worker_token)])
def worlddit_unavailable():
    raise HTTPException(status_code=501, detail="WorldDiT adapter is not installed in this worker; no action trajectory was fabricated.")

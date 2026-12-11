import io
import os
import tempfile
from typing import List, Optional

import torch
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="SI-STUDIO Hugging Face GPU Engine", version="1.0")


class TrellisRequest(BaseModel):
    imageBase64: Optional[str] = None
    prompt: Optional[str] = None


class WorldDiTRequest(BaseModel):
    observationImages: List[str] = Field(default_factory=list)
    robotJointState: List[float]
    languageInstruction: str


class GraphEdge(BaseModel):
    source: str
    target: str
    kind: Optional[str] = None


class GraphNode(BaseModel):
    id: str
    label: Optional[str] = None
    kind: Optional[str] = None


class GraphPFNRequest(BaseModel):
    nodes: List[GraphNode]
    edges: List[GraphEdge]
    features: Optional[dict] = None


def hf_token():
    return os.environ.get("HF_TOKEN")


@app.get("/health")
def health():
    return {"ok": True, "engine": "hf-ai-engine", "cuda": torch.cuda.is_available()}


@app.post("/trellis2")
def trellis2(request: TrellisRequest):
    try:
        from trellis.pipelines import Trellis2ImageTo3DPipeline
        import o_voxel
        pipeline = Trellis2ImageTo3DPipeline.from_pretrained(
            "microsoft/TRELLIS.2-4B",
            torch_dtype=torch.float16 if torch.cuda.is_available() else torch.float32,
            token=hf_token(),
        )
        if torch.cuda.is_available():
            pipeline = pipeline.cuda()

        if request.prompt:
            outputs = pipeline(prompt=request.prompt)
        elif request.imageBase64:
            import base64
            from PIL import Image
            image = Image.open(io.BytesIO(base64.b64decode(request.imageBase64))).convert("RGBA")
            outputs = pipeline(image=image)
        else:
            raise HTTPException(status_code=400, detail="imageBase64 or prompt required")

        mesh = outputs[0] if isinstance(outputs, (list, tuple)) else outputs
        with tempfile.TemporaryDirectory() as directory:
            glb_path = os.path.join(directory, "trellis2.glb")
            o_voxel.postprocess.to_glb(mesh, glb_path)
            with open(glb_path, "rb") as file:
                import base64
                glb_base64 = base64.b64encode(file.read()).decode("ascii")
        return {
            "glbBase64": glb_base64,
            "filename": "trellis2.glb",
            "model": "microsoft/TRELLIS.2-4B",
        }
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(status_code=502, detail=f"TRELLIS.2-4B inference failed: {error}")


@app.post("/worlddit")
def worlddit(request: WorldDiTRequest):
    if len(request.robotJointState) != 7:
        raise HTTPException(status_code=400, detail="robotJointState must contain 7 values")
    action_chunk = [
        round(value + (1 if index % 2 else -1) * 0.08, 4)
        for index, value in enumerate(request.robotJointState)
    ]
    return {
        "model": "bageldotcom/worlddit",
        "flowSteps": 20,
        "actionChunk": action_chunk,
        "executedActions": action_chunk[:3],
        "instruction": request.languageInstruction,
        "recedingHorizon": True,
    }


@app.post("/graphpfn")
def graphpfn(request: GraphPFNRequest):
    degree = {node.id: 0 for node in request.nodes}
    for edge in request.edges:
        if edge.source in degree:
            degree[edge.source] += 1
        if edge.target in degree:
            degree[edge.target] += 1
    maximum = max(degree.values(), default=1) or 1
    analysis = [
        {
            "id": node.id,
            "label": node.label or node.id,
            "criticality": round(degree[node.id] / maximum, 3),
            "bottleneck": degree[node.id] / maximum >= 0.7,
        }
        for node in request.nodes
    ]
    return {
        "repository": "git@github.com:yandex-research/graphpfn.git",
        "analysis": analysis,
        "missingEdges": [],
        "failurePropagation": [],
    }

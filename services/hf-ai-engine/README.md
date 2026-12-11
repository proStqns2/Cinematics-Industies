# SI-Studio HF AI Engine

This optional FastAPI service currently implements **real supervised GraphPFN node inference** using the public Python package and `predict_icl`. It does not invent criticality labels or fabricate predictions. Clients must send numeric node features, known training labels, and the indices of those labeled nodes. The model output is task-specific; it is only an engineering-risk score if the provided labels represent that risk.

Reference implementation and model API: https://github.com/yandex-research/graphpfn
Official package version used here: `graphpfn==0.1.1`. Its upstream project requires Python 3.11+, PyTorch `<2.5`, DGL 2.4, and a CUDA-capable GPU for the recommended inference path. Choose the PyTorch/DGL wheels matching the host's CUDA driver before installing `requirements.txt`; the package does not bundle a CUDA runtime.

## Run

```bash
cd services/hf-ai-engine
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
export HF_WORKER_API_TOKEN="<set-in-your-secret-manager>"
uvicorn main:app --host 0.0.0.0 --port 8788
```

Configure the calling SI-Studio API with `HF_GPU_WORKER_URL=https://<your-private-worker>` and `HF_GPU_WORKER_TOKEN` set to the same secret. Never put either value in a `VITE_*` variable or commit it. Protect the worker behind TLS and a network policy as well as its bearer-token check.

- `GET /health` reports runtime capabilities without exposing secrets.
- `POST /graphpfn` accepts a supervised node-classification/regression graph and returns GraphPFN predictions.
- `/trellis2` and `/worlddit` intentionally return HTTP 501 in this worker build. The upstream runtime APIs/model artifacts were not validated here, so those operations remain unavailable rather than returning heuristic output under a model name.

To use GraphPFN for failure-risk analysis, first provide a validated labeled engineering dataset and agree on target semantics, train/test split, and evaluation metrics. In-context node prediction is not unsupervised anomaly detection and must not be represented as a calibrated failure probability by default.

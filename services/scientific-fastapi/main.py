"""
SI-STUDIO — Microservice Scientifique Python (FastAPI + NumPy + SciPy + SymPy + OpenCASCADE optionnel)
Développement de RYAD YAZIDI

Démarrage :
  pip install -r requirements.txt
  uvicorn main:app --host 0.0.0.0 --port 8790
"""

from __future__ import annotations

import math
from typing import Any, Literal

try:
    import numpy as np
except ImportError:  # pragma: no cover
    np = None  # type: ignore[assignment]

try:
    from scipy.optimize import fsolve
except ImportError:  # pragma: no cover
    fsolve = None  # type: ignore[assignment]

try:
    import sympy as sp
except ImportError:  # pragma: no cover
    sp = None  # type: ignore[assignment]

try:
    import OCP  # type: ignore[import-not-found]
    HAS_OPENCASCADE = True
    _ = OCP
except ImportError:
    HAS_OPENCASCADE = False

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(
    title="SI-Studio Scientific Engine",
    version="1.0.0",
    description="Solveurs NumPy / SciPy / SymPy & passerelle CAO Open CASCADE pour SI-Studio Core.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RankSvdRequest(BaseModel):
    matrix: list[list[float]] = Field(..., min_length=1, description="Matrice cinématique 6γ × Ic")
    tolerance: float = Field(default=1e-9, gt=0)
    mobility_estimate: int | None = None


class FourBarSciPyRequest(BaseModel):
    l0: float = Field(..., gt=0)
    l1: float = Field(..., gt=0)
    l2: float = Field(..., gt=0)
    l3: float = Field(..., gt=0)
    theta2_deg: float = 45.0
    guess_theta3_deg: float = 20.0
    guess_theta4_deg: float = 80.0


class SymbolicTorsorRequest(BaseModel):
    joint_type: Literal[
        "pivot",
        "glissiere",
        "helicoidale",
        "pivot_glissant",
        "rotule",
        "appui_plan",
        "encastrement",
    ] = "pivot"
    axis: Literal["x", "y", "z"] = "z"
    transport_px: float = 0.0
    transport_py: float = 0.0
    transport_pz: float = 0.0


class StepInspectRequest(BaseModel):
    filename: str = "model.step"
    content_head: str = Field(..., min_length=1, max_length=250_000)


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "SI-Studio Scientific FastAPI",
        "author": "Développement de RYAD YAZIDI",
        "packages": {
            "numpy": getattr(np, "__version__", None),
            "scipy": fsolve is not None,
            "sympy": getattr(sp, "__version__", None),
            "opencascade_ocp": HAS_OPENCASCADE,
        },
    }


@app.post("/kinematics/rank-svd")
def compute_rank_svd(req: RankSvdRequest) -> dict[str, Any]:
    if np is None:
        raise HTTPException(status_code=503, detail="NumPy non installé dans l'environnement Python.")
    arr = np.asarray(req.matrix, dtype=float)
    if arr.ndim != 2:
        raise HTTPException(status_code=400, detail="La matrice doit être 2D.")
    singular_values = np.linalg.svd(arr, compute_uv=False)
    rank = int(np.sum(singular_values > req.tolerance))
    rows, cols = arr.shape
    mobility = cols - rank if req.mobility_estimate is None else req.mobility_estimate
    hyperstatism = rows - rank
    cond = float(singular_values[0] / singular_values[rank - 1]) if rank > 0 else float("inf")
    return {
        "engine": "numpy.linalg.svd",
        "rows": int(rows),
        "cols": int(cols),
        "rank": rank,
        "mobility_from_rank": int(mobility),
        "hyperstatism_from_rank": int(hyperstatism),
        "condition_number": cond if math.isfinite(cond) else None,
        "singular_values": [round(float(v), 8) for v in singular_values[:24]],
    }


@app.post("/kinematics/solve-4r")
def solve_four_bar_scipy(req: FourBarSciPyRequest) -> dict[str, Any]:
    if np is None or fsolve is None:
        raise HTTPException(status_code=503, detail="NumPy / SciPy non installés.")
    t2 = math.radians(req.theta2_deg)

    def closure(vars_rad: Any) -> list[float]:
        t3, t4 = float(vars_rad[0]), float(vars_rad[1])
        fx = req.l1 * math.cos(t2) + req.l2 * math.cos(t3) - req.l3 * math.cos(t4) - req.l0
        fy = req.l1 * math.sin(t2) + req.l2 * math.sin(t3) - req.l3 * math.sin(t4)
        return [fx, fy]

    guess = [math.radians(req.guess_theta3_deg), math.radians(req.guess_theta4_deg)]
    sol, info, ier, msg = fsolve(closure, guess, full_output=True, xtol=1e-12)
    res = closure(sol)
    residual_norm = math.hypot(res[0], res[1])
    return {
        "engine": "scipy.optimize.fsolve",
        "converged": bool(ier == 1 and residual_norm < 1e-7),
        "message": str(msg),
        "nfev": int(info.get("nfev", 0)),
        "theta2_deg": req.theta2_deg,
        "theta3_deg": round(math.degrees(float(sol[0])) % 360.0, 6),
        "theta4_deg": round(math.degrees(float(sol[1])) % 360.0, 6),
        "residual_norm": residual_norm,
    }


@app.post("/kinematics/symbolic-torsor")
def symbolic_torsor(req: SymbolicTorsorRequest) -> dict[str, Any]:
    if sp is None:
        raise HTTPException(status_code=503, detail="SymPy non installé.")
    wx, wy, wz, vx, vy, vz, h = sp.symbols("omega_x omega_y omega_z v_x v_y v_z p_h")
    ax = req.axis
    if req.joint_type == "pivot":
        omega = sp.Matrix([wx if ax == "x" else 0, wy if ax == "y" else 0, wz if ax == "z" else 0])
        vel = sp.Matrix([0, 0, 0])
    elif req.joint_type == "glissiere":
        omega = sp.Matrix([0, 0, 0])
        vel = sp.Matrix([vx if ax == "x" else 0, vy if ax == "y" else 0, vz if ax == "z" else 0])
    elif req.joint_type == "helicoidale":
        omega = sp.Matrix([wx if ax == "x" else 0, wy if ax == "y" else 0, wz if ax == "z" else 0])
        vel = omega * h
    elif req.joint_type == "pivot_glissant":
        omega = sp.Matrix([wx if ax == "x" else 0, wy if ax == "y" else 0, wz if ax == "z" else 0])
        vel = sp.Matrix([vx if ax == "x" else 0, vy if ax == "y" else 0, vz if ax == "z" else 0])
    elif req.joint_type == "rotule":
        omega = sp.Matrix([wx, wy, wz])
        vel = sp.Matrix([0, 0, 0])
    elif req.joint_type == "appui_plan":
        omega = sp.Matrix([wx if ax == "x" else 0, wy if ax == "y" else 0, wz if ax == "z" else 0])
        vel = sp.Matrix([0 if ax == "x" else vx, 0 if ax == "y" else vy, 0 if ax == "z" else vz])
    else:
        omega = sp.Matrix([0, 0, 0])
        vel = sp.Matrix([0, 0, 0])

    # Transport Babinet : V(P) = V(O) + PO ^ Omega (avec PO = -OP)
    po = sp.Matrix([-sp.nsimplify(req.transport_px), -sp.nsimplify(req.transport_py), -sp.nsimplify(req.transport_pz)])
    vel_p = vel + po.cross(omega)
    return {
        "engine": f"sympy-{sp.__version__}",
        "joint_type": req.joint_type,
        "axis": ax,
        "omega_latex": sp.latex(omega),
        "vel_O_latex": sp.latex(vel),
        "vel_P_latex": sp.latex(vel_p),
    }


@app.post("/cad/inspect-step")
def inspect_step_header(req: StepInspectRequest) -> dict[str, Any]:
    upper = req.content_head.upper()
    is_iso_10303 = "ISO-10303-21" in upper
    entities_count = req.content_head.count("=")
    return {
        "filename": req.filename,
        "is_iso_10303_21": is_iso_10303,
        "opencascade_brep_active": HAS_OPENCASCADE,
        "estimated_entities_in_head": entities_count,
        "note": (
            "Kernel OpenCASCADE (OCP) actif."
            if HAS_OPENCASCADE
            else "Inspection d'en-tête ISO 10303-21 légère ; installer cadquery-ocp pour tessellation B-Rep complète."
        ),
    }

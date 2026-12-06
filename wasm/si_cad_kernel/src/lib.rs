//! SI-STUDIO — Optional Rust / WebAssembly Kernel for SI-CAD & IDE Pro 3D.
//! Build command (optional, requires rustup + wasm-pack):
//!   wasm-pack build wasm/si_cad_kernel --target web --out-dir ../../public/wasm
//! When not compiled, the browser automatically runs the TypeScript Comlink Worker fallback.

use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[derive(Deserialize)]
pub struct AabbPart {
    pub id: String,
    pub min: [f64; 3],
    pub max: [f64; 3],
    pub mass_kg: f64,
}

#[derive(Serialize)]
pub struct InterferenceHit {
    pub part_a: String,
    pub part_b: String,
    pub overlap_volume_cm3: f64,
    pub penetration_mm: f64,
}

#[wasm_bindgen]
pub fn kernel_version() -> String {
    "si-cad-kernel-rust-0.1.0".to_string()
}

/// 3D Grübler / Kutzbach hyperstatism formula: h = m - Ic + 6 * gamma
#[wasm_bindgen]
pub fn compute_grubler_3d(solids: i32, joints: i32, sum_dof: i32, mobility: i32) -> i32 {
    let gamma = (joints - solids + 1).max(0);
    mobility - sum_dof + 6 * gamma
}

/// Computes pairwise AABB interference volume (cm^3) and minimum penetration depth (mm).
#[wasm_bindgen]
pub fn detect_aabb_interferences_json(parts_json: &str) -> String {
    let parts: Vec<AabbPart> = match serde_json::from_str(parts_json) {
        Ok(v) => v,
        Err(_) => return "[]".to_string(),
    };
    let mut hits: Vec<InterferenceHit> = Vec::new();
    for i in 0..parts.len() {
        for j in (i + 1)..parts.len() {
            let a = &parts[i];
            let b = &parts[j];
            let ox = a.max[0].min(b.max[0]) - a.min[0].max(b.min[0]);
            let oy = a.max[1].min(b.max[1]) - a.min[1].max(b.min[1]);
            let oz = a.max[2].min(b.max[2]) - a.min[2].max(b.min[2]);
            if ox > 0.25 && oy > 0.25 && oz > 0.25 {
                let vol_cm3 = (ox * oy * oz) / 1000.0;
                let pen = ox.min(oy).min(oz);
                hits.push(InterferenceHit {
                    part_a: a.id.clone(),
                    part_b: b.id.clone(),
                    overlap_volume_cm3: (vol_cm3 * 1000.0).round() / 1000.0,
                    penetration_mm: (pen * 100.0).round() / 100.0,
                });
            }
        }
    }
    serde_json::to_string(&hits).unwrap_or_else(|_| "[]".to_string())
}

/// Computes aggregate mass (kg) and center of gravity [Gx, Gy, Gz] (mm).
#[wasm_bindgen]
pub fn compute_cog_json(parts_json: &str) -> String {
    let parts: Vec<AabbPart> = match serde_json::from_str(parts_json) {
        Ok(v) => v,
        Err(_) => return "{\"mass_kg\":0,\"cog\":[0,0,0]}".to_string(),
    };
    let mut total_mass = 0.0;
    let mut cx = 0.0;
    let mut cy = 0.0;
    let mut cz = 0.0;
    for p in &parts {
        let m = p.mass_kg.max(0.0);
        let px = 0.5 * (p.min[0] + p.max[0]);
        let py = 0.5 * (p.min[1] + p.max[1]);
        let pz = 0.5 * (p.min[2] + p.max[2]);
        total_mass += m;
        cx += px * m;
        cy += py * m;
        cz += pz * m;
    }
    if total_mass > 0.0 {
        cx /= total_mass;
        cy /= total_mass;
        cz /= total_mass;
    }
    format!(
        "{{\"mass_kg\":{:.4},\"cog\":[{:.2},{:.2},{:.2}]}}",
        total_mass, cx, cy, cz
    )
}

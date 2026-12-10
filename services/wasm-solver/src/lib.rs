//! SI-STUDIO CORE — Crate Rust / WebAssembly (Newton-Raphson 4R & Transport Varignon 3D)
//! Compilation : `wasm-pack build --target web --out-dir ../../public/wasm`

use wasm_bindgen::prelude::*;

/// Résout une position de quadrilatère articulé 4R (L0 bâti, L1 manivelle, L2 bielle, L3 balancier)
/// par Newton-Raphson 2×2. Retourne `theta4` en degrés, ou `f64::NAN` en cas de non-convergence.
#[wasm_bindgen]
pub fn solve_four_bar_theta4_deg(
    l0: f64,
    l1: f64,
    l2: f64,
    l3: f64,
    theta2_deg: f64,
    guess_t3_deg: f64,
    guess_t4_deg: f64,
) -> f64 {
    let t2 = theta2_deg.to_radians();
    let mut t3 = guess_t3_deg.to_radians();
    let mut t4 = guess_t4_deg.to_radians();

    for _ in 0..32 {
        let fx = l1 * t2.cos() + l2 * t3.cos() - l3 * t4.cos() - l0;
        let fy = l1 * t2.sin() + l2 * t3.sin() - l3 * t4.sin();
        if (fx * fx + fy * fy).sqrt() < 1e-11 {
            return t4.to_degrees().rem_euclid(360.0);
        }
        let j11 = -l2 * t3.sin();
        let j12 = l3 * t4.sin();
        let j21 = l2 * t3.cos();
        let j22 = -l3 * t4.cos();
        let det = j11 * j22 - j12 * j21;
        if det.abs() < 1e-12 {
            return f64::NAN;
        }
        let dt3 = (-fx * j22 + fy * j12) / det;
        let dt4 = (-j11 * fy + j21 * fx) / det;
        t3 += dt3;
        t4 += dt4;
    }
    f64::NAN
}

/// Transport de moment 3D (Varignon / Babinet) : retourne la norme ||M_O + PO × R||.
#[wasm_bindgen]
pub fn varignon_moment_norm(
    ox: f64, oy: f64, oz: f64,
    px: f64, py: f64, pz: f64,
    rx: f64, ry: f64, rz: f64,
    mx: f64, my: f64, mz: f64,
) -> f64 {
    let pox = ox - px;
    let poy = oy - py;
    let poz = oz - pz;
    let cx = mx + (poy * rz - poz * ry);
    let cy = my + (poz * rx - pox * rz);
    let cz = mz + (pox * ry - poy * rx);
    (cx * cx + cy * cy + cz * cz).sqrt()
}

/// Simulation Monte-Carlo rapide sur la condition de Grashof (retourne le taux de réussite en %).
#[wasm_bindgen]
pub fn monte_carlo_grashof_pct(
    l0: f64,
    l1: f64,
    l2: f64,
    l3: f64,
    tol_mm: f64,
    trials: u32,
    seed: u32,
) -> f64 {
    if trials == 0 {
        return 0.0;
    }
    let mut state = seed.max(1);
    let mut next_u = || -> f64 {
        state = state.wrapping_mul(1664525).wrapping_add(1013904223);
        (state as f64) / (u32::MAX as f64)
    };
    let mut ok_count: u32 = 0;
    for _ in 0..trials {
        let mut bars = [
            (l0 + (next_u() * 2.0 - 1.0) * tol_mm).max(0.5),
            (l1 + (next_u() * 2.0 - 1.0) * tol_mm).max(0.5),
            (l2 + (next_u() * 2.0 - 1.0) * tol_mm).max(0.5),
            (l3 + (next_u() * 2.0 - 1.0) * tol_mm).max(0.5),
        ];
        bars.sort_by(|a, b| a.total_cmp(b));
        if bars[0] + bars[3] <= bars[1] + bars[2] {
            ok_count += 1;
        }
    }
    (ok_count as f64 / trials as f64) * 100.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_four_bar_converges() {
        let t4 = solve_four_bar_theta4_deg(120.0, 40.0, 110.0, 90.0, 45.0, 20.0, 80.0);
        assert!(t4.is_finite());
    }

    #[test]
    fn test_varignon_norm() {
        let n = varignon_moment_norm(0.0, 0.0, 0.0, 2.0, 0.0, 0.0, 0.0, 10.0, 0.0, 0.0, 0.0, 0.0);
        assert!((n - 20.0).abs() < 1e-9);
    }
}

// Bezier curves evaluated with de Casteljau's algorithm (lecture W03):
// repeat linear interpolation between neighbouring control points with the same t
// until one point is left.
//
//   quadratic: B(t) = (1-t)[(1-t)P0 + tP1] + t[(1-t)P1 + tP2]
import * as THREE from 'three';

export function deCasteljau(points, t) {
  let pts = points.map((p) => p.clone());
  while (pts.length > 1) {
    const next = [];
    for (let i = 0; i < pts.length - 1; i++) next.push(pts[i].clone().lerp(pts[i + 1], t));   // (1-t)Pi + t Pi+1
    pts = next;
  }
  return pts[0];
}

// tangent of the curve (the direction of travel), from the last step of de Casteljau
export function tangent(points, t) {
  let pts = points.map((p) => p.clone());
  while (pts.length > 2) {
    const next = [];
    for (let i = 0; i < pts.length - 1; i++) next.push(pts[i].clone().lerp(pts[i + 1], t));
    pts = next;
  }
  return new THREE.Vector3().subVectors(pts[1], pts[0]).normalize();
}

// overshoot at the end so a new part "pops" into place
export const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };

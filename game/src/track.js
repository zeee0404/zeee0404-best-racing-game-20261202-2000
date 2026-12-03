// The Lantern Loop: an original closed circuit built from a Catmull-Rom spline through
// fourteen control points. A long start straight, a fast right-hand sweep, a tight hairpin,
// an S-curve that rewards braking early, and a downhill kink back onto the straight.
// The track is sampled once into a dense polyline; every query (nearest point, tangent,
// curvature) works on that polyline, so cars, AI and the renderer all agree on the road.

import { TRACK } from './config.js';

/** Control points of the loop, in world units (y grows downward). */
const CONTROL = [
  [420, 1900],
  [1200, 1960],
  [1950, 1910],
  [2520, 1760],
  [2920, 1500],
  [3120, 1140],
  [2920, 800],
  [2440, 690],
  [1930, 830],
  [1520, 1100],
  [1120, 960],
  [700, 900],
  [460, 1220],
  [360, 1560],
];

/** Samples per spline segment: the polyline holds CONTROL.length * SAMPLES points. */
const SAMPLES = 48;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build the sampled track once: points, per-point arc length, total length, bounds. */
export function buildTrack() {
  const n = CONTROL.length;
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < SAMPLES; k += 1) points.push(catmullRom(p0, p1, p2, p3, k / SAMPLES));
  }
  const count = points.length;
  const arc = new Float64Array(count + 1);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const p = points[i];
    const q = points[(i + 1) % count];
    arc[i + 1] = arc[i] + Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  const length = arc[count];
  const gates = TRACK.gates.map((f) => f * length);
  return {
    points,
    arc,
    count,
    length,
    gates,
    bounds: { minX, minY, maxX, maxY },
  };
}

/** Wrap an arc-length distance into [0, length). */
export function wrapS(track, s) {
  let v = s % track.length;
  if (v < 0) v += track.length;
  return v;
}

/** Centreline point at arc length s (wrapped). */
export function pointAt(track, s) {
  const v = wrapS(track, s);
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.arc[mid + 1] < v) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.min(lo, track.count - 1);
  const p = track.points[i];
  const q = track.points[(i + 1) % track.count];
  const seg = track.arc[i + 1] - track.arc[i] || 1;
  const t = Math.min(1, Math.max(0, (v - track.arc[i]) / seg));
  return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
}

/** Unit tangent of the centreline at arc length s (wrapped). */
export function tangentAt(track, s) {
  const a = pointAt(track, s - 4);
  const b = pointAt(track, s + 4);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return [dx / len, dy / len];
}

/** Signed curvature at arc length s: how sharply the road bends there, 1/units. */
export function curvatureAt(track, s) {
  const t1 = tangentAt(track, s - 12);
  const t2 = tangentAt(track, s + 12);
  const cross = t1[0] * t2[1] - t1[1] * t2[0];
  const dot = Math.max(-1, Math.min(1, t1[0] * t2[0] + t1[1] * t2[1]));
  const angle = Math.atan2(cross, dot);
  return angle / 24;
}

/**
 * The nearest centreline point to (x, y): arc length, distance and the point itself.
 * A coarse scan over every eighth sample, then a local refinement, is exact enough for
 * lap counting and cheap enough to run for every car every step.
 */
export function nearestOnTrack(track, x, y) {
  let bestI = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.count; i += 8) {
    const p = track.points[i];
    const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  for (let k = -8; k <= 8; k += 1) {
    const i = (bestI + k + track.count) % track.count;
    const p = track.points[i];
    const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  const p = track.points[bestI];
  const q = track.points[(bestI + 1) % track.count];
  // Project onto the segment bestI -> bestI+1 for a finer arc length.
  const vx = q[0] - p[0];
  const vy = q[1] - p[1];
  const segLen2 = vx * vx + vy * vy || 1;
  let t = ((x - p[0]) * vx + (y - p[1]) * vy) / segLen2;
  t = Math.min(1, Math.max(0, t));
  const px = p[0] + vx * t;
  const py = p[1] + vy * t;
  const s = wrapS(track, track.arc[bestI] + Math.hypot(px - p[0], py - p[1]));
  return { s, dist: Math.hypot(x - px, y - py), x: px, y: py };
}

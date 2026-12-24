/**
 * DAWRA TN - route optimisation module.
 *
 * Independent of the delay-prediction model (Pitstop 2 keeps them separate).
 *
 * Algorithms implemented here:
 *   1. `nearestNeighbor`  - greedy construction, O(n²)
 *   2. `twoOpt`           - local search improvement, O(n²) per pass
 *   3. `bruteForce`       - exhaustive permutation search, O(n!) for n ≤ 8
 *   4. `originalOrder`    - the manual / user-selected sequence (baseline)
 *
 * For the agreed scope (2–4 stops) brute force is exact, so it is used as the
 * primary method; nearest neighbour + 2-opt is reported alongside it as the
 * scalable method and is selected automatically when n > 8.
 *
 * Distance model: a Google Routes API (New) distance/duration matrix when a
 * key is configured, otherwise the deterministic road model (haversine × road
 * factor, average urban speed). Either way the SAME matrix is used for every
 * candidate sequence, so the optimisation comparison is fair.
 */
import { roadKm, roadMinutes } from '../db/geo.js';

/** Build an n×n road-distance matrix (km). */
export function buildDistanceMatrix(points) {
  const n = points.length;
  const m = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j) m[i][j] = roadKm(points[i].lat, points[i].lng, points[j].lat, points[j].lng);
    }
  }
  return m;
}

/** Total distance of a sequence of point indices starting from index 0 (origin). */
export function sequenceDistance(matrix, sequence) {
  let total = 0;
  let prev = 0; // origin is always index 0
  for (const idx of sequence) {
    total += matrix[prev][idx];
    prev = idx;
  }
  return total;
}

/** Total driving minutes for a sequence (Google duration matrix or shared road-speed model). */
export function sequenceMinutes(points, sequence, durationMatrix = null) {
  let total = 0;
  let prev = 0;
  for (const idx of sequence) {
    total += durationMatrix
      ? durationMatrix[prev][idx]
      : roadMinutes(points[prev].lat, points[prev].lng, points[idx].lat, points[idx].lng);
    prev = idx;
  }
  return total;
}

/** 1) Original / manual order. */
export function originalOrder(sequence) {
  return { method: 'manual', order: [...sequence] };
}

/** 2) Nearest Neighbour construction from the origin. */
export function nearestNeighbor(matrix) {
  const unvisited = new Set(Array.from({ length: matrix.length - 1 }, (_, i) => i + 1));
  const order = [];
  let current = 0;
  while (unvisited.size) {
    let best = null;
    let bestDist = Infinity;
    for (const candidate of unvisited) {
      const d = matrix[current][candidate];
      if (d < bestDist) {
        bestDist = d;
        best = candidate;
      }
    }
    order.push(best);
    unvisited.delete(best);
    current = best;
  }
  return { method: 'nearest_neighbor', order };
}

/** 3) 2-opt improvement over a given sequence (origin fixed at index 0). */
export function twoOpt(matrix, inputSequence, { maxPasses = 50 } = {}) {
  const seq = [...inputSequence];
  const n = seq.length;
  let improved = true;
  let passes = 0;
  let best = sequenceDistance(matrix, seq);

  while (improved && passes < maxPasses) {
    improved = false;
    passes++;
    for (let i = 0; i < n - 1; i++) {
      for (let j = i + 1; j < n; j++) {
        // reverse seq[i..j]
        const candidate = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)];
        const d = sequenceDistance(matrix, candidate);
        if (d < best - 1e-9) {
          best = d;
          seq.splice(0, n, ...candidate);
          improved = true;
        }
      }
    }
  }
  return { method: 'two_opt', order: seq, passes };
}

/** 4) Exhaustive permutation search (exact) - feasible for n ≤ 8 destinations. */
export function bruteForce(matrix) {
  const destinations = Array.from({ length: matrix.length - 1 }, (_, i) => i + 1);
  let bestOrder = null;
  let bestDistance = Infinity;

  const permute = (arr, acc) => {
    if (arr.length === 0) {
      const d = sequenceDistance(matrix, acc);
      if (d < bestDistance - 1e-9) {
        bestDistance = d;
        bestOrder = [...acc];
      }
      return;
    }
    for (let i = 0; i < arr.length; i++) {
      permute([...arr.slice(0, i), ...arr.slice(i + 1)], [...acc, arr[i]]);
    }
  };
  permute(destinations, []);
  return { method: 'brute_force', order: bestOrder, distance: bestDistance };
}

/**
 * Optimise a route.
 *
 * @param {Array<{lat:number,lng:number,label?:string}>} points  points[0] is the origin/depot
 * @param {number[]} originalSequence  original (1-based indices into points) visiting order
 * @param {{matrix?:number[][],durationMatrix?:number[][],mode?:string}} [matrices]  optional live road matrices
 * @returns diagnostics incl. original vs optimised distance/time and savings
 */
export function optimizeRoute(points, originalSequence, matrices = {}) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new Error('At least an origin and one destination are required');
  }
  const matrix = matrices.matrix || buildDistanceMatrix(points);
  const durationMatrix = matrices.durationMatrix || null;
  const minFor = (seq) => sequenceMinutes(points, seq, durationMatrix);

  const originalDist = sequenceDistance(matrix, originalSequence);
  const originalMin = minFor(originalSequence);

  // --- candidate 1: nearest neighbour (+ 2-opt polish) ---
  const nn = nearestNeighbor(matrix);
  const nnPolished = twoOpt(matrix, nn.order);

  // --- candidate 2: exact brute force (used for the agreed 2–4 stop scope) ---
  const useBruteForce = points.length - 1 <= 8;
  const exact = useBruteForce ? bruteForce(matrix) : null;

  let bestOrder;
  let method;
  if (exact) {
    // exhaustive search is optimal, but never trust it blindly over the heuristic
    const nnDist = sequenceDistance(matrix, nnPolished.order);
    if (exact.distance <= nnDist + 1e-9) {
      bestOrder = exact.order;
      method = 'brute_force';
    } else {
      bestOrder = nnPolished.order;
      method = 'two_opt';
    }
  } else {
    bestOrder = nnPolished.order;
    method = 'two_opt';
  }

  const optimizedDist = sequenceDistance(matrix, bestOrder);
  const optimizedMin = minFor(bestOrder);

  const savedKm = originalDist - optimizedDist;
  const savedPct = originalDist > 0 ? (savedKm / originalDist) * 100 : 0;
  const savedMin = originalMin - optimizedMin;

  // Per-leg detail for the optimised sequence
  const legs = [];
  let prevIdx = 0;
  let cumKm = 0;
  let cumMin = 0;
  bestOrder.forEach((idx, position) => {
    const legKm = matrix[prevIdx][idx];
    const legMin = durationMatrix
      ? durationMatrix[prevIdx][idx]
      : roadMinutes(points[prevIdx].lat, points[prevIdx].lng, points[idx].lat, points[idx].lng);
    cumKm += legKm;
    cumMin += legMin;
    legs.push({
      position: position + 1,
      from: points[prevIdx].label || (prevIdx === 0 ? 'Origin' : `Stop ${prevIdx}`),
      to: points[idx].label || `Stop ${idx}`,
      legKm: round1(legKm),
      legMin: round1(legMin),
      cumKm: round1(cumKm),
      cumMin: round1(cumMin),
    });
    prevIdx = idx;
  });

  // Benchmark of every candidate method (useful for Pitstop 2 feasibility study)
  const candidates = [
    { method: 'original/manual', distanceKm: round1(originalDist), durationMin: round1(originalMin), order: originalSequence },
    { method: 'nearest_neighbor', distanceKm: round1(sequenceDistance(matrix, nn.order)), durationMin: round1(minFor(nn.order)), order: nn.order },
    { method: 'nearest_neighbor + 2-opt', distanceKm: round1(sequenceDistance(matrix, nnPolished.order)), durationMin: round1(minFor(nnPolished.order)), order: nnPolished.order },
  ];
  if (exact) {
    candidates.push({ method: 'brute_force (exact)', distanceKm: round1(exact.distance), durationMin: round1(optimizedMin), order: exact.order });
  }

  return {
    method,
    exact: Boolean(exact),
    visited: points.length - 1,
    originalOrder: originalSequence,
    optimizedOrder: bestOrder,
    originalDistanceKm: round1(originalDist),
    optimizedDistanceKm: round1(optimizedDist),
    distanceSavedKm: round1(savedKm),
    distanceReductionPct: round1(savedPct),
    originalDurationMin: round1(originalMin),
    optimizedDurationMin: round1(optimizedMin),
    timeSavedMin: round1(savedMin),
    timeReductionPct: originalMin > 0 ? round1((savedMin / originalMin) * 100) : 0,
    legs,
    candidates,
    twoOptPasses: nnPolished.passes,
    distanceMode: matrices.mode || 'road_model',
    note:
      points.length - 1 > 8
        ? 'More than 8 destinations: nearest neighbour + 2-opt used (brute force is exponential).'
        : 'Small stop count: exhaustive permutation search guarantees the optimal order.',
  };
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

export default { optimizeRoute, buildDistanceMatrix, sequenceDistance, sequenceMinutes, nearestNeighbor, twoOpt, bruteForce, originalOrder };

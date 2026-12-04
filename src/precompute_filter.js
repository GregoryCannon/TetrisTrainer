/**
 * Pure data helpers for StackRabbit `precomputeJson` responses:
 * - Groups the 7 next-piece outcomes (`I,O,L,J,T,S,Z`) by shared destination
 *   placement `(rot, x, y)`.
 * - Filters the ranked phantom list down to substantially different plans so
 *   near-duplicate tiebreak phantoms don't clutter the Analysis Panel.
 */

import { PIECE_LOOKUP } from "./tetrominoes.js";

export const PRECOMPUTE_PIECE_ORDER = ["I", "O", "L", "J", "T", "S", "Z"];

const SPAWN_X = 3;
const OVERSHOOT_EPS = 0.5;

function getPlacementCenterX(pieceId, rot, x) {
  const pieceEntry = PIECE_LOOKUP[pieceId];
  if (!pieceEntry) {
    return x;
  }
  const rotations = pieceEntry[0];
  const matrix =
    rotations[((rot % rotations.length) + rotations.length) % rotations.length];
  if (!matrix) {
    return x;
  }
  let sumCol = 0;
  let count = 0;
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) {
        sumCol += x + c;
        count += 1;
      }
    }
  }
  return count > 0 ? sumCol / count : x;
}

/**
 * Returns true when a non-winner phantom moves away from spawn before reaction
 * time only to reverse back toward spawn for every single next-piece branch
 * (a reachability-cutoff artifact, e.g. drifting to col 9-10 so col 1-2 is no
 * longer reachable while every branch still heads back left).
 */
export function isOvershootPhantom(phantom, branches, pieceId) {
  if (!phantom || phantom.isWinner || !phantom.midair || !pieceId) {
    return false;
  }
  if (!Array.isArray(branches) || branches.length === 0) {
    return false;
  }

  const spawnCx = getPlacementCenterX(pieceId, 0, SPAWN_X);
  const midairCx = getPlacementCenterX(
    pieceId,
    phantom.midair.rot,
    phantom.midair.x
  );
  const displacement = midairCx - spawnCx;
  if (Math.abs(displacement) <= OVERSHOOT_EPS) {
    return false;
  }

  let minBranchCx = Infinity;
  let maxBranchCx = -Infinity;
  for (const branch of branches) {
    const cx = getPlacementCenterX(pieceId, branch.rot, branch.x);
    if (cx < minBranchCx) {
      minBranchCx = cx;
    }
    if (cx > maxBranchCx) {
      maxBranchCx = cx;
    }
  }

  if (displacement > OVERSHOOT_EPS && maxBranchCx < midairCx - OVERSHOOT_EPS) {
    return true;
  }
  if (displacement < -OVERSHOOT_EPS && minBranchCx > midairCx + OVERSHOOT_EPS) {
    return true;
  }
  return false;
}

function makePlacementKey(p) {
  if (!p) {
    return null;
  }
  return p.key || `${p.rot}|${p.x}|${p.y}`;
}

/**
 * Collapses a phantom's `byPiece` map into unique destination branches, each
 * carrying the list of next pieces that route to it.
 */
export function groupPhantomBranches(phantom) {
  if (!phantom || !phantom.byPiece) {
    return [];
  }

  const defaultKey = phantom.default ? makePlacementKey(phantom.default) : null;
  const byKey = new Map();

  for (const pieceId of PRECOMPUTE_PIECE_ORDER) {
    const entry = phantom.byPiece[pieceId];
    if (!entry) {
      continue;
    }
    const key = makePlacementKey(entry);
    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        rot: entry.rot,
        x: entry.x,
        y: entry.y,
        pieces: [],
        isDefault: false,
        dasChargeAfter: entry.dasChargeAfter,
        dasBucket: entry.dasBucket,
        linesCleared: entry.linesCleared || 0,
        totalValueSum: 0,
        avgValue: 0,
        perPiece: {},
      };
      byKey.set(key, group);
    }
    group.pieces.push(pieceId);
    group.perPiece[pieceId] = entry;
    if (entry.isContinue || (defaultKey != null && key === defaultKey)) {
      group.isDefault = true;
    }
    if (Number.isFinite(entry.totalValue)) {
      group.totalValueSum += entry.totalValue;
    }
  }

  const branches = [];
  for (const group of byKey.values()) {
    group.avgValue =
      group.pieces.length > 0 ? group.totalValueSum / group.pieces.length : 0;
    branches.push(group);
  }

  // Deterministic ordering: Default branch first, then larger piece groups,
  // then left-to-right by x, then rotation.
  branches.sort((a, b) => {
    if (a.isDefault !== b.isDefault) {
      return a.isDefault ? -1 : 1;
    }
    if (a.pieces.length !== b.pieces.length) {
      return b.pieces.length - a.pieces.length;
    }
    if (a.x !== b.x) {
      return a.x - b.x;
    }
    return a.rot - b.rot;
  });

  return branches;
}

function getMidairDedupKey(phantom) {
  if (phantom.midair != null) {
    return `m:${phantom.midair.rot}|${phantom.midair.x}|${phantom.midair.y}`;
  }
  if (phantom.default != null) {
    return `d:${phantom.default.rot}|${phantom.default.x}|${phantom.default.y}`;
  }
  return "spawn";
}

function getOutcomeTuple(phantom) {
  const byPiece = phantom.byPiece || {};
  return PRECOMPUTE_PIECE_ORDER.map((p) => {
    const entry = byPiece[p];
    return entry ? makePlacementKey(entry) : "null";
  });
}

function countTupleDifferences(a, b) {
  let diffs = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) {
      diffs += 1;
    }
  }
  return diffs;
}

/**
 * Selects up to `maxCount` substantially different phantoms from a sorted
 * `precomputeJson` response:
 *  1. Drops invalid phantoms (non-finite `weightedAvg` or no valid branches).
 *  2. Drops non-winner overshoot artifacts (mid-air moved away from spawn, yet
 *     every single next-piece branch reverses strictly back across mid-air).
 *  3. Deduplicates identical mid-air positions (`midair` rot/x/y) and
 *     identical 7-piece outcome maps.
 *  4. When a mid-air phantom exists, requires at least `minPieceDiffs` (default
 *     2) next pieces to route to a different destination than every already-kept
 *     phantom, preventing near-identical tiebreak variants from crowding out
 *     distinct strategic plans.
 */
export function selectDistinctPhantoms(
  phantoms,
  maxCount = 6,
  minPieceDiffs = 2,
  pieceId = null
) {
  if (!Array.isArray(phantoms) || phantoms.length === 0) {
    return [];
  }

  const kept = [];
  const seenMidair = new Set();
  const seenOutcomeSig = new Set();

  for (const phantom of phantoms) {
    if (kept.length >= maxCount) {
      break;
    }
    if (!phantom || !Number.isFinite(phantom.weightedAvg)) {
      continue;
    }
    const branches = groupPhantomBranches(phantom);
    if (branches.length === 0) {
      continue;
    }
    if (kept.length > 0 && isOvershootPhantom(phantom, branches, pieceId)) {
      continue;
    }

    const midairKey = getMidairDedupKey(phantom);
    const outcomeTuple = getOutcomeTuple(phantom);
    const outcomeSig = outcomeTuple.join(",");

    if (seenMidair.has(midairKey) || seenOutcomeSig.has(outcomeSig)) {
      continue;
    }

    // Require meaningful plan divergence against already-kept phantoms.
    if (phantom.midair != null && kept.length > 0 && minPieceDiffs > 1) {
      let tooSimilar = false;
      for (const prev of kept) {
        if (
          countTupleDifferences(outcomeTuple, prev.outcomeTuple) < minPieceDiffs
        ) {
          tooSimilar = true;
          break;
        }
      }
      if (tooSimilar) {
        continue;
      }
    }

    seenMidair.add(midairKey);
    seenOutcomeSig.add(outcomeSig);
    kept.push({
      phantom,
      branches,
      outcomeTuple,
    });
  }

  return kept;
}

/**
 * Resolves the target placement for a specific `nextPieceId` on a phantom,
 * falling back to `phantom.default` if that piece entry is absent.
 */
export function getTargetPlacementForNextPiece(phantom, nextPieceId) {
  if (!phantom) {
    return null;
  }
  if (nextPieceId && phantom.byPiece && phantom.byPiece[nextPieceId]) {
    const entry = phantom.byPiece[nextPieceId];
    return { rot: entry.rot, x: entry.x, y: entry.y };
  }
  if (phantom.default) {
    return {
      rot: phantom.default.rot,
      x: phantom.default.x,
      y: phantom.default.y,
    };
  }
  return null;
}

/**
 * Resolves the best no-adjustment (NNB) phantom from a `precomputeJson`
 * response. Uses the backend's exact top-level `response.bestNoAdj` when
 * present, falling back to `argmax(noAdjWeightedAvg)` across `response.phantoms`.
 *
 * Returns null when reaction time is 0 (instant — no initial placement) or
 * when no mid-air adjustments are possible (`usedNoNextBoxPath` / `rt >= 60`).
 */
export function resolveBestNoAdjPhantom(response) {
  if (
    !response ||
    response.noLegalMoves ||
    response.usedNoNextBoxPath ||
    response.reactionTime === 0 ||
    response.reactionTime >= 60
  ) {
    return null;
  }

  if (
    response.bestNoAdj &&
    response.bestNoAdj.default != null &&
    Number.isFinite(response.bestNoAdj.noAdjWeightedAvg)
  ) {
    return response.bestNoAdj;
  }

  if (!Array.isArray(response.phantoms) || response.phantoms.length === 0) {
    return null;
  }

  let best = null;
  for (const phantom of response.phantoms) {
    if (
      !phantom ||
      phantom.default == null ||
      !Number.isFinite(phantom.noAdjWeightedAvg)
    ) {
      continue;
    }
    if (best == null || phantom.noAdjWeightedAvg > best.noAdjWeightedAvg) {
      best = phantom;
    }
  }
  return best;
}

/**
 * Builds a synthetic no-adjustment-only phantom entry from `bestNoAdj` so it
 * can be rendered as a single locked placement (no mid-air phantom) on both
 * the Analysis card list and the SVG board overlay.
 */
export function buildNoAdjOnlyEntry(bestNoAdj) {
  if (
    !bestNoAdj ||
    bestNoAdj.default == null ||
    !Number.isFinite(bestNoAdj.noAdjWeightedAvg)
  ) {
    return null;
  }
  const def = bestNoAdj.default;
  const defKey = makePlacementKey(def);
  const byPiece = {};
  for (const pieceId of PRECOMPUTE_PIECE_ORDER) {
    byPiece[pieceId] = {
      key: defKey,
      rot: def.rot,
      x: def.x,
      y: def.y,
      isContinue: true,
      totalValue: bestNoAdj.noAdjWeightedAvg,
      dasChargeAfter: def.dasChargeAfter,
      linesCleared: def.linesCleared || 0,
      inputSequence: "",
    };
  }
  const phantom = {
    phantomIndex: bestNoAdj.phantomIndex,
    isWinner: false,
    weightedAvg: bestNoAdj.noAdjWeightedAvg,
    noAdjWeightedAvg: bestNoAdj.noAdjWeightedAvg,
    midair: null,
    default: def,
    byPiece,
  };
  const branches = groupPhantomBranches(phantom);
  return {
    phantom,
    branches,
    outcomeTuple: getOutcomeTuple(phantom),
  };
}

/**
 * Returns the index in `distinctPhantoms` that represents the same adjustment
 * plan as `candidate` — matching either the exact same mid-air phantom state
 * or the exact same 7-piece destination placements — or -1 if `candidate` has
 * distinct outcomes and should be shown as its own baseline card.
 */
export function findMatchingPhantomIndex(distinctPhantoms, candidate) {
  if (!Array.isArray(distinctPhantoms) || !candidate) {
    return -1;
  }
  const candMidairKey = getMidairDedupKey(candidate);
  const candOutcomeSig = getOutcomeTuple(candidate).join(",");

  for (let i = 0; i < distinctPhantoms.length; i++) {
    const p = distinctPhantoms[i].phantom;
    if (p && getMidairDedupKey(p) === candMidairKey) {
      return i;
    }
  }
  for (let i = 0; i < distinctPhantoms.length; i++) {
    const entry = distinctPhantoms[i];
    if (entry.outcomeTuple && entry.outcomeTuple.join(",") === candOutcomeSig) {
      return i;
    }
  }
  return -1;
}

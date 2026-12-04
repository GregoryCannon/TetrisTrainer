/**
 * Pure data helpers for StackRabbit `precomputeJson` responses:
 * - Groups the 7 next-piece outcomes (`I,O,L,J,T,S,Z`) by shared destination
 *   placement `(rot, x, y)`.
 * - Filters the ranked phantom list down to substantially different plans so
 *   near-duplicate tiebreak phantoms don't clutter the Analysis Panel.
 */

export const PRECOMPUTE_PIECE_ORDER = ["I", "O", "L", "J", "T", "S", "Z"];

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
 *  2. Deduplicates identical mid-air positions (`midair` rot/x/y) and
 *     identical 7-piece outcome maps.
 *  3. When a mid-air phantom exists, requires at least `minPieceDiffs` (default
 *     2) next pieces to route to a different destination than every already-kept
 *     phantom, preventing near-identical tiebreak variants from crowding out
 *     distinct strategic plans.
 */
export function selectDistinctPhantoms(
  phantoms,
  maxCount = 6,
  minPieceDiffs = 2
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

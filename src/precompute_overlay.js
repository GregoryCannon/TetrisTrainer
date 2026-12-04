import { NUM_COLUMN, NUM_ROW, PIXEL_SIZE, SQUARE_SIZE } from "./constants.js";
import { PIECE_LOOKUP } from "./tetrominoes.js";
import { groupPhantomBranches } from "./precompute_filter.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const BOARD_VIEW_W = NUM_COLUMN * SQUARE_SIZE; // 240
const BOARD_VIEW_H = NUM_ROW * SQUARE_SIZE; // 480
// Match the 7x7 NES mino footprint inside each 8x8 cell.
const MINO_DRAW_SIZE = 7 * PIXEL_SIZE; // 21

const PILL_HEIGHT = 14;
const PILL_GAP = 2;
const PILL_CHAR_W = 5.5;
const PILL_PAD_X = 4.5;

function createSvgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      el.setAttribute(key, String(value));
    }
  }
  return el;
}

/**
 * Computes occupied board cells `[col, row]`, bounding box, and visual center
 * (in SVG board coordinates `0..240 x 0..480`) for a piece placement.
 */
export function getPieceGeometry(pieceId, rot, x, y) {
  const pieceEntry = PIECE_LOOKUP[pieceId];
  if (!pieceEntry) {
    return null;
  }
  const rotationList = pieceEntry[0];
  const matrix =
    rotationList[
      ((rot % rotationList.length) + rotationList.length) % rotationList.length
    ];
  if (!matrix) {
    return null;
  }

  const cells = [];
  let minCol = Infinity;
  let maxCol = -Infinity;
  let minRow = Infinity;
  let maxRow = -Infinity;
  let sumX = 0;
  let sumY = 0;

  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (!matrix[r][c]) {
        continue;
      }
      const col = x + c;
      const row = y + r;
      cells.push([col, row]);
      if (col < minCol) minCol = col;
      if (col > maxCol) maxCol = col;
      if (row < minRow) minRow = row;
      if (row > maxRow) maxRow = row;
      sumX += col * SQUARE_SIZE + MINO_DRAW_SIZE / 2;
      sumY += row * SQUARE_SIZE + MINO_DRAW_SIZE / 2;
    }
  }

  if (cells.length === 0) {
    return null;
  }

  return {
    cells,
    minCol,
    maxCol,
    minRow,
    maxRow,
    cx: sumX / cells.length,
    cy: sumY / cells.length,
  };
}

/**
 * Computes non-overlapping pill badge positions for all branches, clamped
 * inside the 10x20 playfield viewBox.
 */
export function layoutBranchPills(branchItems) {
  const pills = branchItems.map((item) => {
    const label =
      item.branch.pieces.length === 7 ? "ALL" : item.branch.pieces.join(",");
    const width = Math.max(
      16,
      Math.round(label.length * PILL_CHAR_W + PILL_PAD_X * 2)
    );
    const centerX =
      ((item.geom.minCol + item.geom.maxCol) / 2) * SQUARE_SIZE +
      MINO_DRAW_SIZE / 2;
    let x = centerX - width / 2;
    x = Math.max(2, Math.min(BOARD_VIEW_W - width - 2, x));

    let y = item.geom.minRow * SQUARE_SIZE - PILL_HEIGHT - 3;
    if (y < 2) {
      y = (item.geom.maxRow + 1) * SQUARE_SIZE + 2;
    }
    y = Math.max(2, Math.min(BOARD_VIEW_H - PILL_HEIGHT - 2, y));

    return {
      item,
      label,
      width,
      height: PILL_HEIGHT,
      x,
      y,
    };
  });

  // Sort left-to-right, then top-to-bottom for deterministic separation.
  pills.sort((a, b) => a.x - b.x || a.y - b.y);

  // Pass 1: horizontal nudge for pills on similar rows.
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < pills.length; i++) {
      for (let j = i + 1; j < pills.length; j++) {
        const a = pills[i];
        const b = pills[j];
        const vOverlap = Math.abs(a.y - b.y) < PILL_HEIGHT + PILL_GAP;
        const hOverlap =
          a.x + a.width + PILL_GAP > b.x && b.x + b.width + PILL_GAP > a.x;
        if (!vOverlap || !hOverlap) {
          continue;
        }
        const needed = a.x + a.width + PILL_GAP - b.x;
        const shift = needed / 2;
        a.x = Math.max(2, a.x - shift);
        b.x = Math.min(BOARD_VIEW_W - b.width - 2, b.x + shift);
        // If right edge clamped b, push a further left if room exists.
        const stillOverlap = a.x + a.width + PILL_GAP - b.x;
        if (stillOverlap > 0) {
          a.x = Math.max(2, a.x - stillOverlap);
        }
      }
    }
  }

  // Pass 2: vertical stagger for any pills still colliding horizontally.
  for (let i = 0; i < pills.length; i++) {
    for (let j = i + 1; j < pills.length; j++) {
      const a = pills[i];
      const b = pills[j];
      const vOverlap = Math.abs(a.y - b.y) < PILL_HEIGHT + PILL_GAP;
      const hOverlap =
        a.x + a.width + PILL_GAP > b.x && b.x + b.width + PILL_GAP > a.x;
      if (!vOverlap || !hOverlap) {
        continue;
      }
      const liftedY = a.y - (PILL_HEIGHT + PILL_GAP);
      if (liftedY >= 2) {
        b.y = liftedY;
      } else {
        b.y = Math.min(
          BOARD_VIEW_H - PILL_HEIGHT - 2,
          a.y + PILL_HEIGHT + PILL_GAP
        );
      }
    }
  }

  return pills;
}

export function PrecomputeOverlay(svgElement) {
  this.svg = svgElement;
  this.currentRenderArgs = null;
  this.temporarilyHidden = false;
}

PrecomputeOverlay.prototype.clear = function () {
  this.currentRenderArgs = null;
  if (!this.svg) {
    return;
  }
  this.svg.innerHTML = "";
  this.svg.style.display = "none";
};

PrecomputeOverlay.prototype.setTemporarilyHidden = function (hidden) {
  this.temporarilyHidden = !!hidden;
  if (!this.svg) {
    return;
  }
  if (this.temporarilyHidden || !this.currentRenderArgs) {
    this.svg.style.display = "none";
  } else {
    this.svg.style.display = "block";
  }
};

PrecomputeOverlay.prototype.setBoardHoverDim = function (dimmed) {
  if (!this.svg) {
    return;
  }
  this.svg.classList.toggle("board-hover-dim", !!dimmed);
};

PrecomputeOverlay.prototype.isVisible = function () {
  return !this.temporarilyHidden && this.currentRenderArgs != null;
};

PrecomputeOverlay.prototype.render = function ({
  pieceId,
  phantom,
  branches,
  reactionTime,
  activeNextPiece,
  hoveredBranchKey = null,
}) {
  if (!this.svg || !pieceId || !phantom) {
    this.clear();
    return;
  }

  const resolvedBranches = branches || groupPhantomBranches(phantom);
  if (resolvedBranches.length === 0) {
    this.clear();
    return;
  }

  this.currentRenderArgs = {
    pieceId,
    phantom,
    branches: resolvedBranches,
    reactionTime,
    activeNextPiece: activeNextPiece || null,
    hoveredBranchKey: hoveredBranchKey || null,
  };

  this.svg.innerHTML = "";

  const branchItems = [];
  for (const branch of resolvedBranches) {
    const geom = getPieceGeometry(pieceId, branch.rot, branch.x, branch.y);
    if (!geom) {
      continue;
    }
    const isActive =
      activeNextPiece != null && branch.pieces.indexOf(activeNextPiece) !== -1;
    const isHovered =
      hoveredBranchKey != null && branch.key === hoveredBranchKey;
    const isDimmed = hoveredBranchKey != null && !isHovered;
    branchItems.push({ branch, geom, isActive, isHovered, isDimmed });
  }

  if (branchItems.length === 0) {
    this.clear();
    return;
  }

  const midairGeom =
    phantom.midair != null
      ? getPieceGeometry(
          pieceId,
          phantom.midair.rot,
          phantom.midair.x,
          phantom.midair.y
        )
      : null;

  const DIM_OPACITY = "0.2";

  // Layer 1: Branch placements (alternatives -> active -> hovered on top).
  const altBranchesGroup = createSvgEl("g", {
    class: "precompute-alt-branches",
  });
  const activeBranchesGroup = createSvgEl("g", {
    class: "precompute-active-branches",
  });
  const hoveredBranchesGroup = createSvgEl("g", {
    class: "precompute-hovered-branches",
  });

  for (const item of branchItems) {
    const targetGroup = item.isHovered
      ? hoveredBranchesGroup
      : item.isActive
      ? activeBranchesGroup
      : altBranchesGroup;
    const itemGroup = item.isDimmed
      ? createSvgEl("g", { opacity: DIM_OPACITY })
      : targetGroup;

    for (const [col, row] of item.geom.cells) {
      if (col < 0 || col >= NUM_COLUMN || row < 0 || row >= NUM_ROW) {
        continue;
      }
      const rx = col * SQUARE_SIZE + 0.5;
      const ry = row * SQUARE_SIZE + 0.5;
      if (item.isActive) {
        itemGroup.appendChild(
          createSvgEl("rect", {
            x: rx,
            y: ry,
            width: MINO_DRAW_SIZE - 1,
            height: MINO_DRAW_SIZE - 1,
            rx: 1.5,
            fill: item.isHovered
              ? "rgba(96, 165, 250, 0.68)"
              : "rgba(96, 165, 250, 0.52)",
            stroke: item.isHovered ? "#a5f3fc" : "#7dd3fc",
            "stroke-width": item.isHovered ? 2 : 1.5,
          })
        );
        // Subtle top-left bevel highlight so the chosen block reads solid.
        itemGroup.appendChild(
          createSvgEl("rect", {
            x: rx + 2,
            y: ry + 2,
            width: MINO_DRAW_SIZE - 5,
            height: 3,
            rx: 0.5,
            fill: "rgba(255, 255, 255, 0.25)",
          })
        );
      } else if (item.isHovered) {
        // Elevate a hovered alternative adjustment to a crisp solid translucent
        // amber block on top so overlapping cells read effortlessly.
        itemGroup.appendChild(
          createSvgEl("rect", {
            x: rx,
            y: ry,
            width: MINO_DRAW_SIZE - 1,
            height: MINO_DRAW_SIZE - 1,
            rx: 1.5,
            fill: "rgba(217, 154, 38, 0.55)",
            stroke: "#fde047",
            "stroke-width": 1.9,
          })
        );
        itemGroup.appendChild(
          createSvgEl("rect", {
            x: rx + 2,
            y: ry + 2,
            width: MINO_DRAW_SIZE - 5,
            height: 3,
            rx: 0.5,
            fill: "rgba(255, 255, 255, 0.2)",
          })
        );
      } else {
        itemGroup.appendChild(
          createSvgEl("rect", {
            x: rx,
            y: ry,
            width: MINO_DRAW_SIZE - 1,
            height: MINO_DRAW_SIZE - 1,
            rx: 1.5,
            fill: "rgba(154, 108, 28, 0.34)",
            stroke: "#e0a838",
            "stroke-width": 1.4,
            "stroke-dasharray": "3 2",
          })
        );
      }
    }
    if (item.isDimmed) {
      targetGroup.appendChild(itemGroup);
    }
  }
  this.svg.appendChild(altBranchesGroup);
  this.svg.appendChild(activeBranchesGroup);
  this.svg.appendChild(hoveredBranchesGroup);

  // Layer 2: Dashed connectors from mid-air phantom to each branch.
  if (midairGeom) {
    const altLinesGroup = createSvgEl("g", { class: "precompute-alt-lines" });
    const activeLinesGroup = createSvgEl("g", {
      class: "precompute-active-lines",
    });
    const hoveredLinesGroup = createSvgEl("g", {
      class: "precompute-hovered-lines",
    });

    for (const item of branchItems) {
      const dx = item.geom.cx - midairGeom.cx;
      const dy = item.geom.cy - midairGeom.cy;
      if (Math.hypot(dx, dy) < 6) {
        continue;
      }
      const lineAttrs = {
        x1: midairGeom.cx.toFixed(1),
        y1: midairGeom.cy.toFixed(1),
        x2: item.geom.cx.toFixed(1),
        y2: item.geom.cy.toFixed(1),
        stroke: item.isActive
          ? "rgba(103, 232, 249, 0.9)"
          : item.isHovered
          ? "rgba(253, 224, 71, 0.95)"
          : "rgba(224, 168, 56, 0.6)",
        "stroke-width": item.isHovered ? 2.1 : item.isActive ? 1.8 : 1.35,
        "stroke-dasharray":
          item.isHovered || item.isActive ? "4.5 3" : "3.5 3.5",
        "stroke-linecap": "round",
      };
      if (item.isDimmed) {
        lineAttrs.opacity = DIM_OPACITY;
      }
      const line = createSvgEl("line", lineAttrs);
      const targetGroup = item.isHovered
        ? hoveredLinesGroup
        : item.isActive
        ? activeLinesGroup
        : altLinesGroup;
      targetGroup.appendChild(line);
    }

    this.svg.appendChild(altLinesGroup);
    this.svg.appendChild(activeLinesGroup);
    this.svg.appendChild(hoveredLinesGroup);
  }

  // Layer 3: Mid-air phantom piece + reaction-frame badge.
  if (midairGeom) {
    const phantomGroup = createSvgEl("g", { class: "precompute-phantom" });
    for (const [col, row] of midairGeom.cells) {
      if (col < 0 || col >= NUM_COLUMN || row < 0 || row >= NUM_ROW) {
        continue;
      }
      phantomGroup.appendChild(
        createSvgEl("rect", {
          x: col * SQUARE_SIZE + 0.5,
          y: row * SQUARE_SIZE + 0.5,
          width: MINO_DRAW_SIZE - 1,
          height: MINO_DRAW_SIZE - 1,
          rx: 1.5,
          fill: "rgba(48, 42, 28, 0.72)",
          stroke: "#67e8f9",
          "stroke-width": 1.6,
          "stroke-dasharray": "3.5 2",
        })
      );
    }

    const rtLabel =
      phantom.midair.frameIndex != null
        ? `${phantom.midair.frameIndex}f`
        : `${reactionTime}f`;
    const placeRight = midairGeom.maxCol <= NUM_COLUMN - 3;
    const labelX = placeRight
      ? (midairGeom.maxCol + 1) * SQUARE_SIZE + 2
      : Math.max(2, midairGeom.minCol * SQUARE_SIZE - 4);
    const labelY = Math.max(
      11,
      Math.min(BOARD_VIEW_H - 4, midairGeom.minRow * SQUARE_SIZE + 10)
    );
    const rtText = createSvgEl("text", {
      x: labelX,
      y: labelY,
      "text-anchor": placeRight ? "start" : "end",
      fill: "#67e8f9",
      stroke: "rgba(0, 0, 0, 0.85)",
      "stroke-width": 2.5,
      "paint-order": "stroke",
      "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace",
      "font-size": 9.5,
      "font-weight": 700,
    });
    rtText.textContent = rtLabel;
    phantomGroup.appendChild(rtText);
    this.svg.appendChild(phantomGroup);
  }

  // Layer 4: Piece-group pill badges (alternatives -> active -> hovered on top).
  const pills = layoutBranchPills(branchItems);
  const altPillsGroup = createSvgEl("g", { class: "precompute-alt-pills" });
  const activePillsGroup = createSvgEl("g", {
    class: "precompute-active-pills",
  });
  const hoveredPillsGroup = createSvgEl("g", {
    class: "precompute-hovered-pills",
  });

  for (const pill of pills) {
    const { isActive, isHovered, isDimmed } = pill.item;
    const g = createSvgEl("g", isDimmed ? { opacity: DIM_OPACITY } : null);
    g.appendChild(
      createSvgEl("rect", {
        x: pill.x.toFixed(1),
        y: pill.y.toFixed(1),
        width: pill.width,
        height: pill.height,
        rx: 5,
        fill: isActive ? "rgba(15, 30, 42, 0.94)" : "rgba(28, 24, 16, 0.94)",
        stroke: isActive
          ? isHovered
            ? "#a5f3fc"
            : "#67e8f9"
          : isHovered
          ? "#fde047"
          : "#d4a038",
        "stroke-width": isHovered ? 1.6 : isActive ? 1.25 : 1.1,
      })
    );
    const text = createSvgEl("text", {
      x: (pill.x + pill.width / 2).toFixed(1),
      y: (pill.y + pill.height / 2 + 0.5).toFixed(1),
      "text-anchor": "middle",
      "dominant-baseline": "central",
      fill: isActive ? "#e0f7fa" : isHovered ? "#fef08a" : "#f5cf76",
      "font-family": "ui-monospace, SFMono-Regular, Menlo, monospace",
      "font-size": 8.8,
      "font-weight": 700,
    });
    text.textContent = pill.label;
    g.appendChild(text);
    const targetGroup = isHovered
      ? hoveredPillsGroup
      : isActive
      ? activePillsGroup
      : altPillsGroup;
    targetGroup.appendChild(g);
  }

  this.svg.appendChild(altPillsGroup);
  this.svg.appendChild(activePillsGroup);
  this.svg.appendChild(hoveredPillsGroup);

  this.svg.style.display = this.temporarilyHidden ? "none" : "block";
};

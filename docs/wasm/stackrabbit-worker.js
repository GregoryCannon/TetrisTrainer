let pendingInitMessages = [];

var Module = {
  initialized: false,
  onRuntimeInitialized: () => {
    console.log("onRuntimeInitialized 3");
    Module.initialized = true;
    self.onmessage = handle_message;
    for (const msg of pendingInitMessages) {
      handle_message(msg);
    }
    pendingInitMessages = [];
  },
};

const SR_PIECES_INDEXES = {
  I: 0,
  O: 1,
  L: 2,
  J: 3,
  T: 4,
  S: 5,
  Z: 6,
};

const DELIM = "|";

// The WASM backend returns JSON on success but sometimes a plaintext string
// instead (e.g. "Error: player move not found"). Letting JSON.parse throw on
// those surfaces a cryptic SyntaxError ("Unexpected token 'E'..."), so detect
// non-JSON output and surface the backend's message directly.
function parseBackendJson(rawRes, methodName) {
  if (typeof rawRes !== "string") {
    return rawRes;
  }
  const trimmed = rawRes.trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return JSON.parse(trimmed);
  }
  throw new Error(
    trimmed.startsWith("Error:")
      ? trimmed
      : `Backend method ${methodName} returned non-JSON output: ${trimmed}`
  );
}

function getStackRabbitArgString(args) {
  const pruningBreadth =
    args.pruningBreadth != null ? args.pruningBreadth : 12;
  // Make playouts exhaustive for small lengths (non-tournament modes only;
  // negative pruningBreadth uses playoutCount as a total playout or ms budget).
  const playoutCount =
    pruningBreadth >= 0 && args.playoutLength <= 3
      ? Math.pow(7, args.playoutLength)
      : args.playoutCount;
  const currentPieceIndex = SR_PIECES_INDEXES[args.currentPiece];
  const nextPieceIndex = SR_PIECES_INDEXES.hasOwnProperty(args.nextPiece)
    ? SR_PIECES_INDEXES[args.nextPiece]
    : -1;

  const fieldsToJoin = [
    args.board,
    args.level,
    args.lines,
    currentPieceIndex,
    nextPieceIndex,
    args.inputFrameTimeline,
    playoutCount,
    args.playoutLength,
  ];

  // PruningBreadth must be explicitly provided (the engine defaults it to 12
  // when omitted) for the aggression level that follows it to parse, so both
  // are always appended together. The aggression level defaults to "safe".
  fieldsToJoin.push(
    pruningBreadth,
    args.aggressionLevel != null ? args.aggressionLevel : "safe"
  );

  // Trailing engine fields: DAS charge (-1 = tap mode, 0-16 = DAS mode holding
  // that charge) and reaction time in frames (0 = piece unplaced at reaction
  // time). Both are appended after the aggression level to keep the pipe-delimited
  // field order the C++ parser expects.
  fieldsToJoin.push(
    args.dasCharge != null ? args.dasCharge : -1,
    args.reactionTime != null ? args.reactionTime : 0
  );

  return fieldsToJoin.join(DELIM) + DELIM; // The C++ parsing requires an extra delimiter at the end.
}

// Append the player's resulting board when present, so the engine
// force-includes the player's move in the returned move list. Applies to
// both RATE_MOVE and GET_TOP_MOVES requests in the latest WASM bundle.
function maybeAppendSecondBoard(args) {
  if (args.secondBoard) {
    args.board += DELIM + args.secondBoard;
  }
}

function toValidatedInt32(value) {
  return Number.isInteger(value) && value >= -0x80000000 && value <= 0x7fffffff
    ? value
    : -1;
}

// supported methods
const API = {
  getLockValueLookup: (args) => {
    const rawRes = Module.getLockValueLookup(getStackRabbitArgString(args));
    return parseBackendJson(rawRes, "getLockValueLookup");
  },
  getMove: (args) => {
    const rawRes = Module.getMove(getStackRabbitArgString(args));
    return parseBackendJson(rawRes, "getMove");
  },
  getTopMoves: (args) => {
    maybeAppendSecondBoard(args);
    const rawRes = Module.getTopMoves(getStackRabbitArgString(args));
    return parseBackendJson(rawRes, "getTopMoves");
  },
  getTopMovesHybrid: (args) => {
    maybeAppendSecondBoard(args);
    const rawRes = Module.getTopMovesHybrid(getStackRabbitArgString(args));
    return parseBackendJson(rawRes, "getTopMovesHybrid");
  },
  rateMove: (args) => {
    maybeAppendSecondBoard(args);

    console.log("Request string:", getStackRabbitArgString(args));
    const rawRes = Module.rateMove(getStackRabbitArgString(args));
    return parseBackendJson(rawRes, "rateMove");
  },
  precomputeJson: (args) => {
    const preArgs = Object.assign({}, args, { nextPiece: -1 });
    const rawRes = Module.precomputeJson(getStackRabbitArgString(preArgs));
    return parseBackendJson(rawRes, "precomputeJson");
  },
  // Optional rotCooldown defaults to dpadCooldown only when omitted (null/undefined);
  // any non-integer value is forwarded as -1 so C++ rejects it cleanly.
  bfsMoveSearch: (args) => {
    const safeArgs = args && typeof args === "object" ? args : {};
    const pieceIndex =
      typeof safeArgs.currentPiece === "number"
        ? toValidatedInt32(safeArgs.currentPiece)
        : typeof safeArgs.currentPiece === "string" &&
            SR_PIECES_INDEXES.hasOwnProperty(safeArgs.currentPiece)
          ? SR_PIECES_INDEXES[safeArgs.currentPiece]
          : -1;
    const dpadCooldown = toValidatedInt32(safeArgs.dpadCooldown);
    const rotCooldown =
      safeArgs.rotCooldown == null
        ? dpadCooldown
        : toValidatedInt32(safeArgs.rotCooldown);
    const returnInputSequences = Boolean(safeArgs.returnInputSequences);
    const rawRes = Module.bfsMoveSearch(
      typeof safeArgs.board === "string" ? safeArgs.board : "",
      toValidatedInt32(safeArgs.level),
      pieceIndex,
      dpadCooldown,
      rotCooldown,
      returnInputSequences
    );
    return parseBackendJson(rawRes, "bfsMoveSearch");
  },
};

function handle_message(e) {
  try {
    const [method, ...args] = e.data;
    const result = API[method].apply(API, args);
    self.postMessage({ result });
  } catch (err) {
    console.error(err);
    self.postMessage({
      error: err && err.message ? err.message : String(err),
    });
  }
}

self.onmessage = (e) => {
  pendingInitMessages.push(e);
};

importScripts("./compiledWasmRabbit.js");

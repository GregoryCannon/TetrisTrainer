/**
 * Google Apps Script backend for the TetrisTrainer Stacking Benchmark Leaderboard
 * (Official Mode: Level 18, 10 Hz, 5s Timed, No Next Box — Set of 5 / Set of 10).
 *
 * SETUP INSTRUCTIONS:
 * 1. Create a new Google Sheet (e.g. "TetrisTrainer Stacking Benchmark").
 * 2. In the Sheet, open Extensions -> Apps Script.
 * 3. Delete any starter code and paste this entire file into Code.gs, then Save.
 * 4. Click Deploy -> New deployment -> Select type: Web app.
 *      - Execute as: Me
 *      - Who has access: Anyone
 * 5. Click Deploy, authorize when prompted, and copy the Web app URL.
 * 6. Paste that URL into LEADERBOARD_WEB_APP_URL in src/theory_leaderboard.js
 *    and run `npm run make`.
 */

var SHEET_NAME = "Leaderboard";
var MAX_ENTRIES_PER_FORMAT = 50;
var HEADERS = [
  "timestamp",
  "format",
  "player",
  "avgScore",
  "medianScore",
  "avgLines",
  "medianLines",
  "gameScores",
  "flags",
  "undoCount",
  "pauseCount",
  "setSeed",
  "sha256",
];

var SUBSTRING_BLOCKED_PATTERNS = [
  /fuck|fuk|fck|fvck|fack/,
  /shit|shyt/,
  /bitch|biatch/,
  /cunt/,
  /whore|h0re/,
  /slut/,
  /nigg(?:er|a|ah|uh|r|s)?|n1gg/,
  /fagg?ot|faggt/,
  /retard/,
  /chink/,
  /kike/,
  /tranny|trannie/,
  /hitler|nazi|swastika/,
  /penis|vagina|pussy|dildo|scrotum|ballsack|testicle/,
  /blowjob|handjob|rimjob|footjob|cumshot|jizz|bukkake|hentai|masturbat|orgasm|incest/,
  /porn|xxx/,
  /rapist|pedophil|molest/,
  /asshole|dumbass|jackass|fatass|badass|dipshit|bullshit|motherf/,
  /cocksuck|dickhead|douchebag|bastard/,
  /killyourself|killurself/,
];

var BENIGN_EXCEPTIONS_REGEX = /\b(?:scunthorpe|shiitake|shittake)\b/g;

var BOUNDARY_BLOCKED_REGEX =
  /(?:^|[^a-z])(?:ass|anal|boob|boobs|cock|cocks|coon|crap|cum|cums|dick|dicks|dyke|fag|fags|gtfo|hoe|hoes|kkk|kys|milf|nsfw|pedo|piss|rape|sex|sexy|spic|stfu|thot|tit|tits|titty|twat|wetback|wtf)(?:$|[^a-z])/;

var LEET_MAP = {
  "4": "a",
  "@": "a",
  "8": "b",
  "3": "e",
  "1": "i",
  "!": "i",
  "|": "i",
  "0": "o",
  "$": "s",
  "5": "s",
  "7": "t",
  "+": "t",
};

function isInappropriatePlayerName(raw) {
  var str = String(raw || "").toLowerCase();
  if (typeof str.normalize === "function") {
    str = str.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  }
  var boundaryLeet = str.replace(/[4@831!|0$57+]/g, function (ch, idx, full) {
    var prev = idx > 0 ? full.charAt(idx - 1) : "";
    var next = idx + 1 < full.length ? full.charAt(idx + 1) : "";
    var touchingLetter = /[a-z]/.test(prev) && /[a-z]/.test(next);
    var leadingSymbol = /[@!$+]/.test(ch);
    return touchingLetter || leadingSymbol ? LEET_MAP[ch] || ch : ch;
  });
  var boundaryCollapsed = boundaryLeet.replace(/([a-z])\1{2,}/g, "$1$1");
  var withoutBenign = str.replace(BENIGN_EXCEPTIONS_REGEX, " ");
  var leetAll = withoutBenign.replace(/[4@831!|0$57+]/g, function (ch) {
    return LEET_MAP[ch] || ch;
  });
  var squeezed = leetAll.replace(/[^a-z]/g, "");
  var squeezedCollapsed = squeezed.replace(/(.)\1{2,}/g, "$1$1");
  var squeezedSingle = squeezed.replace(/(.)\1+/g, "$1");

  for (var i = 0; i < SUBSTRING_BLOCKED_PATTERNS.length; i++) {
    var re = SUBSTRING_BLOCKED_PATTERNS[i];
    if (
      re.test(squeezed) ||
      re.test(squeezedCollapsed) ||
      re.test(squeezedSingle)
    ) {
      return true;
    }
  }
  return BOUNDARY_BLOCKED_REGEX.test(boundaryCollapsed);
}

function getOrCreateSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function buildTopList(rows, targetFormat) {
  var bestByPlayer = {};

  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var format = Number(row[1]);
    if (format !== targetFormat) {
      continue;
    }
    var player = String(row[2] || "").trim();
    var avgScore = Number(row[3]);
    if (!player || !isFinite(avgScore) || avgScore < 0) {
      continue;
    }

    var entry = {
      timestamp: String(row[0] || ""),
      format: format,
      player: player,
      avgScore: avgScore,
      medianScore: Number(row[4]) || 0,
      avgLines: Number(row[5]) || 0,
      medianLines: Number(row[6]) || 0,
      gameScores: String(row[7] || ""),
      flags: String(row[8] || "clean"),
      undoCount: Number(row[9]) || 0,
      pauseCount: Number(row[10]) || 0,
      setSeed: String(row[11] || ""),
    };

    var key = player.toLowerCase();
    var existing = bestByPlayer[key];
    if (!existing || entry.avgScore > existing.avgScore) {
      bestByPlayer[key] = entry;
    }
  }

  var list = Object.keys(bestByPlayer).map(function (k) {
    return bestByPlayer[k];
  });
  list.sort(function (a, b) {
    if (b.avgScore !== a.avgScore) {
      return b.avgScore - a.avgScore;
    }
    return b.medianScore - a.medianScore;
  });

  return list.slice(0, MAX_ENTRIES_PER_FORMAT);
}

function doGet() {
  try {
    var sheet = getOrCreateSheet();
    var lastRow = sheet.getLastRow();
    var rows =
      lastRow > 1
        ? sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues()
        : [];
    return jsonResponse({
      ok: true,
      set5: buildTopList(rows, 5),
      set10: buildTopList(rows, 10),
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: "Empty request body" });
    }
    var body = JSON.parse(e.postData.contents);
    var format = Number(body.format);
    if (format !== 5 && format !== 10) {
      return jsonResponse({ ok: false, error: "Format must be 5 or 10" });
    }

    var player = String(body.player || "")
      .replace(/[\r\n\t]/g, " ")
      .trim()
      .slice(0, 24);
    if (!player) {
      return jsonResponse({ ok: false, error: "Player name is required" });
    }
    if (isInappropriatePlayerName(player)) {
      return jsonResponse({
        ok: false,
        error: "Please choose a different name.",
      });
    }

    var avgScore = Number(body.avgScore);
    var medianScore = Number(body.medianScore);
    var avgLines = Number(body.avgLines);
    var medianLines = Number(body.medianLines);
    if (
      !isFinite(avgScore) ||
      avgScore < 0 ||
      !isFinite(medianScore) ||
      medianScore < 0 ||
      !isFinite(avgLines) ||
      avgLines < 0 ||
      !isFinite(medianLines) ||
      medianLines < 0
    ) {
      return jsonResponse({ ok: false, error: "Invalid numeric stats" });
    }

    var sha256 = String(body.sha256 || "").trim();
    if (!/^[0-9a-f]{64}$/.test(sha256)) {
      return jsonResponse({ ok: false, error: "Missing or invalid SHA-256" });
    }

    var sheet = getOrCreateSheet();
    var timestamp = String(body.completedAt || new Date().toISOString());
    var gameScores = String(body.gameScores || "").slice(0, 200);
    var flags = String(body.flags || "clean").slice(0, 120);
    var undoCount = Math.max(0, Math.trunc(Number(body.undoCount) || 0));
    var pauseCount = Math.max(0, Math.trunc(Number(body.pauseCount) || 0));
    var setSeed = String(body.setSeed != null ? body.setSeed : "");

    sheet.appendRow([
      timestamp,
      format,
      player,
      avgScore,
      medianScore,
      avgLines,
      medianLines,
      gameScores,
      flags,
      undoCount,
      pauseCount,
      setSeed,
      sha256,
    ]);

    return jsonResponse({ ok: true });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// LCA Bridge Content Script — chess.com & lichess.org -> Lunar Chess Assist (127.0.0.1:27182)
(() => {
  const BRIDGE_URL = "http://127.0.0.1:27182/fen";
  let lastFenSent = "";
  let enabled = true;
  let copyClipboard = false;

  chrome.storage?.local?.get(["lcaEnabled", "lcaClipboard"], (res) => {
    if (typeof res?.lcaEnabled === "boolean") enabled = res.lcaEnabled;
    if (typeof res?.lcaClipboard === "boolean") copyClipboard = res.lcaClipboard;
  });

  chrome.storage?.onChanged?.addListener((changes) => {
    if (changes.lcaEnabled) enabled = changes.lcaEnabled.newValue;
    if (changes.lcaClipboard) copyClipboard = changes.lcaClipboard.newValue;
  });

  function buildFenFromGrid(grid, sideToMove) {
    let placement = "";
    for (let r = 7; r >= 0; r--) {
      let empty = 0;
      for (let f = 0; f < 8; f++) {
        const ch = grid[r][f];
        if (!ch) {
          empty++;
        } else {
          if (empty > 0) {
            placement += empty;
            empty = 0;
          }
          placement += ch;
        }
      }
      if (empty > 0) placement += empty;
      if (r > 0) placement += "/";
    }

    // Infer castling rights from piece placement
    let castling = "";
    if (grid[0][4] === "K") {
      if (grid[0][7] === "R") castling += "K";
      if (grid[0][0] === "R") castling += "Q";
    }
    if (grid[7][4] === "k") {
      if (grid[7][7] === "r") castling += "k";
      if (grid[7][0] === "r") castling += "q";
    }
    if (!castling) castling = "-";

    return `${placement} ${sideToMove} ${castling} - 0 1`;
  }

  function getScreenBoardRect(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (r.width < 64 || r.height < 64) return null;
    const dpr = window.devicePixelRatio || 1;
    const borderX = Math.max(0, (window.outerWidth - window.innerWidth) / 2);
    const topChrome = Math.max(0, (window.outerHeight - window.innerHeight) - borderX);
    const x = Math.round((window.screenX + borderX + r.left) * dpr);
    const y = Math.round((window.screenY + topChrome + r.top) * dpr);
    const w = Math.round(r.width * dpr);
    const h = Math.round(r.height * dpr);
    return { x, y, w, h };
  }

  function findChessComBoard() {
    const direct = document.querySelector("wc-chess-board, chess-board, .board");
    if (direct) return direct;
    for (const node of document.querySelectorAll("*")) {
      if (node.shadowRoot) {
        const inner = node.shadowRoot.querySelector("wc-chess-board, chess-board, .board");
        if (inner) return inner;
      }
    }
    return null;
  }

  function queryPiecesDeep(board) {
    const out = [];
    const collect = (root) => {
      if (!root) return;
      out.push(...root.querySelectorAll(".piece"));
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) collect(el.shadowRoot);
      }
    };
    collect(board);
    if (board.shadowRoot) collect(board.shadowRoot);
    return out;
  }

  function readChessCom() {
    const board = findChessComBoard();
    if (!board) return null;

    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    const pieces = queryPiecesDeep(board);
    if (!pieces.length) return null;

    const mapPiece = {
      wp: "P", wn: "N", wb: "B", wr: "R", wq: "Q", wk: "K",
      bp: "p", bn: "n", bb: "b", br: "r", bq: "q", bk: "k"
    };

    const flipped = board.classList.contains("flipped") || Boolean(board.flipped);
    const bRect = board.getBoundingClientRect();

    let foundCount = 0;
    for (const el of pieces) {
      let pieceChar = null;
      let file = -1;
      let rank = -1;
      for (const cls of el.classList) {
        if (mapPiece[cls]) pieceChar = mapPiece[cls];
        if (cls.startsWith("square-") && cls.length === 9) {
          file = parseInt(cls[7], 10) - 1;
          rank = parseInt(cls[8], 10) - 1;
        }
      }
      if (pieceChar && (file < 0 || rank < 0) && bRect.width > 64) {
        const pr = el.getBoundingClientRect();
        const col = Math.floor(((pr.left + pr.width / 2) - bRect.left) / (bRect.width / 8));
        const row = Math.floor(((pr.top + pr.height / 2) - bRect.top) / (bRect.height / 8));
        if (col >= 0 && col < 8 && row >= 0 && row < 8) {
          file = flipped ? (7 - col) : col;
          rank = flipped ? row : (7 - row);
        }
      }
      if (pieceChar && file >= 0 && file < 8 && rank >= 0 && rank < 8) {
        grid[rank][file] = pieceChar;
        foundCount++;
      }
    }
    if (foundCount < 2) return null;

    // Infer side to move from move list ply count if visible
    let sideToMove = "w";
    const moveNodes = document.querySelectorAll(
      "wc-simple-move-list .node, .move-list-wrapper .node, .vertical-move-list .node, [data-ply]"
    );
    if (moveNodes.length > 0) {
      sideToMove = (moveNodes.length % 2 === 0) ? "w" : "b";
    } else {
      const clocks = document.querySelectorAll(".clock-component.clock-player-turn");
      if (clocks.length === 1) {
        const isBottom = clocks[0].closest(".board-layout-bottom") !== null;
        sideToMove = (isBottom !== flipped) ? "w" : "b";
      }
    }

    return {
      fen: buildFenFromGrid(grid, sideToMove),
      flipped,
      playingAs: flipped ? "b" : "w",
      site: "chess.com",
      rect: getScreenBoardRect(board)
    };
  }

  function readLichess() {
    const cgBoard = document.querySelector("cg-board");
    if (!cgBoard) return null;
    const rect = cgBoard.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 50) return null;

    const cgWrap = cgBoard.closest(".cg-wrap");
    const flipped = cgWrap ? cgWrap.classList.contains("orientation-black") : false;
    const sqW = rect.width / 8;
    const sqH = rect.height / 8;

    const grid = Array.from({ length: 8 }, () => Array(8).fill(null));
    const roleMap = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q", king: "k" };

    const pieces = cgBoard.querySelectorAll("piece");
    let foundCount = 0;
    for (const el of pieces) {
      const isWhite = el.classList.contains("white");
      const isBlack = el.classList.contains("black");
      if (!isWhite && !isBlack) continue;

      let ch = null;
      for (const [role, letter] of Object.entries(roleMap)) {
        if (el.classList.contains(role)) {
          ch = isWhite ? letter.toUpperCase() : letter;
          break;
        }
      }
      if (!ch) continue;

      const pr = el.getBoundingClientRect();
      const cx = pr.left + pr.width / 2 - rect.left;
      const cy = pr.top + pr.height / 2 - rect.top;
      const col = Math.floor(cx / sqW);
      const row = Math.floor(cy / sqH);
      if (col < 0 || col >= 8 || row < 0 || row >= 8) continue;

      const file = flipped ? (7 - col) : col;
      const rank = flipped ? row : (7 - row);
      grid[rank][file] = ch;
      foundCount++;
    }
    if (foundCount < 2) return null;

    let sideToMove = "w";
    const plies = document.querySelectorAll("l4x kwdb, .tview2 move, rm6 l4x kwdb");
    if (plies.length > 0) {
      sideToMove = (plies.length % 2 === 0) ? "w" : "b";
    }

    return {
      fen: buildFenFromGrid(grid, sideToMove),
      flipped,
      site: "lichess.org",
      rect: getScreenBoardRect(cgBoard)
    };
  }

  let lastMainMsgAt = 0;

  async function sendState(state) {
    if (!enabled || !state || !state.fen) return;
    const r = state.rect || { x: 0, y: 0, w: 0, h: 0 };
    const sig = `${state.fen}|${state.flipped}|${r.x},${r.y},${r.w},${r.h}`;
    if (sig === lastFenSent) return;
    lastFenSent = sig;

    chrome.storage?.local?.set({
      lcaLastFen: state.fen,
      lcaLastSite: state.site,
      lcaLastTime: Date.now()
    });

    if (copyClipboard && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(state.fen).catch(() => {});
    }

    try {
      await fetch(BRIDGE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state)
      });
    } catch (_) {
      // LCA desktop app not running or bridge closed
    }
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const d = event.data;
    if (!d || d.source !== "lca-page-bridge" || !d.fen) return;
    lastMainMsgAt = Date.now();
    sendState({
      fen: d.fen,
      flipped: Boolean(d.flipped),
      playingAs: d.playingAs || (d.flipped ? "b" : "w"),
      site: d.site || "chess.com",
      rect: d.rect || null
    });
  });

  function tick() {
    if (!enabled) return;
    // If MAIN-world game.getFEN() bridge is actively feeding us, skip DOM fallback
    if (Date.now() - lastMainMsgAt < 1000) return;

    const host = location.hostname;
    let state = null;
    if (host.includes("chess.com")) state = readChessCom();
    else if (host.includes("lichess.org")) state = readLichess();
    if (state) sendState(state);
  }

  setInterval(tick, 150);
})();

// Runs in MAIN world on chess.com & lichess.org to read exact game.getFEN() + board rect
(() => {
  let lastSig = "";

  function findBoardElement() {
    const selectors = ["wc-chess-board", "chess-board", ".board"];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    // Search open shadowRoots
    const all = document.querySelectorAll("*");
    for (const node of all) {
      if (node.shadowRoot) {
        for (const sel of selectors) {
          const inner = node.shadowRoot.querySelector(sel);
          if (inner) return inner;
        }
      }
    }
    return null;
  }

  function findGameObject(board) {
    if (window.game && typeof window.game.getFEN === "function") return window.game;
    if (board && board.game && typeof board.game.getFEN === "function") return board.game;
    const wc = document.querySelector("wc-chess-board");
    if (wc && wc.game && typeof wc.game.getFEN === "function") return wc.game;
    const divBoard = document.querySelector(".board");
    if (divBoard && divBoard.game && typeof divBoard.game.getFEN === "function") return divBoard.game;
    return null;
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

  function pollMainWorld() {
    if (!location.hostname.includes("chess.com")) return;

    const board = findBoardElement();
    const game = findGameObject(board);
    if (!game) return;

    let fen = "";
    try {
      fen = game.getFEN() || "";
    } catch (_) {
      return;
    }
    if (!fen) return;

    let flipped = board ? (board.classList.contains("flipped") || Boolean(board.flipped)) : false;
    let playingAs = flipped ? "b" : "w";
    try {
      if (typeof game.getPlayingAs === "function") {
        const side = game.getPlayingAs();
        if (side === 2 || side === "b" || side === "black") { flipped = true; playingAs = "b"; }
        else if (side === 1 || side === "w" || side === "white") { flipped = false; playingAs = "w"; }
      }
    } catch (_) {}

    const rect = getScreenBoardRect(board);
    const r = rect || { x: 0, y: 0, w: 0, h: 0 };
    const sig = `${fen}|${flipped}|${playingAs}|${r.x},${r.y},${r.w},${r.h}`;
    if (sig === lastSig) return;
    lastSig = sig;

    window.postMessage(
      {
        source: "lca-page-bridge",
        fen,
        flipped,
        playingAs,
        site: "chess.com",
        rect
      },
      "*"
    );
  }

  setInterval(pollMainWorld, 100);
  window.addEventListener("resize", pollMainWorld, { passive: true });
  window.addEventListener("scroll", pollMainWorld, { passive: true });
})();

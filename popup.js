const statusEl = document.getElementById("status");
const fenEl = document.getElementById("fen");
const chkEnabled = document.getElementById("chkEnabled");
const chkClipboard = document.getElementById("chkClipboard");

chrome.storage.local.get(["lcaEnabled", "lcaClipboard", "lcaLastFen", "lcaLastSite"], (res) => {
  if (typeof res.lcaEnabled === "boolean") chkEnabled.checked = res.lcaEnabled;
  if (typeof res.lcaClipboard === "boolean") chkClipboard.checked = res.lcaClipboard;
  if (res.lcaLastFen) {
    fenEl.textContent = `[${res.lcaLastSite || "Board"}] ${res.lcaLastFen}`;
  } else {
    fenEl.textContent = "No board detected yet (refresh chess tab if you just loaded/reloaded extension)";
  }
});

chrome.storage.onChanged.addListener((changes) => {
  if (changes.lcaLastFen?.newValue) {
    fenEl.textContent = changes.lcaLastFen.newValue;
  }
});

chkEnabled.addEventListener("change", () => {
  chrome.storage.local.set({ lcaEnabled: chkEnabled.checked });
});
chkClipboard.addEventListener("change", () => {
  chrome.storage.local.set({ lcaClipboard: chkClipboard.checked });
});

fetch("http://127.0.0.1:27182/status")
  .then((r) => r.json())
  .then((d) => {
    if (d && d.ok) {
      statusEl.textContent = "Connected to Lunar Chess Assist";
      statusEl.className = "status ok";
    }
  })
  .catch(() => {
    statusEl.textContent = "LCA Desktop not detected (start LunarChessAssist.exe)";
    statusEl.className = "status wait";
  });

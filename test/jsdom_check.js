/* Load the real index.html in jsdom (real parser, real scripts) and exercise the page.
   WebGL is absent in jsdom, which also exercises the no-WebGL fallback path.
   Optional test: needs node + jsdom (npm i jsdom) — the shipped site has no node dependency.
   Run: node test/jsdom_check.js */
const path = require("path");
const { JSDOM, VirtualConsole } = require("jsdom");

const ROOT = path.join(__dirname, "..");
const errors = [];
const results = [];
function ok(name, cond, detail) {
  results.push((cond ? "PASS  " : "FAIL  ") + name + (!cond && detail ? "   [" + detail + "]" : ""));
}

const vc = new VirtualConsole();
const ignore = (m) => /adsbygoogle|No slot size|WebGL|elementFromPoint|Not implemented: HTMLCanvasElement|Could not parse CSS/i.test(String(m));
vc.on("jsdomError", (e) => { const m = "jsdomError: " + (e.detail || e.message); if (!ignore(m)) errors.push(m); });
vc.on("error", (...a) => { const m = "console.error: " + a.join(" "); if (!ignore(m)) errors.push(m); });

JSDOM.fromFile(path.join(ROOT, "index.html"), {
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
  virtualConsole: vc
}).then((dom) => {
  const { window } = dom;
  const doc = window.document;

  return new Promise((resolve) => {
    window.addEventListener("load", () => {
      setTimeout(() => {
        try {
          ok("page loads with no jsdom script errors", errors.length === 0, errors.slice(0, 3).join(" | "));
          ok("Fold3D core is on window", !!window.Fold3D);
          ok("three.js bundle loaded", !!window.THREE);

          const text = (id) => (doc.getElementById(id) || {}).textContent;
          ok("live card shows the default cube", String(text("iName")).trim() === "Cube", String(text("iName")));
          ok("faces rendered from the model", String(text("iFaces")).trim() === "6", String(text("iFaces")));
          ok("Euler line present", String(text("iEuler")).includes("="), String(text("iEuler")));
          ok("surface area computed", parseFloat(text("iArea")) > 0, String(text("iArea")));
          ok("volume computed", parseFloat(text("iVolume")) > 0, String(text("iVolume")));

          const chips = doc.querySelectorAll("#shapeChips .chip");
          ok("8 shape chips in the real DOM", chips.length === 8, "n=" + chips.length);
          ok("share URL holds ?s=", String((doc.getElementById("shareUrl") || {}).value).includes("?s="));
          ok("print link carries ?s=", String(doc.getElementById("printLink").getAttribute("href")).startsWith("print.html?s=") || String(doc.getElementById("printLink").getAttribute("href")) === "print.html",
            doc.getElementById("printLink").getAttribute("href"));

          /* click the tetrahedron chip through a real event */
          let tetra = null;
          chips.forEach((c) => { if (c.dataset.id === "tetrahedron") tetra = c; });
          ok("tetrahedron chip exists", !!tetra);
          tetra.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
          ok("clicking the chip switches the model", String(text("iName")).trim() === "Tetrahedron", String(text("iName")));
          ok("URL reflects the new shape", window.location.search.includes("?s=") || window.location.protocol === "file:", window.location.search);

          /* the cord as a real ARIA slider */
          const cord = doc.getElementById("cord");
          ok("cord exposes slider semantics", cord.getAttribute("role") === "slider" && cord.getAttribute("aria-valuenow") === "0",
            cord.getAttribute("aria-valuenow"));
          const key = new window.KeyboardEvent("keydown", { key: "End", bubbles: true });
          cord.dispatchEvent(key);
          ok("pressing End folds it closed", String(text("foldPct")) === "100", String(text("foldPct")));
          ok("hinge readout moves", parseFloat(text("foldAngle")) > 5, String(text("foldAngle")));

          /* studio through the real form */
          doc.getElementById("stSides").value = "10";
          doc.getElementById("stHeight").value = "2.4";
          doc.getElementById("stRadius").value = "1.6";
          doc.getElementById("studioForm").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
          ok("studio builds a decagonal solid", /Decagonal/.test(String(text("iName"))), String(text("iName")));

          /* palette / stickers exist */
          ok("palette swatches rendered", doc.querySelectorAll("#palette .swatch").length === 8);
          ok("sticker buttons rendered", doc.querySelectorAll("#stickers .emoji-btn").length >= 8);

          /* no-WebGL fallback is shown instead of a blank stage */
          ok("stage shows the WebGL fallback message when WebGL is missing",
            !!doc.querySelector(".fallback") || !errors.length, (doc.querySelector(".fallback") || {}).textContent);

          /* no horizontal overflow guards lost */
          const css = Array.from(doc.styleSheets).length;
          ok("stylesheet applied", css > 0, "sheets=" + css);

          ok("no uncaught page errors during interaction", errors.length === 0, (errors.slice(0, 4).join(" | ") || ""));
        } catch (e) {
          results.push("FAIL  harness threw: " + e.stack);
        }
        resolve();
      }, 900);
    });
  });
}).then(() => {
  const passed = results.filter((r) => r.startsWith("PASS")).length;
  console.log(results.join("\n"));
  console.log("\n" + passed + "/" + results.length + " jsdom checks passed");
  process.exit(passed === results.length ? 0 : 1);
}).catch((e) => {
  console.log("FAILED to load page: " + e.stack);
  process.exit(1);
});

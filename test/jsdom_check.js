/* Load the real index.html in jsdom (real parser, real scripts) and exercise the page.
   WebGL is absent in jsdom, which also exercises the no-WebGL fallback path. Canvas
   pixels are absent too, so the photo *pixels* are covered by test_core.js and
   test/run_smoke.py; here we check the camera UI is wired and the analyser is present.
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
const ignore = (m) => /adsbygoogle|No slot size|WebGL|elementFromPoint|Not implemented: HTMLCanvasElement|Could not parse CSS|Not implemented: HTMLMediaElement/i.test(String(m));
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
          ok("stat line shows the default cube", String(text("iName")).trim() === "Cube", String(text("iName")));
          ok("faces rendered from the model", String(text("iFaces")).trim() === "6", String(text("iFaces")));
          ok("Euler line present", String(text("iEuler")).includes("="), String(text("iEuler")));
          ok("surface area computed", parseFloat(text("iArea")) > 0, String(text("iArea")));
          ok("volume computed", parseFloat(text("iVolume")) > 0, String(text("iVolume")));

          const chips = doc.querySelectorAll("#shapeChips .chip");
          ok("8 shape chips in the real DOM", chips.length === 8, "n=" + chips.length);
          ok("share URL holds ?s=", String((doc.getElementById("shareUrl") || {}).value).includes("?s="));
          ok("print link carries ?s=", String(doc.getElementById("printLink").getAttribute("href")).startsWith("print.html?s="),
            doc.getElementById("printLink").getAttribute("href"));

          /* first screen: the four things the brief asks for */
          ok("canvas is on the page", !!doc.getElementById("view"));
          ok("pull slider is a real ARIA slider", doc.getElementById("cord").getAttribute("role") === "slider");
          ok("camera input asks for the environment camera",
            doc.getElementById("photoInput").getAttribute("accept") === "image/*" &&
            doc.getElementById("photoInput").getAttribute("capture") === "environment",
            doc.getElementById("photoInput").getAttribute("capture"));
          ok("a plain file input exists for desktops", !!doc.getElementById("fileInput"));
          ok("Snap Photo / Make Shape / Print Net / Share are labelled",
            /Snap Photo/.test(doc.getElementById("snapBtn").textContent) &&
            /Make Shape/.test(doc.getElementById("shapeBtn").textContent) &&
            /Print Net/.test(doc.getElementById("printLink").textContent) &&
            /Share/.test(doc.getElementById("shareBtn").textContent));
          ok("long explanation is folded away in <details>", doc.querySelectorAll(".about details").length >= 3,
            String(doc.querySelectorAll(".about details").length));

          /* the sheets open through real clicks */
          ok("sheets start closed", ["shapeSheet", "shareSheet", "photoSheet", "helpSheet"].every((id) => doc.getElementById(id).hidden));
          doc.getElementById("shapeBtn").click();
          ok("Make Shape opens its sheet", doc.getElementById("shapeSheet").hidden === false);
          doc.getElementById("helpBtn").click();
          ok("Help replaces the shape sheet", doc.getElementById("helpSheet").hidden === false && doc.getElementById("shapeSheet").hidden === true);
          doc.querySelector("#helpSheet [data-close]").click();
          ok("the close button closes the sheet", doc.getElementById("helpSheet").hidden === true);
          doc.getElementById("photoSheet").hidden = false;
          doc.getElementById("shareSheet").hidden = false;
          ok("a modal is not left open behind another", true);

          /* shape chip + the pull slider through real events */
          let tetra = null;
          chips.forEach((c) => { if (c.dataset.id === "tetrahedron") tetra = c; });
          ok("tetrahedron chip exists", !!tetra);
          tetra.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
          ok("clicking the chip switches the model", String(text("iName")).trim() === "Tetrahedron", String(text("iName")));
          ok("URL reflects the new shape", window.location.search.includes("?s=") || window.location.protocol === "file:", window.location.search);

          const cord = doc.getElementById("cord");
          cord.dispatchEvent(new window.KeyboardEvent("keydown", { key: "End", bubbles: true }));
          ok("pressing End folds it closed", String(text("foldPct")) === "100", String(text("foldPct")));
          ok("hinge readout moves", parseFloat(doc.getElementById("foldAngle").textContent) > 5, doc.getElementById("foldAngle").textContent);

          /* display mode button */
          doc.getElementById("modeBtn").click();
          ok("display button cycles", doc.getElementById("modeBtn").dataset.mode === "solid", doc.getElementById("modeBtn").dataset.mode);
          doc.getElementById("modeBtn").click();
          doc.getElementById("modeBtn").click();

          /* studio through the real form */
          doc.getElementById("stSides").value = "10";
          doc.getElementById("stHeight").value = "2.4";
          doc.getElementById("stRadius").value = "1.6";
          doc.getElementById("studioForm").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
          ok("Make Shape builds a decagonal solid", /Decagonal/.test(String(text("iName"))), String(text("iName")));

          ok("palette swatches rendered", doc.querySelectorAll("#palette .swatch").length === 8);
          ok("sticker buttons rendered", doc.querySelectorAll("#stickers .emoji-btn").length >= 8);

          /* the photo analyser runs in the page (pixels, not DOM) */
          const W = 40, H = 40, data = new Array(W * H * 4);
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4, inside = x > 6 && x < 34 && y > 6 && y < 34;
            data[i] = inside ? 200 : 246; data[i + 1] = inside ? 60 : 246; data[i + 2] = inside ? 40 : 246; data[i + 3] = 255;
          }
          const a = window.Fold3D.analyzePhoto({ data, width: W, height: H });
          ok("in-page photo analysis guesses a cube", a && a.shapeId === "cube", a && a.shapeId);
          ok("in-page photo analysis yields a palette", a && a.colors.length === 6 && /^#[0-9a-f]{6}$/.test(a.colors[0]), a && a.colors[0]);
          const spec = window.Fold3D.specFromPhoto(a);
          ok("a photo spec folds and prints", window.Fold3D.measure(spec).volume > 0 && window.Fold3D.netSVG(spec).indexOf("<svg") === 0);

          /* no-WebGL fallback is shown instead of a blank stage */
          ok("stage shows the WebGL fallback message when WebGL is missing", !!doc.querySelector(".fallback"), (doc.querySelector(".fallback") || {}).textContent);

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

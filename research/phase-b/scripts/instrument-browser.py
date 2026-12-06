from pathlib import Path

WORK = Path(__file__).resolve().parent.parent / "work"
REPO = Path(__file__).resolve().parents[3]
root=WORK / "browser-app"
def patch(file, pairs):
    p=root/file
    source=p.read_text()
    for old,new in pairs:
        assert source.count(old)==1,(file,old)
        source=source.replace(old,new)
    p.write_text(source)
patch("js/workers/generate.js",[
    ('    self.postMessage({ id, result: runTask(task, args) });','''    const stages = {};
    globalThis.__probeWorker = stages;
    const start = performance.timeOrigin + performance.now();
    const result = runTask(task, args);
    const end = performance.timeOrigin + performance.now();
    self.postMessage({ id, result, trace: {start, end, stages} });'''),
])
patch("js/core/hint.js",[
    ('  const found = nextTeachingStep(g);\n  if (!found) return reveal(game, g);','''  const searchStart = performance.now();
  const found = nextTeachingStep(g);
  if (globalThis.__probeWorker) globalThis.__probeWorker.search = performance.now() - searchStart;
  if (!found) return reveal(game, g);'''),
    ('    const result = simplifyForcingProof(g, step);','''    const optimizeStart = performance.now();
    const result = simplifyForcingProof(g, step);
    if (globalThis.__probeWorker) globalThis.__probeWorker.optimize = performance.now() - optimizeStart;'''),
])
patch("js/ui/game.js",[
    ('    const frames = hintFrames(hint, game.board);','''    const probe = globalThis.__probeUi;
    const start = performance.now();
    const frames = hintFrames(hint, game.board);
    if (probe) probe.explain = performance.now() - start;'''),
    ('    showHint();\n    layoutHint();\n    if (touch.matches', '''    const domStart = performance.now();
    showHint();
    layoutHint();
    if (probe) probe.draw = performance.now() - domStart;
    if (touch.matches'''),
    ('        (hintCard.offsetHeight <= innerHeight ? hintCard : nav).scrollIntoView({ block: "nearest" });\n      }\n    }\n  };',
     '''        (hintCard.offsetHeight <= innerHeight ? hintCard : nav).scrollIntoView({ block: "nearest" });
      }
    }
    if(probe) { probe.apply = performance.now() - start; probe.updated = performance.now(); }
  };'''),
    ('type === "step" && ordinaryStep() && getSettings().simplifyForcingHints;',
     'type === "step" && ordinaryStep() && (globalThis.__probeUi?.beta ?? getSettings().simplifyForcingHints);'),
])

# Added to the scratch build for the recorded detailed Chromium run.
patch("js/ui/game.js", [
    ("    ghosted = overlay.draw({\n      visual: shown,",
     "    const overlayStart = performance.now();\n    ghosted = overlay.draw({\n      visual: shown,"),
    ("    const focused = document.activeElement;\n    render();\n    hintText.scrollTop",
     """    if (globalThis.__probeUi) globalThis.__probeUi.overlay = performance.now() - overlayStart;
    const focused = document.activeElement;
    const renderStart = performance.now();
    render();
    if (globalThis.__probeUi) globalThis.__probeUi.renderBoard = performance.now() - renderStart;
    hintText.scrollTop"""),
    ("    showHint();\n    layoutHint();\n    if (probe) probe.draw",
     """    showHint();
    const layoutStart = performance.now();
    layoutHint();
    if (probe) probe.layout = performance.now() - layoutStart;
    if (probe) probe.draw"""),
])

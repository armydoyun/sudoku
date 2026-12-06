from pathlib import Path

WORK = Path(__file__).resolve().parent.parent / "work"
REPO = Path(__file__).resolve().parents[3]
src=(REPO / "js/core/logic/forcing-proof.js").read_text()
dest=WORK / "app/js/core/logic"
one=src.replace("  } while (changed);","  } while (false);")
assert one!=src
(dest/"one-sweep.js").write_text(one)
memo=src.replace("  let current = proof;", """  let cached;
  const replayCandidate = candidate => {
    if (!("split" in candidate)) return replay(grid, candidate);
    const [a,b]=candidate.split.branches;
    const first = a.placements[0], second = b.placements[0];
    if (!cached || cached.placements!==candidate.placements || cached.units!==candidate.units ||
        cached.unit!==candidate.split.unit || cached.first!==first || cached.second!==second) {
      const prefix=replayTrace(grid, candidate);
      cached = {
        placements:candidate.placements, units:candidate.units, unit:candidate.split.unit, first, second,
        board: prefix && !hasContradiction(prefix) && exhaustiveSplit(prefix,candidate.split) ? prefix : null,
      };
    }
    if(!cached.board) return false;
    return candidate.split.branches.every(branch=>{
      const final=replayTrace(cached.board, branch);
      return final !== null && matchesContradiction(final, branch.contradiction);
    });
  };
  let current = proof;""").replace("if (replay(grid, candidate)) {","if (replayCandidate(candidate)) {")
assert memo!=src
(dest/"memo-prefix.js").write_text(memo)

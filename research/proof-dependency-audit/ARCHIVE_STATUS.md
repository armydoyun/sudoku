# PDA-01 repository archive

All original text files, source scripts, summary and controls are preserved byte-for-byte. The original generated output/cases.jsonl is preserved losslessly as output/cases.jsonl.gz to keep the research branch compact. The original manifest and analysis scripts are unchanged.

Compressed file:
- SHA-256: 2070b77f673424346acbb1e8a6b66fe0c688328c244718f9ebfbb2e493d7a3b2
- Uncompressed SHA-256: 066d58e3e2ca957cf942b40898016ac467e225caffb76e9c397d84ff0c485d10
- Gzip blob verified against local archive before committing.

From the repository root, restore and verify the full original archive:

    (cd research/proof-dependency-audit && gzip -dc output/cases.jsonl.gz > output/cases.jsonl && sha256sum -c MANIFEST.sha256)

Or regenerate and verify independently:

    node research/proof-dependency-audit/analyze.mjs .
    python3 research/proof-dependency-audit/verify.py .
    python3 research/proof-dependency-audit/counterexamples.py .
    python3 research/proof-dependency-audit/summarize.py
    (cd research/proof-dependency-audit && sha256sum -c MANIFEST.sha256)

The regenerated cases, controls and summary hashes were independently rechecked during PC-01 and matched the originals exactly. This is research-only and does not authorize a product release or PR.

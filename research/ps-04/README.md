# PS-04 — Integrated bounded proof search
Research only. Requires the extracted original Phase B repository at 22829d4155aa595cd0ad5973e0917c403a3d2288, Node 22 and Python 3 standard library. No runtime dependency or product edits. Only exposed samples.jsonl is consumed. Prior PS-02/03 results are comparisons, not inputs. From this directory:

```sh
sha256sum -c MANIFEST.sha256
node search.mjs <repo> output
python3 verify.py <repo> output
python3 summarize.py output
node search.mjs <repo> /tmp/ps04-reverse --reverse
python3 summarize.py /tmp/ps04-reverse
```

Output includes every plan, checkpoint, work counter, measured metric, strict checkpoint selection, summary, reverse-order timing and determinism verification. Timings are not byte-reproducible. See PROTOCOL and REPORT for experimental constraints and exclusions. The prototype contains research-only diagnostic code and is not a production fallback contract. Original ZIP is the canonical archive; locally unpack to inspect code and raw data.

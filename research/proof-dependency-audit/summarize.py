"""Deterministic aggregation; repeated variants are paired, not independent samples."""
import json, math, sys
from collections import Counter
from pathlib import Path
OUT=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).parent/'output'
rows=[json.loads(l) for l in (OUT/'cases.jsonl').read_text().splitlines()]
def quant(xs):
    a=sorted(xs)
    return {k:a[max(0,math.ceil(p*len(a))-1)] for k,p in [('p50',.5),('p90',.9),('p95',.95),('max',1)]} if a else {}
def aggregate(a):
    st=[x['stats'] for x in a]; e=[s for x in a for s in x['scenes'] if s['kind']!='assumption']; d=[v for s in st for v in s['distances']]; w=[w for x in a for w in x['windows']]; n=len(a)
    sums={k:sum(s[k] for s in st) for k in ('frames','placements','singles','requirements','multi','first','minimum','improvedScenes','pairs','triples','pairSavings','tripleSavings','pairOpportunities','triplesOpportunities','extraCarry','crossScope')}
    windows={str(size):{'count':sum(len(z['ids'])==size for z in w),'additionalBlockerHistogram':dict(sorted(Counter(len(z['blockers'])-z['peakSingleBlockers'] for z in w if len(z['ids'])==size).items())),'unionBlockers':quant([len(z['blockers']) for z in w if len(z['ids'])==size])} for size in (2,3)}
    return {'cases':n,**sums,'evidenceScenes':len(e),'casesImprovedEvidence':sum(s['improvedScenes']>0 for s in st),'casesWithPairs':sum(s['pairs']>0 for s in st),'casesWithTriples':sum(s['triples']>0 for s in st),'references':len(d),'referenceDistance':quant(d),'referencesAtLeast10':sum(i>=10 for i in d),'casesReferenceAtLeast10':sum(any(i>=10 for i in s['distances']) for s in st),'depth':quant([s['depth'] for s in st]),'optimisticDepth':quant([s['optimisticDepth'] for s in st]),'width':quant([s['width'] for s in st]),'peakFirst':quant([s['peakFirst'] for s in st]),'peakMinimum':quant([s['peakMinimum'] for s in st]),'windows':windows,'rejectionReasons':dict(Counter(w['reason'] for x in a for w in x['rejected']))}
result={}
for cohort in ('baseline','holdout','all'):
    result[cohort]={}
    for v in ('original','simplified','minimum'):
        group=[x for x in rows if x['variant']==v and (cohort=='all' or x['cohort']==cohort)]
        result[cohort][v]={'all':aggregate(group),**{k:aggregate([x for x in group if x['kind']==k]) for k in ('chain','linear-net','split-net')}}
(OUT/'summary.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
print('Wrote summary.json')

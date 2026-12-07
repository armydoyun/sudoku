import json,math,sys
from pathlib import Path
out=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).parent/'output'
rows=[json.loads(x) for x in (out/'cases.jsonl').read_text().splitlines()]
def q(a,p=.95):return sorted(a)[math.ceil(p*len(a))-1]
def agg(a):
    r={}
    for k in a[0]['variants']:
        v=[x['variants'][k] for x in a];m=[x['metrics'] for x in v];s=[x['strict']['metrics'] for x in v];p=[x['checks']['P'] for x in v]
        def quality(ms):
            return {'frames':sum(x['frames'] for x in ms),'improved':sum(x['frames']<b['frames'] for x,b in zip(ms,p)),'atLeast25':sum(x['frames']*4<=row['original']*3 for x,row in zip(ms,a)),'hidden':sum(x['hidden'] for x in ms),'requirements':sum(x['blockers'] for x in ms),'depthP95':q([x['depth'] for x in ms]),'coverageP95':q([x['peakCoverage'] for x in ms]),'increases':{k:sum(x[k]>b[k] for x,b in zip(ms,p)) for k in ('hidden','blockers','depth','peakCoverage')}}
        stages={t:{'states':sum(x['stages'].get(t,{}).get('states',0) for x in v),'supports':sum(x['stages'].get(t,{}).get('supports',0) for x in v),'exhausted':sum(x['stages'].get(t,{}).get('exhausted',False) for x in v),'framesSaved':sum(x['checks'][prev]['frames']-x['checks'][t]['frames'] for x in v if t in x['checks'])} for t,prev in [('C','P'),('S','C'),('A','S')]}
        r[k]={'short':quality(m),'strict':quality(s),'work':{k:sum(x['work'][k] for x in v) for k in ('propagation','replay','supports','splitTrials','splitOptions','completedSplits','trials','deletions')},'stages':stages,'fallbacks':sum(x['fallback'] for x in v),'searchMsP95':q([x['searchMs'] for x in v]),'searchPlusValidationMsP95':q([x['searchMs']+x['validationMs'] for x in v]),'searchValidationQualityMsP95':q([x['searchMs']+x['validationMs']+x['qualityMs'] for x in v]),'qualityMsP95':q([x['qualityMs'] for x in v]),'strictStage':{t:sum(x['strict']['stage']==t for x in v) for t in ('P','C','S','A')}}
    return {'cases':len(a),'originalFrames':sum(x['original'] for x in a),'P':quality([x['checks']['P'] for x in v]),'policies':r}
s={k:agg([x for x in rows if k=='all' or x['cohort']==k]) for k in ('baseline','holdout','all')};(out/'summary.json').write_text(json.dumps(s,indent=2)+'\n')

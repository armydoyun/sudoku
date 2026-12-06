"""Targeted negative controls for PDA-01; no product or input changes."""
from copy import deepcopy
from itertools import permutations
import json
from verify import ROOT,OUT,R,D,H,P,load,proof,verify,check_req,cover,legal,put,consistent
S={s['id']:s for s in load(ROOT/'research/phase-b/data/samples.jsonl')}
rows=load(OUT/'cases.jsonl');cases=[]
def pof(row):
    s=S[row['id']];o=proof(s['originalStep']);q=proof(s['simplifiedStep'] or s['originalStep'])
    return {'original':o,'simplified':q,'minimum':s['minimumProof'] or q}[row['variant']]
def rejected(name,row,mutate_row=lambda r:None,mutate_proof=lambda p:None,details=None):
    r=deepcopy(row);p=deepcopy(pof(row));mutate_row(r);mutate_proof(p)
    try: verify(S[row['id']],r,p)
    except AssertionError: cases.append({'test':name,'result':'rejected','sample':row['id'],'variant':row['variant'],'details':details});return
    raise AssertionError('mutation accepted: '+name)
# Use actual evidence-bearing scenes, so mutations differ by exactly one targeted condition.
for row in rows:
    if row['variant']!='simplified' or row['kind']!='split-net':continue
    a=next((s for s in row['scenes'] if s['scope']==2 and s['requirements']),None)
    b=next((s for s in row['scenes'] if s['scope']==1 and s['placement']),None)
    if a and b:
        rejected('foreign-branch-blocker',row,lambda r:r['scenes'][a['id']]['requirements'][0]['blockers'].append(b['id']),details={'scene':a['id'],'inserted':b['id']});break
else:raise AssertionError('no suitable control')
for row in rows:
    a=next((s for s in row['scenes'] if len(s['requirements'])>=2),None)
    if a:
        rejected('missing-AND-requirement',row,lambda r:r['scenes'][a['id']]['requirements'].pop(),details={'scene':a['id']})
        initial={i*10+d for i,m in enumerate(S[row['id']]['candidateMasks']) for d in D if m&(1<<(d-1))}
        phantom=next((i,d) for i in R for d in D if i*10+d not in initial)
        rejected('phantom-initial-candidate',row,lambda r:r['scenes'][a['id']]['requirements'].append({'candidate':list(phantom),'blockers':[a['requirements'][0]['blockers'][0]]}),details={'scene':a['id'],'inserted':phantom});break
for row in rows:
    found=None
    for a in row['scenes']:
        b=next((s for s in row['scenes'] if s['id']>a['id'] and s['scope']==a['scope'] and s['placement']),None)
        if a['requirements'] and b:found=(a,b);break
    if found:
        a,b=found;rejected('future-blocker',row,lambda r:r['scenes'][a['id']]['requirements'][0]['blockers'].append(b['id']),details={'scene':a['id'],'inserted':b['id']});break
for row in rows:
    a=next((s for s in row['scenes'] if any(len(r['blockers'])>1 for r in s['requirements'])),None)
    if a:
        choices=[r['blockers'][0] for r in a['requirements']];i=next(i for i,r in enumerate(a['requirements']) if len(r['blockers'])>1);choices[i]=a['requirements'][i]['blockers'][-1]
        assert cover(a['requirements'],choices);cases.append({'test':'legal-OR-alternative','result':'accepted','sample':row['id'],'variant':row['variant'],'details':{'scene':a['id'],'alternative':choices[i]}});break
# A duplicate branch is not exhaustive even if both copied branches individually reach contradiction.
row=next(r for r in rows if r['kind']=='split-net')
rejected('non-exhaustive-duplicated-branch',row,mutate_proof=lambda p:p['split']['branches'].__setitem__(1,deepcopy(p['split']['branches'][0])))
# Change to a guaranteed nonempty original given; the specified terminal no longer holds.
row=next(r for r in rows if r['kind']!='split-net');given=next(i for i,v in enumerate(S[row['id']]['board']) if v!='0')
rejected('altered-invalid-terminal',row,mutate_proof=lambda p:p.__setitem__('contradiction',{'cell':given}),details={'givenCell':given})
# Rejected real windows are not valid composition candidates. Inject a false positive into the output.
for reason in ['not-jointly-single','permutation-invalid']:
    row=next(r for r in rows if any(w['reason']==reason for w in r['rejected']));w=next(w for w in row['rejected'] if w['reason']==reason)
    ids=w['ids'];fake={'ids':ids,'scope':row['scenes'][ids[0]]['scope'],'blockers':sorted({j for i in ids for j in row['scenes'][i]['first']}),'peakSingleBlockers':max(len(row['scenes'][i]['first']) for i in ids)}
    rejected('false-composition-'+reason,row,lambda r:r['windows'].append(fake),details={'ids':ids,'placements':[row['scenes'][i]['placement'] for i in ids]})
# Synthetic candidate grid: both naked singles are individually legal in same state but conflict.
v=[0]*81;c=[set(D) for _ in R];c[0]={1};c[1]={1}
assert consistent(v,c) and legal(v,c,[0,1],None) and legal(v,c,[1,1],None)
for a,b in permutations(([0,1],[1,1])):
    vv,cc=put(v,c,a);assert not consistent(vv,cc) and not legal(vv,cc,b,None)
cases.append({'test':'conflicting-naked-singles','result':'rejected','sample':'synthetic','details':{'marks':[[0,1],[1,1]]}})
# Synthetic non-conflicting singles, but one immediately destroys the last candidate of a third cell.
# Use 0=1, 40=2 (non-peers); cell 1=1, so placing 0 first produces an early contradiction.
v=[0]*81;c=[set(D) for _ in R];c[0]={1};c[1]={1};c[40]={2}
assert legal(v,c,[0,1],None) and legal(v,c,[40,2],None) and 40 not in P[0]
vv,cc=put(v,c,[0,1]);assert not consistent(vv,cc) and not legal(vv,cc,[40,2],None)
cases.append({'test':'premature-contradiction-despite-nonconflicting-targets','result':'rejected','sample':'synthetic','details':{'marks':[[0,1],[40,2]],'deadCell':1}})
assert len(cases)==11,len(cases)
(OUT/'counterexamples.jsonl').write_text(''.join(json.dumps(c,ensure_ascii=False)+'\n' for c in cases))
print('PASS:',len(cases),'targeted controls')

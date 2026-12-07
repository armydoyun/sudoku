"""Independent Python set replay and budget/output contract (PS-02)."""
import json, sys, copy
from pathlib import Path
R=range(81);D=set(range(1,10))
H=[{i for i in R if f(i)==j} for f in (lambda i:i//9,lambda i:i%9,lambda i:i//27*3+i%9//3) for j in range(9)]
P=[set.union(*(h for h in H if i in h))-{i} for i in R]
def load(p):return [json.loads(x) for x in p.read_text().splitlines()]
def proof(s):return s.get('forcing',s.get('forcingNet'))
def paths(p):return [p]+p.get('split',{}).get('branches',[])
def count(p):return sum(len(t['placements']) for t in paths(p))
def state(s):return list(map(int,s['board'])),[{d for d in D if m&(1<<(d-1))} for m in s['candidateMasks']]
def consistent(v,c):
    return all(bool(v[i])!=bool(c[i]) for i in R) and all(len([v[i] for i in h if v[i]])==len({v[i] for i in h if v[i]}) and set.union(*(c[i] if not v[i] else {v[i]} for i in h))==D for h in H)
def put(v,c,i,d):
    v[i]=d;c[i].clear()
    for j in P[i]:c[j].discard(d)
def terminal(v,c):return [{'cell':i} for i in R if not v[i] and not c[i]]+[{'unit':u,'digit':d} for u,h in enumerate(H) for d in sorted(D-set.union(*(c[i] if not v[i] else {v[i]} for i in h)))]
def replay(s,p):
    v,c=state(s);assert consistent(v,c) and all(not any(v[j] in c[i] for j in P[i] if v[j]) for i in R)
    ends=[];cap=17 if s['originalStep']['technique']=='forcing-chain' else 37
    def trace(t,v,c):
        v=v.copy();c=[a.copy() for a in c];assert set(t)=={'placements','units',('split' if 'split' in t else 'contradiction')}
        assert 1<=len(t['placements'])==len(t['units'])<=cap and t['units'][0] is None
        for k,((i,d),u) in enumerate(zip(t['placements'],t['units'])):
            assert i in R and d in D and (u is None or u in range(27)) and consistent(v,c) and not v[i] and d in c[i]
            if k:assert c[i]=={d} if u is None else i in H[u] and {j for j in H[u] if d in c[j]}=={i} and all(v[j]!=d for j in H[u])
            put(v,c,i,d)
        if 'contradiction' in t:
            e=terminal(v,c);assert t['contradiction'] in e;ends.append(e)
        else:
            assert consistent(v,c) and set(t['split'])=={'unit','branches'} and len(t['split']['branches'])==2
            a,b=t['split']['branches'];(i,d),(j,e)=a['placements'][0],b['placements'][0];u=t['split']['unit']
            assert 'split' not in a and 'split' not in b
            assert (i==j and d!=e and c[i]=={d,e}) if u is None else (d==e and i!=j and {k for k in H[u] if d in c[k]}=={i,j} and all(v[k]!=d for k in H[u]))
            trace(a,v,c);trace(b,v,c)
    trace(p,v,c);return ends


def evidence(s,p):
    _,C=state(s);depths=[];requirements=0
    def trace(t,prior=(),base=0):
        nonlocal requirements
        prior=list(prior)
        def pool(i,u,d):return {(i,x) for x in C[i]} if u is None else {(j,d) for j in H[u] if d in C[j]}
        def dep(alts):
            nonlocal requirements
            requirements+=len(alts)
            found=[next(z[2] for z in prior if (z[0]==i and z[1]!=d) or (z[0] in P[i] and z[1]==d)) for i,d in alts]
            return 1+max([base]+found)
        for k,((i,d),u) in enumerate(zip(t['placements'],t['units'])):
            z=base if k==0 else dep(pool(i,u,d)-{(i,d)});prior.append((i,d,z));depths.append(z)
        if 'split' in t:
            opts={tuple(b['placements'][0]) for b in t['split']['branches']};i,d=next(iter(opts));z=dep(pool(i,t['split']['unit'],d)-opts);depths.append(z)
            for b in t['split']['branches']:trace(b,prior,z+1)
        else:
            e=t['contradiction'];depths.append(dep(pool(e.get('cell',-1),e.get('unit'),e.get('digit',0))))
    trace(p);return max(depths),requirements

def is_subsequence(a,b):
    i=iter(b)
    return all(any(x==y for y in i) for x in a)
def pairs(p):return list(zip(p['placements'],p['units']))
def frames(p):return count(p)+(5 if 'split' in p else 2)
KEYS=('hidden','blockers','depth','peakCoverage')
def metric(s,p,m):
    d,b=evidence(s,p)
    assert (m['frames'],m['placements'],m['depth'],m['blockers'])==(frames(p),count(p),d,b)
    assert m['hidden']==sum(u is not None for t in paths(p) for u in t['units'])
    assert 0<=m['peakCoverage']<=81

def contract(seed,p):
    assert p['placements'][0]==seed['placements'][0] and ('split' in p)==('split' in seed)
    assert frames(p)<=frames(seed)

def verify_variant(s,seed,k,v):
    mode=next(m for m in ('CSA50','CSA75','CS','C') if k.startswith(m))
    cap=int(k[len(mode):]);split='split' in seed
    assert mode in ('C','CS','CSA50','CSA75') and cap in (512,1024,2048)
    expected={'C':cap if not split or mode=='C' else cap//2 if mode=='CSA50' else cap*3//4}
    if split and mode!='C':expected['S']=cap if mode=='CS' else cap*5//8 if mode=='CSA50' else cap*7//8
    if split and mode.startswith('CSA'):expected['A']=cap
    assert list(v['stages'])==list(expected) and list(v['checkpoints'])==['P',*expected]
    assert v['checkpoints']['P']==seed and not v['fallback']
    work=v['work'];assert work['cap']==cap and work['supportCap']==cap*256
    states=supports=0;prev=seed
    for name,ceil in expected.items():
        w=v['stages'][name];assert w['ceiling']==ceil and isinstance(w['states'],int) and isinstance(w['supports'],int) and min(w['states'],w['supports'])>=0
        states+=w['states'];supports+=w['supports'];assert states<=ceil and supports<=ceil*256
        if w['exhausted']:assert states==ceil or supports==ceil*256
        p=v['checkpoints'][name];contract(seed,p);assert frames(p)<=frames(prev);replay(s,p);metric(s,p,v['checks'][name])
        if name=='C' and split:
            assert pairs(p)==pairs(seed) and p['split']['unit']==seed['split']['unit']
            assert [x['placements'][0] for x in p['split']['branches']]==[x['placements'][0] for x in seed['split']['branches']]
        if name=='S':assert p['split']==prev['split'] and is_subsequence(pairs(p),pairs(prev))
        if name=='A':assert pairs(p)==pairs(prev)
        prev=p
    assert states==work['propagation']+work['replay']<=cap and supports==work['supports']<=256*cap
    assert 0<=work['completedSplits']<=work['splitTrials']<=min(48,work['splitOptions']) and work['splitOptions']<=324
    assert work['trials']<= (24 if split else 12)+4*work['splitTrials']
    if 'A' not in expected:assert work['splitTrials']==work['splitOptions']==0
    if 'S' not in expected:assert work['deletions']==0
    assert v['proof']==prev;replay(s,prev);metric(s,prev,v['metrics']);metric(s,seed,v['checks']['P'])
    base=v['checks']['P'];stage=min((name for name,m in v['checks'].items() if all(m[k]<=base[k] for k in KEYS)),key=lambda name:v['checks'][name]['frames'])
    assert v['strict']=={'proof':v['checkpoints'][stage],'metrics':v['checks'][stage],'stage':stage}
    replay(s,v['strict']['proof']);return len(expected)+2

def main():
    root=Path(sys.argv[1]);out=Path(sys.argv[2]) if len(sys.argv)>2 else Path(__file__).parent/'output';S={s['id']:s for s in load(root/'research/phase-b/data/samples.jsonl')};rows=load(out/'cases.jsonl');seen=set();replays=0
    for row in rows:
        s=S[row['id']];assert row['id'] not in seen;seen.add(row['id']);seed=proof(s['simplifiedStep'] or s['originalStep']);replay(s,seed)
        assert seed['placements'][0]==s['originalStep']['eliminations'][0] and s['originalStep']['placements']==[]
        assert set(row['variants'])=={m+str(c) for m in ('C','CS','CSA50','CSA75') for c in (512,1024,2048)}
        for k,v in row['variants'].items():replays+=verify_variant(s,seed,k,v)
    assert seen==set(S) and len(seen)==165
    r=next(x for x in rows if x['kind']=='split-net');s=S[r['id']];seed=proof(s['simplifiedStep'] or s['originalStep']);k='CSA501024';v=r['variants'][k];controls=[]
    def reject(name,mutate):
        p=copy.deepcopy(v);mutate(p)
        try:verify_variant(s,seed,k,p)
        except AssertionError:controls.append(name);return
        raise AssertionError('accepted '+name)
    reject('state-counter-overflow',lambda x:x['stages']['C'].__setitem__('states',513))
    reject('support-counter-overflow',lambda x:x['stages']['A'].__setitem__('supports',262145))
    reject('wrong-stage-ceiling',lambda x:x['stages']['C'].__setitem__('ceiling',1024))
    reject('wrong-root',lambda x:x['checkpoints']['C']['placements'][0].__setitem__(1,0))
    reject('duplicate-branch',lambda x:x['checkpoints']['A']['split']['branches'].__setitem__(1,x['checkpoints']['A']['split']['branches'][0]))
    reject('false-terminal',lambda x:x['checkpoints']['A']['split']['branches'][0].__setitem__('contradiction',{'cell':next(i for i,d in enumerate(s['board']) if d!='0')}))
    reject('wrong-quality-selection',lambda x:x['strict'].__setitem__('stage','invalid'))
    result={'cases':len(seen),'plans':len(seen)*12,'replays':replays,'seedReplays':len(seen),'controls':controls,'limitations':['coverage not independently rendered','counters checked from recorded values not independently instrumented','only checkpoint alternatives checked, not all discarded candidates','no browser or human validation']};(out/'verification.json').write_text(json.dumps(result,indent=2)+'\n');print(result)
if __name__=='__main__':main()

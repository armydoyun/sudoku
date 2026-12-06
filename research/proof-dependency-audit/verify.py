"""Independent set-based checker, no imports from product or JS analyzer."""
import json, sys
from pathlib import Path
from itertools import combinations, permutations
from collections import Counter
ROOT=Path(sys.argv[1]); OUT=Path(sys.argv[2]) if len(sys.argv)>2 else Path(__file__).parent/'output'
R=range(81); D=set(range(1,10))
H=[{c for c in R if f(c)==i} for f in (lambda c:c//9,lambda c:c%9,lambda c:c//27*3+c%9//3) for i in range(9)]
P=[set.union(*(h for h in H if c in h))-{c} for c in R]
def load(p): return [json.loads(l) for l in p.read_text().splitlines()]
def proof(s): return s.get('forcing',s.get('forcingNet'))
def conflict(a,b): return a[0]==b[0] and a[1]!=b[1] or b[0] in P[a[0]] and a[1]==b[1]
def consistent(v,c):
    return all(bool(v[i])!=bool(c[i]) for i in R) and all(len([v[i] for i in h if v[i]])==len({v[i] for i in h if v[i]}) and set.union(*(c[i] if not v[i] else {v[i]} for i in h))==D for h in H)
def legal(v,c,m,u):
    i,d=m
    return consistent(v,c) and not v[i] and d in c[i] and (c[i]=={d} if u is None else i in H[u] and {j for j in H[u] if d in c[j]}=={i} and all(v[j]!=d for j in H[u]))
def put(v,c,m):
    i,d=m; v=v.copy();c=[x.copy() for x in c];v[i]=d;c[i].clear()
    for j in P[i]:c[j].discard(d)
    return v,c
def cover(req,ids):return all(set(ids).intersection(r['blockers']) for r in req)
def exact(req):
    ids=sorted({i for r in req for i in r['blockers']})
    for k in range(len(ids)+1):
        for subset in combinations(ids,k):
            if cover(req,subset):return list(subset)
    raise AssertionError('no cover')
def check_req(req,expected,prior,marks):
    assert {tuple(r['candidate']) for r in req}==set(expected) and len(req)==len(expected)
    for r in req:
        assert r['blockers']==[i for i in prior if conflict(marks[i],r['candidate'])] and r['blockers']
def verify(s,row,p):
    v=list(map(int,s['board']));c=[{d for d in D if m&(1<<(d-1))} for m in s['candidateMasks']];assert consistent(v,c)
    assert all(not any(v[j] in c[i] for j in P[i] if v[j]) for i in R)
    pool=lambda i,u,d: {(i,x) for x in c[i]} if u is None else {(j,d) for j in H[u] if d in c[j]}
    scenes=row['scenes'];pos=0;marks={};expected_windows={};expected_rejected={};traces=[];split=None
    def scene(kind,scope,prior,expected,m=None,u=None):
        nonlocal pos
        x=scenes[pos];assert (x['id'],x['kind'],x['scope'],x['placement'],x['unit'])==(pos,kind,scope,m,u)
        check_req(x['requirements'],expected,prior,marks)
        first=sorted({r['blockers'][0] for r in x['requirements']});assert x['first']==first and x['minimum']==exact(x['requirements'])
        assert set(x['extraRemoved'])==set(x['removed'])-{i*10+d for i,d in expected}
        if kind!='assumption':assert {i*10+d for i,d in expected}<=set(x['removed'])
        base=scenes[split]['depth']+1 if scope else 0;obase=scenes[split]['optimisticDepth']+1 if scope else 0
        assert x['depth']==(base if kind=='assumption' else 1+max([base]+[scenes[i]['depth'] for i in first]))
        assert x['optimisticDepth']==(obase if kind=='assumption' else 1+max([obase]+[min(scenes[i]['optimisticDepth'] for i in r['blockers']) for r in x['requirements']]))
        if m is not None:marks[pos]=m
        pos+=1;return pos-1
    def trace(t,vv,cc,scope=0,prefix=()):
        nonlocal split
        ids=[];prior=list(prefix);states=[]
        for k,(m,u) in enumerate(zip(t['placements'],t['units'])):
            states.append((vv,cc));i,d=m
            assert consistent(vv,cc) and not vv[i] and d in cc[i]
            if k:assert legal(vv,cc,m,u)
            sid=scene('single' if k else 'assumption',scope,prior,pool(i,u,d)-{tuple(m)} if k else set(),m,u)
            prior.append(sid);ids.append(sid);vv,cc=put(vv,cc,m)
        states.append((vv,cc));traces.append(ids[1:])
        for i in range(1,len(ids)):
            for size in (2,3):
                if i+size>len(ids):continue
                group=tuple(ids[i:i+size]);before=states[i];after=states[i+size]
                if not all(legal(*before,marks[j],scenes[j]['unit']) for j in group):expected_rejected[group]='not-jointly-single';continue
                valid=True
                for order in permutations(group):
                    v2,c2=before
                    for j in order:
                        if not legal(v2,c2,marks[j],scenes[j]['unit']):valid=False;break
                        v2,c2=put(v2,c2,marks[j])
                    if (v2,c2)!=after:valid=False
                if not valid:expected_rejected[group]='permutation-invalid';continue
                expected_windows[group]=(set(j for i in group for j in scenes[i]['first']),max(len(scenes[i]['first']) for i in group),scope)
        if 'contradiction' in t:
            e=t['contradiction'];u=e.get('unit');i=e.get('cell',-1);d=e.get('digit',0)
            assert (not vv[i] and not cc[i]) if u is None else all(vv[j]!=d and d not in cc[j] for j in H[u])
            scene('terminal',scope,prior,pool(i,u,d),u=u)
        else:
            assert consistent(vv,cc);b=t['split']['branches'];u=t['split']['unit'];(i,d),(j,e)=[x['placements'][0] for x in b]
            assert (i==j and d!=e and cc[i]=={d,e}) if u is None else (d==e and i!=j and {k for k in H[u] if d in cc[k]}=={i,j} and all(vv[k]!=d for k in H[u]))
            split=scene('split',scope,prior,pool(i,u,d)-{(i,d),(j,e)},u=u)
            for k,x in enumerate(b,1):trace(x,vv,cc,k,prior)
    trace(p,v,c);assert pos==len(scenes) and traces==row['traces']
    assert expected_windows=={tuple(w['ids']):(set(w['blockers']),w['peakSingleBlockers'],w['scope']) for w in row['windows']}
    assert expected_rejected=={tuple(w['ids']):w['reason'] for w in row['rejected']}
    e=[x for x in scenes if x['kind']!='assumption'];singles=[x for x in scenes if x['kind']=='single'];st=row['stats']
    for k,value in {'frames':s['metrics'][row['variant']]['frames'],'placements':len(marks),'singles':len(singles),'requirements':sum(len(x['requirements']) for x in e),'multi':sum(len(r['blockers'])>1 for x in e for r in x['requirements']),'first':sum(len(x['first']) for x in e),'minimum':sum(len(x['minimum']) for x in e),'improvedScenes':sum(len(x['minimum'])<len(x['first']) for x in e),'distances':[x['id']-i for x in e for i in x['first']],'crossScope':sum(scenes[i]['scope']!=x['scope'] for x in e for i in x['first']),'extraCarry':sum(len(x['extraRemoved']) for x in e),'depth':max(x['depth'] for x in scenes),'optimisticDepth':max(x['optimisticDepth'] for x in scenes),'width':max(Counter((x['scope'],x['optimisticDepth']) for x in singles).values(),default=0),'peakFirst':max(len(x['first']) for x in e),'peakMinimum':max(len(x['minimum']) for x in e)}.items():assert st[k]==value,(row['id'],k)
    for cap,key in [(2,'pairSavings'),(3,'tripleSavings')]:
        total=0
        for ids in traces:
            # weighted interval scheduling, forward (independent of JS backward DP)
            dp=[0]*(len(ids)+1)
            for k in range(len(ids)):
                dp[k+1]=max(dp[k+1],dp[k])
                for size in range(2,cap+1):
                    if tuple(ids[k:k+size]) in expected_windows and k+size<=len(ids) and len(ids[k:k+size])==size:dp[k+size]=max(dp[k+size],dp[k]+size-1)
            total+=dp[-1]
        assert st[key]==total
    for size,k,o in [(2,'pairs','pairOpportunities'),(3,'triples','triplesOpportunities')]:
        assert st[k]==sum(len(w)==size for w in expected_windows);assert st[o]==st[k]+sum(len(w)==size for w in expected_rejected)
    return True
if __name__=='__main__':
    S={s['id']:s for s in load(ROOT/'research/phase-b/data/samples.jsonl')};rows=load(OUT/'cases.jsonl');seen=set()
    for row in rows:
        s=S[row['id']];o=proof(s['originalStep']);q=proof(s['simplifiedStep'] or s['originalStep']);p={'original':o,'simplified':q,'minimum':s['minimumProof'] or q}[row['variant']]
        assert (row['id'],row['variant']) not in seen;seen.add((row['id'],row['variant']));assert verify(s,row,p)
    assert len(seen)==len(S)*3==495
    print('PASS: 495 independent replays, requirements, exact covers, windows and metric checks')

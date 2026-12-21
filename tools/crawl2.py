import sys,json,time
sys.path.insert(0,'/tmp/hamy/tools')
from sweep import *
SKIP=(':p:','qa:','hm:','ld:roll','dm:p')
rows=[]; seen=set(); queue=[]
for w in ['/start','الالعاب','كل المميزات']:
    res=run('msg:'+w, lambda x=w: msg(x))
    for t,d in buttons(res['r']): queue.append((t,d,w))
t0=time.time()
while queue and len(seen)<55 and time.time()-t0<70:
    t,d,parent=queue.pop(0)
    if d in seen: continue
    seen.add(d)
    res=run(d, lambda x=d: cb(x))
    txt=texts(res['r']); btns=buttons(res['r'])
    ok=bool(txt) or acked(res['r']) or bool(btns)
    rows.append((res['dt'],ok,t,d,res['err'],len(btns),(txt[-1][1][:36].replace('\n',' ') if txt else '')))
    for t2,d2 in btns:
        if d2 not in seen and not any(k in d2 for k in SKIP): queue.append((t2,d2,d))
print(f'اتجرب: {len(rows)}')
for dt,ok,t,d,err,nb,tx in rows:
    flag='OK ' if ok and dt<=5 else ('SLOW' if ok else 'DEAD')
    print(f'{dt:5.1f}s {flag} {d[:26]:26s} btns={nb:2d} {t[:22]:22s} {tx[:30]}')
print('--- مشاكل:')
for dt,ok,t,d,err,nb,tx in rows:
    if not ok or dt>5: print(f'  {d} | {t} | ok={ok} dt={dt} err={err}')

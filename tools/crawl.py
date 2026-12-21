import sys,json
sys.path.insert(0,'/tmp/hamy/tools')
from sweep import *
seen=set(); rows=[]
def note(label,res,btns):
    txt=texts(res['r']); ok=bool(txt) or acked(res['r'])
    rows.append({'label':label,'dt':res['dt'],'ok':ok,'err':res['err'],'n_btn':len(btns),'text':(txt[-1][1][:40] if txt else '')})
# 1) الشاشة الأولى
for start in ['/start','القائمه','الالعاب']:
    res=run('msg:'+start, lambda s=start: msg(s))
    btns=buttons(res['r'])
    note('msg:'+start,res,btns)
    if start=='/start':
        for i,(t,d) in enumerate(btns[:0]): pass
# 2) BFS على كل الأزرار
queue=[]
for start in ['/start','الالعاب']:
    res=run('msg:'+start, lambda s=start: msg(s))
    queue += [(t,d,'root') for t,d in buttons(res['r'])]
seen|=set()
depth=0
while queue and len(seen)<70:
    t,d,parent=queue.pop(0)
    if d in seen: continue
    seen.add(d)
    res=run(d, lambda x=d: cb(x))
    btns=buttons(res['r'])
    note(f'{t} [{d}]',res,btns)
    for t2,d2 in btns:
        if d2 not in seen and ':p:' not in d2 and not d2.startswith(('qa:','hm:','ld:','dm:')):
            queue.append((t2,d2,d))
bad=[r for r in rows if not r['ok'] or r['dt']>5]
print(f'شاشات/أزرار اتجربت: {len(rows)} — مشاكل: {len(bad)}')
for r in rows: print(f"{r['dt']:5.1f}s {'OK ' if r['ok'] else 'DEAD'} {r['label'][:46]:46s} {r['text'][:34]}")

import sys,json,time
sys.path.insert(0,'/tmp/hamy/tools')
from sweep import *
GAMES=[('g:hangman','المشنقة','btn'),('g:rps','حجر ورقة مقص','btn'),('g:num','تخمين الرقم','txt'),
('g:fast','تحدي سريع','txt'),('g:quiz','أسئلة ثقافية','btn'),('g:ludo','لودو','btn'),('g:domino','دومينو','btn'),
('g:xo','إكس أو','btn'),('g:chain','سلسلة','txt'),('g:tf','صح ولا غلط','btn'),('g:proverb','أكمل المثل','txt'),
('g:flag','أعلام','txt'),('g:capital','عواصم','txt'),('g:password','كلمة السر','txt'),('g:describe','اوصف وخمن','txt'),('g:mafia','مافيا','btn')]
def play(name,kind,data):
    log=[]
    r=cb(data); b=buttons(r); t=texts(r)
    log.append(('open',round(0,1),bool(t) or bool(b),(t[-1][1][:40].replace('\n',' ') if t else ''),len(b)))
    for step in range(4):
        b=buttons(r)
        if not b: break
        # اختار زر لعب: خانة/حرف/زهر/اختيار
        pick=None
        for tb,td in b:
            if any(k in td for k in (':p:',':a:',':roll',':guess',':pick')) or td.startswith(('qa:','hm:','ld:','dm:','tf:','q:')):
                pick=(tb,td); break
        if not pick:
            for tb,td in b:
                if 'سجّلني' not in tb and 'اقفل' not in tb and 'رجوع' not in tb:
                    pick=(tb,td); break
        if not pick: break
        t0=time.time(); r=cb(pick[1]); dt=round(time.time()-t0,1)
        t=texts(r)
        log.append((pick[0][:14],dt,bool(t) or acked(r) or bool(buttons(r)),(t[-1][1][:40].replace('\n',' ') if t else ''),len(buttons(r))))
    return log
for data,name,kind in GAMES:
    msg('الغاء')
    log=play(name,kind,data)
    hangs=[x for x in log if not x[2] or x[1]>5]
    print(f'== {name}: {len(log)} خطوة | مشاكل: {len(hangs)}')
    for a,dt,ok,tx,nb in log: print(f'   {dt:4.1f}s {"OK " if ok else "DEAD"} {a[:14]:14s} btns={nb:2d} {tx[:44]}')

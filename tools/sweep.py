import json,urllib.request,time,sys
KEY=open('/tmp/simkey').read().strip(); URL='https://hamy-group-bot.moffr77.workers.dev/sim?key='+KEY
U={'id':8368500979,'first_name':'محمد','username':'Mho568'}
n=[int(time.time())%90000]
def call(body,timeout=25):
    req=urllib.request.Request(URL,data=json.dumps(body).encode(),headers={'content-type':'application/json','user-agent':'curl/8.5.0'})
    return json.load(urllib.request.urlopen(req,timeout=timeout)).get('captured',[])
def msg(t):
    n[0]+=1
    return call({'update':{'update_id':n[0],'message':{'message_id':n[0],'date':int(time.time()),'chat':{'id':U['id'],'type':'private'},'from':U,'text':t}}})
def cb(d,mid=900123):
    n[0]+=1
    return call({'update':{'update_id':n[0],'callback_query':{'id':str(n[0]),'from':U,'data':d,'message':{'message_id':mid,'date':int(time.time()),'chat':{'id':U['id'],'type':'private'},'text':'x'}}}})
def buttons(r):
    out=[]
    for c in r:
        kb=c['payload'].get('reply_markup') or {}
        if isinstance(kb,str):
            try: kb=json.loads(kb)
            except Exception: kb={}
        for row in kb.get('inline_keyboard',[]) or []:
            for b in row:
                if b.get('callback_data'): out.append((b.get('text',''),b['callback_data']))
    return out
def texts(r):
    return [(c['method'],c['payload'].get('text','')) for c in r if c['method'] in ('sendMessage','editMessageText')]
def acked(r):
    return any(c['method']=='answerCallbackQuery' for c in r)
def run(label,body_fn,timeout=25):
    t0=time.time()
    try:
        r=body_fn()
        dt=time.time()-t0
        return {'label':label,'dt':round(dt,1),'r':r,'err':None}
    except Exception as e:
        return {'label':label,'dt':round(time.time()-t0,1),'r':[],'err':str(e)[:80]}

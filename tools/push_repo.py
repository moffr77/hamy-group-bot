import base64, json, os, sys, urllib.request

TOK = open('/tmp/ghtok2').read().strip()
REPO = 'moffr77/hamy-group-bot'
ROOT = '/downloads/group-guard'
MSG = sys.argv[1] if len(sys.argv) > 1 else 'تحديث'


def api(path, data=None, method='GET'):
    url = 'https://api.github.com' + path
    req = urllib.request.Request(url, data=json.dumps(data).encode() if data else None, method=method,
                                 headers={'Authorization': 'token ' + TOK, 'Accept': 'application/vnd.github+json',
                                          'User-Agent': 'curl/8.5.0'})
    with urllib.request.urlopen(req) as r:
        return json.load(r)


head = api(f'/repos/{REPO}/git/ref/heads/main')['object']['sha']
base_tree = api(f'/repos/{REPO}/git/commits/{head}')['tree']['sha']
files = []
for rel in ['README.md', 'package.json', 'package-lock.json', 'schema.sql', 'wrangler.toml', '.gitignore']:
    if os.path.exists(os.path.join(ROOT, rel)):
        files.append(rel)
for d in ['src', 'test', 'tools', 'assets/banners']:
    for name in sorted(os.listdir(os.path.join(ROOT, d))):
        if os.path.isfile(os.path.join(ROOT, d, name)):
            files.append(f'{d}/{name}')
entries = []
for rel in files:
    data = open(os.path.join(ROOT, rel), 'rb').read()
    try:
        blob = api(f'/repos/{REPO}/git/blobs', {'content': data.decode('utf-8'), 'encoding': 'utf-8'}, 'POST')
    except UnicodeDecodeError:
        blob = api(f'/repos/{REPO}/git/blobs', {'content': base64.b64encode(data).decode(), 'encoding': 'base64'}, 'POST')
    entries.append({'path': rel, 'mode': '100755' if rel.endswith('.py') else '100644', 'type': 'blob', 'sha': blob['sha']})
tree = api(f'/repos/{REPO}/git/trees', {'base_tree': base_tree, 'tree': entries}, 'POST')
new = api(f'/repos/{REPO}/git/commits', {'message': MSG, 'tree': tree['sha'], 'parents': [head]}, 'POST')
api(f'/repos/{REPO}/git/refs/heads/main', {'sha': new['sha'], 'force': False}, 'PATCH')
print('files:', len(entries), 'commit:', new['sha'][:8])

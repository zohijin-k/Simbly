"""Deterministic streaming selection from the retained official ZIP; no network."""
import json,zipfile,re,hashlib,pathlib,collections,tempfile,os,atexit
registry=json.load(open('datasets/source-registry.json'))
for source_id in ('blender-open-data','pc-builder-ccby'):
 source=next((s for s in registry['sources'] if s['id']==source_id),{})
 if any(source.get(k)!='Approved' for k in ('verificationStatus','redistributionStatus','commercialUsageStatus')):
  raise ValueError('Source not approved: '+source_id)
checksum=lambda p:hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
for artifact in json.load(open('datasets/raw/download-manifest.json')):
 if checksum(artifact['path'])!=artifact['sha256']:
  raise ValueError('Downloaded raw checksum mismatch: '+artifact['path'])
raw=json.load(open('datasets/raw/pc-builder/parts.json'))
def normalize(n):
 n=n.replace('(R)','').replace('(TM)','').lower()
 n=re.sub(r'\s+\d+-core processor$','',n)
 n=re.sub(r'\s+@\s+[\d.]+ghz$','',n)
 n=re.sub(r'^\d+(?:th|st|nd|rd) gen ','',n)
 return re.sub(r'\s+',' ',n).strip()
aliases={normalize(r['vendor']+' '+r['model']):r['id'] for r in raw['cpu'] if r.get('source')}
# Intel vendor prefixes may already appear in model; map only exact normalized strings.
for r in raw['cpu']:
 if r.get('source') and r['vendor']=='Intel': aliases[normalize(r['model'])]=r['id']
p=pathlib.Path('datasets/raw/blender'); zpath=p/'opendata-2026-11-25.zip'
z=zipfile.ZipFile(zpath);member=next(n for n in z.namelist() if n.endswith('.jsonl'))
counts=collections.Counter(); models=collections.Counter(); seen=set(); kept=0
fd, staging=tempfile.mkstemp(prefix='.selection-',dir=p)
atexit.register(lambda:pathlib.Path(staging).unlink(missing_ok=True))
with z.open(member) as f, os.fdopen(fd,'wb') as out:
 for line in f:
  counts['submissionsScanned']+=1
  x=json.loads(line); selected=False
  data=x.get('data',[])
  if not isinstance(data,list):counts['legacyShapeSkipped']+=1;continue
  for d in data:
   if not isinstance(d,dict):continue
   if d.get('blender_version',{}).get('version')!='4.3.0' or d.get('device_info',{}).get('device_type')!='CPU' or d.get('scene',{}).get('label')!='monster' or d.get('system_info',{}).get('system')!='Windows':continue
   counts['conditionMatches']+=1
   dev=d['device_info'].get('compute_devices',[])
   if len(dev)!=1:counts['multiDeviceExcluded']+=1;continue
   name=normalize(dev[0]['name']);models[name]+=1
   if name not in aliases:counts['unmatchedDevice']+=1;continue
   selected=True
  if selected:
   out.write(line);kept+=1
manifest={'sourceId':'blender-open-data','sourceUrl':'https://opendata.blender.org/snapshots/opendata-latest.zip','snapshotMember':member,'archiveSha256':checksum(zpath),'selectedSha256':checksum(staging),'selection':{'version':'4.3.0','backend':'CPU','scene':'monster','os':'Windows','singleComputeDevice':True,'matching':'Exact normalized CPU model only; no substring/fuzzy matching'},'counts':dict(counts),'retainedSubmissions':kept,'aliases':aliases,'observedDeviceNames':dict(models)}
manifest_bytes=(json.dumps(manifest,indent=2)+'\n').encode()
if (p/'selected.jsonl').exists() and checksum(p/'selected.jsonl')!=checksum(staging):
 raise ValueError('Immutable selected raw differs; use a new versioned raw directory')
if (p/'selection-manifest.json').exists() and (p/'selection-manifest.json').read_bytes()!=manifest_bytes:
 raise ValueError('Immutable selection manifest differs; use a new versioned raw directory')
if not (p/'selected.jsonl').exists():
 with (p/'selected.jsonl').open('xb') as out:out.write(pathlib.Path(staging).read_bytes())
if not (p/'selection-manifest.json').exists():
 with (p/'selection-manifest.json').open('xb') as out:out.write(manifest_bytes)
print(json.dumps({**dict(counts),'retainedSubmissions':kept}))

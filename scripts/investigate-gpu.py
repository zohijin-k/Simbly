"""Read-only feasibility audit of retained CC0 Blender snapshot. Never publishes GPU profiles."""
import json,zipfile,hashlib,pathlib,collections,re
p=pathlib.Path('datasets/raw/blender');archive=p/'opendata-2026-11-25.zip'
manifest=json.loads((p/'selection-manifest.json').read_text())
sha=hashlib.sha256(archive.read_bytes()).hexdigest()
if sha!=manifest['archiveSha256']:raise ValueError('Archive checksum mismatch')
r=json.load(open('datasets/source-registry.json'));s=next(s for s in r['sources'] if s['id']=='blender-open-data')
if any(s.get(k)!='Approved' for k in ['verificationStatus','redistributionStatus','commercialUsageStatus']):raise ValueError('Source not approved')
pointer=json.load(open('datasets/real/current.json'));catalog=json.load(open('datasets/real/'+pointer['file']))
gpus=[c for c in catalog['components'] if c['sku']['category']=='GPU']
normalize=lambda s:re.sub(r'\s+',' ',s.lower().replace('(r)','').replace('(tm)','')).strip()
identities={normalize(c['sku']['displayName']):c['id'] for c in gpus}
counts=collections.Counter();backends=collections.Counter();versions=collections.Counter();units=collections.Counter();names=collections.Counter();scripts=collections.Counter();matches=collections.Counter();example=None
with zipfile.ZipFile(archive) as z:
 license_files=[n for n in z.namelist() if n.endswith('LICENSE.txt')]
 for name in license_files:
  if b'CC0' not in z.read(name):raise ValueError('Unexpected license')
 member=next(n for n in z.namelist() if n.endswith('.jsonl'))
 with z.open(member) as stream:
  for line in stream:
   counts['submissionsScanned']+=1;x=json.loads(line)
   if not isinstance(x.get('data'),list):counts['legacyShapeSkipped']+=1;continue
   for d in x['data']:
    if not isinstance(d,dict):continue
    dev=d.get('device_info',{});backend=dev.get('device_type','Unknown')
    if backend=='CPU':continue
    counts['nonCpuSceneRows']+=1;backends[backend]+=1;versions[d.get('blender_version',{}).get('version','Unknown')]+=1
    if d.get('blender_version',{}).get('version')!='4.3.0' or d.get('scene',{}).get('label')!='monster' or d.get('system_info',{}).get('system')!='Windows':continue
    counts['conditionMatches']+=1;devices=dev.get('compute_devices',[])
    if len(devices)!=1:counts['multiDeviceExcluded']+=1;continue
    name=devices[0].get('name','');names[name]+=1;scripts[str(d.get('benchmark_script',{}).get('label','Unknown'))]+=1
    stats=d.get('stats',{});unit='samples/min' if isinstance(stats.get('samples_per_minute'),(int,float)) and stats['samples_per_minute']>0 else 'Unknown';units[unit]+=1
    if normalize(name) in identities:matches[identities[normalize(name)]]+=1
    if example is None:example={'submissionId':x.get('id'), 'deviceInfo':dev,'blenderVersion':d.get('blender_version'),'benchmarkScript':d.get('benchmark_script'),'stats':stats,'scene':d.get('scene')}
report={'status':'Unsupported','reason':'Blender compute device names identify GPU silicon; exact catalog board SKU, cooler, memory variant and revision cannot be established. No fuzzy matching or AIB assignment. CPU-only parser and workload domain remain unchanged.','sourceId':'blender-open-data','license':'CC0-1.0; retained archive LICENSE.txt checked','archiveSha256':sha,'catalogVersion':pointer['version'],'catalogGpuCount':len(gpus),'counts':dict(counts),'renderBackends':dict(backends),'blenderVersions':dict(versions),'conditionDeviceNames':dict(names),'conditionScriptVersions':dict(scripts),'conditionMetricUnits':dict(units),'exactBoardNameMatches':dict(matches),'example':example,'requirementsForSupport':['Explicit chip-model to board-SKU evidence with memory/backend/version/scene/OS separation','GPU device backend adapters and driver/device-count conditions','Versioned raw selection, unit checks, sample counts, deduplication and aggregation verification before publishing'],'gamingFps':'Unsupported; no values generated'}
pathlib.Path(__import__('sys').argv[1] if len(__import__('sys').argv)>1 else 'docs/testing/phase5/gpu-investigation.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k not in ['conditionDeviceNames','example','blenderVersions']},indent=2))

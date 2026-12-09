import json,pathlib,statistics,math,hashlib
root=pathlib.Path('docs/testing/phase6')
def load(n):return json.loads((root/n).read_text())
def quantile(xs,q):return sorted(xs)[max(0,math.ceil(len(xs)*q)-1)]
coverage=load('data-coverage.json');metrics=load('performance.json');loadtest=load('load.json')
rows=metrics['requests']+loadtest['requests'];groups={}
for r in rows:groups.setdefault((r['scenario'],r['concurrency']),[]).append(r)
summary=[]
for (name,c),rs in groups.items():
 xs=[r['durationMs'] for r in rs];summary.append(dict(scenario=name,concurrency=c,count=len(rs),p50Ms=quantile(xs,.5),p95Ms=quantile(xs,.95),maxMs=max(xs),errorCount=sum(r['status']>=400 for r in rs)))
(root/'performance-summary.json').write_text(json.dumps(dict(environment=metrics['environment'],browserLcpMs=metrics['browser']['lcp'],browserCls=metrics['browser']['cls'],javaScriptTransferBytes=sum(r['transferSize'] for r in metrics['browser']['resources']),javaScriptDecodedBytes=sum(r['decodedBodySize'] for r in metrics['browser']['resources']),requests=summary,inp=metrics['inp']),indent=2)+'\n')
(root/'preservation.json').write_text(json.dumps({str(p):hashlib.sha256(p.read_bytes()).hexdigest() for d in ['benchmarks/phase3','datasets/real','datasets/benchmarks','datasets/geometry','datasets/raw/geometry'] for p in sorted(pathlib.Path(d).glob('*')) if p.is_file()},indent=2)+'\n')
# Field total explicitly counts the catalog namespace; prior prioritized geometry has its own denominator.
(root/'hardware-verification-summary.json').write_text(json.dumps({k:coverage[k] for k in ['catalogVersion','componentCount','categories','catalogSpecificationFields','officialCatalogSpecFields','unverifiedCatalogSpecFields','unknownCatalogSpecFields','newOfficialReviewFields','fullyVerifiedComponents','verifiedManufacturerSkus','fullyVerifiedConfigurations','benchmarkProfiles','performanceSupportedComponents','publicPriceComponents']},indent=2)+'\n')
print(json.dumps(load('performance-summary.json'),indent=2))

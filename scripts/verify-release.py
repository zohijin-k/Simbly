"""Verify archive contents without extracting or trusting an earlier verification report."""
import hashlib, json, pathlib, sys, tarfile

def sha(data): return hashlib.sha256(data).hexdigest()
def verify(path):
    path = pathlib.Path(path)
    expected = path.with_name(path.name + '.sha256').read_text().split()
    digest = sha(path.read_bytes())
    if expected != [digest, path.name]: raise ValueError('Archive sidecar checksum mismatch')
    with tarfile.open(path, 'r:gz') as archive:
        members = archive.getmembers()
        names = [m.name.rstrip('/') for m in members]
        if len(names) != len(set(names)): raise ValueError('Duplicate archive entry')
        root = names[0].split('/')[0]
        files = {}
        for m, name in zip(members, names):
            p = pathlib.PurePosixPath(name)
            if p.is_absolute() or '..' in p.parts or p.parts[0] != root: raise ValueError('Unsafe archive path')
            if m.issym() or m.islnk(): raise ValueError('Archive links forbidden')
            if not (m.isdir() or m.isfile()): raise ValueError('Special file forbidden')
            if m.isfile(): files[name[len(root)+1:]] = archive.extractfile(m).read()
        listed = {}
        for line in files['SHA256SUMS'].decode().splitlines():
            h, name = line.split('  ', 1)
            if name in listed: raise ValueError('Duplicate checksum path')
            listed[name] = h
        if set(listed) != set(files) - {'SHA256SUMS'}: raise ValueError('Checksum inventory mismatch')
        for name, h in listed.items():
            if sha(files[name]) != h: raise ValueError('Content checksum mismatch: ' + name)
        excluded = ('datasets/raw/', 'datasets/real/', 'datasets/fixtures/', 'datasets/synthetic/', 'datasets/release-review/')
        for name in files:
            if name.startswith(excluded) or pathlib.PurePosixPath(name).name in ('approvals.json', '.env', 'oidc-test-provider.mjs'):
                raise ValueError('Private/development file in archive: ' + name)
        release = json.loads(files['release.json'])
        if root != 'simbly-' + release['productVersion']: raise ValueError('Version/root mismatch')
        if release['productVersion'] != '0.2.0-rc.1' and 'source-files.json' not in files: raise ValueError('Source manifest missing')
        if 'source-files.json' in files:
            if sha(files['source-files.json']) != release['sourceSha256']: raise ValueError('Source manifest mismatch')
            if '--current-source' in sys.argv:
                for source, expected_hash in json.loads(files['source-files.json']).items():
                    if sha(pathlib.Path(source).read_bytes()) != expected_hash: raise ValueError('Current source differs: ' + source)
        return dict(valid=True, version=release['productVersion'], archive=str(path), archiveBytes=path.stat().st_size,
                    archiveSha256=digest, filesChecked=len(listed), sourceSha256=release.get('sourceSha256'), release=release)
if __name__ == '__main__':
    try: print(json.dumps(verify(sys.argv[1]), indent=2))
    except Exception as e:
        print(str(e), file=sys.stderr)
        sys.exit(1)

"""Small adversarial archive fixtures only; no real release/approval is created."""
import hashlib, io, json, pathlib, runpy, tarfile, tempfile
verify = runpy.run_path('scripts/verify-release.py')['verify']
sha = lambda b: hashlib.sha256(b).hexdigest()
with tempfile.TemporaryDirectory(prefix='simbly-archive-test-') as temp:
    archive = pathlib.Path(temp)/'candidate.tar.gz'
    def make(files, extra=None):
        data = dict(files)
        data['SHA256SUMS'] = ''.join(sha(v)+'  '+k+'\n' for k,v in files.items()).encode()
        if extra: data.update(extra)
        with tarfile.open(archive,'w:gz') as t:
            for name, body in data.items():
                m=tarfile.TarInfo('simbly-0.2.0-rc.2/'+name);m.size=len(body);t.addfile(m,io.BytesIO(body))
        pathlib.Path(str(archive)+'.sha256').write_text(sha(archive.read_bytes())+'  '+archive.name+'\n')
    source=b'{}\n'
    files={'release.json':json.dumps({'productVersion':'0.2.0-rc.2','sourceSha256':sha(source)}).encode(),'source-files.json':source,'api.jar':b'test sentinel only'}
    make(files); assert verify(archive)['valid']
    archive.write_bytes(archive.read_bytes()+b'tampered')
    try: verify(archive);raise AssertionError('tampering accepted')
    except ValueError as e: assert 'sidecar' in str(e)
    make(files,{'unlisted.txt':b'not in inventory'})
    try: verify(archive);raise AssertionError('unlisted file accepted')
    except ValueError as e: assert 'inventory' in str(e)
    make(files,{'../escape':b'no extraction allowed'})
    try: verify(archive);raise AssertionError('unsafe path accepted')
    except ValueError as e: assert 'Unsafe archive path' in str(e)
print('Archive sentinel, changed bytes, unlisted files and unsafe paths verified')

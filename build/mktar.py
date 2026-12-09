# Builds vendor/clang/llvm-resources.tar: YoWASP's headers+libraries minus
# things a course never needs (GPU/other-CPU intrinsics, shared libs), plus
# our <bits/stdc++.h> and libeh.a (C++ exception runtime).
import tarfile,io,sys
src=tarfile.open('/tmp/pk/clang/package/gen/llvm-resources.tar')
dst=tarfile.open('llvm-resources.tar','w',format=tarfile.USTAR_FORMAT)
skipped=[]
def skip(n):
  if any(n==s or n.startswith(s+'/') for s in skipped): return True
  base=n.split('/')[-1]
  r = n.startswith('share') or n.endswith('.so') or 'libc++experimental' in n or n.startswith('include/profile') or n.startswith('lib/wasm32-unknown-wasip1/libclang_rt.profile')
  if not r and n.startswith('include/') and not n.startswith('include/c++') and not n.startswith('include/wasm32'):
    r = any(k in base for k in ['cuda','hip','opencl','riscv','arm_','avx','x86','mmintrin','ppc','altivec','hexagon','hvx','amx','sme','sve','neon','openmp','llvm_libc','orc','sanitizer','xray','fuzzer']) 
  return r
for m in src.getmembers():
  if skip(m.name):
    if m.isdir(): skipped.append(m.name)
    continue
  dst.addfile(m, src.extractfile(m) if m.isfile() else None)
def d(name):
  ti=tarfile.TarInfo(name); ti.type=tarfile.DIRTYPE; ti.mode=0o755; dst.addfile(ti)
def add(name,data):
  ti=tarfile.TarInfo(name); ti.size=len(data); ti.mode=0o644; dst.addfile(ti,io.BytesIO(data))
d('include/groundwork'); d('include/groundwork/bits'); d('lib/groundwork')
add('include/groundwork/bits/stdc++.h', open('/tmp/gw/build/stdcpp.h','rb').read())
add('lib/groundwork/libeh.a', open('/tmp/gw/build/libeh.a','rb').read())
dst.close()
b=bytearray(open('llvm-resources.tar','rb').read()); off=0; n=0
while off+512<=len(b):
  h=b[off:off+512]
  if h==bytes(512): break
  name=h[0:100].rstrip(b'\0'); size=int(h[124:136].strip(b'\0 ') or b'0',8); typ=h[156:157]
  if typ==b'5' and name.endswith(b'/'):
    name=name[:-1]; h[0:100]=name.ljust(100,b'\0'); h[148:156]=b' '*8
    cs=sum(h); h[148:156]=('%06o\0 '%cs).encode(); b[off:off+512]=h; n+=1
  off+=512+((size+511)//512)*512
open('llvm-resources.tar','wb').write(b); print('skipped dirs',skipped, len(b))

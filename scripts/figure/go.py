"""Runs one script of this folder with Blender's Python package, in a work folder outside Git, on at most 8 cores:
    python -I go.py build.py [args]"""
import sys, os, time, runpy, ctypes
HERE=os.path.dirname(os.path.abspath(__file__)).replace('\\','/')+'/'
TOOLS=os.environ.get('FIGURE_TOOLS') or os.path.abspath(HERE+'../../../figure-tools').replace('\\','/')
sys.path.insert(0,TOOLS+'/blender'); os.environ.setdefault('ANNY_DATA',TOOLS+'/anny/anny/data/mpfb2')
for v in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS'): os.environ[v]='8'
if os.name=='nt':
    k=ctypes.windll.kernel32; k.GetCurrentProcess.restype=ctypes.c_void_p
    k.SetProcessAffinityMask.argtypes=[ctypes.c_void_p,ctypes.c_size_t]; k.SetProcessAffinityMask(k.GetCurrentProcess(),0xFF)
os.makedirs(TOOLS+'/work',exist_ok=True); os.chdir(TOOLS+'/work')
sys.argv=sys.argv[1:]; T=time.time()
runpy.run_path(os.path.join(HERE,sys.argv[0]),init_globals={'HERE':HERE,'TOOLS':TOOLS},run_name='__main__')
print(f'{sys.argv[0]}: {time.time()-T:.0f} s')

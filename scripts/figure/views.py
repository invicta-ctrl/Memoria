exec(open(HERE+'fig.py').read())
import sys,os,time
tone,view=sys.argv[1:3]; reset(); b,s,R,M=load(); cloth(s); stand(R,33); [fingers(R,x,20) for x in 'LR']
studio(tone=='dark'); setup(760,1640,32); bpy.context.scene.cycles.seed=3
y=-1 if view=='front' else 1; cam((0,6*y,.10),(0,0,.045),lens=119)
L=[l for l in bpy.data.objects if l.type=='LIGHT']
if y>0:
    for l in L: l.location=(-l.location.x,-l.location.y,l.location.z); l.rotation_euler=(Vector((0,0,.4))-l.location).to_track_quat('-Z','Y').to_euler()
F={'front':['chest','shoulders','biceps','forearms','core','quads','calves','back','triceps'],'back':['back','shoulders','triceps','forearms','glutes','hamstrings','calves','core','quads']}[view]
if view=='back': s.hide_render=False
if len(sys.argv)>3: F=sys.argv[3].split(',')
for g in (['base'] if len(sys.argv)<4 else [])+F:
    T=time.time(); skin_mat(b,M,{} if g=='base' else {g:1}); g=='glutes' and skin_mat(s,{'g':M['shorts']},{'g':1},grey=.012,rough=.72)
    if g=='glutes': s.hide_render=False
    shot(f'set/{tone}-{view}-{g}.png'); print(tone,view,g,round(time.time()-T,1),flush=True)

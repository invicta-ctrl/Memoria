import {h,col,row,t,icon,bold,ring,img,mix} from './lib.mjs';
const W=358;
const card=(T,s,...c)=>col({background:T.s1,borderRadius:22,padding:16,...(T.dark?{border:`1px solid ${T.line}`}:{}),...s},...c);
const round=(T,ic,s=44,fill)=>row({width:s,height:s,borderRadius:99,background:fill?T.accent:T.s1,...(T.dark&&!fill?{border:`1px solid ${T.line}`}:{}),justifyContent:'center'},icon(ic,21,fill?T.onA:T.text));
const glow=T=>T.dark?h({position:'absolute',top:0,left:0,width:390,height:640,backgroundImage:`radial-gradient(circle at 100% 0%, ${mix(T.accent,T.bg,.26)} 0%, ${T.bg} 56%)`}):null;
export const frame=(T,kids,{gap=16,H}={})=>col({position:'relative',width:390,...(H?{height:H,overflow:'hidden'}:{}),background:T.bg,color:T.text,fontFamily:'Inter'},glow(T),col({position:'relative',padding:'14px 16px 20px',gap},...kids));
const top=(T,left,right)=>row({justifyContent:'space-between',height:44},row({gap:8},...left),row({gap:8},...right));
const title=(T,a,b,sub)=>col({padding:'0 4px'},t(a,34,T.dark?T.t3:T.t2,400,{lineHeight:1.12}),t(b,34,T.text,700,{lineHeight:1.12}),sub&&t(sub,15,T.t2,400,{marginTop:6}));
const nav=(T,on)=>row({gap:12,marginTop:4},row({flexGrow:1,height:64,borderRadius:99,background:T.s1,...(T.dark?{border:`1px solid ${T.line}`}:{}),padding:'0 6px',justifyContent:'space-between'},...[['house','Home'],['heartbeat','Pulse'],['crosshair','Focus'],['barbell','Body'],['dots-three','More']].map(([ic,l])=>{const s=l==on;return col({alignItems:'center',justifyContent:'center',gap:2,width:54,height:52,borderRadius:99,background:s?T.off:'transparent'},icon(ic,21,s?T.tint:T.text,s&&l!='More'),t(l,11,s?T.tint:T.text,600,{letterSpacing:0}))})),round(T,'plus',60,true));
const sec=(T,l,r,link)=>row({justifyContent:'space-between',padding:'2px 4px 0'},t(l,17,T.text,600),r&&t(r,15,link?T.tint:T.t2,link?600:400));

/* ---- week strip: ring per day, finished days solid and joined, today orange ---- */
const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
function week(T,shares,{today=5,notes}={}){ // share 0..1, null = nothing planned / future
  const cw=W/7;
  return h({position:'relative',width:W,height:86},
    h({position:'absolute',left:cw*today+1,top:0,width:cw-2,height:86,borderRadius:18,background:T.accent}),
    ...shares.map((s,i)=>i<6&&s>=1&&(shares[i+1]>=1||(i+1==today&&shares[i+1]!=null))?h({position:'absolute',left:cw*(i+.5)+18,top:49,width:i+1==today?cw-19-(cw/2-1)+1:cw-36,height:4,background:T.graph}):null),
    ...DAYS.map((d,i)=>{const s=shares[i],now=i==today,num=21+i,full=s>=1;
      const c=now?T.onA:i>today||s==null?T.t3:T.text;
      const n=x=>t(num,15,x,600,{letterSpacing:0});
      const face=now?(full?row({width:36,height:36,borderRadius:36,background:T.onA,justifyContent:'center'},n(T.accent2)):ring(36,4,s,T.onA,mix(T.onA,T.accent,.24),n(T.onA)))
        :full?row({width:36,height:36,borderRadius:36,background:T.graph,justifyContent:'center'},n(T.onGraph))
        :s!=null&&i<today?ring(36,4,s,T.graph,T.track,n(T.text)):notes&&notes[i]?ring(36,1.5,1,T.t3,T.t3,n(T.text)):row({width:36,height:36,justifyContent:'center'},n(c));
      return col({position:'absolute',left:cw*i,top:0,width:cw,height:86,alignItems:'center',paddingTop:10,gap:7},t(d,12,now?T.onA:T.t2,now?700:500,{letterSpacing:0}),face)}));
}

/* ---- the row that fills ---- */
function fillRow(T,{ic,name,sub,share,done,skipped,right,action='plus',late,H=72}){
  const body=(c,c2,over)=>row({width:W,height:H,padding:'0 12px 0 16px',gap:14,flexShrink:0},
    icon(ic,26,c,done||over),
    col({flexGrow:1,flexBasis:0,gap:2},t(name,17,c,600),t(sub,14,late&&!over?T.danger:c2,400,{letterSpacing:0})),
    right&&t(right,13,c2,500,{letterSpacing:0}),
    done?row({width:44,height:44,borderRadius:44,background:T.ink,justifyContent:'center'},bold('check',20,T.onInk))
      :skipped?row({width:44,height:44,borderRadius:44,border:`1.5px solid ${T.t3}`,justifyContent:'center'},icon('skip-forward',18,T.t2))
      :ring(44,4,share||0,over?T.onA:T.accent,over?mix(T.onA,T.accent,.25):T.track,action&&bold(action,16,c)));
  const p=done?1:share||0;
  return h({position:'relative',width:W,height:H,borderRadius:20,overflow:'hidden',background:T.s1},
    body(T.text,T.t2,false),
    p>0&&p<1&&h({position:'absolute',left:0,top:0,width:Math.round(W*p),height:H,overflow:'hidden',backgroundImage:T.grad},body(T.onA,T.onA2,true)),
    done&&h({position:'absolute',left:0,top:0,width:W,height:H,background:T.done},body(T.text,T.t2,false)));
}

const H0=[
 {ic:'moon',name:'Sleep 8 hours',sub:'8.2 h, from your sleep log',done:1,right:'3 days'},
 {ic:'barbell',name:'Train',sub:'From your workouts',done:1,right:'12 days'},
 {ic:'drop',name:'Drink water',sub:'Every day, 1.75 of 3 L',share:1.75/3,right:'9 days'},
 {ic:'book-open',name:'Read',sub:'Every day, 5 of 20 min',share:.25,right:'2 days'},
 {ic:'math-operations',name:'CELE review',sub:'Mon to Sat, 4 of 5',share:.8,right:'11 days'},
 {ic:'note-pencil',name:'Capture one note',sub:'From Notes',done:1,right:'21 days'},
 {ic:'fork-knife',name:'Fuel to target',sub:'From your meals',share:0,right:'5 days',action:'arrow-right'},
 {ic:'crosshair',name:'One deep work block',sub:'Mon to Fri, not planned today',skipped:1,right:'5 d'},
 {ic:'wind',name:'Mental reset',sub:'A few quiet minutes',share:0,right:'5 days',action:'play'},
 {ic:'list-checks',name:'Plan tomorrow',sub:'Every day',share:0,right:'8 days',action:null}];
const HR=H0.filter(x=>!x.skipped);
const resetCard=T=>card(T,{gap:12},row({justifyContent:'space-between'},t('Mental reset',17,T.text,600),t('No resets yet today',14,T.t2)),row({gap:8},...['1 min','3 min','5 min','10 min'].map(x=>row({flexGrow:1,flexBasis:0,height:44,borderRadius:99,background:x=='5 min'?T.ink:T.off,justifyContent:'center'},t(x,15,x=='5 min'?T.onInk:T.text,600)))));
const rTop=T=>top(T,[round(T,'chart-line-up')],[round(T,'sliders-horizontal'),round(T,'plus')]);
const wk=[1,1,.8,1,1];
const rhythmBody=(T,all)=>[rTop(T),title(T,all?'All done':'Rhythm',all?'for Saturday':'6 left today',all?'9 of 9 habits, three full days in a row':'3 of 9 habits done'),week(T,all?[...wk,1,null]:[...wk,3/9,null]),
 col({gap:8},...HR.map(x=>fillRow(T,all?{...x,done:1,sub:x.sub.replace(/\d[\d.]* of (.*)/,'$1 done'),right:x.done?x.right:(parseInt(x.right)+1)+' days'}:x)))];
export const rhythm=T=>frame(T,[...rhythmBody(T),resetCard(T),nav(T,'More')]);
export const rhythmDone=T=>frame(T,rhythmBody(T,true),{H:640});

/* ---- sheet ---- */
const act=(T,ic,l)=>col({alignItems:'center',gap:4,width:64},row({width:50,height:50,borderRadius:50,background:T.off,justifyContent:'center'},icon(ic,21,T.text)),t(l,12,T.t2,500,{letterSpacing:0}));
function sheet(T,under,{name,sub,share,amount,unit,step,finish,acts,extra}){
  const H=844,sh=626;
  return col({position:'relative',width:390,height:H,overflow:'hidden',background:T.bg,fontFamily:'Inter'},glow(T),col({position:'relative',padding:'14px 16px',gap:16},...under),
   h({position:'absolute',left:0,top:0,width:390,height:H,background:T.dark?'rgba(0,0,0,.6)':'rgba(20,20,24,.38)'}),
   col({position:'absolute',left:0,top:H-sh,width:390,height:sh,background:T.dark?T.s1:T.s1,borderRadius:'28px 28px 0 0',padding:'10px 20px 24px',alignItems:'center',...(T.dark?{borderTop:`1px solid ${T.line}`}:{})},
    h({width:38,height:5,borderRadius:5,background:T.track}),
    row({width:'100%',justifyContent:'space-between',marginTop:8},row({width:44,height:44,borderRadius:44,background:T.off,justifyContent:'center'},icon('x',19,T.text)),row({gap:8},...['chart-line-up','pencil-simple'].map(i=>row({width:44,height:44,borderRadius:44,background:T.off,justifyContent:'center'},icon(i,20,T.text))))),
    t(name,28,T.text,700,{marginTop:2}),t(sub,15,T.t2,400,{marginTop:2}),
    row({width:'100%',justifyContent:'space-between',marginTop:20},
      row({width:56,height:56,borderRadius:56,background:T.off,justifyContent:'center'},bold('minus',22,T.text)),
      ring(210,18,share,T.accent,T.track,col({alignItems:'center'},t(amount,64,T.text,600,{lineHeight:1,letterSpacing:-2.5}),t(unit,17,T.t2,500,{marginTop:6}))),
      row({width:56,height:56,borderRadius:56,background:T.off,justifyContent:'center'},bold('plus',22,T.text))),
    t(step,13,T.t2,400,{marginTop:10,letterSpacing:0}),
    row({width:'100%',gap:10,marginTop:18,alignItems:'flex-start'},...acts.map(a=>act(T,...a)),row({flexGrow:1,height:56,borderRadius:99,backgroundImage:T.grad,justifyContent:'center'},t(finish,17,T.onA,700))),
    extra));
}
const last7=(T,vals,unit)=>col({width:'100%',marginTop:18,paddingTop:14,borderTop:`1px solid ${T.line}`,gap:8},
  row({justifyContent:'space-between'},t('Last 7 days',13,T.t2,500,{letterSpacing:0}),t(unit,13,T.t2,500,{letterSpacing:0})),
  row({justifyContent:'space-between'},...vals.map((v,i)=>v==null?row({width:36,height:36,borderRadius:36,justifyContent:'center',border:`1.5px solid ${T.track}`},icon('skip-forward',14,T.t3)):v>=1?row({width:36,height:36,borderRadius:36,background:T.graph,justifyContent:'center'},t(['S','M','T','W','T','F','S'][i],13,T.onGraph,600)):ring(36,4,v,i==6?T.accent:T.graph,T.track,t(['S','M','T','W','T','F','S'][i],13,T.text,600)))));
export const rhythmSheet=T=>sheet(T,rhythmBody(T).slice(0,3),{name:'Drink water',sub:'Every day, 9 days in a row',share:1.75/3,amount:'1.75',unit:'of 3 L',step:'0.25 L each tap. Tap the number to type it.',finish:'+1.25 L to finish',acts:[['skip-forward','Skip'],['arrow-counter-clockwise','Undo']],extra:last7(T,[1,1,1,null,1,1,1.75/3],'5 full, 1 skipped')});

/* ---- statistics ---- */
const sTop=(T)=>row({justifyContent:'space-between',height:44},round(T,'x'),t('Statistics',17,T.text,600),h({width:44,height:44}));
const picker=(T,ic,a,b)=>row({height:56,borderRadius:18,background:T.s1,...(T.dark?{border:`1px solid ${T.line}`}:{}),padding:'0 16px',gap:12},icon(ic,22,T.text),h({flexGrow:1},t(a,17,T.text,600)),t(b,15,T.t2,500),icon('caret-right',16,T.t3));
const arrows=T=>row({gap:4},...['caret-left','caret-right'].map((x,i)=>row({width:44,height:44,justifyContent:'center'},bold(x,18,i?T.t3:T.text))));
// December 2026 starts on a Tuesday; Monday first
function month(T,day){ // day(n) -> {share, mark, text}
  const cw=(W-28)/7,cells=[];for(let i=0;i<35;i++){const n=i-0;cells.push(n<1?null:n<=31?n:null)}
  const rows=[0,1,2,3,4].map(r=>cells.slice(r*7,r*7+7));
  return card(T,{padding:'8px 14px 14px',gap:4},row({justifyContent:'space-between',paddingLeft:4},t('December 2026',20,T.text,700),arrows(T)),
   row({},...['M','T','W','T','F','S','S'].map(d=>row({width:cw,justifyContent:'center'},t(d,12,T.t2,600)))),
   ...rows.map(rw=>h({position:'relative',height:44,width:cw*7},
     ...rw.map((n,i)=>{const a=n&&day(n),b=rw[i+1]&&day(rw[i+1]);return a&&b&&a.join&&b.join?h({position:'absolute',left:cw*(i+.5)+16,top:20,width:cw-32,height:4,background:T.graph}):null}),
     ...rw.map((n,i)=>{const d=n?day(n):{};const now=n==26;const num=c=>t(n??'',15,c,600,{letterSpacing:0});
       const f=now?(d.share>=1?row({width:34,height:34,borderRadius:34,background:T.accent,justifyContent:'center'},num(T.onA)):ring(34,4,d.share,T.accent,T.track,num(T.text))):n>26||!n||d.share==null?(d.due?ring(34,1.5,1,T.t3,T.t3,num(T.text)):row({width:34,height:34,justifyContent:'center'},num(T.t3))):d.share>=1?row({width:34,height:34,borderRadius:34,background:T.graph,justifyContent:'center'},num(T.onGraph)):ring(34,4,d.share,T.graph,T.track,num(T.text));
       return row({position:'absolute',left:cw*i,top:0,width:cw,height:44,justifyContent:'center'},f)}))));
}
const tiles=(T,a)=>card(T,{padding:0},...[0,2].map(r=>row({borderTop:r?`1px solid ${T.line}`:'0px solid transparent'},...a.slice(r,r+2).map(([v,u,l,ic],i)=>row({flexGrow:1,flexBasis:0,padding:'14px 14px 14px 18px',alignItems:'flex-start',justifyContent:'space-between',borderLeft:i?`1px solid ${T.line}`:'0px solid transparent'},col({gap:2},row({alignItems:'baseline',gap:5},t(v,28,T.text,700),u&&t(u,15,T.t2,500)),t(l,14,T.t2,400,{letterSpacing:0})),icon(ic,20,T.t3))))));
const gridHead=(T,l)=>row({justifyContent:'space-between',padding:'0 0 0 4px'},t(l,17,T.text,600),arrows(T));
function grid(T,rows,cell){const c=30;return card(T,{padding:'10px 14px',gap:0},row({height:28},h({flexGrow:1}),...['M','T','W','T','F','S','S'].map((d,i)=>row({width:c,justifyContent:'center'},t(d,12,i==5?T.tint:T.t2,i==5?700:600)))),
  ...rows.map(([ic,name,v])=>row({height:40,borderTop:`1px solid ${T.line}`},row({width:328-c*7,gap:8},icon(ic,18,T.text),t(name,14,T.text,500,{letterSpacing:0})),...v.map((x,i)=>row({width:c,justifyContent:'center'},cell(x,i))))))}
const hcell=T=>(x,i)=>x=='-'?h({width:8,height:2,background:T.track}):x=='s'?icon('skip-forward',13,T.t3):x==null?h({width:22,height:22,borderRadius:22,background:T.off}):x>=1?row({width:22,height:22,borderRadius:22,background:i==5?T.accent:T.graph,justifyContent:'center'},bold('check',11,i==5?T.onA:T.onGraph)):ring(22,3.5,x,i==5?T.accent:T.graph,T.track);
function year(T,val,legend){ // 12 columns of days
  const M=[31,28,31,30,31,30,31,31,30,31,30,31];const s=8,g=2.4;let o='';M.forEach((n,m)=>{for(let d=0;d<n;d++){const v=val(m,d+1);const c=v=='now'?T.accent:v==null?T.off:mix(T.graph,T.s1,.22+.78*v);o+=`<rect x="${m*27.5+ (27.5-18.4)/2+ (d%2)*(s+g)}" y="${Math.floor(d/2)*(s+g)}" width="${s}" height="${s}" rx="2" fill="${c}"/>`}});
  return card(T,{padding:14,gap:10},row({},...'JFMAMJJASOND'.split('').map((x,i)=>row({width:27.5,justifyContent:'center'},t(x,12,i==11?T.tint:T.t2,600)))),img(`<svg xmlns="http://www.w3.org/2000/svg" width="330" height="166">${o}</svg>`,330,166),t(legend,13,T.t2,400,{letterSpacing:0}));
}
const R=n=>{const f=[1,.7,1,1,1,.9,.6,1,1,1,1,.8,.5,1,1,1,.9,1,1,.7,1,1,.8,1,1,3/9];return f[n-1]};
export const rhythmStats=T=>frame(T,[sTop(T),picker(T,'repeat','Habits','All 10'),
  month(T,n=>n<=26?{share:R(n),join:R(n)>=1}:{}),
  sec(T,'All habits','Last 30 days',true),
  tiles(T,[['2','days','Full days in a row','flame'],['4','days','Best run','medal'],['17','days','Every habit done','calendar-check'],['86%','','Success rate','target']]),
  gridHead(T,'21 to 27 Dec'),
  grid(T,[['moon','Sleep',[1,1,.8,1,1,1,null]],['barbell','Train',[1,1,1,1,1,1,null]],['drop','Water',[1,1,'s',1,1,.58,null]],['book-open','Read',[1,1,.5,1,1,.25,null]],['math-operations','CELE',[1,1,1,1,1,.8,'-']],['note-pencil','Note',[1,1,1,1,1,1,null]],['fork-knife','Fuel',[1,1,1,1,1,0,null]],['crosshair','Deep work',[1,1,1,1,1,'-','-']],['wind','Reset',[1,1,1,1,1,0,null]],['list-checks','Plan',[1,1,1,1,1,0,null]]],hcell(T)),
  gridHead(T,'2026'),
  year(T,(m,d)=>m==11&&d==26?'now':m==11&&d<26?R(d):m==10&&d>8?[.6,.8,1,.4,.9,1,.7][(d*3)%7]:null,'Stronger is more of the day done. Empty is before you started.')]);

/* ---- Focus ---- */
const seg=(T,items,on)=>row({background:T.off,borderRadius:99,padding:4},...items.map(x=>row({flexGrow:1,flexBasis:0,height:44,justifyContent:'center',borderRadius:99,background:x==on?(T.dark?mix(T.text,T.s1,.26):T.s1):'transparent'},t(x,15,x==on?T.text:T.t2,600))));
const slots=T=>card(T,{gap:12},row({justifyContent:'space-between'},row({gap:10},icon('storefront',22,T.text),t('Kawing & Co.',17,T.text,600)),t('3 of 4 active',15,T.t2,500)),row({gap:6},...[1,1,1,0].map(x=>h({flexGrow:1,height:10,borderRadius:5,background:x?T.graph:T.track}))),t('One place left before the limit.',14,T.t2,400,{letterSpacing:0}));
const fTasks=T=>[
 {ic:'graduation-cap',name:'Connections chapter',sub:'STEELDES, was due Thursday',share:0,action:null,late:1},
 {ic:'cylinder',name:'Cure the next batch',sub:'RCA Thesis, today, 9 of 12',share:.75},
 {ic:'storefront',name:'Send the quotation',sub:'Kawing & Co., tomorrow',share:0,action:null},
 {ic:'graduation-cap',name:'Beam problem set',sub:'STEELDES, Monday, 3 of 8',share:3/8},
 {ic:'storefront',name:'Photograph the stock',sub:'With Ben Sample-Cruz, Thursday',share:0,action:null},
 {ic:'storefront',name:'File the receipts',sub:'Kawing & Co., finished 9:40 AM',done:1}];
const fw=[1,1,null,.5,1,.5,null];
const focusHead=T=>[top(T,[round(T,'chart-line-up')],[round(T,'plus')]),title(T,'Focus','1 left due today','1 of 2 done, and 1 overdue'),week(T,fw,{notes:{6:1}})];
export const focus=T=>frame(T,[...focusHead(T),seg(T,['Today','Projects','Calendar'],'Today'),col({gap:8},...fTasks(T).map(x=>fillRow(T,x))),slots(T),
 sec(T,'Projects','See all',true),
 col({gap:8},fillRow(T,{ic:'cylinder',name:'RCA Thesis',sub:'16 of 48 tested',share:16/48,right:'Due today',action:'caret-right'}),fillRow(T,{ic:'graduation-cap',name:'STEELDES',sub:'5 of 7 tasks finished',share:5/7,right:'Mon',action:'caret-right'}),fillRow(T,{ic:'ruler',name:'CELE MSTE',sub:'1 of 6 tasks finished',share:1/6,right:'Wed',action:'caret-right'})),
 nav(T,'Focus')]);
const facts=(T,a)=>col({width:'100%',marginTop:16,borderTop:`1px solid ${T.line}`},...a.map(([l,v],i)=>row({height:42,justifyContent:'space-between',borderTop:i?`1px solid ${T.line}`:'0px solid transparent'},t(l,15,T.t2),row({gap:6},t(v,15,T.text,600),icon('caret-right',14,T.t3)))));
export const focusSheet=T=>sheet(T,focusHead(T),{name:'Beam problem set',sub:'STEELDES, due Monday, in 2 days',share:3/8,amount:'3',unit:'of 8 problems',step:'1 problem each tap. Tap the number to type it.',finish:'+5 to finish',acts:[['calendar-blank','Move'],['arrow-counter-clockwise','Undo']],extra:facts(T,[['Due','Mon, Dec 28'],['With','Only me']])});
const FD={1:1,2:1,3:null,4:.5,7:1,8:1,9:1,10:null,11:1,14:1,15:.5,16:1,17:1,18:1,21:1,22:1,24:.5,25:1,26:.5};
const count=T=>(x,i)=>x?row({width:24,height:24,borderRadius:8,background:i==5?T.accent:mix(T.graph,T.s1,.34+.3*x),justifyContent:'center'},t(x,13,i==5?T.onA:x>1?T.onGraph:T.text,700,{letterSpacing:0})):h({width:24,height:24,borderRadius:8,background:T.off});
const bars=(T,v)=>card(T,{padding:14,gap:8},row({height:110,alignItems:'flex-end'},...v.map((x,i)=>col({width:27.5,alignItems:'center',justifyContent:'flex-end',gap:4,height:110},x==null?null:t(x,12,T.t2,600,{letterSpacing:0}),h({width:16,height:x==null?3:Math.max(4,x*3.6),borderRadius:4,background:x==null?T.off:i==11?T.accent:T.graph})))),row({},...'JFMAMJJASOND'.split('').map((x,i)=>row({width:27.5,justifyContent:'center'},t(x,12,i==11?T.tint:T.t2,600)))),t('Tasks finished each month. Empty is before you started.',13,T.t2,400,{letterSpacing:0}));
export const focusStats=T=>frame(T,[sTop(T),picker(T,'crosshair','Projects','All 7'),
 month(T,n=>n<=26?{share:FD[n]??null}:[27,28,31].includes(n)?{due:1}:{}),
 row({gap:14,padding:'0 4px'},...[[row({width:14,height:14,borderRadius:14,background:T.graph}),'All due work done'],[ring(14,2.5,.5,T.graph,T.track),'Some'],[ring(14,1.5,1,T.t3,T.t3),'Due ahead']].map(([a,b])=>row({gap:6},a,t(b,13,T.t2,400,{letterSpacing:0})))),
 sec(T,'All projects','Last 30 days',true),
 tiles(T,[['24','tasks','Finished','check-circle'],['88%','','On time','flag-checkered'],['3','days','Finishing streak','flame'],['1','task','Overdue now','warning-circle']]),
 gridHead(T,'Finished, 21 to 27 Dec'),
 grid(T,[['cylinder','RCA Thesis',[1,0,0,1,0,0,0]],['graduation-cap','STEELDES',[0,1,0,0,0,0,0]],['ruler','CELE MSTE',[0,1,0,0,0,0,0]],['waves','CELE HGE',[0,0,0,0,1,0,0]],['buildings','CELE PSAD',[0,0,0,0,0,0,0]],['storefront','Kawing & Co.',[1,0,0,1,2,1,0]]],count(T)),
 gridHead(T,'2026'),bars(T,[null,null,null,null,null,null,null,null,null,6,17,21])]);
export const ALL={rhythm,rhythmDone,rhythmSheet,rhythmStats,focus,focusSheet,focusStats};

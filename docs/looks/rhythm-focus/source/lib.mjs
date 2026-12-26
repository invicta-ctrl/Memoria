import satori from 'satori'; import {Resvg} from '@resvg/resvg-js'; import {converter,formatHex,parse,interpolate} from 'culori'; import fs from 'fs';
const F=n=>fs.readFileSync(`/usr/share/fonts/opentype/inter/Inter-${n}.otf`);
const fonts=[['Regular',400],['Medium',500],['SemiBold',600],['Bold',700]].map(([n,w])=>({name:'Inter',data:F(n),weight:w,style:'normal'}));
const hex=c=>formatHex(converter('rgb')(parse(c)));
export const mix=(a,b,p)=>formatHex(interpolate([b,a],'oklab')(p));
const o=s=>`oklch(${s})`;
const V={light:{bg:'0.955 0.002 265',s1:'1 0 0',s2:'0.975 0.002 265',s3:'0.925 0.003 265',text:'0.19 0.004 265',t2:'0.42 0.006 265',t3:'0.50 0.008 265',accent:'0.755 0.165 57',accent2:'0.835 0.125 72',onA:'0.20 0.03 50',tint:'0.525 0.135 47',ok:'0.50 0.115 155',warn:'0.50 0.11 70',danger:'0.52 0.19 27'},
dark:{bg:'0.145 0.004 55',s1:'0.21 0.006 50',s2:'0.25 0.007 50',s3:'0.31 0.008 50',text:'0.97 0.002 60',t2:'0.80 0.006 60',t3:'0.71 0.008 60',accent:'0.735 0.18 47',accent2:'0.78 0.16 60',onA:'0.19 0.035 45',tint:'0.785 0.15 55',ok:'0.79 0.15 155',warn:'0.84 0.14 82',danger:'0.73 0.17 25'}};
export function theme(n){const T=Object.fromEntries(Object.entries(V[n]).map(([k,v])=>[k,hex(o(v))]));T.name=n;T.dark=n=='dark';
T.line=mix(T.text,T.s1,T.dark?.12:.09);T.track=mix(T.text,T.s1,T.dark?.17:.11);T.off=mix(T.text,T.dark?T.s1:T.bg,T.dark?.09:.07);
T.done=T.dark?T.s3:T.s3;T.ink=T.text;T.onInk=T.dark?T.bg:T.s1;T.graph=mix(T.text,T.bg,T.dark?.8:.74);T.onGraph=T.dark?T.bg:T.s1;
T.grad=`linear-gradient(90deg, ${T.accent2}, ${T.accent})`;T.onA2=mix(T.onA,T.accent,.86);return T}
export const h=(style,...c)=>({type:'div',props:{style:{display:'flex',boxSizing:'border-box',...style},children:c.flat(9).filter(x=>x!==null&&x!==undefined&&x!==false)}});
export const col=(s,...c)=>h({flexDirection:'column',...s},...c);
export const row=(s,...c)=>h({alignItems:'center',...s},...c);
export const t=(s,size,color,weight=400,x={})=>h({fontSize:size,color,fontWeight:weight,lineHeight:1.3,letterSpacing:size>=28?-0.8:size>=20?-0.4:size>=15?-0.2:0,...x},String(s));
const uri=s=>'data:image/svg+xml;base64,'+Buffer.from(s).toString('base64');
export const img=(svg,w,hh,style={})=>({type:'img',props:{src:uri(svg),width:w,height:hh,style:{flexShrink:0,...style}}});
export function icon(name,size,color,fill){const s=fs.readFileSync(`node_modules/@phosphor-icons/core/assets/${fill?'fill':'regular'}/${name}${fill?'-fill':''}.svg`,'utf8').replace('<svg ',`<svg width="${size}" height="${size}" `).replace('fill="currentColor"',`fill="${color}"`);return img(s,size,size)}
export const bold=(name,size,color)=>{const s=fs.readFileSync(`node_modules/@phosphor-icons/core/assets/bold/${name}-bold.svg`,'utf8').replace('<svg ',`<svg width="${size}" height="${size}" `).replace('fill="currentColor"',`fill="${color}"`);return img(s,size,size)};
/** ring: share 0..1, with anything in the middle */
export function ring(size,w,share,color,track,...mid){const r=(size-w)/2,c=2*Math.PI*r,m=size/2;
const arc=share>=1?`<circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}"/>`:share>0?`<circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="${w>8?'round':'butt'}" stroke-dasharray="${c*share} ${c}" transform="rotate(-90 ${m} ${m})"/>`:'';
return h({position:'relative',width:size,height:size,flexShrink:0,alignItems:'center',justifyContent:'center'},img(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><circle cx="${m}" cy="${m}" r="${r}" fill="none" stroke="${track}" stroke-width="${w}"/>${arc}</svg>`,size,size,{position:'absolute',top:0,left:0}),...mid)}
export async function png(tree,w,hgt,file,scale=2){const svg=await satori(tree,{width:w,...(hgt?{height:hgt}:{}),fonts});const r=new Resvg(svg,{fitTo:{mode:'width',value:w*scale}}).render();fs.writeFileSync(file,r.asPng());return [r.width,r.height]}

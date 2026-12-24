/* Duke Krillion front end: draws the sea and shows what the Shiny server sends. Grading happens on the server. */
{
const $=id=>document.getElementById(id), body=document.body, M=5;
const calm=matchMedia('(prefers-reduced-motion: reduce)');
const TIERS=[[100,'One in a krillion','#ffd84a'],[85,'Deep cut','#d79bff'],[60,'Rare','#7dffb2'],[30,'Schooler','#7fe0f5'],[1,'Plankton','#ffffff'],[0,'No dive','#ff9b8f']];
const tier=p=>TIERS.find(t=>p>=t[0]);
const metres=n=>(n*10).toLocaleString('en-US')+' m';
const send=(id,v)=>Shiny.setInputValue(id,v,{priority:'event'});
body.dataset.at='title';

/* ---- sound ---- */
let ac,loud=true;try{loud=localStorage.getItem('duke-krillion-mute')!=='1'}catch{}
function beep(notes){if(!loud)return;try{ac=ac||new AudioContext();notes.forEach(([f,at,len])=>{const o=ac.createOscillator(),g=ac.createGain();o.type='square';o.frequency.value=f;g.gain.setValueAtTime(.04,ac.currentTime+at);g.gain.linearRampToValueAtTime(0,ac.currentTime+at+len);o.connect(g).connect(ac.destination);o.start(ac.currentTime+at);o.stop(ac.currentTime+at+len)})}catch{}}
const tune=p=>beep(p>=85?[[523,0,.1],[659,.1,.1],[784,.2,.1],[1047,.3,.3]]:p?[[440,0,.1],[587,.1,.18]]:[[196,0,.16],[147,.16,.3]]);

/* ---- game ---- */
const G={i:0,picks:[],open:false,ends:0,tried:[],me:'',score:0};
let tick,rows=null,seen=null;
const go=at=>{body.dataset.at=at;scrollTo(0,0);place()};
function show(){
  if(!rows)return; // nothing from the server yet
  const fresh=new Set(seen?rows.filter(r=>!seen.has(r.slug)).map(r=>r.slug):[]);seen=new Set(rows.map(r=>r.slug));
  document.querySelectorAll('.scores').forEach(ol=>{
    ol.replaceChildren(...rows.map((s,i)=>{const li=document.createElement('li');
      li.className=s.slug===G.me?'me':fresh.has(s.slug)?'new':'';
      for(const v of[i+1,s.name,metres(s.score)]){const c=document.createElement('span');c.textContent=v;li.append(c)}return li}));
    if(!rows.length){const li=document.createElement('li');li.style.display='block';li.textContent='No dives yet. Be the first one in.';ol.append(li)}});
}
const on={
  board(m){rows=m.rows;show()},
  ask(m){
    deep=m.of*1000;
    if(!m.i){G.picks=[];go('play');sea.dive(0,1);beep([[330,0,.08],[262,.08,.08],[196,.16,.2]])}
    Object.assign(G,{i:m.i,open:true,ends:Date.now()+m.seconds*1000,tried:[],score:m.score});
    $('qcard').classList.remove('done');$('num').textContent=`Question ${m.i+1}/${m.of}`;$('depth').textContent=metres(m.score);
    $('ask').textContent=m.q;$('note').textContent=m.note;$('answer').value='';$('miss').textContent='';
    $('rope').className='';$('rope').dataset.s='';$('rope').innerHTML='<i></i>'.repeat(m.seconds);$('answer').focus({preventScroll:true});
    clearInterval(tick);tick=setInterval(()=>{const left=Math.ceil((G.ends-Date.now())/1000);
      [...$('rope').children].forEach((f,k)=>f.classList.toggle('gone',k>=left));
      if(left<=5&&left>0&&$('rope').dataset.s!=left){$('rope').className='low';$('rope').dataset.s=left;beep([[880,0,.05]])}
      if(left<=0){clearInterval(tick);guess(true)}},100);
  },
  miss(m){
    if(!G.open)return;G.tried.push(m.raw.toLowerCase());
    $('miss').textContent=`Not ${m.raw}. Keep going.`;wrong();sea.flop=1;
  },
  reveal(m){
    G.open=false;clearInterval(tick);const t=tier(m.p);G.picks.push(m.p);G.score=m.score;
    $('stamp').textContent=m.p?`${t[1]} +${m.p}`:t[1];$('stamp').style.setProperty('--t',t[2]);
    $('said').textContent=m.n||(m.why==='pass'?'Passed':'Out of time');
    $('why').textContent=m.n?`Down another ${metres(m.p)}.`:'Your krill treads water.';
    $('next').textContent=m.last?'See results':'Next question';
    $('depth').textContent=metres(m.score);$('qcard').classList.add('done');$('next').focus({preventScroll:true});
    tune(m.p);sea.dive(m.score*10,m.p);
  },
  end(m){
    G.me=m.me;
    $('who').textContent=`${m.name}, you reached`;$('final').textContent=metres(m.score);
    $('rank').textContent=`${m.score} of ${m.max} points. Dive class: ${m.rank}.`;
    $('strip').replaceChildren(...m.review.map(k=>{const i=document.createElement('i');i.style.setProperty('--t',tier(k.p)[2]);return i}));
    $('review').replaceChildren(...m.review.map(k=>{const li=document.createElement('li'),add=(tag,txt,c)=>{const e=document.createElement(tag);e.textContent=txt;if(c)e.className=c;li.append(e)};
      li.style.setProperty('--t',tier(k.p)[2]);add('span',k.p,'pt');add('q',k.q);add('span',k.n||'No answer');
      if(k.p<k.top)add('small',`Worth ${k.top}: ${k.best}`);return li}));
    on.saving({});
    go('end');show();
  },
  saving(m){$('posted').hidden=false;$('posted').textContent=m.late?"The leaderboard isn't answering. Your score will post as soon as it's back.":'Saving your score…'},
  saved(m){$('posted').hidden=m.counted;$('posted').textContent=m.counted?'':`${m.name} already has a dive on the board, so this one was practice.`}};
function wrong(){const a=$('answer');a.value='';a.classList.remove('no');void a.offsetWidth;a.classList.add('no');a.focus({preventScroll:true});beep([[196,0,.1]])}
function guess(final){
  if(!G.open)return;const text=$('answer').value.trim();
  if(!final){if(!text)return;if(G.tried.includes(text.toLowerCase())){$('miss').textContent=`You already tried ${text}.`;wrong();return}}
  send('guess',{i:G.i,text,final});
}
$('start').addEventListener('submit',e=>{e.preventDefault();const n=$('player').value.trim();
  if(!/[\p{L}\p{N}]/u.test(n)){$('nameErr').textContent='Type your name to get on the leaderboard.';$('player').focus();return}
  $('nameErr').textContent='';send('start',n)});
$('entry').addEventListener('submit',e=>{e.preventDefault();guess(false)});
$('pass').addEventListener('click',()=>send('skip',G.i));
$('next').addEventListener('click',()=>{if(!G.open)send('next',G.i)});
$('again').addEventListener('click',()=>{G.me='';$('player').value='';sea.home();go('title');show()});
$('reload').addEventListener('click',()=>location.reload());
$('copy').addEventListener('click',async()=>{const sq={100:'🟨',85:'🟪',60:'🟩',30:'🟦',1:'⬜',0:'🟥'};
  const t=`Duke Krillion: ${metres(G.score)}\n${G.picks.map(p=>sq[tier(p)[0]]).join('')}`;
  try{await navigator.clipboard.writeText(t);$('copy').textContent='Copied'}catch{$('copy').textContent='Copy blocked'}setTimeout(()=>$('copy').textContent='Copy result',1800)});
const muteText=()=>$('mute').textContent=loud?'Sound on':'Sound off';muteText();
$('mute').addEventListener('click',()=>{loud=!loud;muteText();try{localStorage.setItem('duke-krillion-mute',loud?'0':'1')}catch{}});

/* ---- the sea ---- */
const PAL={o:'#7a1f2e',p:'#ff7a6b',l:'#ffc0ab',d:'#e0503f',b:'#1f6fe0',B:'#0b3f9a',w:'#ffffff',g:'#ffd84a',k:'#0a1433',a:'#ffa892',
 y:'#ffcf3f',Y:'#e09a18',c:'#7fe0f5',C:'#3ba7cf',v:'#c58bff',V:'#8a4fd6',n:'#1a2458',N:'#2c3b80',s:'#d9c58c',S:'#a98f57',r:'#ff4d5e',t:'#7dffb2'};
const bake=(rows,flip)=>{const c=document.createElement('canvas');c.width=Math.max(...rows.map(r=>r.length));c.height=rows.length;const x=c.getContext('2d');
  rows.forEach((r,j)=>[...r].forEach((h,i)=>{if(PAL[h]){x.fillStyle=PAL[h];x.fillRect(flip?c.width-1-i:i,j,1,1)}}));return c};
const KRILL=legs=>bake([
'......................BBBB......',
'....................BbbbbwB.....',
'...................BbbbwwbbB..a.',
'.........ooooooooooBbbwbbbbB.a..',
'......ooollllllllloBBBBBBBBBa...',
'....oollpppdpppdppploppgggggo...',
'...olpppppdpppdpppdpppggwkkgo.aa',
'..olppdppddppddpppdppppgkkkgoa..',
'.olppdoodddoddddppdpppppgggpo...',
'.oppdo..ooooooooodddpppppppo....',
'oodpo...'+legs[0]+'..',
'opodo...'+legs[1]+'..',
'opoopo..'+legs[2]+'..',
'.ooopo..........................',
'...oo...........................']);
const krill=[KRILL(['d.d.d.d.d.oooooooo....','.d.d.d.d.d.a.a.a......','..d.d.d.d.a.a.a.......']),KRILL(['d.d.d.d.d.oooooooo....','d.d.d.d.d..a.a.a......','d..d.d.d....a.a.a.....'])];
const ART={
 fish:['...yyyy....','y.yyyyyyy..','yyyyyYyykw.','yyYyyYyyyyy','y.YYYYYYy..','...YYYY....'],
 blue:['..cccc..c','.ccccccCc','kcccCccCc','.CCCCCC.c','..CCC....'],
 jelly:['...vvvv...','..vvwwvv..','.vvwvvvvv.','.vvvvvvvv.','VvVvVvVvVv','.v.v.v.v..','.V.v.V.v..','..v.V.v.V.','..V...V...'],
 squid:['....rr......','...rrrr.....','..rrrrrr....','..rddrrr....','..rrrrrr....','..rwkrwk....','..rrrrrr....','.r.r.rr.r...','.r.r.r.r.r..','..r.r..r.r..'],
 angler:['.....NNN......','....N...N.....','...N.....t....','..NNNNN.ttt...','.NNNNNNN.t....','NNNNNNNwkN....','NnNNNNNNNNw...','NnnNNNNNw.w...','.NnnNNNNNNNN..','..nnnnnnnn....','.n..nn........'],
 whale:['......................nnnnnn........','n..nn...........nnnnnnnnnnnnnnnn....','nnnnn.......nnnnnnnnnnnnnnnnnnnnnn..','.nnn....nnnnnnnnnnnnnnnnnnnnnnnnnnn.','..nnnnnnnnnnnnnnnnnnnnnnnnnnnnwknnnn','...nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn','......nnnnnnnnnnnnnNNNNNNNNNNNNNNNN.','............nnnnnNNNNNNNNNNNNNNN....','...............nnnn.................','................nnn.................'],
 duck:['...yyy...','..yyyky..','..yyyyrr.','y..yyy...','yyyyyyyy.','yyYYyyyy.','.yyyyyy..'],
 cup:['g.gggggg.g','ggggwgggg.','g.ggwggg.g','.gggggggg.','..gggggg..','...gggg...','....gg....','....YY....','..YYYYYY..']};
const art={};for(const k in ART)art[k]=[bake(ART[k]),bake(ART[k],true)];
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const STOPS=[[0,'#6fdcf0'],[250,'#35b2e2'],[1100,'#0f7fcb'],[2400,'#00539b'],[4600,'#012169'],[7200,'#060f45'],[10000,'#040725']].map(([d,c])=>[d,hex(c)]);
let deep=11000; // metres to the sea floor: 1,000 a question
const floorY=()=>deep/M+34, rnd=n=>{const x=Math.sin(n*127.1+3.7)*43758.5453;return x-Math.floor(x)};
const strip=(()=>{const h=floorY()+400,c=document.createElement('canvas');c.width=8;c.height=h;const x=c.getContext('2d'),im=x.createImageData(8,h),B=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]],N=26;
  const at=d=>{let i=0;while(i<STOPS.length-2&&d>STOPS[i+1][0])i++;const[a,p]=STOPS[i],[b,q]=STOPS[i+1],k=Math.min(1,Math.max(0,(d-a)/(b-a)));return p.map((v,j)=>v+(q[j]-v)*k)};
  for(let y=0;y<h;y++)for(let i=0;i<8;i++){const u=Math.pow(Math.min(1,y*M/10000),.55)*N+(B[y%4][i%4]/16-.5)*.9,d=Math.pow(Math.max(0,Math.round(u))/N,1/.55)*10000,q=at(d),o=(y*8+i)*4;im.data.set([q[0],q[1],q[2],255],o)}
  x.putImageData(im,0,0);return c})();
const life=Array.from({length:64},(_,i)=>{const d=60+i*155+rnd(i)*90,z=d<1500?['fish','blue','blue','fish']:d<4200?['blue','jelly','squid','jelly','whale']:['angler','jelly','angler','squid'];return{y:d/M,k:z[Math.floor(rnd(i+90)*z.length)],x:rnd(i+40),v:(rnd(i+7)>.5?1:-1)*(3+rnd(i+20)*7)}});
const sea={d:-90,to:-90,flop:0,burst:0,
  dive(m,p){this.to=m;if(p)this.burst=1;else this.flop=1;if(calm.matches)this.d=m},home(){this.to=-90;if(calm.matches)this.d=-90}};
const cv=$('sea'),cx=cv.getContext('2d');let W,H,S,spot={x:0,y:0},deck=40,deckX=0,pat;const bub=[];
function place(){
  S=Math.max(2,Math.min(5,Math.round(innerWidth/330)));if(innerWidth<821)S=3;const w=Math.ceil(innerWidth/S),h=Math.ceil(innerHeight/S);
  if(w!==W||h!==H){W=cv.width=w;H=cv.height=h;cx.imageSmoothingEnabled=false;pat=cx.createPattern(strip,'repeat-x')}
  const r=document.querySelector('#'+body.dataset.at+' .stage').getBoundingClientRect();
  const at=innerWidth>820&&body.dataset.at==='title'?r.height-6*S:r.height*(body.dataset.at==='title'?.45:.5);
  spot={x:Math.round((r.left+r.width/2)/S),y:Math.round((r.top+scrollY+at)/S)};
  if(body.dataset.at==='title'){deck=spot.y;deckX=spot.x}
}
let last=0,ky=0;
function frame(ms){
  const dt=Math.min(.05,(ms-last)/1000||0),t=calm.matches?0:ms/1000;last=ms;
  if(!pat){requestAnimationFrame(frame);return}
  const gap=sea.to-sea.d;sea.d+=Math.abs(gap)<1?gap:gap*Math.min(1,dt*2.6);
  sea.flop=Math.max(0,sea.flop-dt*1.1);sea.burst=Math.max(0,sea.burst-dt*.6);
  const target=Math.min(H-16,Math.max(14,spot.y-scrollY/S));ky+=(target-ky)*(ky&&!calm.matches?Math.min(1,dt*6):1);
  const wy=sea.d/M+(sea.d<0?0:10),top=Math.round(wy-ky),R=(x,y,w,h,c)=>{cx.fillStyle=c;cx.fillRect(Math.round(x),Math.round(y),w,h)};
  const water=-top;
  cx.save();cx.translate(0,-top);cx.fillStyle=pat;cx.fillRect(0,Math.max(0,top),W,H+2);cx.restore();
  /* light shafts */
  if(water>-260)for(let i=0;i<6;i++){const a=Math.floor(i*W/5-20+Math.sin(t*.3+i)*6);cx.fillStyle='rgba(255,255,255,.07)';for(let j=0;j<220;j+=4)cx.fillRect(a+Math.floor(j*.45),water+j,12+Math.floor(j/12),4)}
  /* natatorium */
  if(water>0){
    R(0,0,W,water,'#0a4a95');
    for(let y=water-9;y>0;y-=12)R(0,y,W,1,'#0a4289');
    for(let y=water-9,k=0;y>-12;y-=12,k++)for(let x=k%2*12;x<W;x+=24)R(x,y-11,1,11,'#0a4289');
    const fy=water-deck-14;if(W*S>820)for(let wt=fy+20,x=W*.51|0;x+44<deckX-20;x+=54){R(x,wt,40,34,'#083a78');R(x+2,wt+2,36,30,'#8fd3ee');R(x+2,wt+16,36,1,'#083a78');R(x+19,wt+2,2,30,'#083a78');R(x+4,wt+4,6,10,'#c6edfa')}
    for(let x=0;x<W;x++){const s=Math.round(Math.sin(x/W*Math.PI)*8);R(x,fy+s,1,1,'#e8f3fb')}
    for(let x=4,k=0;x<W;x+=14,k++){const s=Math.round(Math.sin(x/W*Math.PI)*8)+fy+1,w=Math.round(Math.sin(t*1.6+k)*.8);for(let j=0;j<8;j++)R(x+Math.floor(j/2)+(j>4?w:0),s+j,Math.max(1,9-j),1,k%2?'#ffffff':'#4fa3f7')}
    R(0,water-9,W,9,'#dfe9f0');R(0,water-3,W,3,'#a9bccb');for(let x=0;x<W;x+=16)R(x,water-9,1,6,'#b9cad7');
    const bx=spot.x-10,by=water-18;R(bx,by+1,W-bx,3,'#f3fbff');R(bx,by+4,W-bx,1,'#8fa6ba');R(bx,by+1,6,3,'#4fa3f7');for(const p of[46,96])R(bx+p,by+5,5,13,'#8fa6ba');
  }
  /* surface and lane rope */
  if(water>-6&&water<H){for(let x=0;x<W;x+=2)R(x,water+Math.round(Math.sin(x*.12+t*2)*1.2),2,2,'#e9fbff');
    for(let x=0,k=0;x<W;x+=6,k++){const y=water+3+Math.round(Math.sin(x*.05+t*1.5)*1.5);R(x,y,5,4,k%8<4?'#1f6fe0':'#ffffff');R(x,y+3,5,1,k%8<4?'#0b3f9a':'#b8c7d6')}
    cx.drawImage(art.duck[0],Math.floor((t*5)%(W+30))-15,water-4+Math.round(Math.sin(t*2)))}
  /* rock walls */
  for(let y=-(((top%4)+4)%4);y<H;y+=4){const g=Math.floor((top+y+2)/4);if(g<70||g*4>floorY()+20)continue;const grow=Math.min(1,(g-70)/60),a=Math.floor((8+rnd(Math.floor(g/3))*12+rnd(g)*5)*grow),b=Math.floor((8+rnd(Math.floor(g/3)+500)*12+rnd(g+500)*5)*grow),c=g*4*M>5200?'#02041a':'#021a52',e=g*4*M>5200?'#0a1240':'#053078';
    R(0,y,a,4,c);R(a-2,y,2,4,e);R(W-b,y,b,4,c);R(W-b,y,2,4,e)}
  /* depth marks */
  cx.font='8px "Press Start 2P",monospace';cx.textAlign='right';for(let d=1000;d<=deep;d+=1000){const y=d/M+10-top;if(y>-10&&y<H+10){R(W-30,y,30,1,'rgba(255,255,255,.55)');cx.fillStyle='rgba(255,255,255,.75)';cx.fillText(d.toLocaleString('en-US')+' m',W-4,y-3)}}
  for(const f of life){const y=f.y+10-top;if(y<-14||y>H+4||y<water+12)continue;const im=art[f.k][f.v<0^(f.k==='blue')?1:0],span=W+im.width*2,x=((f.x*span+f.v*t)%span+span)%span-im.width;cx.drawImage(im,Math.floor(x),Math.floor(y+Math.sin(t+f.x*9)*2))}
  /* drifting specks */
  for(let i=0;i<46;i++){const y=((rnd(i)*H*3-top*(.6+rnd(i+9)*.6)-t*2)%H+H)%H;if(y>water+8)R(rnd(i+60)*W+Math.sin(t*.5+i)*3,y,1,1,sea.d>5000&&i%5===0?'#7dffb2':'rgba(255,255,255,.45)')}
  /* sea floor */
  const fl=floorY()-top;if(fl<H){R(0,fl,W,H-fl+1,'#a98f57');R(0,fl,W,3,'#d9c58c');for(let i=0;i<40;i++)R(rnd(i)*W,fl+5+rnd(i+3)*20,3,1,'#7d6838');cx.drawImage(art.cup[0],Math.max(4,spot.x-46),fl-9)}
  /* krill */
  const fast=Math.min(1,Math.abs(gap)/300),im=krill[Math.floor(t*(4+fast*10))%2],kx=spot.x,bob=sea.d<0?0:Math.sin(t*2.4)*2;
  if(sea.d>=0&&!calm.matches&&(fast>.05?Math.random()<.7:Math.random()<.03))bub.push({x:kx+Math.random()*16-8,y:wy,r:Math.random()<.3?2:1});
  for(let i=bub.length-1;i>=0;i--){const b=bub[i];b.y-=dt*(fast>.05?12:26);if(b.y<4||b.y-top<-4)bub.splice(i,1);else R(b.x+Math.sin(b.y*.3)*2,b.y-top,b.r,b.r,'#d9f6ff')}
  cx.save();cx.translate(Math.round(kx),Math.round(ky+bob));
  if(sea.d<0){cx.translate(0,Math.round(-10));if(gap>5)cx.rotate(.9)}else cx.rotate(sea.flop?sea.flop*Math.PI*2:fast*1.1);
  cx.drawImage(im,-16,-8);cx.restore();
  requestAnimationFrame(frame);
}
addEventListener('resize',place);
document.fonts?.ready.then(place);

place();show();requestAnimationFrame(frame);
Shiny.addCustomMessageHandler('krillion',m=>on[m.kind](m));
jQuery(document).on('shiny:disconnected',()=>{clearInterval(tick);G.open=false;$('lost').hidden=false});
}

const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const rooms=new Map();
const token=()=>crypto.randomBytes(24).toString('hex');
const statKeys=['height','bodyWidth','armLength','twoPt','threePt','vertical','actionForce','armFlick','speed','acceleration','coreStab','armStab','grip','recovery','blockForce','stamina'];
function player(p){
 if(!p||typeof p.name!=='string'||!p.stats||typeof p.stats!=='object')throw Error('Invalid player');
 const stats={};for(const [k,v] of Object.entries(p.stats)){
  if(!/^[a-zA-Z]+$/.test(k)||!Number.isInteger(v)||v<25||v>99)throw Error('Invalid stats');
  stats[k]=v;
 }
 if(statKeys.some(k=>!Number.isInteger(stats[k]))||statKeys.reduce((sum,k)=>sum+stats[k],0)!==1100)throw Error('Build must use 1100 points');
 const clean={name:p.name.trim().slice(0,24)||'Player',num:Math.max(0,Math.min(99,Math.round(Number(p.num)||0))),stats};
 if(p.roster){
  if(!Array.isArray(p.roster)||p.roster.length!==5)throw Error('A team needs five players');
  clean.roster=p.roster.map(x=>player({name:x.name,num:x.num,stats:x.stats}));
  clean.teamName=String(p.teamName||'Team').slice(0,32);
 }
 if(p.ai){
  if(!Array.isArray(p.ai)||p.ai.length!==4)throw Error('Invalid AI roster');
  clean.ai=p.ai.map(x=>player({name:x.name,num:x.num,stats:x.stats}));
 }
 return clean;
}
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function push(r,role,event){
 const stream=r.streams?.[role];if(stream&&!stream.destroyed&&!(event.type==='snapshot'&&stream.writableNeedDrain))stream.write('data: '+JSON.stringify(event)+'\n\n');
}
const triggers=['jumpTrigger','swatTrigger','dunkTrigger','shootRelease','passTrigger'];
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&url.pathname==='/'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});fs.createReadStream(path.join(__dirname,'index.html')).pipe(res);return;
 }
 if(req.method==='GET'&&url.pathname==='/api/stream'){
  const r=rooms.get(String(url.searchParams.get('code')||'').toUpperCase());
  const auth=String(req.headers.authorization||'').replace(/^Bearer /,'');
  const role=r&&auth===r.host?'host':r&&r.guest&&auth===r.guest?'guest':null;
  if(!role){reply(res,403,{error:'Invalid room session'});return;}
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
  r.streams=r.streams||{};r.streams[role]?.end();r.streams[role]=res;
  res.write(': connected\n\n');
  if(role==='guest'&&r.snapshot)push(r,'guest',{type:'snapshot',snapshot:r.snapshot});
  const heartbeat=setInterval(()=>{if(!res.destroyed)res.write(': ping\n\n');},15000);
  res.on('close',()=>{clearInterval(heartbeat);if(r.streams[role]===res)delete r.streams[role];});return;
 }
 if(req.method!=='POST'||!url.pathname.startsWith('/api/')){reply(res,404,{error:'Not found'});return;}
 let raw='';
 try{
  for await(const chunk of req){raw+=chunk;if(raw.length>100000){reply(res,413,{error:'Too large'});return;}}
  const data=JSON.parse(raw||'{}');
  if(url.pathname==='/api/create'){
   if(rooms.size>=200)throw Error('Server is full');
   let code;do{code=crypto.randomBytes(4).toString('hex').toUpperCase();}while(rooms.has(code));
   const mode=['duel','teams','spectate'].includes(data.mode)?data.mode:'duel';
   const r={mode,host:token(),guest:null,players:[player(data.player)],snapshot:null,input:{},events:{},ready:{},seen:[Date.now(),0]};
   rooms.set(code,r);reply(res,200,{code,token:r.host,role:'host'});return;
  }
  const code=String(data.code||'').toUpperCase(),r=rooms.get(code);
  if(!r)throw Error('Room not found');
  if(url.pathname==='/api/join'){
   if(r.guest)throw Error('Room is full');
   r.players.push(player(data.player));r.guest=token();r.seen[1]=Date.now();
   reply(res,200,{code,token:r.guest,role:'guest'});return;
  }
  const role=data.token===r.host?'host':r.guest&&data.token===r.guest?'guest':null;
  if(!role){reply(res,403,{error:'Invalid room session'});return;}
  if(url.pathname==='/api/rematch'){
   if(!r.guest)throw Error('Your opponent has left.');
   r.ready[role]=true;
   if(r.ready.host&&r.ready.guest){r.ready={};push(r,'host',{type:'rematch'});}
   reply(res,200,{});return;
  }
  if(url.pathname==='/api/leave'){
   if(role==='host'){push(r,'guest',{type:'closed'});r.streams?.host?.end();r.streams?.guest?.end();rooms.delete(code);}
   else{r.streams?.guest?.end();r.guest=null;r.players.splice(1);r.input={};r.events={};r.ready={};r.snapshot=null;push(r,'host',{type:'closed'});}
   reply(res,200,{});return;
  }
  if(url.pathname!=='/api/exchange')throw Error('Unknown action');
  r.seen[role==='host'?0:1]=Date.now();
  if(role==='host'){
   if(data.snapshot&&Array.isArray(data.snapshot.bodies)&&(!data.seq||data.seq>(r.hostSeq||0))){
    r.hostSeq=data.seq||0;r.snapshot=data.snapshot;push(r,'guest',{type:'snapshot',snapshot:r.snapshot});
   }
   if(data.streaming){reply(res,200,{guestOnline:!!r.guest});return;}
   const input={...r.input,...r.events};r.events={};
   reply(res,200,{mode:r.mode,players:r.players,input,guestOnline:!!r.guest});return;
  }
  const input=data.input||{};
  if(!data.seq||data.seq>(r.guestSeq||0)){
   r.guestSeq=data.seq||0;
   r.input={moveX:input.moveX,moveZ:input.moveZ,sprint:!!input.sprint,jumpHeld:!!input.jumpHeld,handsUp:!!input.handsUp,slingshotActive:!!input.slingshotActive,slingshotPower:input.slingshotPower,slingshotArcRad:input.slingshotArcRad,slingshotAimYaw:input.slingshotAimYaw};
   if(data.streaming)push(r,'host',{type:'input',input:r.input});
  }
  for(const key of triggers)if(input[key])r.events[key]=true;
  if(data.streaming){for(const key of triggers)if(input[key])push(r,'host',{type:'input',input:{...r.input,[key]:true}});reply(res,200,{});return;}
  reply(res,200,{mode:r.mode,players:r.players,snapshot:r.snapshot});
 }catch(e){if(!res.headersSent)reply(res,400,{error:e.message||'Request failed'});}
});
setInterval(()=>{const now=Date.now();for(const [code,r] of rooms)if(now-r.seen[0]>120000||(r.guest&&now-r.seen[1]>120000))rooms.delete(code);},30000).unref();
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('Ragdoll Hoops listening on port '+(process.env.PORT||3000)));

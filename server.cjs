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
 return {name:p.name.trim().slice(0,24)||'Player',num:Math.max(0,Math.min(99,Math.round(Number(p.num)||0))),stats};
}
function reply(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
const triggers=['jumpTrigger','swatTrigger','dunkTrigger','shootRelease','passTrigger'];
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&url.pathname==='/'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});fs.createReadStream(path.join(__dirname,'index.html')).pipe(res);return;
 }
 if(req.method!=='POST'||!url.pathname.startsWith('/api/')){reply(res,404,{error:'Not found'});return;}
 let raw='';
 try{
  for await(const chunk of req){raw+=chunk;if(raw.length>100000){reply(res,413,{error:'Too large'});return;}}
  const data=JSON.parse(raw||'{}');
  if(url.pathname==='/api/create'){
   if(rooms.size>=200)throw Error('Server is full');
   let code;do{code=crypto.randomBytes(4).toString('hex').toUpperCase();}while(rooms.has(code));
   const r={host:token(),guest:null,players:[player(data.player)],snapshot:null,input:{},events:{},seen:[Date.now(),0]};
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
  if(url.pathname==='/api/leave'){
   if(role==='host')rooms.delete(code);else{r.guest=null;r.players.splice(1);r.input={};r.events={};r.snapshot=null;}
   reply(res,200,{});return;
  }
  if(url.pathname!=='/api/exchange')throw Error('Unknown action');
  r.seen[role==='host'?0:1]=Date.now();
  if(role==='host'){
   if(data.snapshot&&Array.isArray(data.snapshot.bodies))r.snapshot=data.snapshot;
   const input={...r.input,...r.events};r.events={};
   reply(res,200,{players:r.players,input,guestOnline:!!r.guest});return;
  }
  const input=data.input||{};
  r.input={moveX:input.moveX,moveZ:input.moveZ,sprint:!!input.sprint,jumpHeld:!!input.jumpHeld,handsUp:!!input.handsUp,slingshotActive:!!input.slingshotActive,slingshotPower:input.slingshotPower,slingshotArcRad:input.slingshotArcRad,slingshotAimYaw:input.slingshotAimYaw};
  for(const key of triggers)if(input[key])r.events[key]=true;
  reply(res,200,{players:r.players,snapshot:r.snapshot});
 }catch(e){if(!res.headersSent)reply(res,400,{error:e.message||'Request failed'});}
});
setInterval(()=>{const now=Date.now();for(const [code,r] of rooms)if(now-r.seen[0]>120000||(r.guest&&now-r.seen[1]>120000))rooms.delete(code);},30000).unref();
server.listen(process.env.PORT||3000,'0.0.0.0',()=>console.log('Ragdoll Hoops listening on port '+(process.env.PORT||3000)));

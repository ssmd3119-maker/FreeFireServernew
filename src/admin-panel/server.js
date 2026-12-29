'use strict';

require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
require('express-async-errors'); // a failed handler answers 500 instead of stopping the process
const { startServer } = require('../servers/_start');
const { getRepo } = require('../db/repo');
const { getBus } = require('../bus/instance');
const { lookup } = require('../protocol/protos');
const { AdminCore } = require('../admin/core');
const rooms = require('../tcp/rooms');
const br = require('../handlers/_brRanking');
const cs = require('../handlers/_boRanking');
const { ECustomRoom } = require('../tcp/protocol');
const logger = require('../logger');

const app = express();
app.disable('x-powered-by');
// Behind the tunnel the visitor's address arrives in X-Forwarded-For.
if (process.env.TRUST_PROXY) app.set('trust proxy', /^(true|1)$/i.test(process.env.TRUST_PROXY) ? 1 : process.env.TRUST_PROXY);
app.set('etag', false);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));

// No built-in credentials: refuse to start without real ones.
for (const name of ['ADMIN_USERNAME', 'ADMIN_PASSWORD', 'ADMIN_SESSION_SECRET']) {
  if (!process.env[name] || /^change-me/i.test(process.env[name])) {
    logger.error(`[admin] ${name} is not set; refusing to start`);
    process.exit(1);
  }
}
const PRIMARY_ADMIN = process.env.ADMIN_USERNAME;
const PRIMARY_PASS = process.env.ADMIN_PASSWORD;
const USERNAME = PRIMARY_ADMIN;
const PASSWORD = PRIMARY_PASS;
const SESSION_SECRET = process.env.ADMIN_SESSION_SECRET;
const SESSION_TTL_SEC = 8 * 60 * 60;

function isValidAdmin(user, pass) {
  const u = String(user || '').trim().toLowerCase();
  const p = String(pass || '');
  if (!u || !p) return false;
  const digest = (v) => crypto.createHash('sha256').update(v).digest();
  if (u === PRIMARY_ADMIN.toLowerCase() && crypto.timingSafeEqual(digest(p), digest(PRIMARY_PASS))) {
    return PRIMARY_ADMIN;
  }
  return null;
}

function isValidAdminUser(user) {
  const u = String(user || '').trim().toLowerCase();
  return u === PRIMARY_ADMIN.toLowerCase();
}

function b64url(buf) { return Buffer.from(buf).toString('base64url'); }
function sign(value) { return b64url(crypto.createHmac('sha256', SESSION_SECRET).update(value).digest()); }
function makeSession(actor = PRIMARY_ADMIN) {
  const value = `${actor}.${Math.floor(Date.now() / 1000)}.${crypto.randomBytes(12).toString('hex')}`;
  return `${b64url(Buffer.from(value))}.${sign(value)}`;
}
function validSession(token) {
  if (!token) return null;
  const [encoded, mac] = String(token).split('.');
  if (!encoded || !mac) return null;
  let value;
  try { value = Buffer.from(encoded, 'base64url').toString('utf8'); } catch (_) { return null; }
  const [user, tsText] = value.split('.');
  const ts = Number(tsText);
  if (!isValidAdminUser(user) || !Number.isSafeInteger(ts)) return null;
  if (Math.floor(Date.now() / 1000) - ts > SESSION_TTL_SEC) return null;
  const expected = sign(value);
  try {
    if (crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) {
      return user;
    }
  } catch (_) { return null; }
  return null;
}
function cookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(x => x.trim()).filter(Boolean).map(x => {
    const i = x.indexOf('=');
    return i < 0 ? [x, ''] : [x.slice(0, i), decodeURIComponent(x.slice(i + 1))];
  }));
}
function auth(req, res, next) {
  const user = validSession(cookies(req).ff_admin_session);
  if (user) {
    req.adminUser = user;
    return next();
  }
  return res.status(401).json({ error: 'unauthorized' });
}
function num(v, d=0) { const x=Number(v); return Number.isFinite(x)?x:d; }
function int(v,d=0) { return Math.trunc(num(v,d)); }
function clamp(v,min,max) { return Math.max(min,Math.min(max,int(v))); }
function itemsClean(items) {
  if (!Array.isArray(items)) return [];
  return items.slice(0,300).map(x => ({
    id: clamp(x?.id,0,0xffffffff), cnt: clamp(x?.cnt ?? 1,0,0xffffffff),
    expire_time: clamp(x?.expire_time,0,0xffffffff),
    left_use_times: clamp(x?.left_use_times ?? -1,-2147483648,2147483647),
    history_owned_cnt: clamp(x?.history_owned_cnt,0,0xffffffff),
    left_expire_time: clamp(x?.left_expire_time,0,0xffffffff),
    item_status: clamp(x?.item_status,0,0xffffffff), item_type: clamp(x?.item_type,0,0xffffffff),
    item_sub_type: clamp(x?.item_sub_type,0,0xffffffff)
  })).filter(x=>x.id>0 && x.cnt>0);
}
function csSummary(a) {
  const s=cs.normalize({uid:a.uid,bo_ranking:a.bo_ranking,cs_ranking:a.cs_ranking,bo_rank:a.bo_rank,bo_star:a.bo_star});
  return {rank:s.rank,star:s.star,points:s.ranking_points,wins:s.wins,games:s.games_played};
}
function summary(a) {
  return {
    uid:Number(a.uid||a.account_id), nickname:a.nickname||'', level:Number(a.level||0),
    region:a.region||process.env.SERVER_REGION||'ME', gems:Number(a.gems||0), coins:Number(a.coins||0),
    exp:Number(a.exp||0), role:Number(a.role||0), banned:a.banned===true,
    online:false, mail_count:Array.isArray(a.mails)?a.mails.length:0,
    ep_challenges:a.ep_challenges||{}, br:br.state(a), cs:csSummary(a),
    inventory_count:Array.isArray(a.backpack?.items)?a.backpack.items.length:0
  };
}
function publicAccount(a, online=false) {
  const s=summary(a); s.online=online;
  s.inventory = Array.isArray(a.backpack?.items)?a.backpack.items:[];
  s.selected_items=a.selected_items||{};
  s.mails=Array.isArray(a.mails)?a.mails:[]; 
  s.pet=a.pet||a.pet_info||null;
  return s;
}
function buildMail(body, account) {
  const a=body.attachment||{}, r=a.rewards||{}, sender=body.sender_info||{}, drop=sender.global_drop||{};
  let id=int(body.mail_id,Date.now()); if(id<=0) id=Date.now();
  const used=new Set((account.mails||[]).map(m=>Number(m.mail_id)));
  while(used.has(id)) id++;
  return {
    mail_id:id,type:clamp(body.type,0,0xffffffff),title:String(body.title||'').slice(0,256),
    content:String(body.content||'').slice(0,4096),
    sender_info:{
      sender_id:int(sender.sender_id),sender_nick:String(sender.sender_nick||'System').slice(0,64),
      clan_id:int(sender.clan_id),clan_name:String(sender.clan_name||'').slice(0,64),
      clan_captain_id:int(sender.clan_captain_id),clan_captain_nick:String(sender.clan_captain_nick||'').slice(0,64),
      season_id:clamp(sender.season_id,0,0xffffffff),season_rank:clamp(sender.season_rank,0,0xffffffff),
      ep_unlock_id:clamp(sender.ep_unlock_id,0,0xffffffff),ep_challenge_id:clamp(sender.ep_challenge_id,0,0xffffffff),
      gift_message:String(sender.gift_message||'').slice(0,1024),
      global_drop:{item_id:clamp(drop.item_id,0,0xffffffff),url:String(drop.url||'').slice(0,1024),award_time:clamp(drop.award_time,0,0xffffffff)},
      honor_delta:int(sender.honor_delta),subscription_ep_id:clamp(sender.subscription_ep_id,0,0xffffffff),
      region:String(sender.region||process.env.SERVER_REGION||'ME').slice(0,16)
    },
    attachment:{rewards:{
      items:itemsClean(r.items),coins:clamp(r.coins,0,0xffffffff),gems:clamp(r.gems,0,0xffffffff),
      exps:clamp(r.exps,0,0xffffffff),activeness:clamp(r.activeness,0,0xffffffff),
      accelerators:clamp(r.accelerators,0,0xffffffff)
    }},
    receive_time:int(body.receive_time,Math.floor(Date.now()/1000)),status:clamp(body.status,0,0xffffffff),
    source:clamp(body.source,0,0xffffffff),action_type:clamp(body.action_type,0,0xffffffff),
    attachment_claimed:false,created_by:USERNAME,target_uid:Number(account.uid)
  };
}

const core = new AdminCore({actor:USERNAME});
async function publishUpdated(uid, fields=['state']) {
  const bus=getBus(); if(!bus)return;
  await bus.publishPS('player.updated','PlayerUpdated',{account_id:Number(uid),version:Math.floor(Date.now()/1000),changed_fields:fields})
    .catch(e=>logger.warn(`[admin] player.updated ${uid}: ${e.message}`));
}
async function pushMail(uid) {
  const bus=getBus(); if(!bus)return;
  try {
    const T=lookup('PushMailNtf');
    const content=Buffer.from(T.encode(T.fromObject({new_mail_cnt:1})).finish());
    await bus.publishPS('gw.push','GatewayPush',{target_account_id:Number(uid),protocol:7,cmd:1,content});
  } catch(e){ logger.warn(`[admin] mail push ${uid}: ${e.message}`); }
}
async function findAccounts(q) {
  const repo=getRepo(), query=String(q||'').trim();
  if(!query)return [];
  if(/^\d+$/.test(query)){const a=await repo.getById(Number(query));return a?[a]:[];}
  const ids=await repo.searchByNickname(query); return (await repo.getByIds(ids)).slice(0,50);
}
async function redisRooms() {
  const bus=getBus(); if(!bus)return [];
  const all=await bus.hgetall('rooms'); const out=[];
  for(const raw of Object.values(all||{})){try{const r=JSON.parse(raw);out.push(rooms.toBasicInfo(r));}catch(_){}}
  return out.sort((a,b)=>Number(a.id)-Number(b.id));
}

// Links from this panel to the public website, wherever it is hosted now.
app.get('/go/:page(home|login|download)',(req,res)=>res.redirect((process.env.PUBLIC_WEB_URL||'').replace(/\/+$/,'')+(req.params.page==='home'?'/':'/'+req.params.page)));
app.get('/health',(_q,res)=>res.json({status:'ok',server:'admin'}));
// Max 8 failed sign-ins per address in 15 minutes.
const loginFails = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000, LOGIN_MAX = 8;
setInterval(() => { const t = Date.now(); for (const [k, v] of loginFails) if (v.until < t) loginFails.delete(k); }, 60_000).unref();
app.post('/api/login',(req,res)=>{
  const seen = loginFails.get(req.ip);
  if (seen && seen.until > Date.now() && seen.n >= LOGIN_MAX) {
    return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  }
  const authenticated = isValidAdmin(req.body?.username, req.body?.password);
  if(!authenticated) {
    const n = seen && seen.until > Date.now() ? seen.n + 1 : 1;
    loginFails.set(req.ip, { n, until: Date.now() + LOGIN_WINDOW_MS });
    return res.status(401).json({error:'Invalid username or password'});
  }
  loginFails.delete(req.ip);
  res.setHeader('Set-Cookie',`ff_admin_session=${encodeURIComponent(makeSession(authenticated))}; Path=/; Max-Age=${SESSION_TTL_SEC}; HttpOnly; SameSite=Strict`);
  res.json({ok:true, username: authenticated});
});
app.post('/api/logout',(_q,res)=>{res.setHeader('Set-Cookie','ff_admin_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict');res.json({ok:true});});
app.get('/api/me',auth,(req,res)=>res.json({username: req.adminUser || PRIMARY_ADMIN}));

app.get('/api/dashboard',auth,async(_q,res)=>res.json({stats:await core.stats()}));
app.get('/api/online',auth,async(_q,res)=>{
  const list=await core.online(), ids=list.map(x=>x.uid), bus=getBus();
  const playing=bus?await bus.getMany('ingame:',ids).catch(()=>({})):{};
  const names=new Map((ids.length?await getRepo().getByIds(ids):[]).map(a=>[Number(a.uid),a]));
  res.json({online:list.map(x=>({...x,nickname:names.get(x.uid)?.nickname||'',level:Number(names.get(x.uid)?.level||0),in_match:playing[x.uid]!=null}))});
});
app.get('/api/accounts',auth,async(req,res)=>res.json({accounts:(await findAccounts(req.query.q)).map(a=>summary(a))}));
app.get('/api/accounts/:uid',auth,async(req,res)=>{
  const uid=int(req.params.uid); const a=await getRepo().getById(uid);
  if(!a)return res.status(404).json({error:'Account not found'});
  const online=!!(getBus()&&await getBus().getNode(uid).catch(()=>null));
  res.json({account:publicAccount(a,online)});
});

app.post('/api/player/update',auth,async(req,res)=>{
  const uid=int(req.body?.uid); const repo=getRepo(); const a=await repo.getById(uid);
  if(!a)return res.status(404).json({error:'Account not found'});
  const allowed=['nickname','level','exp','coins','gems','role','activeness','accelerators'];
  const before={};
  for(const k of allowed) if(req.body[k]!==undefined) before[k]=a[k];
  for(const k of allowed){
    if(req.body[k]===undefined)continue;
    if(k==='nickname')a[k]=String(req.body[k]).slice(0,32);
    else if(k==='level')a[k]=clamp(req.body[k],1,100);
    else a[k]=clamp(req.body[k],0,0x7fffffff);
  }
  if(req.body.banned!==undefined){a.banned=!!req.body.banned;a.ban_reason=a.banned?String(req.body.ban_reason||'admin'):null;}
  // BR: the points decide the rank. CS: rank and stars decide the points.
  if(req.body.br_points!==undefined){
    a.ranking_points=clamp(req.body.br_points,1,99999); a.rank=br.rankFromPoints(a.ranking_points);
    a.max_rank=a.rank; a.max_ranking_points=a.ranking_points;
  }
  if(req.body.cs_rank!==undefined||req.body.cs_star!==undefined){
    const s=cs.normalize(a);
    const rank=clamp(req.body.cs_rank??s.rank,cs.MIN_RANK,cs.MAX_RANK);
    a.bo_ranking={...s,rank,star:clamp(req.body.cs_star??s.star,0,999),max_rank:rank};
    cs.normalize(a);
  }
  if(req.body.ep_challenges && typeof req.body.ep_challenges==='object')a.ep_challenges=req.body.ep_challenges;
  if(req.body.selected_items && typeof req.body.selected_items==='object')a.selected_items={...(a.selected_items||{}),...req.body.selected_items};
  await repo.save(a); await publishUpdated(uid,['account']);
  await core.audit('player_update',uid,{before,fields:Object.keys(req.body).filter(k=>k!=='uid')});
  res.json({ok:true,account:summary(a)});
});

app.post('/api/player/inventory',auth,async(req,res)=>{
  const uid=int(req.body?.uid), id=clamp(req.body?.item_id,1,0xffffffff), cnt=clamp(req.body?.count,0,0xffffffff);
  const a=await getRepo().getById(uid); if(!a)return res.status(404).json({error:'Account not found'});
  if(!a.backpack||typeof a.backpack!=='object')a.backpack={items:[]}; if(!Array.isArray(a.backpack.items))a.backpack.items=[];
  const idx=a.backpack.items.findIndex(x=>Number(x?.id)===id);
  if(cnt===0){if(idx>=0)a.backpack.items.splice(idx,1);}
  else if(idx<0)a.backpack.items.push({id,cnt,expire_time:0,left_use_times:-1,history_owned_cnt:cnt,left_expire_time:0,item_status:1,item_type:0,item_sub_type:0});
  else {a.backpack.items[idx].cnt=cnt;a.backpack.items[idx].history_owned_cnt=Math.max(Number(a.backpack.items[idx].history_owned_cnt||0),cnt);}
  await getRepo().save(a); await publishUpdated(uid,['backpack']);
  await core.audit('inventory',uid,{item_id:id,count:cnt});
  res.json({ok:true,items:a.backpack.items});
});

app.post('/api/player/ban',auth,async(req,res)=>{
  const r=req.body?.banned?await core.ban(req.body.uid,req.body.reason):await core.unban(req.body.uid);
  res.json(r);
});
app.post('/api/player/kick',auth,async(req,res)=>res.json(await core.kick(req.body.uid,req.body.reason)));

app.post('/api/mail/send',auth,async(req,res)=>{
  const uid=int(req.body?.uid), repo=getRepo(), a=await repo.getById(uid);
  if(!a)return res.status(404).json({error:'Account not found'});
  const mail=buildMail(req.body||{},a); if(!mail.title&&!mail.content)return res.status(400).json({error:'Provide subject or content'});
  if(!Array.isArray(a.mails))a.mails=[]; a.mails.unshift(mail); a.mails=a.mails.slice(0,100);
  await repo.save(a); await publishUpdated(uid,['mails']); await pushMail(uid);
  await core.audit('mail_send',uid,{mail_id:mail.mail_id,gems:mail.attachment.rewards.gems,coins:mail.attachment.rewards.coins});
  res.json({ok:true,mail});
});

app.get('/api/rooms',auth,async(_q,res)=>{
  const bus=getBus(); if(!bus)return res.json({rooms:[]});
  const all=await bus.hgetall('rooms'), out=[];
  for(const raw of Object.values(all||{})){try{
    const r=JSON.parse(raw); out.push({info:rooms.toBasicInfo(r),detail:rooms.toRoomInfo(r)});
  }catch(_){}}
  out.sort((a,b)=>Number(a.info.id)-Number(b.info.id)); res.json({rooms:out});
});
app.get('/api/rooms/:id',auth,async(req,res)=>{
  const r=await rooms.get(int(req.params.id)); if(!r)return res.status(404).json({error:'Room not found'});
  res.json({room:rooms.toRoomInfo(r),raw:r});
});
app.post('/api/rooms/kick',auth,async(req,res)=>{
  const roomId=int(req.body?.room_id), uid=int(req.body?.uid);
  try{
    const r=await rooms.get(roomId); if(!r)return res.status(404).json({error:'Room not found'});
    const result=await rooms.kick(r.owner,roomId,uid);
    const ntf=rooms.kickNtf(result.room,result.target);
    rooms.pushToAccount(uid, ECustomRoom.KICK_NTF, 'tcp.RoomKickNtf', ntf);
    rooms.broadcast(result.room, uid, ECustomRoom.KICK_NTF, 'tcp.RoomKickNtf', ntf);
    await core.audit('room_kick',uid,{room_id:roomId});
    res.json({ok:true,room:rooms.toRoomInfo(result.room)});
  }catch(e){res.status(400).json({error:e.message});}
});
app.post('/api/rooms/start',auth,async(req,res)=>{
  try{
    const roomId=int(req.body?.room_id), r=await rooms.get(roomId); if(!r)return res.status(404).json({error:'Room not found'});
    const result=await rooms.startMatch(r.owner,roomId);
    await core.audit('room_start',r.owner,{room_id:roomId});
    res.json({ok:true,room:rooms.toRoomInfo(result.room)});
  }catch(e){res.status(400).json({error:e.message});}
});
app.post('/api/rooms/dismiss',auth,async(req,res)=>{
  try{
    const roomId=int(req.body?.room_id), r=await rooms.get(roomId); if(!r)return res.status(404).json({error:'Room not found'});
    const result=await rooms.leave(r.owner);
    if(result?.dismissed){
      rooms.broadcast({members:result.members},r.owner,ECustomRoom.DISMISS_NTF,'tcp.RoomDismissNtf',rooms.dismissNtf(result.room,r.owner,1));
    }
    await core.audit('room_dismiss',r.owner,{room_id:roomId});
    res.json({ok:true});
  }catch(e){res.status(400).json({error:e.message});}
});

app.use('/api',(_q,res)=>res.status(404).json({error:'Not found'}));
app.use((err,_req,res,_next)=>{
  logger.error(`[admin] ${err.stack||err}`);
  if(!res.headersSent)res.status(err.status||500).json({error:err.status&&err.status<500?err.message:'Server error'});
});
app.get('*',(_q,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
const port=Number(process.env.ADMIN_PORT||3004);
startServer(app,port,'admin');

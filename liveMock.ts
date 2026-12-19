import { providerMessage } from './providerStatus.ts';
import { randomBytes,randomUUID } from 'node:crypto';
import type { Express,Request } from 'express';
import type Database from 'libsql';
import type { DatabaseSync } from 'node:sqlite';
import { generateChallenge,isCategory,tracks,type Model } from './gate.ts';
import { examDurations, examQuestionCount } from './src/exam-format.ts';

type Account={id:number;display_name:string;role:'teacher'|'student'};
type Questions=Awaited<ReturnType<typeof generateChallenge>>;
type Room={id:string;code:string;teacher:number;category:string;track:string;minutes:number;questions:string;deadline:number;ended:number};
type Member={owner:number;name:string;answers:string;submitted:number;feedback:string;seen:number};
type Incident={id:string;type:string;at:number};
const eventTypes=new Set(['noise','no-face','multiple-faces','look-away','tab-switch','fullscreen-exit','device-lost']);
type Signal={owner:number;side:string;type:'offer'|'answer'|'stop';sdp?:string;connection:string};

export function registerLiveMocks(app:Express,db:Database.Database | DatabaseSync,account:(req:Request)=>Account|null,model:Model){
  db.exec(`
    CREATE TABLE IF NOT EXISTS live_mocks(id TEXT PRIMARY KEY,code TEXT UNIQUE,teacher INTEGER,category TEXT,track TEXT,
      minutes INTEGER,questions TEXT,deadline INTEGER NOT NULL DEFAULT 0,ended INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS live_mock_members(room TEXT,owner INTEGER,name TEXT,answers TEXT NOT NULL DEFAULT '{}',
      submitted INTEGER NOT NULL DEFAULT 0,feedback TEXT NOT NULL DEFAULT '',seen INTEGER NOT NULL,PRIMARY KEY(room,owner));
    CREATE TABLE IF NOT EXISTS live_mock_incidents(room TEXT,owner INTEGER,id TEXT,type TEXT,at INTEGER,PRIMARY KEY(room,owner,id));
  `);
  const signals=new Map<string,Signal>();
  const generating=new Set<number>();
  const leases=new Map<string,number>();
  const ready=(room:string,owner:number)=>Date.now()<(leases.get(room+':'+owner)||0);
  const listEvents=db.prepare('SELECT id,type,at FROM live_mock_incidents WHERE room=? AND owner=? ORDER BY at');
  function clearMonitor(room:string,owner:number){
    leases.delete(room+':'+owner);
    signals.delete(room+':offer:'+owner);
    signals.delete(room+':answer:'+owner);
  }
  const closed=(r:Room)=>!!r.ended||(r.deadline>0&&r.deadline<=Date.now());
  const rooms=db.prepare('SELECT * FROM live_mocks WHERE id=?');
  const members=db.prepare('SELECT * FROM live_mock_members WHERE room=? AND owner=?');
  app.use('/api/live-mocks',(req,res,next)=>{
    const user=account(req);
    if(!user){res.status(401).json({ok:false,error:'Sign in first.'});return;}
    res.locals.liveUser=user;next();
  });
  app.get('/api/live-mocks',(_req,res)=>{
    const user=res.locals.liveUser as Account;
    const list=user.role==='teacher'?db.prepare('SELECT id,category,code,deadline,ended FROM live_mocks WHERE teacher=? ORDER BY rowid DESC LIMIT 30').all(user.id):
      db.prepare('SELECT r.id,r.category,r.deadline,r.ended FROM live_mocks r JOIN live_mock_members m ON r.id=m.room WHERE m.owner=? ORDER BY r.rowid DESC LIMIT 30').all(user.id);
    res.json({ok:true,rooms:list});
  });
  app.post('/api/live-mocks/create',async(req,res)=>{
    const user=res.locals.liveUser as Account;
    if(user.role!=='teacher'){res.status(403).json({ok:false,error:'Verified teachers only.'});return;}
    const {category,minutes}=req.body||{};
    const track=category==='gate'?req.body.track:'';
    if(!isCategory(category)||!examDurations.includes(minutes)||(category==='gate'&&!['Mixed',...tracks].includes(track))){
      res.status(400).json({ok:false,error:'Choose a category, track and duration.'});return;
    }
    if(generating.has(user.id)){res.status(409).json({ok:false,error:'A room is being prepared.'});return;}
    generating.add(user.id);
    try{
      const questions=await generateChallenge(model,category,track,category==='gate',[],examQuestionCount(minutes));
      const id=randomUUID(),code=randomBytes(8).toString('hex');
      db.prepare('INSERT INTO live_mocks(id,code,teacher,category,track,minutes,questions) VALUES(?,?,?,?,?,?,?)')
        .run(id,code,user.id,category,track,minutes,JSON.stringify(questions));
      res.json({ok:true,id});
    }catch(error){
      res.status(503).json({ok:false,error:providerMessage(error,'Could not generate a checked mock exam. Try again shortly.')});
    }finally{generating.delete(user.id);}
  });
  app.post('/api/live-mocks/join',(req,res)=>{
    const user=res.locals.liveUser as Account;
    const code=req.body?.code;
    const room=typeof code==='string'?db.prepare('SELECT * FROM live_mocks WHERE code=?').get(code.trim().toLowerCase()) as Room|undefined:undefined;
    if(user.role!=='student'||!room||room.deadline||closed(room)){
      res.status(403).json({ok:false,error:'Join with a valid code before the mock starts.'});return;
    }
    db.prepare('INSERT OR IGNORE INTO live_mock_members(room,owner,name,seen) VALUES(?,?,?,?)').run(room.id,user.id,user.display_name,Date.now());
    res.json({ok:true,id:room.id});
  });
  app.use('/api/live-mocks/:id',(req,res,next)=>{
    const user=res.locals.liveUser as Account;
    const room=rooms.get(req.params.id) as Room|undefined;
    const teacher=!!room&&user.role==='teacher'&&room.teacher===user.id;
    const member=room&&user.role==='student'?members.get(room.id,user.id) as Member|undefined:undefined;
    if(!room||(!teacher&&!member)){res.status(404).json({ok:false,error:'Mock room unavailable.'});return;}
    Object.assign(res.locals,{room,teacher,member});
    next();
  });
  function grade(questions:Questions,member:Member){
    const answers=JSON.parse(member.answers) as Record<string,string>;
    const review=questions.map(q=>{
      const value=answers[q.id]||'';
      const correct=q.kind==='NAT'?value!==''&&Number(value)===Number(q.answer):value===q.answer;
      return {...q,value,correct};
    });
    const score=review.filter(q=>q.correct).length;
    const marks=Math.round((score-review.reduce((n,q)=>n+(!q.correct&&q.value?q.penalty:0),0))*100)/100;
    return {score,marks,review};
  }
  app.get('/api/live-mocks/:id',(req,res)=>{
    const {room,teacher,member}=res.locals as {room:Room;teacher:boolean;member?:Member};
    const isClosed=closed(room);
    const questions=JSON.parse(room.questions) as Questions;
    if(isClosed){
      for(const [key] of signals)if(key.startsWith(room.id+':'))signals.delete(key);
      for(const [key] of leases)if(key.startsWith(room.id+':'))leases.delete(key);
    }
    if(member)db.prepare('UPDATE live_mock_members SET seen=? WHERE room=? AND owner=?').run(Date.now(),room.id,member.owner);
    const roster=teacher?(db.prepare('SELECT * FROM live_mock_members WHERE room=?').all(room.id) as Member[]).map(s=>{
      const stats=isClosed?grade(questions,s):undefined;
      const offer=!isClosed?signals.get(room.id+':offer:'+s.owner):undefined;
      return {owner:s.owner,name:s.name,answered:Object.values(JSON.parse(s.answers)).filter(Boolean).length,
        submitted:!!s.submitted,checkedIn:ready(room.id,s.owner),incidents:listEvents.all(room.id,s.owner),online:Date.now()-s.seen<12000,offer,
        ...(stats?{score:stats.score,marks:stats.marks,feedback:s.feedback,review:stats.review}:{} )};
    }):undefined;
    const ownResult=member&&isClosed?{...grade(questions,member),feedback:member.feedback}:undefined;
    res.json({ok:true,category:room.category,track:room.track,minutes:room.minutes,deadline:room.deadline,closed:isClosed,now:Date.now(),
      total:questions.length, ...(teacher?{code:room.code,roster}:{answers:JSON.parse(member!.answers),submitted:!!member!.submitted,
        checkedIn:ready(room.id,member!.owner),incidents:listEvents.all(room.id,member!.owner),
        answerSignal:!isClosed?signals.get(room.id+':answer:'+member!.owner):undefined, result:ownResult,
        questions:room.deadline&&!isClosed&&!member!.submitted&&ready(room.id,member!.owner)?questions.map(({answer,step_by_step,...q})=>q):[]})});
  });
  app.post('/api/live-mocks/:id/:action',(req,res)=>{
    const {room,teacher,member}=res.locals as {room:Room;teacher:boolean;member?:Member};
    const user=res.locals.liveUser as Account;
    const deny=()=>res.status(403).json({ok:false,error:'This action is unavailable.'});
    const {action}=req.params;
    const {owner,sdp,connection,type,feedback,question,value}=req.body||{};
    if(action==='start'||action==='end'){
      if(!teacher||closed(room)||(action==='start'&&room.deadline))return deny();
      if(action==='start' && !(db.prepare('SELECT owner FROM live_mock_members WHERE room=?').all(room.id) as {owner:number}[]).some(s=>ready(room.id,s.owner))){
        return res.status(409).json({ok:false,error:'At least one student must finish the camera and microphone check.'});
      }
      if(action==='start')db.prepare('UPDATE live_mocks SET deadline=? WHERE id=?').run(Date.now()+room.minutes*60000,room.id);
      else{
        db.prepare('UPDATE live_mocks SET ended=? WHERE id=?').run(Date.now(),room.id);
        for(const [key] of signals)if(key.startsWith(room.id+':'))signals.delete(key);
      }
    }else if(action==='feedback'){
      if(!teacher||!closed(room)||!Number.isSafeInteger(owner)||typeof feedback!=='string'||feedback.length>1500)return deny();
      db.prepare('UPDATE live_mock_members SET feedback=? WHERE room=? AND owner=?').run(feedback.trim(),room.id,owner);
    }else if(action==='check-in'){
      const offer=signals.get(room.id+':offer:'+user.id), answer=signals.get(room.id+':answer:'+user.id);
      if(!member||member.submitted||closed(room)||!offer||!answer||offer.connection!==connection||answer.connection!==connection)return deny();
      leases.set(room.id+':'+user.id,Date.now()+12000);
    }else if(action==='incident'){
      const incidentId=req.body?.id;
      if(!member||member.submitted||!room.deadline||closed(room)||!eventTypes.has(type)||typeof incidentId!=='string'||incidentId.length>80)return deny();
      db.prepare('INSERT OR IGNORE INTO live_mock_incidents VALUES(?,?,?,?,?)').run(room.id,user.id,incidentId,type,Date.now());
      const events=listEvents.all(room.id,user.id) as Incident[];
      if(type==='device-lost')clearMonitor(room.id,user.id);
      if(type==='fullscreen-exit')leases.delete(room.id+':'+user.id);
      if(events.length>=3){
        db.prepare('UPDATE live_mock_members SET submitted=? WHERE room=? AND owner=?').run(Date.now(),room.id,user.id);
        clearMonitor(room.id,user.id);
      }
    }else if(action==='signal'){
      const role=teacher?'teacher':'student';
      const target=teacher?owner:user.id;
      if(closed(room)||!Number.isSafeInteger(target)||!members.get(room.id,target)||typeof connection!=='string'||!/^[a-f0-9-]{36}$/.test(connection))return deny();
      const offerKey=room.id+':offer:'+target,answerKey=room.id+':answer:'+target;
      if(type==='stop'&&role==='student'){
        if(signals.get(offerKey)?.connection===connection)clearMonitor(room.id,target);
      }else{
        if(typeof sdp!=='string'||sdp.length>24000||!sdp.startsWith('v=0'))return deny();
        const payload:Signal={owner:target,connection,type,sdp,side:role};
        if(type==='offer'&&!teacher&&!member?.submitted){clearMonitor(room.id,target);signals.set(offerKey,payload);}
        else if(type==='answer'&&teacher&&signals.get(offerKey)?.connection===connection)signals.set(answerKey,payload);
        else return deny();
      }
    }else{
      if(!member||member.submitted||!room.deadline||closed(room)||!ready(room.id,user.id))return deny();
      if(action==='submit'){
        db.prepare('UPDATE live_mock_members SET submitted=? WHERE room=? AND owner=?').run(Date.now(),room.id,user.id);
        clearMonitor(room.id,user.id);
      }else if(action==='save'){
        const questions=JSON.parse(room.questions) as Questions;
        const q=questions.find(item=>item.id===question);
        if(!q||typeof value!=='string'||value.length>740)return deny();
        if(value){
          const parts=value.split(' | ');
          const valid=q.kind==='NAT'?/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(value)&&Number.isFinite(Number(value)):
            (q.kind!=='MCQ'||parts.length===1)&&new Set(parts).size===parts.length&&parts.every(option=>q.options.includes(option));
          if(!valid)return deny();
        }
        const answers=JSON.parse(member.answers);answers[q.id]=value;
        db.prepare('UPDATE live_mock_members SET answers=? WHERE room=? AND owner=?').run(JSON.stringify(answers),room.id,user.id);
      }else return deny();
    }
    res.json({ok:true});
  });
}

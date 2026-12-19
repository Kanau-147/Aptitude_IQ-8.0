import type {Express,Request} from 'express';
import type Database from 'libsql';
import type { DatabaseSync } from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {tracks} from './gate.ts';

export type Trace={at:number; index:number; action:string; value?:string};
type Result={trace?:Trace[];id:string; created:number; category:string; duration:number; events:{type:string}[];
  review?:{answer:string;id:string;topic:string;difficulty:string;is_correct:boolean;user_answer:string}[]};
type Member={owner:number;code:string;joined:number;display_name:string};
type Room={teacher:number;code:string;track:string;minutes:number;assigned:number};
export function registerLearning(app:Express,db:Database.Database | DatabaseSync,account:(req:Request)=>{id:number}|null,
  results:(id:number,since:number)=>Result[]){
  db.exec(`CREATE TABLE IF NOT EXISTS study_rooms(teacher INTEGER PRIMARY KEY,code TEXT UNIQUE,track TEXT,minutes INTEGER,assigned INTEGER);
    CREATE TABLE IF NOT EXISTS study_members(owner INTEGER PRIMARY KEY,code TEXT,joined INTEGER);
    CREATE TABLE IF NOT EXISTS reflections(owner INTEGER,exam TEXT,q TEXT,label TEXT,PRIMARY KEY(owner,exam,q));
    CREATE TABLE IF NOT EXISTS exam_trace(exam TEXT PRIMARY KEY,trace TEXT);`);
  function profile(owner:number,since=0){
    const exams=results(owner,since);
    const topics=new Map<string,{weight:number;earned:number;recent:number[];hits:number;last:number;delay:number[];returning:boolean}>();
    const mistakes:Record<string,number>={};
    const labels=db.prepare('SELECT * FROM reflections WHERE owner=?').all(owner) as {exam:string;q:string;label:string}[];
    const lookup=new Map(labels.map(l=>[l.exam+'_'+l.q,l.label]));
    const signals={revised:0,slow:0,unvisited:0};
    const history=exams.map(e=>{
      const review=e.review!;
      if(!since&&e.trace?.some(t=>t.action==='Opened')){
        const elapsed=new Map<number,number>();
        const onceRight=new Set<number>();
        let start=0,index=-1;
        for(const t of e.trace){
          if(t.action==='Opened'||t.action==='Submitted'){
            if(index>=0)elapsed.set(index,(elapsed.get(index)||0)+t.at-start);
            start=t.at;index=t.index;
          }else if(t.value&&t.value===review[t.index]?.answer)onceRight.add(t.index);
        }
        review.forEach((q,i)=>{
          if(q.is_correct)return;
          if(onceRight.has(i))signals.revised++;
          if(!elapsed.has(i)&&!q.user_answer)signals.unvisited++;
          if((elapsed.get(i)||0)>60000*e.duration/review.length)signals.slow++;
        });
      }
      for(const q of review){
        const t=topics.get(q.topic) || {weight:0,earned:0,recent:[],hits:0,last:0,delay:[],returning:false};
        const w=q.difficulty==='Hard'?1.15:q.difficulty==='Easy'?0.85:1;
        if(t.last!==e.created)t.returning=t.last>0&&e.created-t.last>=86400000;
        if(t.returning)t.delay.push(Number(q.is_correct));
        t.last=e.created;
        t.weight+=w;
        t.earned+=Number(q.is_correct)*w;
        t.hits+=Number(q.is_correct);
        t.recent.push(Number(q.is_correct));
        topics.set(q.topic,t);
        if(!q.is_correct){
          const label=lookup.get(e.id+'_'+q.id) || (q.user_answer?'Unclassified':'Skipped');
          mistakes[label]=(mistakes[label]||0)+1;
        }
      }
      return {id:e.id,created:e.created,category:e.category,minutes:e.duration,topics:[...new Set(review.map(q=>q.topic))],
        score:review.filter(q=>q.is_correct).length,total:review.length,incidents:e.events.map(v=>v.type)};
    });
    const skills=Array.from(topics,([topic,t])=>{
      const recent=t.recent.slice(-5);
      const mastery=Math.round(65*t.earned/t.weight+35*recent.reduce((x,y)=>x+y,0)/recent.length);
      const mean=(arr:number[])=>arr.reduce((a,b)=>a+b,0)/arr.length;
      const trend=t.recent.length>=10?Math.round(100*(mean(recent)-mean(t.recent.slice(-10,-5)))):null;
      const repeat=t.delay.length?Math.round(100*mean(t.delay)):null;
      return {topic,mastery,trend,repeat,count:t.recent.length,hits:t.hits,last:t.last};
    }).sort((a,b)=>a.mastery-b.mastery);
    return {skills,history,signals,mistakes:since?{}:mistakes};
  }
  app.use('/api/learning',(req,res,next)=>{
    const user=account(req);
    if(!user){res.status(401).json({ok:false,error:'Sign in first.'});return;}
    res.locals.uid=user.id;
    res.locals.teacher=Boolean(db.prepare('SELECT 1 FROM verified_teachers WHERE account_id=?').get(user.id));
    next();
  });
  app.get(['/api/learning','/api/learning/teacher'],(req,res)=>{
    const reports=req.route && req.path.toLowerCase().replace(/\/$/,'').endsWith('/teacher');
    if(reports&&!res.locals.teacher){res.status(403).json({ok:false,error:'Verified teachers only.'});return;}
    const uid=res.locals.uid;
    const room=reports&&res.locals.teacher?db.prepare('SELECT * FROM study_rooms WHERE teacher=?').get(uid) as Room|undefined:undefined;
    const joined=db.prepare('SELECT r.*,u.display_name FROM study_members m JOIN study_rooms r ON r.code=m.code JOIN verified_teachers v ON v.account_id=r.teacher JOIN user_accounts u ON u.id=r.teacher WHERE m.owner=?').get(uid);
    const members=room?db.prepare('SELECT m.*,u.display_name FROM study_members m JOIN user_accounts u ON u.id=m.owner WHERE m.code=?').all(room.code) as Member[]:[];
    res.json({ok:true,...profile(uid),joined,room,students:members.map(m=>({name:m.display_name,...profile(m.owner,m.joined)}))});
  });
  app.get('/api/learning/classroom',(_req,res)=>{
    const uid=res.locals.uid;
    const teacher=Boolean(res.locals.teacher);
    const room=(teacher
      ? db.prepare('SELECT r.*,u.display_name FROM study_rooms r JOIN user_accounts u ON u.id=r.teacher WHERE r.teacher=?').get(uid)
      : db.prepare('SELECT r.*,u.display_name FROM study_members m JOIN study_rooms r ON m.code=r.code JOIN verified_teachers v ON v.account_id=r.teacher JOIN user_accounts u ON u.id=r.teacher WHERE m.owner=?').get(uid)) as (Room&{display_name:string})|undefined;
    if(!room){res.json({ok:true,room:null});return;}
    const members=db.prepare('SELECT m.owner,u.display_name FROM study_members m JOIN user_accounts u ON u.id=m.owner WHERE m.code=? ORDER BY u.display_name COLLATE NOCASE,m.owner').all(room.code) as {owner:number;display_name:string}[];
    const assignment=room.track?{track:room.track,minutes:room.minutes,assigned:room.assigned}:undefined;
    const completed=!teacher&&!!assignment&&profile(uid).history.some(e=>e.created>=assignment.assigned&&e.category==='gate'&&
      e.minutes===assignment.minutes&&(assignment.track==='Mixed'?e.topics.length>1:e.topics.length===1&&e.topics[0]===assignment.track));
    res.json({ok:true,room:{ownerName:room.display_name,...(teacher?{code:room.code}:{}),
      assignment,completed,roster:members.map(m=>({name:m.display_name,isYou:m.owner===uid}))}});
  });
  app.post('/api/learning/:action',(req,res)=>{
    const uid=res.locals.uid;
    const {code,track,minutes,exam,q,label}=req.body||{};
    const invalid=()=>res.status(400).json({ok:false,error:'Check the class code or selected details.'});
    if(['create','assign'].includes(req.params.action)&&!res.locals.teacher){
      res.status(403).json({ok:false,error:'Verified teachers only.'});return;
    }
    if(req.params.action==='join'&&res.locals.teacher){res.status(403).json({ok:false,error:'Only students can join.'});return;}
    switch(req.params.action){
      case 'create':
        db.prepare('INSERT OR IGNORE INTO study_rooms VALUES(?,?,NULL,NULL,NULL)').run(uid,randomBytes(6).toString('hex'));
        break;
      case 'join':{
        const invite=typeof code==='string'?code.trim().toLowerCase():'';
        if(!invite||!db.prepare('SELECT 1 FROM study_rooms JOIN verified_teachers ON account_id=teacher WHERE code=? AND teacher<>?') .get(invite,uid))return invalid();
        const current=db.prepare('SELECT code FROM study_members WHERE owner=?').get(uid) as {code:string}|undefined;
        if(current&&current.code!==invite){res.status(409).json({ok:false,error:'Leave your current classroom before joining a different one.'});return;}
        db.prepare('INSERT OR IGNORE INTO study_members VALUES(?,?,?)').run(uid,invite,Date.now());
        break;
      }
      case 'leave':
        db.prepare('DELETE FROM study_members WHERE owner=?').run(uid);
        break;
      case 'assign':
        if(!['Mixed',...tracks].includes(track)||![10,15,20,30,45,60].includes(minutes))return invalid();
        if(!db.prepare('UPDATE study_rooms SET track=?,minutes=?,assigned=? WHERE teacher=?').run(track,minutes,Date.now(),uid).changes)return invalid();
        break;
      case 'reflect':
        if(typeof exam!=='string'||typeof q!=='string'||!['Concept','Calculation','Formula','Timing','Interpretation',''].includes(label))return invalid();
        if(!db.prepare("SELECT 1 FROM assessments WHERE id=? AND owner=? AND status='submitted'").get(exam,uid))return invalid();
        db.prepare('INSERT OR REPLACE INTO reflections VALUES(?,?,?,?)').run(uid,exam,q,label);
        break;
      default:return invalid();
    }
    res.json({ok:true});
  });
}

import React,{useEffect,useState} from 'react';
import {api,subject,type Attempt,type Review} from './portal';
import './learning.css';
import {families,generate} from './variants';

export const tracks=['Mixed','Verbal','Quantitative & DI','Analytical','Spatial','Engineering Mathematics'];
export function Tracks({value,onChange}:{value:string;onChange:(s:string)=>void}){
  return <select aria-label="GATE track" value={value} onChange={e=>onChange(e.target.value)}>{tracks.map(t=><option key={t}>{t}</option>)}</select>
}
const reasons=['Concept','Calculation','Formula','Timing','Interpretation'];
const tips=['Review the definition and solve a simpler example.','Estimate the answer first, then check signs and units.','Write the formula before substituting values.','Skip slow questions on the first pass and revisit them.','Underline the requested quantity and restate the question.'];
export function Reflection({exam,q}:{exam:Attempt;q:Review}){
  const [label,set]=useState(exam.labels?.[q.id]||'');
  const [status,message]=useState('');
  if(q.is_correct)return null;
  return <div className="lab">Mistake DNA · What happened? <select aria-label="Cause of mistake" disabled={status==='Saving…'} value={label} onChange={async e=>{
    const value=e.target.value;message('Saving…');
    try{await api('/learning/reflect',{exam:exam.id,q:q.id,label:value});set(value);message('Saved');}catch{message('Could not save. Try again.')}
  }}><option value="">Unsure</option>{reasons.map(r=><option key={r}>{r}</option>)}</select> {status}<p>{tips[reasons.indexOf(label)]}</p></div>
}

function clock(ms:number){const s=Math.floor(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
export function Replay({a}:{a:Attempt}){
  const trace=a.trace||[], times=a.questions.map(()=>0);
  const visits=a.questions.map(()=>0);
  let active=-1,start=0;
  const lines=trace.map((event,i)=>{
    const {index,at,action,value}=event;
    if(action==='Opened'||action==='Submitted'){
      if(active>=0)times[active]+=at-start;
      start=at;active=index;
    }
    const q=a.review?.[index];
    const text=action==='Opened'&&visits[index]++?'Revisited':action;
    const prior=action==='Changed'||action==='Cleared'?trace.slice(0,i).reverse().find(t=>t.index===index&&t.value):undefined;
    return <li key={i}><b>{clock(at)}</b> {index>=0?'Q'+(index+1):''} {text} {value}{prior&&q&&prior.value===q.answer&&value!==q.answer?' · Moved away from the correct answer':''}</li>
  });
  return <div className="lab panel">
    {a.category==='gate'&&<h3>GATE practice · {a.marks} / {a.total} marks after penalties</h3>}
    <details><summary>Exam replay · {trace.length} events</summary>
      {!trace.some(t=>t.action==='Opened')?<p>Visit data is unavailable for this attempt.</p>:<>
        <p>Time is estimated from server saves and includes idle time. Rapid edits between saves may be grouped.</p>
        <div className="chips">{times.map((t,i)=><span key={i} className={t>a.duration*60000/times.length?'slow':''}>Q{i+1} · {visits[i]?clock(t):'Unvisited'} {!a.answers[a.questions[i].id]?'• skipped':''}</span>)}</div>
        <p>Amber indicates more than an equal share of the time budget.</p>
        <ol>{lines}</ol></>}
    </details>
    <p>Open missed questions below to record the cause in Mistake DNA.</p>
  </div>
}

function AiMutation(){
  const [concept,setConcept]=useState(families[0]);
  const [level,setLevel]=useState(1);
  const [drill,setDrill]=useState<{token:string;question:string}>();
  const [answer,setAnswer]=useState('');
  const [result,setResult]=useState<{correct:boolean;answer:string;solution:string}>();
  const [pending,busy]=useState(false),[error,message]=useState('');
  async function generate(next=level){
    busy(true);message('');
    try{
      setDrill(await api('/assessment/prepare-drill',{concept,level:next}));
      setResult(undefined);setAnswer('');setLevel(next);
    }catch(e){message((e as Error).message);}
    finally{busy(false);}
  }
  async function check(){
    if(!drill)return;
    busy(true);message('');
    try{setResult(await api('/assessment/check-drill',{token:drill.token,answer}));}
    catch(e){message((e as Error).message);}
    finally{busy(false);}
  }
  return <section className="panel">
    <h2>AI Question Mutation</h2>
    <p>Practise the same skill in a different situation with a new reasoning task. An AI reviewer solves each problem before you see it.</p>
    <label>Concept <select value={concept} disabled={pending} onChange={e=>{setConcept(e.target.value);setDrill(undefined);setResult(undefined);setLevel(1);}}>
      {families.map(f=><option key={f}>{f}</option>)}
    </select></label>
    <button disabled={pending} onClick={()=>generate(result?.correct?Math.min(3,level+1):level)}>{pending?'Working…':drill?'Generate another exercise':'Generate AI exercise'}</button>
    {error&&<p role="alert">{error}</p>}
    {drill&&<div><h3>Level {level} · {drill.question}</h3>
      <input type="number" aria-label="AI exercise answer" value={answer} disabled={pending||!!result} onChange={e=>setAnswer(e.target.value)}/>
      <button disabled={pending||!answer||!!result} onClick={check}>Check answer</button>
      {result&&<p role="status">{result.correct?'Correct.':'Answer: '+result.answer+'.'} {result.solution}</p>}
    </div>}
  </section>;
}
function Mutation({initial}:{initial:number}){
  const [f,family]=useState(initial),[l,level]=useState(0),[q,set]=useState(()=>generate(initial,0));
  const [value,input]=useState(''),[checked,check]=useState(false);
  const correct=Number(value)===q[1];
  function fresh(i:number,j:number){
    let next=generate(i,j);
    for(let n=0;n<8&&next[0]===q[0];n++)next=generate(i,j);
    family(i);level(j);set(next);input('');check(false);
  }
  return <section className="panel"><h2>Question Mutation</h2><p>Practise a new version of the same concept. Correct answers raise the level and mistakes give you another example.</p>
    <select aria-label="Concept" value={f} onChange={e=>fresh(+e.target.value,0)}>{families.map((s,i)=><option key={s} value={i}>{s}</option>)}</select>
    <b> Level {l+1} / 3</b><h3>{q[0]}</h3>
    <input type="number" disabled={checked} aria-label="Practice answer" placeholder="Your answer" value={value} onChange={e=>input(e.target.value)}/>
    {checked?<><p>{correct?'Correct.':'Answer: '+q[1]+'.'} {q[2]}.</p><button onClick={()=>fresh(f,Math.min(2,l+Number(correct)))}>Next variant</button></>:<button disabled={!value} onClick={()=>check(true)}>Check answer</button>}
    <button className="light" onClick={()=>fresh(f,l)}>Change numbers</button>
  </section>
}

type Skill={topic:string;mastery:number;count:number;hits:number;last:number;trend:number|null;repeat:number|null};
type Exam={id:string;category:string;created:number;score:number;total:number;topics:string[];minutes:number;incidents:string[]};
type Profile={skills:Skill[];history:Exam[];mistakes:Record<string,number>;name:string};
type Room={track:string;minutes:number;assigned:number;code:string;display_name:string};
type Data=Profile&{signals:{revised:number;slow:number;unvisited:number};students:Profile[];room?:Room;joined?:Room};
function pct(e:Exam){return Math.round(100*e.score/e.total)}
function completed(p:Profile,r:Room){return p.history.some(e=>e.created>=r.assigned&&e.category==='gate'&&e.minutes===r.minutes&&(r.track==='Mixed'?e.topics.length>1:e.topics.length===1&&e.topics[0]===r.track))}
function report(students:Profile[]){
  const cells=(values:unknown[])=>values.map(v=>'"'+String(v).replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',');
  const csv=[cells(['Student','Date','Assessment','Correct','Total','Warnings']),...students.flatMap(s=>s.history.map(e=>cells([s.name,new Date(e.created).toISOString(),subject(e.category).title,e.score,e.total,e.incidents.length])))].join('\r\n');
  const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));link.download='class-results.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
export function Learning({teacher,launch,open,faculty}:{faculty:boolean;teacher:boolean;launch:(r:Room)=>void;open:(id:string)=>void}){
  const [data,set]=useState<Data>(),[error,msg]=useState(''),[code,change]=useState(''),[track,pick]=useState('Mixed'),[minutes,time]=useState(15);
  async function run(action='',body={}){
    msg('');
    try{if(action)await api('/learning/'+action,body);set(await api(teacher?'/learning/teacher':'/learning'))}catch(e){msg((e as Error).message)}
  }
  useEffect(()=>{void run()},[]);
  const issue=error&&<p role="alert">{error} <button onClick={()=>run()}>Reload</button></p>;
  if(!data)return issue||<p>Loading results…</p>;
  const {room,joined,students,skills,history,mistakes}=data;
  const topics=[...new Set(students.flatMap(s=>s.skills.map(t=>t.topic)))];
  const total=Object.values(mistakes).reduce((a,b)=>a+b,0);
  const weak=skills[0]?.topic||'';
  const family=[/speed|distance/i,/percent|quant/i,/algebra|equation/i,/calculus|engineering/i,/combination|probability/i,/cube|spatial/i].findIndex(r=>r.test(weak));
  return <div className="lab"><h1>{teacher?'Teacher dashboard':'Learning lab'}</h1>{issue}
  {teacher?<><section className="panel"><h2>My classroom</h2>
    {!room?<><p>Create a private class and share the code with students. Only students who join will appear here.</p><button onClick={()=>run('create')}>Create classroom</button></>:<>
    <p>Invite code <b>{room.code}</b> · {students.length} joined</p>
    <Tracks value={track} onChange={pick}/><select aria-label="Minutes" value={minutes} onChange={e=>time(+e.target.value)}>{[10,15,20,30,45,60].map(m=><option key={m} value={m}>{m} min</option>)}</select>
    <button onClick={()=>run('assign',{track,minutes})}>Assign GATE challenge</button>
    {room.track&&<p>Current assignment · {room.track}, {room.minutes} min · {students.filter(s=>completed(s,room)).length} completed</p>}
    </>}</section>
    {room&&<section className="panel"><h2>Class mastery</h2><p>Results since joining. Amber marks estimates below 60%. Dashes mean no attempts.</p>
    <button onClick={()=>report(students)}>Download CSV</button>
    <div className="scroll"><table><thead><tr><th>Student</th><th>Assignment</th><th>First → latest</th>{topics.map(t=><th key={t}>{t}</th>)}</tr></thead>
    <tbody>{students.map((s,i)=><tr key={i}><th>{s.name}</th><td>{room.track?completed(s,room)?'Done':'Pending':'—'}</td><td>{s.history.length?pct(s.history[0])+'% → '+pct(s.history[s.history.length-1])+'%':'—'}</td>
      {topics.map(t=>{const v=s.skills.find(k=>k.topic===t);return <td key={t} className={!v?'':v.mastery<60?'slow':'good'}>{v?v.mastery+'%':'—'}</td>})}</tr>)}</tbody></table></div>
    {topics.map(t=>{const list=students.flatMap(s=>s.skills.filter(k=>k.topic===t));return <p key={t}>{t} · {list.filter(k=>k.mastery<60).length} of {list.length} below 60% · {list.reduce((a,k)=>a+k.count-k.hits,0)} missed</p>})}
    <h3>Monitoring review</h3><p>Signals require human review. No camera or audio recordings are shown.</p>
    {students.map((s,i)=><details key={i}><summary>{s.name} · {s.history.reduce((a,e)=>a+e.incidents.length,0)} warnings</summary>{s.history.map(e=><p key={e.id}>{new Date(e.created).toLocaleString()} · {subject(e.category).title} · {e.incidents.join(', ')||'No warnings'}</p>)}</details>)}</section>}
  </>:<>
  <section className="panel"><h2>Student Digital Twin</h2><p>Topic estimates combine 65% difficulty-weighted accuracy with 35% accuracy on the latest five questions. Change compares the last five questions with the previous five in percentage points. Delayed accuracy counts return attempts after a gap of at least one day. Small samples are preliminary.</p>
    {skills.length?<><h3>Focus next · {weak}</h3>{skills.map(s=><div className="skill" key={s.topic}><span>{s.topic} · {s.hits}/{s.count}</span><progress max={100} value={s.mastery}/><b>{s.mastery}%</b><span>{s.mastery<60?'Foundation':s.mastery<80?'Intermediate':'Advanced'} · {Math.floor((Date.now()-s.last)/86400000)}d ago<br/>{s.trend!==null?'Change '+(s.trend>0?'+':'')+s.trend+' pp':'Building baseline'}{s.repeat!==null?' · Delayed accuracy '+s.repeat+'%':''}</span></div>)}
    <p>Estimated accuracy for an equal mix of these topics · {Math.round(skills.reduce((a,t)=>a+t.mastery,0)/skills.length)}%. This is a practice estimate.</p></>:<p>Submit your first assessment to build a profile.</p>}
  </section>
  <section className="panel"><h2>Mistake DNA</h2>
    <h3>Patterns from recorded visits</h3>
    <div className="chips"><span>{data.signals.revised} correct answers changed to a miss</span><span>{data.signals.slow} misses over time budget</span><span>{data.signals.unvisited} unvisited skips</span></div>
    <p>Patterns can overlap. Time includes idle periods. Use replay to check the cause.</p><p>{total} missed or skipped. Record causes in answer review. Untagged mistakes remain unclassified.</p>
    {Object.entries(mistakes).map(([k,n])=><p key={k}><b>{k} · {n} ({Math.round(100*n/total)}%)</b> {tips[reasons.indexOf(k)]}</p>)}
    {history.slice(-5).reverse().map(e=><button className="light" key={e.id} onClick={()=>open(e.id)}>{subject(e.category).title} · {pct(e)}% · Replay</button>)}
  </section>
  <AiMutation/><details><summary>Offline formula drills</summary><Mutation initial={Math.max(0,family)}/></details>
  {!faculty&&<section className="panel"><h2>My class</h2>{joined?<><p>Sharing with {joined.display_name} · {joined.code}</p>
    {joined.track&&<button onClick={()=>launch(joined)}>{completed(data,joined)?'Repeat':'Start'} GATE · {joined.track} · {joined.minutes} min</button>}
    <button className="light" onClick={()=>run('leave')}>Leave and stop sharing</button></>:<>
    <p>Joining shares your name, future assessment scores, topic performance and warning types with the class owner until you leave. Downloaded reports remain with the owner.</p>
    <input value={code} onChange={e=>change(e.target.value.trim())} placeholder="Class code" aria-label="Class code"/><button disabled={!code} onClick={()=>run('join',{code})}>Join and share</button></>}</section>}
  </>}</div>
}

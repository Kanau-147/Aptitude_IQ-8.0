import {useEffect,useState} from 'react';
import {Users} from 'lucide-react';
import {api} from './portal';
import './learning.css';

export type ClassAssignment={track:string;minutes:number;assigned:number};
type Classroom={ownerName:string;code?:string;roster:{name:string;isYou:boolean}[];assignment?:ClassAssignment;completed:boolean};

export function ClassWorkspace({teacher,openTeacher,launch}:{teacher:boolean;openTeacher:()=>void;launch:(r:ClassAssignment)=>void}){
  const [room,setRoom]=useState<Classroom|null>();
  const [code,setCode]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function load(action?:'join'|'leave'){
    setBusy(true);setError('');
    try{
      if(action)await api('/learning/'+action,action==='join'?{code:code.trim()}:{}); 
      const result=await api('/learning/classroom');
      setRoom(result.room);
    }catch(e){setError((e as Error).message);}
    finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[]);
  return <div className="lab">
    <header className="class-workspace-head"><Users size={28}/><div><h1>My Class</h1><p>See your classroom, members, and current assignment.</p></div></header>
    {error&&<p role="alert">{error}</p>}
    {room===undefined?<p role="status">{busy?'Loading classroom…':'Classroom could not be loaded.'}{!busy&&<button onClick={()=>load()}>Try again</button>}</p>:
      room?<><section className="panel"><h2>{room.ownerName}’s classroom</h2>
        {teacher&&<p>Classroom code <b>{room.code}</b></p>}
        {room.assignment?<div className="lab-focus"><span>Current assignment</span><strong>GATE · {room.assignment.track}</strong>
          <small>{room.assignment.minutes} minutes{teacher?'':room.completed?' · Completed':' · Pending'}</small>
          {!teacher&&<button onClick={()=>launch(room.assignment!)}>{room.completed?'Practise again':'Start assignment'}</button>}
        </div>:<p>No assignment has been posted yet.</p>}
        {teacher?<button onClick={openTeacher}>Manage class in Teacher Dashboard</button>:<button className="light" disabled={busy} onClick={()=>{if(window.confirm('Leave this classroom and stop sharing new results with your teacher?'))void load('leave');}}>Leave classroom</button>}
      </section>
      <section className="panel"><h2>Class members <small>({room.roster.length})</small></h2>
        <p>The list shows enrolled students. Student scores and monitoring records stay in the teacher dashboard.</p>
        <ul className="class-roster">{room.roster.map((member,i)=><li key={i}><span>{member.name}</span>{member.isYou&&<small>You</small>}</li>)}</ul>
        {!room.roster.length&&<p>No students have joined yet.</p>}
        <button className="light" disabled={busy} onClick={()=>load()}>{busy?'Refreshing…':'Refresh members'}</button>
      </section></>:<section className="panel"><h2>{teacher?'Create a classroom':'Join a classroom'}</h2>
        {teacher?<button onClick={openTeacher}>Open Teacher Dashboard</button>:<>
          <p>Enter the code from your teacher. Classmates can see your display name. Your teacher receives future scores, topic performance, and monitoring warning types until you leave.</p>
          <form onSubmit={e=>{e.preventDefault();if(code.trim()&&!busy)void load('join');}}>
            <label>Class code<input value={code} onChange={e=>setCode(e.target.value)} autoComplete="off"/></label>
            <button disabled={!code.trim()||busy} type="submit">{busy?'Joining…':'Join classroom'}</button>
          </form>
        </>}
      </section>}
  </div>;
}

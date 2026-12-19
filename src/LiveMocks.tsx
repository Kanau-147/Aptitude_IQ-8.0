import { examDurations, examQuestionCount } from './exam-format';
import { useProctor } from './useProctor';
import {useEffect,useRef,useState} from 'react';
import {api,SUBJECTS,subject} from './portal';
import {Tracks} from './Learning';

type Signal={connection:string;sdp:string};
type Question={id:string;question:string;kind:string;options:string[]};
type Review=Question&{answer:string;value:string;correct:boolean;step_by_step:string};
type Result={score:number;marks:number;feedback:string;review:Review[]};
type Student={owner:number;name:string;online:boolean;submitted:boolean;answered:number;offer?:Signal;checkedIn:boolean;incidents:MonitoringEvent[]}&Partial<Result>;
type Room={id:string;code?:string;category:string;deadline:number;ended:number};
type State={category:string;track:string;minutes:number;deadline:number;closed:boolean;now:number;total:number;
  checkedIn?:boolean;incidents?:MonitoringEvent[];code?:string;roster?:Student[];answerSignal?:Signal;submitted?:boolean;answers?:Record<string,string>;questions?:Question[];result?:Result};
const route='/live-mocks';
function waitForIce(pc:RTCPeerConnection){
  return new Promise<void>(resolve=>{
    if(pc.iceGatheringState==='complete'){resolve();return;}
    const finish=()=>{
      clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',change);resolve();
    };
    const change=()=>{if(pc.iceGatheringState==='complete')finish();};
    const timer=setTimeout(finish,3500);
    pc.addEventListener('icegatheringstatechange',change);
  });
}
function TeacherVideo({offer,owner,post}:{offer:Signal;owner:number;post:(action:string,data?:object)=>Promise<any>}){
  const video=useRef<HTMLVideoElement>(null);
  const [connection,status]=useState('Connecting…');
  useEffect(()=>{
    if(!window.RTCPeerConnection){status('Camera viewing unavailable in this browser.');return;}
    const pc=new RTCPeerConnection();
    let active=true;
    pc.ontrack=e=>{if(video.current)video.current.srcObject=e.streams[0];};
    pc.onconnectionstatechange=()=>{if(active)status(pc.connectionState==='connected'?'Live video':pc.connectionState==='failed'?'Video connection failed':pc.connectionState);};
    void (async()=>{
      try{
        await pc.setRemoteDescription({type:'offer',sdp:offer.sdp});
        await pc.setLocalDescription(await pc.createAnswer());
        await waitForIce(pc);
        if(active&&pc.localDescription)await post('signal',{type:'answer',connection:offer.connection,sdp:pc.localDescription.sdp,owner});
      }catch{if(active)status('Could not connect to this camera.');}
    })();
    return ()=>{active=false;pc.close();};
  },[offer.connection,owner]);
  return <div><video ref={video} autoPlay playsInline muted style={{width:'100%',background:'#182720',borderRadius:8}}/><p role="status">{connection}</p></div>;
}
type MonitoringEvent={id:string;type:string;at:number};
const monitoringLabels:Record<string,string>={
  noise:'Sustained background noise', 'no-face':'Face out of frame', 'multiple-faces':'Multiple faces',
  'look-away':'Looking away', 'tab-switch':'Switched tab or window', 'fullscreen-exit':'Exited fullscreen',
  'device-lost':'Camera or microphone disconnected',
};

function MonitoredStudent({state,post,commit}:{state:State;post:(action:string,data?:object)=>Promise<any>;commit:(action:string,data?:object)=>Promise<void>}){
  const peer=useRef<{pc:RTCPeerConnection;id:string}|null>(null);
  const pending=useRef(new Map<string,string>());
  const [warning,setWarning]=useState('');
  const [share,setShare]=useState(''),[connected,setConnected]=useState(false),[granted,setGranted]=useState(false);
  const [fullscreen,setFullscreen]=useState(false),[accepted,consent]=useState(false);
  const active=!!state.deadline&&!state.closed&&!state.submitted&&!!state.checkedIn;
  const report=(type:string)=>{
    const id=crypto.randomUUID();
    pending.current.set(id,type);
    setWarning(monitoringLabels[type]||type);
    void post('incident',{id,type}).then(()=>pending.current.delete(id)).catch(()=>{});
    if(type==='device-lost')stopShare();
  };
  const proctor=useProctor(report,active);
  function stopShare(notify=true){
    const current=peer.current;
    peer.current=null;
    if(current){
      current.pc.close();
      if(notify)void post('signal',{type:'stop',connection:current.id}).catch(()=>{});
    }
    setConnected(false);setGranted(false);
  }
  useEffect(()=>()=>{
    const current=peer.current;
    peer.current=null;
    if(current){current.pc.close();void post('signal',{type:'stop',connection:current.id}).catch(()=>{});}
    if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});
  },[]);
  useEffect(()=>{
    const sync=()=>setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange',sync);sync();
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  useEffect(()=>{
    const p=peer.current, answer=state.answerSignal;
    if(p&&answer?.connection===p.id&&p.pc.signalingState==='have-local-offer'){
      void p.pc.setRemoteDescription({type:'answer',sdp:answer.sdp}).catch(()=>setShare('Could not connect. Retry live video.'));
    }
  },[state.answerSignal?.connection,state.answerSignal?.sdp]);
  useEffect(()=>{
    if(!proctor.ready||!proctor.calibrated||!fullscreen||!connected){
      setGranted(false);
      return;
    }
    let alive=true;
    async function renew(){
      const p=peer.current;
      if(!p)return;
      try{
        await post('check-in',{connection:p.id});
        if(alive&&peer.current===p)setGranted(true);
      }catch{if(alive)setGranted(false);}
    }
    void renew();
    const timer=setInterval(renew,3000);
    return ()=>{alive=false;clearInterval(timer);};
  },[proctor.ready,proctor.calibrated,fullscreen,connected]);
  useEffect(()=>{
    const timer=setInterval(()=>{
      for(const [id,type] of pending.current){
        void post('incident',{id,type}).then(()=>pending.current.delete(id)).catch(()=>{});
      }
    },3500);
    return ()=>clearInterval(timer);
  },[]);
  async function prepare(){
    if(!document.fullscreenEnabled||!document.documentElement.requestFullscreen){
      setShare('This browser does not support the required fullscreen mode. Use a browser that supports camera, microphone and fullscreen.');
      return;
    }
    if(!accepted||!proctor.ready||!proctor.calibrate())return;
    try{
      await document.documentElement.requestFullscreen();
      if(peer.current?.pc.connectionState==='connected')return;
      stopShare();
      const video=proctor.getStream()?.getVideoTracks().filter(track=>track.readyState==='live')||[];
      if(!video.length)throw Error('Reconnect your camera first.');
      const pc=new RTCPeerConnection(),id=crypto.randomUUID();
      peer.current={pc,id};
      const stream=new MediaStream(video);
      for(const track of video)pc.addTrack(track,stream);
      pc.onconnectionstatechange=()=>{
        if(peer.current?.id!==id)return;
        const isConnected=pc.connectionState==='connected';
        setConnected(isConnected);
        setShare(isConnected?'Live video connected':pc.connectionState==='failed'?'Camera connection failed. Retry live video.':'Connecting live video…');
      };
      setShare('Waiting for your teacher to connect to live video…');
      await pc.setLocalDescription(await pc.createOffer());
      await waitForIce(pc);
      if(peer.current?.id===id)await post('signal',{type:'offer',connection:id,sdp:pc.localDescription?.sdp});
    }catch(e){stopShare();setShare((e as Error).message);}
  }
  const isReady=proctor.ready&&proctor.calibrated&&connected&&fullscreen&&granted;
  const count=state.incidents?.length||0;
  return <>
    <section className="panel">
      <h2>Required camera and microphone check</h2>
      <p>Your teacher sees your live camera. Noise detection runs on your device and sends warnings. The room does not stream microphone audio or record media.</p>
      <video ref={proctor.attachVideo} autoPlay playsInline muted style={{width:'min(100%,240px)',display:'block',borderRadius:8,background:'#182720'}}/>
      <p aria-live="polite">{proctor.face} · Microphone level <meter min={0} max={100} value={proctor.level}/></p>
      {proctor.error&&<p role="alert">{proctor.error}</p>}
      {share&&<p role="status">{share}</p>}
      {isReady?<p role="status">Device check complete. Keep the camera and microphone connected.</p>:<>
        <label><input type="checkbox" checked={accepted} onChange={e=>consent(e.target.checked)}/> I agree to live camera monitoring and local noise detection.</label>
        <div>{!proctor.ready?<button disabled={!accepted||proctor.busy} onClick={()=>{stopShare();void proctor.connect();}}>Connect camera and microphone</button>:
          <button disabled={!accepted} onClick={prepare}>{fullscreen?'Calibrate and connect video':'Enter fullscreen and complete check'}</button>}</div>
      </>}
      <p>Warnings {count}/3. The third monitoring warning submits your saved answers.</p>
      {warning&&<p role="alert">{warning}. <button className="light" onClick={()=>setWarning('')}>Dismiss</button></p>}
    </section>
    {isReady?<StudentExam state={state} commit={commit}/>:<p>Finish the device check to access exam questions. The shared timer keeps running once the teacher starts.</p>}
  </>;
}

function StudentExam({state,commit}:{state:State;commit:(action:string,data?:object)=>Promise<void>}){
  const [index,setIndex]=useState(0),[value,answer]=useState(''),[pending,busy]=useState(false);
  const q=state.questions?.[index];
  const saved=q?(state.answers?.[q.id]||''):'';
  const id=q?.id;
  useEffect(()=>{answer(saved);},[id,saved]);
  if(state.result)return <section className="panel"><h2>Mock results</h2><p>{state.result.score}/{state.total} correct · {state.result.marks} marks</p>
    {state.result.feedback&&<p><b>Teacher feedback</b> · {state.result.feedback}</p>}
    {state.result.review.map(q=><details key={q.id}><summary>{q.correct?'Correct':q.value?'Incorrect':'Skipped'} · {q.question}</summary>
      <p>Your answer: {q.value||'Skipped'}. Correct answer: {q.answer}.</p><p>{q.step_by_step}</p>
    </details>)}</section>;
  if(!q)return <p>{state.submitted?'Submitted. Results appear when the mock ends.':'Waiting for the teacher to start.'}</p>;
  const choices=value.split(' | ').filter(Boolean);
  function select(option:string){
    answer(q!.kind==='MSQ'?(choices.includes(option)?choices.filter(o=>o!==option):[...choices,option]).sort().join(' | '):option);
  }
  async function perform(action:string,next?:number){
    busy(true);
    try{
      if(value!==saved)await commit('save',{question:q!.id,value:value.trim()});
      if(action==='submit')await commit('submit');
      if(next!==undefined)setIndex(next);
    }catch{/* Request errors appear above the room. */}
    finally{busy(false);}
  }
  return <section className="panel"><h2>Question {index+1} of {state.total}</h2><p>{q.question}</p>
    <p>{q.kind==='MSQ'?'Select all correct options.':q.kind==='MCQ'?'Choose one answer.':'Enter a number.'}</p>
    {q.kind==='NAT'?<input type="number" aria-label="Answer" value={value} disabled={pending} onChange={e=>answer(e.target.value)}/>:
      <div>{q.options.map(o=><button type="button" key={o} disabled={pending} className={choices.includes(o)?'':'light'} aria-pressed={choices.includes(o)} onClick={()=>select(o)}>{o}</button>)}</div>}
    <button disabled={pending||index===0} onClick={()=>perform('save',index-1)}>Previous</button>
    <button disabled={pending||value===saved} onClick={()=>perform('save')}>Save answer</button>
    <button disabled={pending||index===state.total-1} onClick={()=>perform('save',index+1)}>Next</button>
    <button className="light" disabled={pending} onClick={()=>answer('')}>Clear answer</button>
    <button disabled={pending} onClick={()=>{if(window.confirm('Submit your mock? You cannot change answers afterward.'))void perform('submit');}}>Submit mock</button>
    <p>Moving between questions saves your current answer.</p>
  </section>;
}
function Feedback({s,commit}:{s:Student;commit:(action:string,data?:object)=>Promise<void>}){
  const [text,setText]=useState(s.feedback||'');
  const [pending,setPending]=useState(false);
  return <div><label>Feedback <input maxLength={1500} value={text} onChange={e=>setText(e.target.value)}/></label>
    <button disabled={pending||text===(s.feedback||'')} onClick={async()=>{
      setPending(true);
      try{await commit('feedback',{owner:s.owner,feedback:text});}catch{/* Displayed above. */}finally{setPending(false);}
    }}>Save feedback</button>
    {s.review?.map(q=><p key={q.id}>{q.correct?'Correct':q.value?'Incorrect':'Skipped'} · {q.question} · Answer: {q.value||'—'}</p>)}
  </div>;
}

function RoomView({id,teacher,leave}:{id:string;teacher:boolean;leave:()=>void}){
  const [state,setState]=useState<State>();
  const [error,setError]=useState('');
  const [pending,setPending]=useState(false);
  const [seconds,updateSeconds]=useState(0);
  const [copied,setCopied]=useState('');
  const requestVersion=useRef(0);
  const post=(action:string,data={})=>api(route+'/'+id+'/'+action,data);
  const load=async()=>{
    const version=++requestVersion.current;
    try{const data=await api(route+'/'+id);if(version===requestVersion.current)setState(data);}
    catch(e){if(version===requestVersion.current)setError((e as Error).message);}
  };
  useEffect(()=>{
    void load();
    const interval=setInterval(load,2400);
    return ()=>{clearInterval(interval);requestVersion.current++;};
  },[id]);
  useEffect(()=>{
    if(!state)return;
    const local=Date.now(),remaining=state.deadline-state.now;
    const update=()=>updateSeconds(Math.max(0,Math.ceil((remaining-(Date.now()-local))/1000)));
    update();
    const timer=setInterval(update,300);
    return ()=>clearInterval(timer);
  },[state?.now,state?.deadline]);
  async function commit(action:string,data={}){
    setError('');
    try{await post(action,data);await load();}
    catch(e){setError((e as Error).message);throw e;}
  }
  const control=async(action:string)=>{
    setPending(true);
    try{await commit(action);}catch{/* Displayed above. */}finally{setPending(false);}
  };
  const roster=state?.roster||[];
  const ready=roster.filter(student=>student.checkedIn).length;
  const submitted=roster.filter(student=>student.submitted).length;
  return <div className="lab">
    <button className="light" onClick={leave}>Back to mock exams</button>
    <h1>{state?subject(state.category).title:'Live Mock Room'}</h1>
    {error&&<p role="alert">{error}</p>}
    {!state?<p>Connecting to room…</p>:<>
      <p>{state.track&&state.track!=='Mixed'?state.track+' · ':''}{state.total} questions · {state.minutes} minutes · {state.closed?'Ended':state.deadline?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')} remaining`:'Waiting room'}</p>
      {teacher?<><section className="panel"><h2>Teacher controls</h2>
        {!state.closed&&<div className="lab-focus"><span>Share this room code before starting</span><strong>{state.code}</strong>
          <button className="light" onClick={async()=>{try{await navigator.clipboard.writeText(state.code||'');setCopied('Room code copied.');}catch{setCopied('Select and copy the code above.');}}}>Copy room code</button>
          {copied&&<small role="status">{copied}</small>}</div>}
        {!state.closed&&!state.deadline&&<button disabled={pending||ready===0} onClick={()=>control('start')}>Start for everyone</button>}
        {!state.closed&&<button className="light" disabled={pending} onClick={()=>{if(window.confirm('End the mock and release results to everyone?'))void control('end');}}>End mock</button>}
        <div className="lab-metrics"><div><strong>{roster.length}</strong><span>Joined</span></div><div><strong>{ready}</strong><span>Monitoring ready</span></div><div><strong>{submitted}</strong><span>Submitted</span></div></div>
        {!state.closed&&!state.deadline&&ready===0&&<p>Start becomes available after a student finishes the camera and microphone check.</p>}
        <p>Students must complete the camera and microphone check. Monitoring warnings can reflect background conditions and require teacher judgment. Grades and answers appear after the room closes.</p>
      </section>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,270px),1fr))',gap:14}}>
        {state.roster?.map(s=><section key={s.owner} className="panel"><h2>{s.name}</h2>
          <p>{s.online?'Online':'Offline'} · {s.checkedIn?'Monitoring ready':'Check incomplete'} · {s.answered}/{state.total} saved · {s.submitted?'Submitted':state.closed?'Ended':'Not submitted'}</p>
          {s.incidents.length>0&&<details><summary>Monitoring warnings ({s.incidents.length})</summary>
            {s.incidents.map(e=><p key={e.id}>{new Date(e.at).toLocaleTimeString()} · {monitoringLabels[e.type]||e.type}</p>)}
          </details>}
          {s.offer&&!state.closed?<TeacherVideo key={s.offer.connection} offer={s.offer} owner={s.owner} post={post}/>:!state.closed?<p>Waiting for camera check.</p>:null}
          {state.closed&&<><p>{s.score}/{state.total} correct · {s.marks} marks</p><details><summary>Review and add feedback</summary><Feedback s={s} commit={commit}/></details></>}
        </section>)}
      </div>
      {!state.roster?.length&&<p>No students have joined yet.</p>}</>:<>
        {!state.closed&&!state.submitted?<MonitoredStudent state={state} post={post} commit={commit}/>:<StudentExam state={state} commit={commit}/>}
      </>}
    </>}
  </div>;
}

export function LiveMocks({teacher,onRoomChange}:{teacher:boolean;onRoomChange:(open:boolean)=>void}){
  const [room,open]=useState(''),[rooms,setRooms]=useState<Room[]>([]),[code,setCode]=useState('');
  const [category,setCategory]=useState('mixed'),[track,setTrack]=useState('Mixed'),[minutes,duration]=useState(15);
  const [busy,setBusy]=useState(false),[error,message]=useState('');
  useEffect(()=>{onRoomChange(Boolean(room));return ()=>onRoomChange(false);},[room,onRoomChange]);
  useEffect(()=>{if(!room)void api(route).then(v=>setRooms(v.rooms)).catch(e=>message(e.message));},[room]);
  async function enter(){
    setBusy(true);message('');
    try{const data=await api(route+(teacher?'/create':'/join'),teacher?{category,track,minutes}:{code});open(data.id);}
    catch(e){message((e as Error).message);}
    finally{setBusy(false);}
  }
  if(room)return <RoomView key={room} id={room} teacher={teacher} leave={()=>open('')}/>;
  return <div className="lab"><h1>Live Mock Exams</h1>
    {error&&<p role="alert">{error}</p>}
    {teacher?<section className="panel"><h2>Host a live mock</h2>
      <p>Prepare one AI-checked paper for the whole room. Students join before you start the shared timer.</p>
      <label>Category <select value={category} disabled={busy} onChange={e=>setCategory(e.target.value)}>{SUBJECTS.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      {category==='gate'&&<Tracks value={track} onChange={setTrack}/>}
      <label>Time <select value={minutes} disabled={busy} onChange={e=>duration(+e.target.value)}>{examDurations.map(m=><option key={m} value={m}>{m} minutes · {examQuestionCount(m)} questions</option>)}</select></label>
      <button disabled={busy} onClick={enter}>{busy?'Preparing questions…':'Create mock room'}</button>
    </section>:<section className="panel"><h2>Join a teacher’s mock</h2><p>Use the private code from your teacher. Your teacher can see your progress and review your results when the mock closes.</p>
      <input aria-label="Mock room code" placeholder="Room code" value={code} onChange={e=>setCode(e.target.value)}/>
      <button disabled={busy||!code.trim()} onClick={enter}>Join room</button>
    </section>}
    <section className="panel"><h2>{teacher?'Your mock rooms':'Joined mock rooms'}</h2>
      {rooms.length?rooms.map(r=><button className="light" key={r.id} onClick={()=>open(r.id)}>{subject(r.category).title} · {r.ended||(r.deadline&&r.deadline<Date.now())?'Ended':r.deadline?'In progress':'Waiting'}{teacher?' · '+r.code:''}</button>):<p>No rooms yet.</p>}
    </section>
  </div>;
}

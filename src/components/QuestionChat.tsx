import {useEffect,useId,useRef,useState,type FormEvent} from 'react';
import {MessageCircle,Send,X} from 'lucide-react';
import {api} from '../portal';
import {MarkdownText} from './MarkdownText';
import './question-chat.css';

type Turn={role:'user'|'assistant';text:string;citations?:string[]; notice?:string};
type SolveResult={answer:string;citations?:{title:string}[];failover_notice?:string};

export function QuestionChat({available}:{available:boolean}){
  const [open,setOpen]=useState(false);
  const [question,setQuestion]=useState('');
  const [turns,setTurns]=useState<Turn[]>([]);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState('');
  const button=useRef<HTMLButtonElement>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  const end=useRef<HTMLDivElement>(null);
  const inFlight=useRef(false);
  const id=useId();

  useEffect(()=>{
    if(!available)setOpen(false);
    else if(open)input.current?.focus();
  },[open,available]);

  useEffect(()=>{
    if(open&&available)end.current?.scrollIntoView({block:'nearest'});
  },[turns,pending,error,open,available]);

  function close(){
    setOpen(false);
    button.current?.focus();
  }

  async function send(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const text=question.trim();
    if(!available||inFlight.current||!text)return;
    inFlight.current=true;
    setPending(true);
    setError('');
    try{
      const history=turns.slice(-10).map(({role,text})=>({role,text}));
      setTurns(current=>[...current,{role:'user',text}]);
      setQuestion('');
      const response:SolveResult=await api('/solve',{question:text,mode:'direct',history});
      if(typeof response.answer!=='string'||!response.answer.trim())throw Error('The tutor returned an empty answer. Try again.');
      const citations=[...new Set(response.citations?.map(c=>c.title)||[])];
      setTurns(current=>[...current,{role:'assistant',text:response.answer,citations,notice:response.failover_notice}]);
    }catch(e){
      setTurns(current=>current.slice(0,-1));
      setQuestion(text);
      setError((e as Error).message);
    }finally{
      inFlight.current=false;
      setPending(false);
    }
  }

  if(!available)return null;

  return <div className="question-chat">
    {open&&<section id={id} aria-labelledby={id+'-title'} className="question-chat-panel" onKeyDown={event=>{
      if(event.key==='Escape'){event.preventDefault();close();}
    }}>
      <header>
        <div><h2 id={id+'-title'}>Ask AptitudeIQ</h2><p>Math and aptitude tutor</p></div>
        <button type="button" onClick={close} aria-label="Close question chat"><X size={21}/></button>
      </header>
      <div className="question-chat-log" role="log" aria-label="Conversation" aria-relevant="additions">
        {!turns.length&&<p className="question-chat-empty">Paste a question to get a worked solution. You can ask follow-up questions about any step.</p>}
        {turns.map((turn,index)=><div key={index} className={turn.role==='user'?'question-chat-user':'question-chat-tutor'}>
          {turn.role==='user'?<p>{turn.text}</p>:<>
            <MarkdownText content={turn.text}/>
            {turn.notice&&<p className="question-chat-empty">{turn.notice}</p>}
            {!!turn.citations?.length&&<details><summary>Study notes consulted</summary><ul>{turn.citations.map(title=><li key={title}>{title}</li>)}</ul></details>}
          </>}
        </div>)}
        {pending&&<p role="status" className="question-chat-empty">Working through your question…</p>}
        {error&&<p role="alert" className="question-chat-error">{error}</p>}
        <div ref={end}/>
      </div>
      <form onSubmit={send}>
        <label className="sr-only" htmlFor={id+'-input'}>Your question</label>
        <textarea id={id+'-input'} ref={input} placeholder="Type or paste your question…" rows={2} value={question}
          onChange={event=>setQuestion(event.target.value)} maxLength={4000} disabled={pending}
          onKeyDown={event=>{
            if(event.key==='Enter'&&!event.shiftKey&&!event.nativeEvent.isComposing){
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}/>
        <button type="submit" disabled={pending||!question.trim()} aria-label="Send question"><Send size={18}/></button>
      </form>
    </section>}
    <button ref={button} type="button" className="question-chat-toggle" aria-expanded={open}
      aria-controls={open?id:undefined} onClick={()=>open?close():setOpen(true)}>
      <MessageCircle size={20}/><span>{open?'Close tutor':'Ask AptitudeIQ'}</span>
    </button>
  </div>;
}

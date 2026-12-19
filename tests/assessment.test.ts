import { GoogleGenAI } from '@google/genai';
import assert from 'node:assert/strict';
import { after, before, describe, it, mock } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'aiq-assessment-'));
const teacherCode=crypto.randomUUID();
process.env.TEACHER_VERIFICATION_CODE=teacherCode;
process.env.NODE_ENV = 'test'; process.env.DATA_DIR = temp;
const { app, db } = await import('../server.ts');
let server: http.Server; let url = ''; let token = ''; let other = '';
async function startPrepared(category:string,duration:number){
  const draft=await request('/assessment/prepare',{category});
  assert.equal(draft.status,200);
  return request('/assessment/start',{category,duration,draft:draft.data.token});
}
async function request(route: string, body?: unknown, auth = token) {
  const res = await fetch(`${url}/api${route}`, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'X-Session-Token': auth }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: res.status, data: await res.json() };
}
before(async () => {
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', () => { const a = server.address(); if (a && typeof a === 'object') url = `http://127.0.0.1:${a.port}`; resolve(); }); });
  for (const name of ['one', 'two']) {
    const result = await request('/auth/signup', { display_name: `Test ${name}`, email: `${name}@example.test`, password: 'TestPassword123!', recovery_pin: '1234', accept_terms: true });
    assert.equal(result.status, 201); if (name === 'one') token = result.data.token; else other = result.data.token;
  }
});
after(async () => { await new Promise<void>(resolve => server.close(() => resolve())); db.close(); fs.rmSync(temp, { recursive: true, force: true }); });
  const realFetch=globalThis.fetch;
  const variables=['GROQ_API_KEY','MISTRAL_API_KEY','GEMINI_API_KEY','OPENROUTER_API_KEY'];
  const configs=variables.map(k=>process.env[k]);
  let mismatch=false;
  let limitGroq=false,limitMistral=false,mistralCalls=0;
  let authorCalls=0;
  let reviewCalls=0;
  before(()=>{
    for(const k of variables)delete process.env[k];
    process.env.GROQ_API_KEY='mock-key-only';
    mock.method(globalThis,'fetch',async (input:RequestInfo|URL,options?:RequestInit)=>{
      const isGroq=String(input).startsWith('https://api.groq.com/');
      const isMistral=String(input).startsWith('https://api.mistral.ai/');
      if(!isGroq&&!isMistral)return realFetch(input,options);
      if(isMistral)mistralCalls++;
      if(isGroq&&JSON.parse(String(options?.body)).model==='retired-test-model')return Response.json({error:{message:'Model not found'}},{status:404});
      if((isGroq&&limitGroq)||(isMistral&&limitMistral))return Response.json({error:{message:'Free-tier quota reached'}},{status:429});
      const prompt=JSON.parse(String(options?.body)).messages.at(-1).content as string;
      const opts=['oak','birch','maple','elm'];
      const blueprint=prompt.match(/Blueprint: (\[[^\n]+\])/);
      let content;
      if(prompt.includes('Check my rectangle argument')){
        const messages=JSON.parse(String(options?.body)).messages;
        assert.ok(messages.some((m:{role:string;content:string})=>m.role==='system'&&m.content.includes('Act as a reviewer for Make It Fail')));
        return Response.json({choices:[{message:{content:'A rectangle with sides 2 and 3 has area 6. The proposed step adds the sides instead of multiplying them.'}}]});
      }
      if(prompt.includes('What unit should I use in the final answer?')){
        const messages=JSON.parse(String(options?.body)).messages;
        assert.ok(messages.some((m:{content:string})=>m.content.includes('180 km in 3 hours')));
        assert.ok(messages.some((m:{content:string})=>m.content.includes('180 divided by 3')));
        return Response.json({choices:[{message:{content:'Use kilometres per hour (km/h). The speed is 60 km/h.'}}]});
      }
      if(blueprint){
        authorCalls++;
        content=JSON.parse(blueprint[1]).map((b:{kind:string;skill:string},i:number)=>({
          question:'Synthetic distinct exercise for '+b.skill+' '+String.fromCharCode(65+i)+' in fixture '+String.fromCodePoint(65+authorCalls),
          kind:b.kind,options:b.kind==='NAT'?[]:opts,
          answer:b.kind==='NAT'?'12':b.kind==='MCQ'?'oak':'oak | birch',
          step_by_step:'The fixture checks the expected format.',
        }));
      }else if(prompt.startsWith('Create one original numerical exercise')){
        content=[{question:'Compute the elapsed time for this test scenario.',kind:'NAT',options:[],answer:'12',step_by_step:'Work out the elapsed time using the supplied values.'}];
      }else if(prompt.startsWith('Solve the problem independently')){
        content=[{valid:true,answer:'12',solution:'The independently calculated duration is twelve.'}];
      }else{
        reviewCalls++;
        content=JSON.parse(prompt.split('Problems: ')[1]).map((q:{kind:string})=>({
          valid:true,answer:mismatch?'wrong':q.kind==='NAT'?'12':q.kind==='MCQ'?'oak':'birch | oak',
          solution:'A separately produced fixture explanation.',
        }));
      }
      return Response.json({choices:[{message:{content:JSON.stringify(content)}}]});
    });
  });
  after(()=>{
    mock.restoreAll();
    variables.forEach((k,i)=>{if(configs[i]===undefined)delete process.env[k];else process.env[k]=configs[i];});
  });

describe('Monitored assessment lifecycle', () => {
  it('requires authentication and validates category and duration', async () => {
    assert.equal((await request('/assessment/history', undefined, '')).status, 401);
    for (const duration of [0, 14, 'wrong', 999]) assert.equal((await request('/assessment/start', { category: 'reasoning', duration })).status, 400);
    assert.equal((await request('/assessment/start', { category: 'unknown', duration: 15 })).status, 400);
  });
  it('keeps answers private, resumes the same deadline, saves progress and blocks another account', async () => {
    const a = (await startPrepared('quantitative',10)).data;
    assert.equal(a.questions.length, 6); assert.equal(a.status, 'active');
    assert.ok(a.questions.every((q: any) => !('answer' in q) && !('step_by_step' in q)));
    const resume = (await request('/assessment/start', { category: 'verbal', duration: 60 })).data;
    assert.equal(resume.id, a.id); assert.equal(resume.deadline, a.deadline);
    assert.equal((await request(`/assessment/${a.id}`, undefined, other)).status, 404);
    const q = a.questions[0];
    const stored=db.prepare('SELECT questions FROM assessments WHERE id=?').get(a.id) as {questions:string};
    const answer=JSON.parse(stored.questions)[0].answer;
    await request(`/assessment/${a.id}/save`, { answers: { [q.id]: answer, fake: 'bad' } });
    const saved = (await request(`/assessment/${a.id}`)).data;
    assert.equal(saved.answers[q.id], answer); assert.equal(saved.answers.fake, undefined);
    assert.equal((await request(`/assessment/${a.id}/feedback`, {})).status, 400);
    const result = (await request(`/assessment/${a.id}/submit`, { answers: saved.answers })).data;
    assert.equal(result.score, 1); assert.equal(result.review[0].answer, answer);
    const repeat = (await request(`/assessment/${a.id}/submit`, { answers: {} })).data;
    assert.equal(repeat.score, 1); assert.equal(repeat.status, 'submitted');
  });
  it('deduplicates warnings and submits exactly on the third incident', async () => {
    const a = (await startPrepared('puzzles',15)).data;
    assert.equal(a.questions.length, 6); assert.ok(a.questions.every((q: any) => q.subject === 'Puzzles'));
    const first = { type: 'look-away', event_id: 'incident-1', answers: { [a.questions[0].id]: '123' } };
    const one = (await request(`/assessment/${a.id}/event`, first)).data;
    assert.equal(one.events.length, 1); assert.equal(one.status, 'active');
    assert.equal((await request(`/assessment/${a.id}/event`, first)).data.events.length, 1);
    const two = (await request(`/assessment/${a.id}/event`, { type: 'noise', event_id: 'incident-2' })).data;
    assert.equal(two.events.length, 2); assert.equal(two.status, 'active');
    const three = (await request(`/assessment/${a.id}/event`, { type: 'tab-switch', event_id: 'incident-3' })).data;
    assert.equal(three.events.length, 3); assert.equal(three.status, 'submitted'); assert.equal(three.reason, 'Three monitoring warnings');
    assert.equal(three.answers[a.questions[0].id], '123');
    assert.equal((await request(`/assessment/${a.id}/event`, { type: 'noise', event_id: 'incident-4' })).data.events.length, 3);
  });
  it('enforces expiration on the server and rejects late answer changes', async () => {
    const a = (await startPrepared('reasoning',20)).data;
    db.prepare('UPDATE assessments SET deadline = ? WHERE id = ?').run(Date.now() - 100, a.id);
    const expired = (await request(`/assessment/${a.id}/save`, { answers: { [a.questions[0].id]: 'late answer' } })).data;
    assert.equal(expired.status, 'submitted'); assert.equal(expired.reason, 'Time completed'); assert.deepEqual(expired.answers, {});
    const history = (await request('/assessment/history')).data.attempts;
    assert.equal(history.length, 3); assert.ok(history.every((a: any) => a.status === 'submitted'));
  });
});

describe('AI challenge categories',()=>{
  it('checks fresh sets for verbal and mixed challenges and binds drafts to their category',async()=>{
    const draft=await request('/assessment/prepare',{category:'verbal',duration:15});
    assert.equal(draft.status,200);
    assert.equal(draft.data.count,15);
    assert.equal((await request('/assessment/start',{category:'verbal',duration:10,draft:draft.data.token})).status,409);
    assert.equal((await request('/assessment/start',{category:'mixed',duration:15,draft:draft.data.token})).status,409);
    const verbal=(await request('/assessment/start',{category:'verbal',duration:15,draft:draft.data.token})).data;
    assert.equal(verbal.questions.length,15);
    assert.ok(verbal.questions.every((q:{subject:string})=>q.subject==='Verbal Aptitude'));
    await request('/assessment/'+verbal.id+'/submit',{answers:{}});
    assert.equal((await request('/assessment/start',{category:'verbal',duration:15,draft:draft.data.token})).status,409);
    const mixed=(await startPrepared('mixed',15)).data;
    assert.equal(mixed.questions.length,6);
    assert.deepEqual([...new Set(mixed.questions.map((q:{subject:string})=>q.subject))],['Quantitative Aptitude','Logical Reasoning','Verbal Aptitude']);
    await request('/assessment/'+mixed.id+'/submit',{answers:{}});
  });
});

describe('GATE and classroom reporting',()=>{
  it('isolates prior exams, reflections, assignments and classroom access', async()=>{
    assert.equal((await request('/learning',undefined,'')).status,401);
    assert.equal((await request('/learning/teacher')).status,403);
    for(const action of ['create','assign']){
      assert.equal((await request('/learning/'+action,{role:'teacher',track:'Mixed',minutes:15})).status,403);
    }
    const credentials={email:'two@example.test',password:'TestPassword123!'};
    assert.equal((await request('/auth/login',{...credentials,teacher_code:'wrong'})).status,403);
    const login=await request('/auth/login',{...credentials,teacher_code:teacherCode});
    assert.equal(login.data.user.role,'teacher');
    assert.equal((await request('/learning/teacher',undefined,other)).status,401);
    other=login.data.token;
    assert.equal((await request('/bootstrap',undefined,other)).data.user.role,'teacher');
    await request('/learning/create',{},other);
    const {room}= (await request('/learning/teacher',undefined,other)).data;
    assert.equal((await request('/learning/join',{code:room.code},other)).status,403);
    await request('/learning/join',{code:room.code});
    await request('/learning/assign',{track:'Mixed',minutes:30},other);
    assert.equal((await request('/learning')).data.joined.minutes,30);
    assert.equal((await request('/learning/teacher',undefined,other)).data.students[0].history.length,0);
    const draft=await request('/assessment/prepare-gate',{track:'Mixed'});
    assert.equal(draft.status,200);
    assert.equal(draft.data.count,6);
    assert.equal(draft.data.questions,undefined);
    assert.equal((await request('/assessment/start',{category:'gate',duration:30,draft:draft.data.token},other)).status,409);
    const a=(await request('/assessment/start',{category:'gate',duration:30,draft:draft.data.token})).data;
    assert.equal(a.questions.length,6);
    assert.equal(new Set(a.questions.map((q:any)=>q.topic)).size,5);
    assert.ok(a.questions.every((q:any)=>!q.answer&&!q.step_by_step));
    assert.equal(a.trace,undefined);
    const row=db.prepare('SELECT questions FROM assessments WHERE id=?').get(a.id) as {questions:string};
    const bank=JSON.parse(row.questions);
    const [one,many,num]=['MCQ','MSQ','NAT'].map(k=>bank.find((q:any)=>q.kind===k));
    const answers={[many.id]:many.answer,[num.id]:num.answer,[one.id]:one.answer};
    await request('/assessment/'+a.id+'/save',{answers,index:2});
    answers[one.id]=one.options.find((v:string)=>v!==one.answer);
    const result=(await request('/assessment/'+a.id+'/submit',{answers,index:0})).data;
    assert.equal(result.score,2);
    assert.equal(result.marks,1.67);
    assert.ok(result.trace.some((e:any)=>e.action==='Changed'));
    assert.equal(result.trace.at(-1).action,'Submitted');
    const reflection={exam:a.id,q:one.id,label:'Concept'};
    assert.equal((await request('/learning/reflect',reflection,other)).status,400);
    await request('/learning/reflect',reflection);
    assert.equal((await request('/learning')).data.mistakes.Concept,1);
    const member=(await request('/learning/teacher',undefined,other)).data.students[0];
    assert.deepEqual(member.mistakes,{});
    assert.equal((await request("/learning")).data.signals.revised,1);
    assert.equal(member.history.length,1);
    assert.equal(member.skills.length,5);
    const signup={email:'third@example.test',display_name:'Third Teacher',password:'TestPassword123!',accept_terms:true,recovery_pin:'1234',role:'teacher'};
    assert.equal((await request('/auth/signup',signup)).status,403);
    delete process.env.TEACHER_VERIFICATION_CODE;
    assert.equal((await request('/auth/signup',{...signup,teacher_code:teacherCode})).status,403);
    process.env.TEACHER_VERIFICATION_CODE=teacherCode;
    const third=(await request('/auth/signup',{...signup,teacher_code:teacherCode})).data;
    assert.equal(third.user.role,'teacher');
    assert.equal((await request('/learning/create',{},third.token)).status,200);
    assert.deepEqual((await request('/learning/teacher',undefined,third.token)).data.students,[]);
    assert.equal((await request('/auth/reset-password',{email:signup.email,new_password:'NewPassword123!',recovery_pin:'1234'})).status,403);
    db.prepare("INSERT INTO study_rooms(teacher,code) SELECT id,'legacy' FROM user_accounts WHERE email='one@example.test'").run();
    assert.deepEqual((await request('/learning')).data.students,[]);
    assert.equal((await request('/learning')).data.room,undefined);
    assert.equal((await request('/learning/teacher')).status,403);
    await request('/learning/leave',{});
    assert.deepEqual((await request('/learning/teacher',undefined,other)).data.students,[]);
  });
  it('prepares an AI drill with a private key and checks the submitted answer',async()=>{
    const draft=await request('/assessment/prepare-drill',{concept:'Speed and time',level:1});
    assert.equal(draft.status,200);
    assert.equal(draft.data.answer,undefined);
    const input={token:draft.data.token,answer:'12'};
    assert.equal((await request('/assessment/check-drill',input,other)).status,409);
    assert.equal((await request('/assessment/check-drill',{...input,answer:'11'})).data.correct,false);
    assert.equal((await request('/assessment/check-drill',input)).data.correct,true);
  });
  it('validates tracks and allows penalty-free focused practice',async()=>{
    assert.equal((await request('/assessment/start',{category:'gate',track:'bad',duration:10})).status,400);
    mismatch=true;
    const refused=await request('/assessment/prepare-gate',{track:'Verbal'});
    assert.equal(refused.status,503);
    assert.ok(authorCalls>=2 && reviewCalls>=2);
    mismatch=false;
    const draft=await request('/assessment/prepare-gate',{track:'Engineering Mathematics',negative:false});
    assert.equal(draft.status,200);
    const a=(await request('/assessment/start',{category:'gate',track:'Engineering Mathematics',duration:10,negative:false,draft:draft.data.token})).data;
    assert.equal(a.questions.length,6);
    assert.ok(a.questions.every((q:any)=>q.topic==='Engineering Mathematics'&&!q.penalty));
    await request('/assessment/'+a.id+'/submit',{answers:{}});
  });
});

import {generate,families} from '../src/variants.ts';
it('constructs valid practice variants',()=>{
  for(let i=0;i<40;i++){
    for(let f=0;f<families.length;f++)for(let l=0;l<3;l++){
      const [prompt,answer,hint]=generate(f,l);
      assert.ok(prompt&&hint&&Number.isFinite(answer));
    }

  }
});

describe('Live Mock Exams',()=>{
  it('restricts room control and camera signaling, then releases scoring and feedback after ending',async()=>{
    const settings={category:'reasoning',minutes:10};
    assert.equal((await request('/live-mocks/create',settings)).status,403);
    const created=await request('/live-mocks/create',settings,other);
    assert.equal(created.status,200);
    const path='/live-mocks/'+created.data.id;
    assert.equal((await request(path)).status,404);
    const lobby=(await request(path,undefined,other)).data;
    assert.equal(lobby.total,10);
    assert.equal(lobby.deadline,0);
    assert.equal((await request('/live-mocks/join',{code:lobby.code})).status,200);
    const learner=(await request(path)).data;
    assert.equal(learner.questions.length,0);
    assert.equal(learner.code,undefined);
    assert.equal((await request(path+'/start',{})).status,403);
    const host=(await request(path,undefined,other)).data;
    const owner=host.roster[0].owner;
    const connection=crypto.randomUUID();
    assert.equal((await request(path+'/signal',{owner,connection,type:'answer',sdp:'v=0'})).status,403);
    assert.equal((await request(path+'/signal',{connection,type:'offer',sdp:'v=0'})).status,200);
    assert.equal((await request(path,undefined,other)).data.roster[0].offer.connection,connection);
    assert.equal((await request(path+'/signal',{owner,connection,type:'answer',sdp:'v=0'},other)).status,200);
    assert.equal((await request(path)).data.answerSignal.connection,connection);
    assert.equal((await request(path+'/start',{},other)).status,409);
    assert.equal((await request(path+'/check-in',{connection:crypto.randomUUID()})).status,403);
    assert.equal((await request(path+'/check-in',{connection})).status,200);
    assert.equal((await request(path+'/start',{},other)).status,200);
    assert.equal((await request('/live-mocks/join',{code:lobby.code})).status,403);
    const exam=(await request(path)).data;
    assert.ok(exam.deadline>Date.now());
    assert.equal(exam.questions.length,10);
    assert.ok(exam.questions.every((q: any)=>q.answer===undefined&&q.step_by_step===undefined));
    const q=exam.questions[0];
    assert.equal((await request(path+'/save',{question:q.id,value:'oak'})).status,200);
    assert.equal((await request(path,undefined,other)).data.roster[0].answered,1);
    assert.equal((await request(path,undefined,other)).data.roster[0].score,undefined);
    const noise={id:'noise-alert',type:'noise'};
    assert.equal((await request(path+'/incident',noise)).status,200);
    await request(path+'/incident',noise);
    assert.equal((await request(path,undefined,other)).data.roster[0].incidents.length,1);
    await request(path+'/incident',{id:'face-alert',type:'no-face'});
    assert.equal((await request(path)).data.submitted,false);
    await request(path+'/incident',{id:'disconnect-alert',type:'device-lost'});
    assert.equal((await request(path)).data.submitted,true);
    assert.equal((await request(path+'/save',{question:q.id,value:'birch'})).status,403);
    assert.equal((await request(path)).data.result,undefined);
    assert.equal((await request(path+'/end',{},other)).status,200);
    assert.equal((await request(path+'/feedback',{owner,feedback:'Good first answer.'},other)).status,200);
    const finished=(await request(path)).data;
    assert.equal(finished.result.score,1);
    assert.equal(finished.result.feedback,'Good first answer.');
    assert.equal(finished.answerSignal,undefined);
    assert.equal((await request(path+'/signal',{type:'offer',connection,sdp:'v=0'})).status,403);
  });
});

it('solves a chat follow-up using the supplied history',async()=>{
  const r=await request('/solve',{
    question:'What unit should I use in the final answer?',
    mode:'direct',
    history:[
      {role:'user',text:'Find the speed for 180 km in 3 hours.'},
      {role:'assistant',text:'180 divided by 3 equals 60.'},
    ],
  });
  assert.equal(r.status,200);
  assert.match(r.data.answer,/60 km\/h/);
});

describe('Make It Fail',()=>{
  it('checks all stages, protects case ownership and unlocks the rematch after the wait',async()=>{
    const mine=await request('/failure-lab/open',{key:'speed'});
    assert.equal(mine.status,200);
    const id=mine.data.run.id;
    assert.equal(mine.data.run.phase.answer,undefined);
    assert.equal((await request('/failure-lab/check',{id,step:0,answer:'Add the two speeds and divide by two.'},other)).status,404);
    assert.equal((await request('/failure-lab/check',{id,step:1,answer:'32'})).status,409);
    const missed=await request('/failure-lab/check',{id,step:0,answer:'The total distance includes both journeys.'});
    assert.equal(missed.data.correct,false);
    assert.equal(missed.data.run.step,0);
    await request('/failure-lab/check',{id,step:0,answer:'Add the two speeds and divide by two.'});
    await request('/failure-lab/check',{id,step:1,answer:'32'});
    const finished=await request('/failure-lab/check',{id,step:2,answer:'Make the two legs equal in time.'});
    assert.equal(finished.data.run.step,3);
    assert.ok(finished.data.run.due>Date.now());
    assert.equal((await request('/failure-lab/check',{id,step:'rematch',answer:'24'})).status,409);
    db.prepare('UPDATE failure_runs SET due=? WHERE id=?').run(Date.now()-1000,id);
    const rematch=await request('/failure-lab/check',{id,step:'rematch',answer:'24'});
    assert.equal(rematch.data.run.rematched,true);
  });

  it('lets verified teachers publish a round to their own classroom',async()=>{
    assert.equal((await request('/failure-lab/host',{key:'speed'})).status,403);
    const room=(await request('/learning/teacher',undefined,other)).data.room;
    assert.ok(room.code);
    const host=await request('/failure-lab/host',{key:'percent'},other);
    assert.equal(host.status,200);
    assert.equal((await request('/failure-lab')).data.round,undefined);
    await request('/learning/join',{code:room.code});
    const own=(await request('/failure-lab')).data.round;
    assert.equal(own.key,'percent');
    await request('/failure-lab/open',{round:own.id});
    const total=(await request('/failure-lab',undefined,other)).data.round;
    assert.equal(total.tried,1);
    assert.equal(total.completed,0);
    await request('/learning/leave',{});
    assert.equal((await request('/failure-lab',undefined,other)).data.round.tried,0);
  });
});

it('tries another model when the configured challenge model is rejected',async()=>{
  const before=process.env.GROQ_MODEL;
  process.env.GROQ_MODEL='retired-test-model';
  try{
    const result=await request('/assessment/prepare',{category:'puzzles'});
    assert.equal(result.status,200);
    assert.equal(result.data.count,6);
  }finally{
    if(before===undefined)delete process.env.GROQ_MODEL;
    else process.env.GROQ_MODEL=before;
  }
});
it('shows only display names to classmates and removes roster access after leaving',async()=>{
  const teacherRoom=(await request('/learning/classroom',undefined,other)).data.room;
  assert.ok(teacherRoom.code);
  assert.equal((await request('/learning/classroom')).data.room,null);
  const peer=await request('/auth/signup',{display_name:'Roster Student',email:'classmate@example.test',password:'TestPassword123!',recovery_pin:'6789',accept_terms:true},'');
  assert.equal(peer.status,201);
  assert.equal((await request('/learning/join',{code:teacherRoom.code.toUpperCase()})).status,200);
  assert.equal((await request('/learning/join',{code:teacherRoom.code},peer.data.token)).status,200);
  const member=(await request('/learning/classroom')).data.room;
  assert.equal(member.roster.length,2);
  assert.ok(member.roster.some((row:{name:string})=>row.name==='Roster Student'));
  assert.ok(member.roster.every((row:object)=>Object.keys(row).sort().join(',')==='isYou,name'));
  assert.equal(member.code,undefined);
  await request('/learning/leave',{});
  assert.equal((await request('/learning/classroom')).data.room,null);
  await request('/learning/leave',{},peer.data.token);
});
it('reviews a custom Make It Fail question through the configured tutor provider',async()=>{
  const reply=await request('/solve',{mode:'check-flaw',question:'Check my rectangle argument. For sides 2 and 3 I added the side lengths to find the area.'});
  assert.equal(reply.status,200);
  assert.match(reply.data.answer,/area 6/);
});
it('prepares a verified challenge with Gemini Interactions as the only configured provider',async()=>{
  const old=process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  process.env.GEMINI_API_KEY='mock-gemini-only';
  const client=new GoogleGenAI({apiKey:'dummy'});
  const calls=mock.method(Object.getPrototypeOf(client.interactions),'create',async ({input}:{input:string})=>{
    const blueprint=input.match(/Blueprint: (\[[^\n]+\])/);
    const data=blueprint
      ? JSON.parse(blueprint[1]).map((slot:{kind:string;skill:string})=>({question:'Gemini fixture problem concerning '+slot.skill,kind:slot.kind,options:slot.kind==='NAT'?[]:['oak','birch','maple','elm'],answer:slot.kind==='NAT'?'12':slot.kind==='MCQ'?'oak':'oak | birch',step_by_step:'This fixture supplies a worked explanation.'}))
      : JSON.parse(input.split('Problems: ')[1]).map((q:{kind:string})=>({valid:true,answer:q.kind==='NAT'?'12':q.kind==='MCQ'?'oak':'oak | birch',solution:'This fixture supplies a reviewed explanation.'}));
    return {output_text:JSON.stringify(data)};
  });
  try{
    const ready=await request('/assessment/prepare',{category:'quantitative'});
    assert.equal(ready.status,200);
    assert.equal(ready.data.count,6);
    assert.equal(calls.mock.callCount(),2);
  }finally{
    calls.mock.restore();
    process.env.GROQ_API_KEY=old!;
    delete process.env.GEMINI_API_KEY;
  }
});
it('switches providers on quota errors and reports when all are limited without starting an exam',async()=>{
  process.env.MISTRAL_API_KEY='mock-fallback';
  try{
    limitGroq=true;
    const switched=await request('/assessment/prepare',{category:'quantitative'});
    assert.equal(switched.status,200);
    assert.ok(mistralCalls>=2);
    const answer=await request('/solve',{question:'What unit should I use in the final answer?',history:[{role:'user',text:'Find speed for 180 km in 3 hours.'},{role:'assistant',text:'180 divided by 3 is 60.'}]});
    assert.equal(answer.status,200);
    assert.match(answer.data.failover_notice,/reached its limit/i);
    limitMistral=true;
    const limited=await request('/assessment/prepare',{category:'mixed'});
    assert.equal(limited.status,503);
    assert.match(limited.data.error,/quota or rate limit/);
    const chat=await request('/solve',{question:'Calculate 2 + 2'});
    assert.equal(chat.status,429);
    const history=(await request('/assessment/history')).data.attempts;
    assert.ok(history.every((a:{status:string})=>a.status==='submitted'));
  }finally{
    delete process.env.MISTRAL_API_KEY;
  }
});

it('protects deployed AI endpoints and limits repeated requests per signed-in account',async()=>{
  process.env.PUBLIC_AI_GUARD='1';
  try{
    const guest=await request('/solve',{question:'Calculate 2 + 2'},'');
    assert.equal(guest.status,401);
    assert.equal((await request('/assessment/prepare',{category:'mixed'},'')).status,401);
    for(let i=0;i<6;i++){
      assert.equal((await request('/solve',{question:''})).status,400);
    }
    const over=await request('/assessment/prepare',{category:'mixed'});
    assert.equal(over.status,429);
    assert.match(over.data.error,/request limit/);
    assert.equal((await request('/solve',{question:''},other)).status,400);
    assert.equal((await request('/health',undefined,'')).status,200);
  }finally{
    delete process.env.PUBLIC_AI_GUARD;
  }
});

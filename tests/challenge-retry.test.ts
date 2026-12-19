import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateChallenge,type Model} from '../gate.ts';

test('retains independently checked questions and replaces a rejected slot', async()=>{
  const sizes:number[]=[];
  let authors=0,reviews=0;
  const model:Model=async(stage,prompt)=>{
    if(stage==='author'){
      const slots=JSON.parse(prompt.split('Blueprint: ')[1].split('\n')[0]) as {kind:string;skill:string}[];
      sizes.push(slots.length);
      authors++;
      return JSON.stringify({questions:slots.map((slot,i)=>({
        kind:slot.kind,
        question:'Practice problem with a unique context about '+slot.skill+' and '+String.fromCharCode(65+i)+(authors===1?' original':' alternate'),
        options:slot.kind==='NAT'?[]:['oak','elm','ash','pine'],
        answer:slot.kind==='NAT'?12:slot.kind==='MCQ'?'oak':'oak | elm',
        step_by_step:'This fixture supplies a worked solution.',
      }))});
    }
    reviews++;
    const submitted=JSON.parse(prompt.split('Problems: ')[1]) as {kind:string}[];
    return JSON.stringify({reviews:submitted.map((item,index)=>({
      valid:reviews!==1||index!==0,
      answer:item.kind==='NAT'?12:item.kind==='MCQ'?'oak':'elm | oak',
      solution:'This fixture supplies an independent worked solution.',
    }))});
  };
  const result=await generateChallenge(model,'quantitative','Mixed',false,[]);
  assert.deepEqual(sizes,[6,1]);
  assert.equal(result.length,6);
  assert.equal(result.filter(q=>q.question.includes('alternate')).length,1);
});

import assert from "node:assert/strict";
import test from "node:test";
import {teach, validatePlan} from "../worker/src/teach.mjs";

const board = {nodes:[], arrows:[]};
const input = {authorized:true, question:"Why is C first?",frame:"/9j/AAAA",board,history:[]};
const check = {question:"Which distance is smaller?",choices:["2","4"],answer:0,hint:"Compare the two numbers."};
const plan = {version:1, steps:[{narration:"C has distance two.",commands:[{type:"node",id:"c",text:"C · 2"}]}], check};
test("model request carries the confirmed frame and returns the validated board plan", async () => {
  const result = await teach(input, {OPENAI_API_KEY:"test",LILY_MODEL_ID:"test-model"}, async (url, options) => {
    assert.equal(url,"https://api.openai.com/v1/chat/completions");
    const request = JSON.parse(options.body);
    assert.equal(request.model,"test-model");
    assert.equal(request.messages[1].content[0].image_url.url,`data:image/jpeg;base64,${input.frame}`);
    return Response.json({choices:[{message:{content:JSON.stringify(plan)}}]});
  });
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{model:"test-model",plan});
});
test("denied consent, missing key and malformed input never contact an external provider", async () => {
  for (const [payload,status] of [[{...input,authorized:false},400],[input,503],[{...input,frame:""},400]]) {
    const response = await teach(payload,{},() => assert.fail("unexpected outbound request"));
    assert.equal(response.status,status);
  }
});
test("follow-up edits retain the committed scene and unknown references are rejected atomically", () => {
  const existing = {nodes:[{id:"c",text:"C",highlighted:false}],arrows:[]};
  const followUp = structuredClone(plan);
  followUp.steps[0].commands = [{type:"highlight",id:"c"},{type:"updateText",id:"c",text:"C · 1"}];
  validatePlan(followUp,existing);
  for (const invalid of [{type:"unknown"},{type:"highlight",id:"missing"},{type:"node",id:"c",text:"again"}]) {
    const bad = structuredClone(followUp);
    bad.steps[0].commands.push(invalid);
    assert.throws(() => validatePlan(bad,existing));
    assert.equal(existing.nodes[0].text,"C");
  }
});
test("malformed model output, bad quiz answers and service failures produce recoverable errors", async () => {
  const invalid = structuredClone(plan);
  invalid.check.answer = 3;
  for (const response of [Response.json({choices:[]}),Response.json({choices:[{message:{content:JSON.stringify(invalid)}}]}),new Response("",{status:429})]) {
    assert.equal((await teach(input,{OPENAI_API_KEY:"test"},async () => response)).status,502);
  }
});

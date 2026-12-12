const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const ts = require('typescript');
function fixture(options = {}) {
  const auth = { currentUser: { uid:'one', getIdToken:async () => 'fixture-token' } }; const calls=[];
  function load(filename) {
    const module={exports:{}};
    const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
    const required=id=>id==='firebase/auth'?{getAuth:()=>auth}:load(path.resolve(path.dirname(filename),id+'.ts'));
    const fetcher=async (url,request)=>{
      calls.push({url,request}); if(options.switchAccount) auth.currentUser={uid:'two'};
      return {ok:!options.status,status:options.status||200,json:async()=>options.payload||{
        name:'Updated QA',concerns:['Adult Acne'],diagnosis:['PCOS'],top_concern:'Adult Acne',diagnosis_options:['PCOS'],can_update_profile:true}};
    };
    new Function('exports','require','module','fetch','process',code)(module.exports,required,module,fetcher,{env:{EXPO_PUBLIC_API_URL:'https://auvrajuly15.onrender.com'}});
    return module.exports;
  }
  return {...load(path.join(__dirname,'../services/profileDashboardService.ts')),auth,calls};
}
test('profile saving sends only the requested edits under the signed-in identity and requires the saved name',async()=>{
  const f=fixture();const saved=await f.saveProfileChanges({name:'Updated QA'},new AbortController().signal);
  assert.equal(saved.name,'Updated QA');assert.equal(f.calls[0].request.method,'PUT');
  assert.ok(f.calls[0].url.endsWith('/users/profile/me'));
  assert.deepEqual(JSON.parse(f.calls[0].request.body),{name:'Updated QA'});
  assert.equal(f.calls[0].request.headers.Authorization,'Bearer fixture-token');
});
test('a mismatched saved name is not treated as an acknowledged edit',async()=>{
  const f=fixture();await assert.rejects(f.saveProfileChanges({name:'Different QA'},new AbortController().signal),/could not be confirmed/);
});
test('a missing edit endpoint stays unavailable rather than changing the displayed profile locally',async()=>{
  const f=fixture({status:405});await assert.rejects(f.saveProfileChanges({name:'Updated QA'},new AbortController().signal),/not available/);
});
test('health changes require matching returned priority and diagnoses',async()=>{
  const f=fixture();assert.equal((await f.saveProfileChanges({top_concern:'Adult Acne',diagnosis:['PCOS']},new AbortController().signal)).health.diagnosis[0],'PCOS');
  await assert.rejects(f.saveProfileChanges({diagnosis:[]},new AbortController().signal),/could not be confirmed/);
});
test('an edit response cannot populate a different signed-in accounts profile',async()=>{
  const f=fixture({switchAccount:true});await assert.rejects(f.saveProfileChanges({name:'Updated QA'},new AbortController().signal),/account changed/);
});
test('an already-cancelled profile edit never reaches the backend',async()=>{
  const f=fixture();const controller=new AbortController();controller.abort();
  await assert.rejects(f.saveProfileChanges({name:'Updated QA'},controller.signal),/Cancelled|interrupted/);assert.equal(f.calls.length,0);
});

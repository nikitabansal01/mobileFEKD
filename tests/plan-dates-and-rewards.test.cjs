const { test }=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const ts=require('typescript');
function load(filename){const module={exports:{}};const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;new Function('exports','require','module',code)(module.exports,id=>load(path.resolve(path.dirname(filename),id+'.ts')),module);return module.exports;}
const { isCheckinCompletedOnPlanDate: completed }=load(path.join(__dirname,'../utils/checkinDate.ts'));
const { rewardProgressGradient: gradient }=load(path.join(__dirname,'../utils/rewardProgress.ts'));
test('a saved calendar-date check-in does not move backwards in western timezones',()=>{
  assert.equal(completed('2026-10-11','2026-10-11','America/Los_Angeles'),true);
  assert.equal(completed('2026-10-11','2026-10-10','America/Los_Angeles'),false);
});
test('timestamp check-ins use the plans timezone across midnight',()=>{
  assert.equal(completed('2026-10-11T00:15:00Z','2026-10-10','America/Los_Angeles'),true);
  assert.equal(completed('2026-10-10T19:00:00Z','2026-10-11','Asia/Kolkata'),true);
  assert.equal(completed('2026-10-10T19:00:00','2026-10-11','Asia/Kolkata'),true);
});
test('unknown or invalid check-in dates cannot be labelled Completed today',()=>{
  assert.equal(completed(null,'2026-10-11'),false);assert.equal(completed('not a date','2026-10-11'),false);
  assert.equal(completed('2026-10-11','2026-02-30'),false);
});
test('zero and invalid reward progress never send NaN or negative geometry to the native gradient',()=>{
  for(const value of [0,-10,NaN,Infinity]){const result=gradient(value);assert.equal(result.percent,0);assert.ok(result.colors.length>=2);assert.equal(result.colors.length,result.locations.length);assert.ok(result.locations.every(Number.isFinite));}
});
test('a complete reward preserves the original brand gradient and stops',()=>{
  const result=gradient(100);assert.deepEqual(result.colors,['#A29AEA','#C17EC9','#D482B9','#E98BAC','#FDC6D1']);assert.deepEqual(result.locations,[0,0.3,0.6,0.8,1]);assert.equal(gradient(150).percent,100);
});

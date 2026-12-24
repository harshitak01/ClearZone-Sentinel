const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context={};vm.createContext(context);vm.runInContext(fs.readFileSync('public/road-guidance.js','utf8'),context);
const G=context.RoadGuidance,sets=JSON.parse(fs.readFileSync('public/data/surveys.json')),geo=JSON.parse(fs.readFileSync('public/data/survey-roads.geojson'));
assert.equal(geo.features.length,255);
const ids=new Set(geo.features.map(f=>f.properties.full_id));
for(const set of sets){
  for(const r of set.records)assert(ids.has(r.raw.full_id),`Missing road ${r.raw.full_id}`);
  const roads=G.roads(set.records,geo.features);assert.equal(roads.length,255);
  for(const r of roads){
    const expected=set.records.filter(x=>x.raw.full_id===r.id&&x.score!==null).map(x=>x.score);
    assert.equal(r.score,expected.length?Math.max(...expected):null);
    for(const c of r.feature.geometry.coordinates){assert(c[0]>76.74&&c[0]<76.78);assert(c[1]>30.69&&c[1]<30.72);}
  }
}
// A position midway along a road is on that road even when its vertices are far away.
const line=[[76.75,30.706],[76.77,30.706]],p={lat:30.706,lng:76.76,accuracy:5,at:100000};
assert(G.distanceToRoad(p,line)<.001);
assert(Math.abs(G.distanceToRoad({...p,lat:30.707},line)-111.195)<.1);
assert(G.distanceToRoad({...p,lng:76.78},line)>950); // clamps to the endpoint
assert(G.distanceToRoad(p,[[76.76,30.706],[76.76,30.706]])<.001); // repeated vertex
assert(G.fixUsable(p,110000));assert(!G.fixUsable(p,116000));assert(!G.fixUsable({...p,accuracy:51},100000));assert(!G.fixUsable({...p,accuracy:NaN},100000));
const testRoads=[{id:'scored',score:3.4,feature:{geometry:{coordinates:line}}},{id:'missing',score:null,feature:{geometry:{coordinates:line}}}];
assert.equal(G.nearby(testRoads,p,3.4,50).length,1);assert(G.nearby(testRoads,p,3.4,50)[0].warn);
assert(!G.nearby(testRoads,p,3.5,50)[0].warn);assert.equal(G.nearby(testRoads,{...p,lat:30.707},3,50).length,0);
// The two survey versions must retain their different values for the same road.
const one=G.roads(sets[0].records,geo.features).find(r=>r.id==='w129434088');
const two=G.roads(sets[1].records,geo.features).find(r=>r.id==='w129434088');assert.equal(one.score,.15);assert.equal(two.score,.45);
console.log('PASS: all 255 road shapes match, dataset scores stay separate, missing scores remain unknown, line-distance calculation, warning thresholds and stale/poor GPS fixes.');

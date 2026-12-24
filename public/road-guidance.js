/* Pure survey aggregation and local-distance helpers, shared by the UI and tests. */
(function(root) {
  'use strict';
  const radians = v => v*Math.PI/180;
  function roads(records,features) {
    const groups=new Map();
    for(const r of records){
      const id=r.raw.full_id;
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(r);
    }
    return features.filter(f=>groups.has(f.properties.full_id)).map(feature=>{
      const rows=groups.get(feature.properties.full_id),scores=rows.filter(r=>r.score!=null).map(r=>r.score);
      return {id:feature.properties.full_id,feature,rows,score:scores.length?Math.max(...scores):null,
        name:rows.find(r=>r.raw.name)?.raw.name||feature.properties.name||`Unnamed ${feature.properties.highway.replaceAll('_',' ')} · ${feature.properties.full_id}`};
    });
  }
  // Local tangent-plane point-to-segment distance, suitable for this small sector.
  function distanceToRoad(position,coordinates) {
    const scaleX=6371000*Math.cos(radians(position.lat))*Math.PI/180,scaleY=6371000*Math.PI/180;
    let best=Infinity;
    for(let i=1;i<coordinates.length;i++){
      const a=coordinates[i-1],b=coordinates[i];
      const ax=(a[0]-position.lng)*scaleX,ay=(a[1]-position.lat)*scaleY,bx=(b[0]-position.lng)*scaleX,by=(b[1]-position.lat)*scaleY;
      const dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l)):0;
      best=Math.min(best,Math.hypot(ax+t*dx,ay+t*dy));
    }
    return best;
  }
  function fixUsable(p,now) {return !!p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Number.isFinite(p.accuracy)&&p.accuracy>=0&&p.accuracy<=50&&now-p.at<=15000&&now>=p.at-1000;}
  function nearby(roads,p,threshold,radius) {
    return roads.filter(r=>r.score!=null).map(road=>({road,distance:distanceToRoad(p,road.feature.geometry.coordinates)}))
      .filter(x=>x.distance<=radius).sort((a,b)=>a.distance-b.distance||b.road.score-a.road.score)
      .map(x=>({...x,warn:x.road.score>=threshold}));
  }
  root.RoadGuidance={roads,distanceToRoad,fixUsable,nearby};
})(typeof window==='undefined'?globalThis:window);

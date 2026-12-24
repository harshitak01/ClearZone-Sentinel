package com.clearzone.sentinel;
import android.content.Context;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

final class RoadIndex {
 static final class Road { String id,name; double score; double[][] coordinates; }
 static String asset(Context c,String path)throws IOException { try(InputStream in=c.getAssets().open(path);ByteArrayOutputStream out=new ByteArrayOutputStream()){byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1)out.write(b,0,n);return out.toString(StandardCharsets.UTF_8.name());} }
 static List<Road> load(Context c,String dataset)throws Exception {
  JSONArray sets=new JSONArray(asset(c,"data/surveys.json")),rows=null;
  for(int i=0;i<sets.length();i++)if(sets.getJSONObject(i).getString("id").equals(dataset))rows=sets.getJSONObject(i).getJSONArray("records");
  if(rows==null)throw new IllegalArgumentException("Unknown survey dataset");
  Map<String,Double> scores=new HashMap<>();Map<String,String> names=new HashMap<>();
  for(int i=0;i<rows.length();i++){JSONObject r=rows.getJSONObject(i),raw=r.getJSONObject("raw");String id=raw.getString("full_id");if(!r.isNull("score")){double value=r.getDouble("score");scores.put(id,Math.max(scores.getOrDefault(id,Double.NEGATIVE_INFINITY),value));}String name=raw.optString("name");if(!name.isEmpty())names.put(id,name);}
  JSONArray features=new JSONObject(asset(c,"data/survey-roads.geojson")).getJSONArray("features");List<Road> out=new ArrayList<>();
  for(int i=0;i<features.length();i++){JSONObject f=features.getJSONObject(i),p=f.getJSONObject("properties");String id=p.getString("full_id");if(!scores.containsKey(id))continue;Road r=new Road();r.id=id;r.name=names.getOrDefault(id,p.optString("name"));if(r.name.isEmpty())r.name="Surveyed road "+id;r.score=scores.get(id);JSONArray coordinates=f.getJSONObject("geometry").getJSONArray("coordinates");r.coordinates=new double[coordinates.length()][2];for(int j=0;j<coordinates.length();j++){r.coordinates[j][0]=coordinates.getJSONArray(j).getDouble(0);r.coordinates[j][1]=coordinates.getJSONArray(j).getDouble(1);}out.add(r);}
  return out;
 }
 static double distance(double lat,double lng,double[][] c){double sx=6371000*Math.cos(Math.toRadians(lat))*Math.PI/180,sy=6371000*Math.PI/180,best=Double.POSITIVE_INFINITY;for(int i=1;i<c.length;i++){double ax=(c[i-1][0]-lng)*sx,ay=(c[i-1][1]-lat)*sy,bx=(c[i][0]-lng)*sx,by=(c[i][1]-lat)*sy,dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy,t=l==0?0:Math.max(0,Math.min(1,-(ax*dx+ay*dy)/l));best=Math.min(best,Math.hypot(ax+t*dx,ay+t*dy));}return best;}
}

package com.clearzone.sentinel;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.location.*;
import android.media.*;
import android.os.*;
import android.speech.tts.*;
import org.json.*;
import java.util.*;

public final class DriveService extends Service implements LocationListener {
 public static final String STOP="com.clearzone.sentinel.STOP",VOICE="com.clearzone.sentinel.VOICE";
 private static volatile String status="{\"active\":false,\"message\":\"Ready to drive.\"}";
 public static String snapshot(){return status;}
 public static void unavailable(String message){try{status=new JSONObject().put("active",false).put("message",message).toString();}catch(JSONException ignored){}}
 private LocationManager manager;private TextToSpeech tts;private boolean ttsReady=false,voice=true,running=false;
 private List<RoadIndex.Road> roads=new ArrayList<>();private String dataset="survey-2";private double threshold;private int radius;
 private Location lastFix;private long lastAlert=0;private final Map<String,Long> announced=new HashMap<>();
 private final Handler handler=new Handler(Looper.getMainLooper());private AudioManager audioManager;private AudioFocusRequest audioFocus;
 private static final int DRIVE_ID=1,ALERT_ID=2;
 private final Runnable watchdog=new Runnable(){public void run(){if(running){if(!usable(lastFix)){getSystemService(NotificationManager.class).cancel(ALERT_ID);if(tts!=null)tts.stop();publish("GPS unavailable or inaccurate. Warnings paused.");}handler.postDelayed(this,5000);}}};
 @Override public void onCreate(){super.onCreate();manager=getSystemService(LocationManager.class);audioManager=getSystemService(AudioManager.class);
  NotificationManager nm=getSystemService(NotificationManager.class);
  NotificationChannel drive=new NotificationChannel("driving","Active drive",NotificationManager.IMPORTANCE_LOW);drive.setDescription("Visible while ClearZone monitors nearby surveyed roads");drive.setSound(null,null);nm.createNotificationChannel(drive);
  NotificationChannel alerts=new NotificationChannel("road_alerts","Road awareness alerts",NotificationManager.IMPORTANCE_HIGH);alerts.setDescription("Potential roadside concern near your active drive");alerts.enableVibration(true);alerts.setVibrationPattern(new long[]{0,250,150,250});alerts.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_EVENT).build());nm.createNotificationChannel(alerts);
  tts=new TextToSpeech(this,result->{if(result==TextToSpeech.SUCCESS){int language=tts.setLanguage(Locale.forLanguageTag("en-IN"));if(language<0)language=tts.setLanguage(Locale.ENGLISH);ttsReady=language>=0;tts.setSpeechRate(.94f);tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());}});
  tts.setOnUtteranceProgressListener(new UtteranceProgressListener(){public void onStart(String id){}public void onDone(String id){releaseAudio();}public void onError(String id){releaseAudio();}});
 }
 @Override public int onStartCommand(Intent intent,int flags,int startId){
  if(intent==null){stopSelf();return START_NOT_STICKY;}
  if(STOP.equals(intent.getAction())){stopSelf();return START_NOT_STICKY;}
  if(VOICE.equals(intent.getAction())){if(!running){stopSelf();return START_NOT_STICKY;}voice=intent.getBooleanExtra("voice",true);if(!voice&&tts!=null)tts.stop();return START_NOT_STICKY;}
  threshold=intent.getDoubleExtra("threshold",Double.NaN);radius=intent.getIntExtra("radius",100);dataset=intent.getStringExtra("dataset");voice=intent.getBooleanExtra("voice",true);
  if(!Double.isFinite(threshold)||threshold<=0||threshold>4.2||!Arrays.asList(50,100,200).contains(radius)||!Arrays.asList("survey-1","survey-2").contains(dataset)){unavailable("Invalid drive settings.");stopSelf();return START_NOT_STICKY;}
  if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){unavailable("Precise location permission is required.");stopSelf();return START_NOT_STICKY;}
  if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){unavailable("Allow notifications before starting background guidance.");stopSelf();return START_NOT_STICKY;}
  try{
   if(Build.VERSION.SDK_INT>=29)startForeground(DRIVE_ID,driveNotification("Waiting for an accurate location…"),ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);else startForeground(DRIVE_ID,driveNotification("Waiting for an accurate location…"));
   roads=RoadIndex.load(this,dataset);manager.removeUpdates(this);running=true;lastFix=null;announced.clear();lastAlert=0;
   if(!manager.isProviderEnabled(LocationManager.GPS_PROVIDER)){unavailable("Turn on phone location before starting a drive.");stopSelf();return START_NOT_STICKY;}
   manager.requestLocationUpdates(LocationManager.GPS_PROVIDER,2000,3,this,Looper.getMainLooper());
   if(manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER))manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER,5000,5,this,Looper.getMainLooper());
   handler.removeCallbacks(watchdog);handler.postDelayed(watchdog,5000);publish("Waiting for an accurate GPS fix…");
  }catch(Exception e){unavailable("Driving service could not start. Check permissions and location settings.");running=false;stopSelf();}
  return START_NOT_STICKY;
 }
 private PendingIntent openApp(){return PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
 private Notification driveNotification(String message){PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,DriveService.class).setAction(STOP),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);return new Notification.Builder(this,"driving").setSmallIcon(R.drawable.ic_notification).setContentTitle("ClearZone drive is active").setContentText(message).setContentIntent(openApp()).setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_SERVICE).addAction(new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this,android.R.drawable.ic_media_pause),"Stop drive",stop).build()).build();}
 private boolean usable(Location l){return l!=null&&l.hasAccuracy()&&l.getAccuracy()<=50&&l.getAccuracy()>=0&&SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos()<=15_000_000_000L;}
 private void publish(String message){try{JSONObject s=new JSONObject().put("active",running).put("message",message).put("dataset",dataset).put("threshold",threshold).put("radius",radius);if(lastFix!=null)s.put("fix",new JSONObject().put("lat",lastFix.getLatitude()).put("lng",lastFix.getLongitude()).put("accuracy",lastFix.getAccuracy()).put("at",lastFix.getTime()));status=s.toString();if(running)getSystemService(NotificationManager.class).notify(DRIVE_ID,driveNotification(message));}catch(Exception ignored){}}
 @Override public void onLocationChanged(Location location){if(!running)return;if(lastFix!=null&&location.getElapsedRealtimeNanos()<lastFix.getElapsedRealtimeNanos())return;lastFix=new Location(location);if(!usable(lastFix)){publish("GPS accuracy is poor. Warnings paused.");return;}publish("Location active · accuracy ±"+Math.round(location.getAccuracy())+" m");
  RoadIndex.Road chosen=null;double nearest=Double.POSITIVE_INFINITY;
  for(RoadIndex.Road r:roads)if(r.score>=threshold){double d=RoadIndex.distance(location.getLatitude(),location.getLongitude(),r.coordinates);if(d<=radius&&d<nearest){nearest=d;chosen=r;}}
  if(chosen==null){getSystemService(NotificationManager.class).cancel(ALERT_ID);return;}
  long now=SystemClock.elapsedRealtime();if(now-lastAlert<20000||now-announced.getOrDefault(chosen.id,-60000L)<60000)return;
  lastAlert=now;announced.put(chosen.id,now);String body=chosen.name+" · about "+Math.round(nearest)+" m. Reduce speed when safe and proceed carefully.";
  Notification n=new Notification.Builder(this,"road_alerts").setSmallIcon(R.drawable.ic_notification).setContentTitle("Potential roadside concern nearby").setContentText(body).setStyle(new Notification.BigTextStyle().bigText(body+" Survey score "+chosen.score+". May be an adjacent road; this is not an accident prediction.")).setContentIntent(openApp()).setAutoCancel(true).setCategory(Notification.CATEGORY_NAVIGATION).setVisibility(Notification.VISIBILITY_PRIVATE).setTimeoutAfter(20000).build();getSystemService(NotificationManager.class).notify(ALERT_ID,n);
  if(voice&&ttsReady&&audioManager.getRingerMode()==AudioManager.RINGER_MODE_NORMAL){audioFocus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()).setOnAudioFocusChangeListener(change->{if(change<0&&tts!=null)tts.stop();}).build();if(audioManager.requestAudioFocus(audioFocus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED)tts.speak("Caution. A road with reported roadside hazards is nearby. Reduce speed when safe and proceed carefully.",TextToSpeech.QUEUE_FLUSH,null,"road-alert");}
 }
 private void releaseAudio(){if(audioManager!=null&&audioFocus!=null)audioManager.abandonAudioFocusRequest(audioFocus);}
 @Override public void onProviderDisabled(String provider){lastFix=null;publish("Location is disabled. Warnings paused.");getSystemService(NotificationManager.class).cancel(ALERT_ID);if(tts!=null)tts.stop();}
 @Override public void onProviderEnabled(String provider){}
 @Override public void onStatusChanged(String provider,int status,Bundle extras){}
 @Override public IBinder onBind(Intent intent){return null;}
 @Override public void onDestroy(){boolean wasRunning=running;running=false;handler.removeCallbacksAndMessages(null);if(manager!=null)manager.removeUpdates(this);if(tts!=null){tts.stop();tts.shutdown();}releaseAudio();getSystemService(NotificationManager.class).cancel(ALERT_ID);stopForeground(STOP_FOREGROUND_REMOVE);if(wasRunning)unavailable("Drive ended. Location monitoring stopped.");super.onDestroy();}
}

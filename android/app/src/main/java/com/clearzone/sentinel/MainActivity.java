package com.clearzone.sentinel;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.view.WindowInsets;
import androidx.webkit.WebViewAssetLoader;
import org.json.*;
import java.util.*;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
 private static final String ORIGIN="https://appassets.androidplatform.net";
 private WebView web;private final Handler handler=new Handler(Looper.getMainLooper());private JSONObject pendingDrive;
 private boolean visible=false,ready=false;private GeolocationPermissions.Callback geoCallback;private String geoOrigin;
 private final Runnable update=new Runnable(){public void run(){if(visible&&web!=null){if(ready)web.evaluateJavascript("window.ClearZoneOnNativeStatus&&window.ClearZoneOnNativeStatus("+DriveService.snapshot()+")",null);handler.postDelayed(this,1500);}}};
 @Override public void onCreate(Bundle state){super.onCreate(state);web=new WebView(this);setContentView(web);web.setOnApplyWindowInsetsListener((v,insets)->{if(Build.VERSION.SDK_INT>=30){android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars());v.setPadding(bars.left,bars.top,bars.right,bars.bottom);}else{v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());}return insets;});
  web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);web.getSettings().setGeolocationEnabled(true);web.getSettings().setAllowFileAccess(false);web.getSettings().setAllowContentAccess(false);web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);web.getSettings().setMediaPlaybackRequiresUserGesture(true);
  WebViewAssetLoader assets=new WebViewAssetLoader.Builder().addPathHandler("/",new WebViewAssetLoader.AssetsPathHandler(this)).build();
  web.setWebViewClient(new WebViewClient(){
   @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){Uri u=request.getUrl();if("appassets.androidplatform.net".equals(u.getHost())&&u.getPath()!=null&&u.getPath().startsWith("/api/")){String json="{\"error\":\"Open the hosted workspace to submit or review community reports.\"}";return new WebResourceResponse("application/json","UTF-8",503,"Hosted workspace required",Collections.emptyMap(),new ByteArrayInputStream(json.getBytes(StandardCharsets.UTF_8)));}return assets.shouldInterceptRequest(u);}
   @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){Uri u=request.getUrl();if("https".equals(u.getScheme())&&"appassets.androidplatform.net".equals(u.getHost()))return false;if(request.isForMainFrame()&&"https".equals(u.getScheme())){try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(Exception ignored){}}return true;}
   @Override public void onPageFinished(WebView view,String url){ready=url.startsWith(ORIGIN+"/");}
  });
  web.setWebChromeClient(new WebChromeClient(){@Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){if(!origin.equals(ORIGIN)){callback.invoke(origin,false,false);return;}if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED){callback.invoke(origin,true,false);return;}geoOrigin=origin;geoCallback=callback;requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},102);}});
  web.addJavascriptInterface(new Bridge(),"ClearZoneAndroid");web.loadUrl(ORIGIN+"/workspace.html");
 }
 private void permissionsThenStart(){
  if(!visible){DriveService.unavailable("Return to ClearZone to start a drive.");return;}
  List<String> permissions=new ArrayList<>();if(checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){permissions.add(Manifest.permission.ACCESS_FINE_LOCATION);permissions.add(Manifest.permission.ACCESS_COARSE_LOCATION);}if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)permissions.add(Manifest.permission.POST_NOTIFICATIONS);
  if(!permissions.isEmpty()){requestPermissions(permissions.toArray(new String[0]),101);return;}startPendingDrive();
 }
 private void startPendingDrive(){
  if(pendingDrive==null||!visible)return;
  try{Intent i=new Intent(this,DriveService.class);i.putExtra("threshold",pendingDrive.getDouble("threshold"));i.putExtra("radius",pendingDrive.getInt("radius"));i.putExtra("dataset",pendingDrive.getString("dataset"));i.putExtra("voice",pendingDrive.optBoolean("voice",true));startForegroundService(i);}catch(Exception e){DriveService.unavailable("Could not start driving. Check location and notification permissions.");}finally{pendingDrive=null;}
 }
 @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){super.onRequestPermissionsResult(code,permissions,results);if(code==102&&geoCallback!=null){geoCallback.invoke(geoOrigin,checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED,false);geoCallback=null;return;}if(code==101){boolean location=checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED,notifications=Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED;if(location&&notifications)startPendingDrive();else{pendingDrive=null;DriveService.unavailable("Precise location and notification permission are needed for background guidance.");}}}
 final class Bridge {
  @JavascriptInterface public void startDrive(String json){runOnUiThread(()->{try{pendingDrive=new JSONObject(json);double score=pendingDrive.getDouble("threshold");int radius=pendingDrive.getInt("radius");String dataset=pendingDrive.getString("dataset");if(!Double.isFinite(score)||score<=0||score>4.2||!Arrays.asList(50,100,200).contains(radius)||!Arrays.asList("survey-1","survey-2").contains(dataset))throw new IllegalArgumentException();permissionsThenStart();}catch(Exception e){pendingDrive=null;DriveService.unavailable("Choose valid drive settings.");}});}
  @JavascriptInterface public void stopDrive(){runOnUiThread(()->{pendingDrive=null;stopService(new Intent(MainActivity.this,DriveService.class));DriveService.unavailable("Drive ended. Location monitoring stopped.");});}
  @JavascriptInterface public void setVoice(boolean enabled){runOnUiThread(()->{try{if(new JSONObject(DriveService.snapshot()).optBoolean("active"))startService(new Intent(MainActivity.this,DriveService.class).setAction(DriveService.VOICE).putExtra("voice",enabled));}catch(Exception ignored){}});}
 }
 @Override protected void onResume(){super.onResume();visible=true;if(pendingDrive!=null&&checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED&&(Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED))startPendingDrive();handler.removeCallbacks(update);handler.post(update);}
 @Override protected void onPause(){visible=false;handler.removeCallbacks(update);super.onPause();}
 @Override protected void onDestroy(){handler.removeCallbacksAndMessages(null);if(web!=null){web.removeJavascriptInterface("ClearZoneAndroid");web.destroy();}super.onDestroy();}
 @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
}

from pathlib import Path
import shutil,zipfile
root=Path(__file__).resolve().parent.parent
native=root/'android'; assets=native/'app/src/main/assets';assets.mkdir(parents=True,exist_ok=True)
for name in ['workspace.html','style.css','app.js','survey.js','road-guidance.js','drive-platform.js','favicon.svg','manifest.webmanifest']:
 shutil.copyfile(root/'public'/name,assets/name)
for name in ['data','vendor','icons']:
 shutil.copytree(root/'public'/name,assets/name,dirs_exist_ok=True)
shutil.copyfile(root/'public/icons/icon-512.png',native/'app/src/main/res/drawable/ic_launcher.png')
# The native app uses the same trusted, bundled map UI. Community mutations remain on the hosted service.
p=assets/'app.js';s=p.read_text();s=s.replace("async function load(){try{", "async function load(){if(window.ClearZoneAndroid){$('#account').textContent='Community review is available in the hosted workspace';$('#signin').textContent='Open hosted workspace';$('#signin').href='https://clearzone-harshita.harshitak12c.chatgpt.site/workspace.html#official';$('#notice').textContent='Use the hosted workspace for community submissions and official review.';return;}try{")
p.write_text(s)
p=assets/'workspace.html';s=p.read_text().replace('Keep this screen open while driving','Android driving service').replace('Web guidance pauses if the screen locks or the app is hidden.','After starting a drive, the Android service is intended to continue with the screen locked. Check the ongoing notification. Device testing is still required.')
s=s.replace('href="/downloads/clearzone-android-source.zip"','href="https://clearzone-harshita.harshitak12c.chatgpt.site/downloads/clearzone-android-source.zip"')
p.write_text(s)
out=root/'public/downloads/clearzone-android-source.zip';out.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
 for path in sorted(native.rglob('*')):
  if path.is_file() and not any(x in path.parts for x in ['.gradle','build']):z.write(path,Path('clearzone-android')/path.relative_to(native))
print('Android source archive:',out,'bytes',out.stat().st_size)

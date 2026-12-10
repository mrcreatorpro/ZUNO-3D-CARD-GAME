
import {firebaseConfig,profileApi} from './auth-config.js';
const $=id=>document.getElementById(id), loginPage=!!$('googleLogin');
let sdk,auth,user=null,epoch=0,busy=false;
function status(msg){const el=$(loginPage?'loginStatus':'accountStatus');if(el)el.textContent=msg;}
function visible(id,show){const el=$(id);if(el)el.hidden=!show;}
function guest(){window.zunoProfile=null;window.zunoAccountPending=false;if(loginPage){visible('googleLogin',true);visible('usernameForm',false);visible('savedProfile',false);visible('switchAccount',false);visible('loginLogout',false);visible('retryProfile',false);$('googleLogin').disabled=!auth;}else{visible('guestName',true);visible('accountAvatar',false);visible('accountLogout',false);$('accountName').textContent='Player account';$('accountLink').textContent='Sign in with Google';const input=$('playerName');input.readOnly=false;try{input.value=localStorage.getItem('zunoPlayerName')||'';}catch{input.value='';}}}
function pending(u){window.zunoAccountPending=true;window.zunoProfile=null;if(loginPage){visible('googleLogin',false);visible('usernameForm',false);visible('savedProfile',false);visible('switchAccount',true);visible('loginLogout',true);visible('retryProfile',false);}else{visible('guestName',false);visible('accountLogout',true);$('accountName').textContent='Google account';$('accountLink').textContent='Account setup';const input=$('playerName');input.value='';input.readOnly=true;setAvatar(u.photoURL);}}
function setAvatar(url){const img=$('accountAvatar');if(!img)return;try{const safe=new URL(url);if(safe.protocol!=='https:')throw Error();img.src=safe.href;img.hidden=false;img.onerror=()=>{img.hidden=true;};}catch{img.hidden=true;img.removeAttribute('src');}}
function profile(p,u){window.zunoProfile=p;window.zunoAccountPending=false;if(loginPage){visible('usernameForm',false);visible('retryProfile',false);visible('savedProfile',true);$('savedUsername').textContent=p.username;}else{visible('guestName',false);$('playerName').value=p.username;$('playerName').readOnly=true;$('accountName').textContent=p.username;$('accountLink').textContent='Account';setAvatar(u.photoURL);}status('Profile saved · Google connected');}
async function api(u,method='GET',body){const token=await u.getIdToken();const response=await fetch(profileApi.replace(/\/$/,'')+'/api/profile',{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});if(method==='GET'&&response.status===404)return null;let data;try{data=await response.json();}catch{throw Error('Profile service is unavailable. Try again.');}if(!response.ok)throw Error(data.error||'Profile request failed. Try again.');return data;}
async function sync(u){const version=++epoch;user=u;if(!u){guest();status('Guest mode · Sign in to save your profile');return;}pending(u);status('Checking your saved username…');try{const p=await api(u);if(version!==epoch)return;if(p){profile(p,u);}else{status('Choose your gaming username to finish setup.');if(loginPage)visible('usernameForm',true);}}catch(e){if(version!==epoch)return;status(e.message||'Could not connect to profile service.');if(loginPage)visible('retryProfile',true);}}

function nativeGoogleToken(){
  return new Promise((resolve,reject)=>{
    const bridge=window.ZunoAndroid;
    bridge.onmessage=(event)=>{
      bridge.onmessage=null;
      try{
        const data=JSON.parse(event.data);
        if(typeof data.idToken==='string' && data.idToken) resolve(data.idToken);
        else reject(new Error(data.error||'Google sign-in failed'));
      }catch(e){reject(e);}
    };
    try{bridge.postMessage('signIn');}
    catch(e){bridge.onmessage=null;reject(e);}
  });
}

async function google(){
  if(!auth||busy)return;
  busy=true;
  status('Opening Google sign-in…');
  try{
    if(window.ZunoAndroid && typeof window.ZunoAndroid.postMessage==='function'){
      const token=await nativeGoogleToken();
      await sdk.signInWithCredential(auth,sdk.GoogleAuthProvider.credential(token));
    }else{
      const provider=new sdk.GoogleAuthProvider();
      provider.setCustomParameters({prompt:'select_account'});
      await sdk.signInWithPopup(auth,provider);
    }
  }catch(e){
    status(e.code==='auth/popup-blocked'?'Allow pop-ups in your browser, then retry.':e.code==='auth/popup-closed-by-user'?'Sign-in cancelled.':e.code?'Google sign-in failed: '+e.code:e.message||'Google sign-in failed. Try again.');
  }finally{busy=false;}
}

async function logout(){if(!auth)return;try{await sdk.signOut(auth);}catch{status('Logout failed. Please retry.');}}
if(loginPage){$('googleLogin').onclick=google;$('switchAccount').onclick=async()=>{await logout();status('Choose Sign in with Google to select another account.');};$('loginLogout').onclick=logout;$('retryProfile').onclick=()=>user&&sync(user);$('usernameForm').onsubmit=async e=>{e.preventDefault();if(!user||busy)return;const u=user,version=epoch,n=$('username').value.normalize('NFC').trim();if(!/^[\p{L}\p{M}\p{N}_ -]{3,24}$/u.test(n)){status('Choose a valid 3–24 character username.');return;}busy=true;$('saveUsername').disabled=true;status('Saving your username…');try{const p=await api(u,'PUT',{username:n});if(version===epoch)profile(p,u);}catch(e){if(version===epoch)status(e.message);}finally{busy=false;$('saveUsername').disabled=false;}};}else{$('accountLogout').onclick=logout;}
async function init(){if(!firebaseConfig?.apiKey||!firebaseConfig?.projectId||!firebaseConfig?.authDomain||!/^https:\/\//.test(profileApi)){guest();status('Google login setup pending'+(loginPage?' · Firebase and Render configuration required.':''));return;}try{const base='https://www.gstatic.com/firebasejs/10.14.1/';const [app,authSdk]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js')]);sdk=authSdk;auth=sdk.getAuth(app.initializeApp(firebaseConfig,'zuno-accounts'));await sdk.setPersistence(auth,sdk.browserLocalPersistence);sdk.onAuthStateChanged(auth,sync,()=>status('Account session unavailable. Retry from Login.'));}catch{guest();status('Google sign-in unavailable. Guest mode is available.');}}
// Never block the game homepage or its initial rendering on a network request.
if(loginPage)init();else setTimeout(init,0);

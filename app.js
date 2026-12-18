const supabaseClient = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);
const $ = (id) => document.getElementById(id);
let currentUser = null, isAdmin = false, settings = null, timer = null;

function show(id, yes=true){ $(id).classList.toggle("hidden", !yes); }
function safeText(id, value){ $(id).textContent = value || ""; }
function setVideo(videoId, wrapId, url){
  const video = $(videoId), wrap = $(wrapId);
  if(url){ video.src = url; show(wrapId,true); } else { video.removeAttribute("src"); video.load(); show(wrapId,false); }
}
function indiaDateFromInput(value){
  if(!value) return null;
  // datetime-local input is interpreted as India time (+05:30)
  return new Date(value + ":00+05:30");
}
function inputFromIndiaDate(value){
  if(!value) return "";
  const d = new Date(value);
  const parts = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(d);
  const p = Object.fromEntries(parts.map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
function startCountdown(){
  clearInterval(timer);
  const tick = () => {
    const target = new Date(settings.birthday_at).getTime();
    const diff = target - Date.now();
    if(diff <= 0){ show("teaserView",false); show("surpriseView",true); clearInterval(timer); return; }
    show("teaserView",true); show("surpriseView",false);
    const d = Math.floor(diff/86400000), h = Math.floor(diff%86400000/3600000), m = Math.floor(diff%3600000/60000), s = Math.floor(diff%60000/1000);
    safeText("days",String(d).padStart(2,"0")); safeText("hours",String(h).padStart(2,"0"));
    safeText("minutes",String(m).padStart(2,"0")); safeText("seconds",String(s).padStart(2,"0"));
  };
  tick(); timer = setInterval(tick,1000);
}
function makeTiles(id, items){
  const root = $(id); root.innerHTML = "";
  (items||[]).filter(Boolean).forEach(item=>{ const div=document.createElement("div"); div.className="tile"; div.textContent=item; root.appendChild(div); });
  show(id==="memories"?"memoriesSection":"messagesSection", (items||[]).some(Boolean));
}
function renderSettings(){
  safeText("teaserTitle",settings.teaser_title || "Something Is Cooking...");
  safeText("teaserSubtitle",settings.teaser_subtitle || "Something special is on its way.");
  safeText("birthdayHeading",`Happy Birthday${settings.person_name ? ", "+settings.person_name : ""}! 🎉`);
  safeText("birthdaySubheading",settings.birthday_subtitle || "Wishing you a day full of happiness.");
  safeText("letterText",settings.letter || "");
  show("letterSection",!!settings.letter);
  setVideo("teaserVideo","teaserVideoWrap",settings.teaser_video_url);
  setVideo("specialVideo","specialVideoSection",settings.birthday_video_url);
  const gallery=$("gallery"); gallery.innerHTML="";
  (settings.photos||[]).filter(Boolean).forEach(url=>{
    const img=document.createElement("img"); img.src=url; img.alt="Birthday memory"; img.loading="lazy";
    img.onerror=()=>img.remove(); gallery.appendChild(img);
  });
  show("gallerySection",(settings.photos||[]).length>0);
  makeTiles("memories",settings.memories||[]); makeTiles("messages",settings.messages||[]);
  startCountdown();
}
function fillAdmin(){
  $("personName").value=settings.person_name||"";
  $("birthdayAt").value=inputFromIndiaDate(settings.birthday_at);
  $("teaserTitleInput").value=settings.teaser_title||"Something Is Cooking...";
  $("teaserSubtitleInput").value=settings.teaser_subtitle||"Something special is on its way.";
  $("birthdaySubInput").value=settings.birthday_subtitle||"Wishing you a day full of happiness.";
  $("teaserVideoUrl").value=settings.teaser_video_url||"";
  $("birthdayVideoUrl").value=settings.birthday_video_url||"";
  $("letterInput").value=settings.letter||"";
  $("photosInput").value=(settings.photos||[]).join("\n");
  $("memoriesInput").value=(settings.memories||[]).join("\n");
  $("messagesInput").value=(settings.messages||[]).join("\n");
}
async function loadApp(user){
  currentUser=user;
  const {data:profile,error:profileError}=await supabaseClient.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle();
  if(profileError) throw profileError;
  isAdmin=!!profile;
  const {data,error}=await supabaseClient.from("site_settings").select("*").eq("id",1).single();
  if(error) throw error;
  settings=data;
  show("loginView",false); show("appView",true); show("footer",true);
  $("roleLabel").textContent=isAdmin?"Developer":"Visitor";
  show("adminView",isAdmin);
  renderSettings();
  if(isAdmin) fillAdmin();
}
$("loginForm").addEventListener("submit",async e=>{
  e.preventDefault(); $("loginError").textContent="";
  const {data,error}=await supabaseClient.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
  if(error){$("loginError").textContent="Login failed. Check the email and password.";return;}
  try{await loadApp(data.user);}catch(err){$("loginError").textContent="Setup error: "+err.message;await supabaseClient.auth.signOut();}
});
$("logoutBtn").addEventListener("click",async()=>{clearInterval(timer);await supabaseClient.auth.signOut();location.reload();});
$("settingsForm").addEventListener("submit",async e=>{
  e.preventDefault();
  if(!isAdmin)return;
  const payload={
    person_name:$("personName").value.trim(),
    birthday_at:indiaDateFromInput($("birthdayAt").value).toISOString(),
    teaser_title:$("teaserTitleInput").value.trim(),
    teaser_subtitle:$("teaserSubtitleInput").value.trim(),
    birthday_subtitle:$("birthdaySubInput").value.trim(),
    teaser_video_url:$("teaserVideoUrl").value.trim(),
    birthday_video_url:$("birthdayVideoUrl").value.trim(),
    letter:$("letterInput").value,
    photos:$("photosInput").value.split("\n").map(x=>x.trim()).filter(Boolean),
    memories:$("memoriesInput").value.split("\n").map(x=>x.trim()).filter(Boolean),
    messages:$("messagesInput").value.split("\n").map(x=>x.trim()).filter(Boolean),
    updated_at:new Date().toISOString()
  };
  const {error}=await supabaseClient.from("site_settings").update(payload).eq("id",1);
  if(error){$("adminMessage").textContent="Save failed: "+error.message;return;}
  settings={...settings,...payload}; renderSettings(); fillAdmin();
  $("adminMessage").textContent="Website changes saved successfully.";
});
$("changePasswordBtn").addEventListener("click",async()=>{
  const email=$("visitorEmail").value.trim(), password=$("newVisitorPassword").value;
  if(!email||password.length<8){$("adminMessage").textContent="Enter the visitor account email and a password of at least 8 characters.";return;}
  $("adminMessage").textContent="Changing password...";
  const {data:{session}}=await supabaseClient.auth.getSession();
  const {data,error}=await supabaseClient.functions.invoke("change-visitor-password",{body:{email,password}});
  $("adminMessage").textContent=error ? "Password change failed: "+error.message : "Visitor password changed.";
});
(async()=>{
  if(!window.SUPABASE_URL || window.SUPABASE_URL.includes("PASTE_") || !window.SUPABASE_ANON_KEY || window.SUPABASE_ANON_KEY.includes("PASTE_")){
    $("loginError").textContent="First add your Supabase URL and anon key in config.js.";
    return;
  }
  const {data:{session}}=await supabaseClient.auth.getSession();
  if(session){try{await loadApp(session.user);}catch(e){$("loginError").textContent="Setup error: "+e.message;}}
})();

const socket = io();
const AVATAR_COLORS = ["#6c5ce7","#e84393","#00b894","#fdcb6e","#e17055","#0984e3","#d63031","#00cec9","#6ab04c","#eb4d4b"];

// ─── DOM ───
const $ = id => document.getElementById(id);
const authScreen=$("auth-screen"),chatScreen=$("chat-screen"),authTabs=document.querySelectorAll(".auth-tab"),loginForm=$("login-form"),signupForm=$("signup-form"),authError=$("auth-error");
const sidebarMe=$("sidebar-me"),myAvatarEl=$("my-avatar"),myNameEl=$("my-name");
const settingsBtn=$("settings-btn"),settingsOverlay=$("settings-overlay"),settingsClose=$("settings-close"),themeToggle=$("theme-toggle"),themeIcon=$("theme-icon"),themeText=$("theme-text"),accountInfo=$("account-info"),logoutBtn=$("logout-btn"),blockedCountEl=$("blocked-count"),manageBlockedBtn=$("manage-blocked-btn"),blockedListEl=$("blocked-list");
const profileOverlay=$("profile-overlay"),profileClose=$("profile-close"),profileAvatarBig=$("profile-avatar-big"),colorOptionsEl=$("color-options"),profileDisplayName=$("profile-display-name"),profileBio=$("profile-bio"),saveProfileBtn=$("save-profile-btn"),avatarFileInput=$("avatar-file-input"),removeAvatarBtn=$("remove-avatar-btn"),avatarError=$("avatar-error");
const viewProfileOverlay=$("view-profile-overlay"),viewProfileClose=$("view-profile-close"),viewAvatar=$("view-avatar"),viewDisplayName=$("view-display-name"),viewUsername=$("view-username"),viewOnlineStatus=$("view-online-status"),viewBio=$("view-bio");
const addFriendForm=$("add-friend-form"),addFriendInput=$("add-friend-input"),addError=$("add-error"),chatListEl=$("chat-list"),noChatsEl=$("no-chats");
const chatArea=$("chat-area"),emptyState=$("empty-state"),chatView=$("chat-view"),chatHeaderAvatar=$("chat-header-avatar"),chatHeaderInfoClick=$("chat-header-info-click"),chatWithName=$("chat-with-name"),chatWithStatus=$("chat-with-status"),messagesEl=$("messages"),typingEl=$("typing-indicator"),messageForm=$("message-form"),messageInput=$("message-input"),backBtn=$("back-btn");
const callBtnH=$("call-btn"),blockBtn=$("block-btn"),groupAvatarBtn=$("group-avatar-btn"),groupAvatarFile=$("group-avatar-file"),addMemberBtn=$("add-member-btn"),leaveGroupBtn=$("leave-group-btn");
const newGroupBtn=$("new-group-btn"),groupOverlay=$("group-overlay"),groupClose=$("group-close"),groupNameInput=$("group-name-input"),groupFriendPicks=$("group-friend-picks"),createGroupBtn=$("create-group-btn"),groupError=$("group-error");
const addMemberOverlay=$("add-member-overlay"),addMemberClose=$("add-member-close"),addMemberForm=$("add-member-form"),addMemberInput=$("add-member-input"),addMemberError=$("add-member-error");
// Call
const callOverlay=$("call-overlay"),callAvatar=$("call-avatar"),callNameEl=$("call-name"),callTimerEl=$("call-timer"),callEndBtn=$("call-end-btn"),callCenterAvatar=$("call-center-avatar"),callCenterName=$("call-center-name"),callStatusEl=$("call-status");
const callTabBtns=document.querySelectorAll(".call-tab");
const incomingCallOverlay=$("incoming-call-overlay"),incomingCallAvatar=$("incoming-call-avatar"),incomingCallName=$("incoming-call-name"),callAcceptBtn=$("call-accept-btn"),callDeclineBtn=$("call-decline-btn");
// Screen
const screenRemoteVideo=$("screen-remote-video"),screenPlaceholder=$("screen-placeholder"),screenShareBtn=$("screen-share-btn");
// YouTube
const ytUrlInput=$("yt-url-input"),ytLoadBtn=$("yt-load-btn"),ytPlayerWrap=$("yt-player-wrap"),ytPlaceholder=$("yt-placeholder");
// Chess
const chessBoardEl=$("chess-board"),chessStatusEl=$("chess-status"),chessNewBtn=$("chess-new-btn"),chessResignBtn=$("chess-resign-btn");

let me="",myProfile=null,activeChat=null,friends=new Map(),myGroups=new Map(),blockedUsers=new Set(),typingTimeout=null;
const groupTypingUsers=new Map();
let currentCall=null,incomingFrom=null;

// ─── Avatar Helper ───
function setAv(el,p,ch){
  const c=ch||(p?.displayName||"?")[0];
  if(p?.avatar){el.textContent="";el.style.backgroundImage=`url(${p.avatar})`;el.style.backgroundColor="transparent";el.classList.add("has-image")}
  else{el.textContent=c;el.style.backgroundImage="";el.style.backgroundColor=p?.avatarColor||"#6c5ce7";el.classList.remove("has-image")}
}

// ─── Theme ───
function loadTheme(){applyTheme(localStorage.getItem("theme")||"dark")}
function applyTheme(t){document.documentElement.setAttribute("data-theme",t);localStorage.setItem("theme",t);themeIcon.textContent=t==="light"?"🌙":"☀️";themeText.textContent=t==="light"?"Dark":"Light"}
themeToggle.addEventListener("click",()=>applyTheme((localStorage.getItem("theme")||"dark")==="dark"?"light":"dark"));
loadTheme();

// ─── Auth ───
authTabs.forEach(t=>t.addEventListener("click",()=>{authTabs.forEach(x=>x.classList.remove("active"));t.classList.add("active");authError.classList.add("hidden");loginForm.classList.toggle("hidden",t.dataset.tab!=="login");signupForm.classList.toggle("hidden",t.dataset.tab!=="signup")}));
signupForm.addEventListener("submit",e=>{e.preventDefault();const n=document.getElementById("signup-username").value.trim(),p=document.getElementById("signup-password").value,c=document.getElementById("signup-confirm").value;if(p!==c)return showAuthErr("Passwords don't match");socket.emit("signup",{name:n,password:p},r=>{if(!r.ok)return showAuthErr(r.error);localStorage.setItem("session",JSON.stringify({name:n,password:p}));enter(n,r.friends,r.groups||[],r.blocked||[],r.profile)})});
loginForm.addEventListener("submit",e=>{e.preventDefault();const n=document.getElementById("login-username").value.trim(),p=document.getElementById("login-password").value;socket.emit("login",{name:n,password:p},r=>{if(!r.ok)return showAuthErr(r.error);localStorage.setItem("session",JSON.stringify({name:n,password:p}));enter(n,r.friends,r.groups||[],r.blocked||[],r.profile)})});
function showAuthErr(m){authError.textContent=m;authError.classList.remove("hidden")}

// Auto-login from saved session (wait for socket to connect)
socket.on("connect",()=>{
  const saved=localStorage.getItem("session");
  if(!saved||me)return;
  try{
    const{name,password}=JSON.parse(saved);
    socket.emit("login",{name,password},r=>{if(r.ok)enter(name,r.friends,r.groups||[],r.blocked||[],r.profile);else localStorage.removeItem("session")});
  }catch{localStorage.removeItem("session")}
});

function enter(name,fl,gl,bl,profile){
  me=name.toLowerCase();myProfile=profile;updateMyAv();accountInfo.textContent=`Logged in as ${me}`;
  authScreen.classList.add("hidden");chatScreen.classList.remove("hidden");chatArea.classList.add("no-chat");
  friends.clear();fl.forEach(f=>friends.set(f.username,{online:f.online,unread:0,profile:f.profile}));
  myGroups.clear();gl.forEach(g=>myGroups.set(g.id,{name:g.name,members:g.members,unread:0,avatar:g.avatar||null}));
  blockedUsers=new Set(bl);renderList();
}
function updateMyAv(){setAv(myAvatarEl,myProfile,(myProfile.displayName||me)[0]);myNameEl.textContent=myProfile.displayName||me}

// ─── Profile ───
sidebarMe.addEventListener("click",()=>{profileDisplayName.value=myProfile.displayName||"";profileBio.value=myProfile.bio||"";renderProfAv();renderColors();removeAvatarBtn.classList.toggle("hidden",!myProfile.avatar);avatarError.classList.add("hidden");profileOverlay.classList.remove("hidden")});
function renderProfAv(){setAv(profileAvatarBig,myProfile,(myProfile.displayName||me)[0])}
function renderColors(){colorOptionsEl.innerHTML="";AVATAR_COLORS.forEach(c=>{const e=document.createElement("div");e.className="color-opt"+(myProfile.avatarColor===c?" active":"");e.style.background=c;e.addEventListener("click",()=>{myProfile.avatarColor=c;renderProfAv();renderColors()});colorOptionsEl.appendChild(e)})}
profileClose.addEventListener("click",()=>profileOverlay.classList.add("hidden"));
profileOverlay.addEventListener("click",e=>{if(e.target===profileOverlay)profileOverlay.classList.add("hidden")});
saveProfileBtn.addEventListener("click",()=>{socket.emit("update-profile",{displayName:profileDisplayName.value,bio:profileBio.value,avatarColor:myProfile.avatarColor},r=>{if(r.ok){myProfile=r.profile;updateMyAv();profileOverlay.classList.add("hidden")}})});
avatarFileInput.addEventListener("change",e=>{const f=e.target.files[0];if(!f)return;avatarError.classList.add("hidden");if(f.size>4*1024*1024){avatarError.textContent="Max 4MB";avatarError.classList.remove("hidden");return}const r=new FileReader();r.onload=()=>{socket.emit("upload-avatar",{data:r.result,type:f.type},res=>{if(!res.ok){avatarError.textContent=res.error;avatarError.classList.remove("hidden");return}myProfile=res.profile;updateMyAv();renderProfAv();removeAvatarBtn.classList.remove("hidden")})};r.readAsArrayBuffer(f);avatarFileInput.value=""});
removeAvatarBtn.addEventListener("click",()=>{socket.emit("remove-avatar",r=>{if(r.ok){myProfile=r.profile;updateMyAv();renderProfAv();removeAvatarBtn.classList.add("hidden")}})});

// View profile
function openViewProf(u){socket.emit("get-profile",u,d=>{if(!d)return;setAv(viewAvatar,d.profile,(d.profile.displayName||d.username)[0]);viewDisplayName.textContent=d.profile.displayName||d.username;viewUsername.textContent=`@${d.username}`;viewOnlineStatus.textContent=d.online?"Online":"Offline";viewOnlineStatus.className="view-profile-status"+(d.online?" online":"");viewBio.textContent=d.profile.bio||"No bio yet";viewProfileOverlay.classList.remove("hidden")})}
viewProfileClose.addEventListener("click",()=>viewProfileOverlay.classList.add("hidden"));
viewProfileOverlay.addEventListener("click",e=>{if(e.target===viewProfileOverlay)viewProfileOverlay.classList.add("hidden")});
chatHeaderAvatar.addEventListener("click",()=>{if(activeChat?.type==="dm")openViewProf(activeChat.username)});
chatHeaderInfoClick.addEventListener("click",()=>{if(activeChat?.type==="dm")openViewProf(activeChat.username)});
socket.on("profile-updated",({username,profile})=>{if(friends.has(username)){friends.get(username).profile=profile;renderList();if(activeChat?.type==="dm"&&activeChat.username===username)updateHeader()}});

// ─── Settings ───
settingsBtn.addEventListener("click",()=>{renderBlocked();settingsOverlay.classList.remove("hidden")});
settingsClose.addEventListener("click",()=>settingsOverlay.classList.add("hidden"));
settingsOverlay.addEventListener("click",e=>{if(e.target===settingsOverlay)settingsOverlay.classList.add("hidden")});
logoutBtn.addEventListener("click",()=>{localStorage.removeItem("session");location.reload()});
manageBlockedBtn.addEventListener("click",()=>blockedListEl.classList.toggle("hidden"));
function renderBlocked(){blockedCountEl.textContent=`${blockedUsers.size} blocked`;blockedListEl.innerHTML="";if(!blockedUsers.size){blockedListEl.innerHTML='<p class="blocked-empty">No blocked users</p>';return}blockedUsers.forEach(u=>{const d=document.createElement("div");d.className="blocked-item";d.innerHTML=`<span>${esc(u)}</span>`;const b=document.createElement("button");b.className="unblock-btn";b.textContent="Unblock";b.addEventListener("click",()=>socket.emit("unblock-user",u,r=>{if(r.ok){blockedUsers.delete(u);renderBlocked()}}));d.appendChild(b);blockedListEl.appendChild(d)})}

// ─── Friends ───
addFriendForm.addEventListener("submit",e=>{e.preventDefault();const n=addFriendInput.value.trim();if(!n)return;socket.emit("add-friend",n,r=>{if(!r.ok){addError.textContent=r.error;addError.classList.remove("hidden");setTimeout(()=>addError.classList.add("hidden"),2500);return}addFriendInput.value="";addError.classList.add("hidden");friends.set(r.friend.username,{online:r.friend.online,unread:0,profile:r.friend.profile});renderList()})});
socket.on("friend-added",d=>{if(!friends.has(d.username)){friends.set(d.username,{online:d.online,unread:0,profile:d.profile});renderList()}});
socket.on("friend-removed",u=>{friends.delete(u);if(activeChat?.type==="dm"&&activeChat.username===u)closeChat();renderList()});
socket.on("friend-status",({username,online})=>{if(friends.has(username)){friends.get(username).online=online;renderList();if(activeChat?.type==="dm"&&activeChat.username===username)updateHeader()}});
blockBtn.addEventListener("click",()=>{if(!activeChat||activeChat.type!=="dm")return;if(confirm(`Block ${activeChat.username}?`))socket.emit("block-user",activeChat.username,r=>{if(r.ok){blockedUsers.add(activeChat.username);friends.delete(activeChat.username);closeChat();renderList()}})});

// ─── Groups ───
newGroupBtn.addEventListener("click",()=>{groupNameInput.value="";groupError.classList.add("hidden");renderGPicks();groupOverlay.classList.remove("hidden")});
groupClose.addEventListener("click",()=>groupOverlay.classList.add("hidden"));
groupOverlay.addEventListener("click",e=>{if(e.target===groupOverlay)groupOverlay.classList.add("hidden")});
function renderGPicks(){groupFriendPicks.innerHTML="";if(!friends.size){groupFriendPicks.innerHTML='<p style="color:var(--text-muted);font-size:12px">No friends to add</p>';return}friends.forEach((d,u)=>{const e=document.createElement("div");e.className="friend-pick";e.dataset.username=u;e.innerHTML=`<div class="friend-pick-check"></div><span>${esc(d.profile?.displayName||u)}</span>`;e.addEventListener("click",()=>e.classList.toggle("selected"));groupFriendPicks.appendChild(e)})}
createGroupBtn.addEventListener("click",()=>{const n=groupNameInput.value.trim(),s=Array.from(groupFriendPicks.querySelectorAll(".friend-pick.selected")).map(e=>e.dataset.username);socket.emit("create-group",{name:n,members:s},r=>{if(!r.ok){groupError.textContent=r.error;groupError.classList.remove("hidden");return}groupOverlay.classList.add("hidden")})});
socket.on("group-created",g=>{myGroups.set(g.id,{name:g.name,members:g.members,unread:0,avatar:g.avatar||null});renderList()});
socket.on("group-members-updated",({groupId,members})=>{if(myGroups.has(groupId)){myGroups.get(groupId).members=members;if(activeChat?.type==="group"&&activeChat.id===groupId)updateHeader()}});
socket.on("group-avatar-updated",({groupId,avatar})=>{if(myGroups.has(groupId)){myGroups.get(groupId).avatar=avatar;renderList();if(activeChat?.type==="group"&&activeChat.id===groupId)updateHeader()}});

// Group avatar upload
groupAvatarBtn.addEventListener("click",()=>groupAvatarFile.click());
groupAvatarFile.addEventListener("change",e=>{const f=e.target.files[0];if(!f||!activeChat||activeChat.type!=="group")return;if(f.size>4*1024*1024)return alert("Max 4MB");const r=new FileReader();r.onload=()=>{socket.emit("upload-group-avatar",{groupId:activeChat.id,data:r.result,type:f.type},res=>{if(!res.ok)alert(res.error)})};r.readAsArrayBuffer(f);groupAvatarFile.value=""});

addMemberBtn.addEventListener("click",()=>{addMemberInput.value="";addMemberError.classList.add("hidden");addMemberOverlay.classList.remove("hidden")});
addMemberClose.addEventListener("click",()=>addMemberOverlay.classList.add("hidden"));
addMemberOverlay.addEventListener("click",e=>{if(e.target===addMemberOverlay)addMemberOverlay.classList.add("hidden")});
addMemberForm.addEventListener("submit",e=>{e.preventDefault();if(!activeChat||activeChat.type!=="group")return;const m=addMemberInput.value.trim();if(!m)return;socket.emit("add-group-member",{groupId:activeChat.id,member:m},r=>{if(!r.ok){addMemberError.textContent=r.error;addMemberError.classList.remove("hidden");setTimeout(()=>addMemberError.classList.add("hidden"),2500);return}addMemberInput.value="";addMemberOverlay.classList.add("hidden")})});
leaveGroupBtn.addEventListener("click",()=>{if(!activeChat||activeChat.type!=="group")return;const g=myGroups.get(activeChat.id);if(confirm(`Leave "${g.name}"?`))socket.emit("leave-group",activeChat.id,r=>{if(r.ok){myGroups.delete(activeChat.id);closeChat();renderList()}})});

// ─── Chat List ───
function renderList(){
  chatListEl.innerHTML="";const hf=friends.size>0,hg=myGroups.size>0;
  if(!hf&&!hg){noChatsEl.classList.remove("hidden");return}noChatsEl.classList.add("hidden");
  if(hg){const l=document.createElement("div");l.className="section-label";l.textContent="Groups";chatListEl.appendChild(l);
    myGroups.forEach((d,id)=>{const a=activeChat?.type==="group"&&activeChat.id===id,el=document.createElement("div");el.className="chat-item"+(a?" active":"");
      const av=document.createElement("div");av.className="chat-avatar group-avatar";
      if(d.avatar){av.style.backgroundImage=`url(${d.avatar})`;av.style.backgroundColor="transparent";av.classList.add("has-image");av.textContent=""}
      else{av.textContent=d.name.slice(0,2)}
      const info=document.createElement("div");info.className="chat-item-info";info.innerHTML=`<div class="chat-item-name">${esc(d.name)}</div><div class="chat-item-sub">${d.members.length} members</div>`;
      el.appendChild(av);el.appendChild(info);
      if(d.unread>0){const b=document.createElement("div");b.className="chat-unread";b.textContent=d.unread;el.appendChild(b)}
      el.addEventListener("click",()=>openGroup(id));chatListEl.appendChild(el)})}
  if(hf){const l=document.createElement("div");l.className="section-label";l.textContent="Friends";chatListEl.appendChild(l);
    const sorted=[...friends.entries()].sort((a,b)=>{if(a[1].online!==b[1].online)return b[1].online?1:-1;return a[0].localeCompare(b[0])});
    sorted.forEach(([u,d])=>{const a=activeChat?.type==="dm"&&activeChat.username===u,el=document.createElement("div");el.className="chat-item"+(a?" active":"");
      const av=document.createElement("div");av.className="chat-avatar";setAv(av,d.profile,(d.profile?.displayName||u)[0]);
      const info=document.createElement("div");info.className="chat-item-info";info.innerHTML=`<div class="chat-item-name">${esc(d.profile?.displayName||u)}</div><div class="chat-item-sub ${d.online?"online":""}">${d.online?"online":"offline"}</div>`;
      el.appendChild(av);el.appendChild(info);
      if(d.unread>0){const b=document.createElement("div");b.className="chat-unread";b.textContent=d.unread;el.appendChild(b)}
      el.addEventListener("click",()=>openDm(u));chatListEl.appendChild(el)})}
}

// ─── Chat ───
function openDm(u){activeChat={type:"dm",username:u};if(friends.has(u))friends.get(u).unread=0;renderList();updateHeader();showChat();messagesEl.innerHTML="";typingEl.textContent="";socket.emit("load-chat",u,h=>{h.forEach(m=>appendMsg(m,false));scrollD()});messageInput.focus()}
function openGroup(id){activeChat={type:"group",id};if(myGroups.has(id))myGroups.get(id).unread=0;renderList();updateHeader();showChat();messagesEl.innerHTML="";typingEl.textContent="";socket.emit("load-group-chat",id,h=>{h.forEach(m=>appendMsg(m,true));scrollD()});messageInput.focus()}
function showChat(){emptyState.classList.add("hidden");chatView.classList.remove("hidden");chatArea.classList.remove("no-chat")}
function closeChat(){activeChat=null;chatArea.classList.add("no-chat");emptyState.classList.remove("hidden");chatView.classList.add("hidden");renderList()}
function updateHeader(){
  blockBtn.classList.add("hidden");callBtnH.classList.add("hidden");addMemberBtn.classList.add("hidden");leaveGroupBtn.classList.add("hidden");groupAvatarBtn.classList.add("hidden");
  chatHeaderAvatar.style.borderRadius="";if(!activeChat)return;
  if(activeChat.type==="dm"){const d=friends.get(activeChat.username),p=d?.profile||{};setAv(chatHeaderAvatar,p,(p.displayName||activeChat.username)[0]);chatWithName.textContent=p.displayName||activeChat.username;chatWithStatus.textContent=d?.online?"online":"offline";chatWithStatus.className=d?.online?"online":"";callBtnH.classList.remove("hidden");blockBtn.classList.remove("hidden")}
  else{const g=myGroups.get(activeChat.id);if(g){if(g.avatar){chatHeaderAvatar.style.backgroundImage=`url(${g.avatar})`;chatHeaderAvatar.style.backgroundColor="transparent";chatHeaderAvatar.classList.add("has-image");chatHeaderAvatar.textContent=""}else{chatHeaderAvatar.textContent=g.name.slice(0,2);chatHeaderAvatar.style.backgroundImage="";chatHeaderAvatar.style.backgroundColor="#6c5ce7";chatHeaderAvatar.classList.remove("has-image")}chatHeaderAvatar.style.borderRadius="10px";chatWithName.textContent=g.name;chatWithStatus.textContent=`${g.members.length} members`;chatWithStatus.className=""}addMemberBtn.classList.remove("hidden");leaveGroupBtn.classList.remove("hidden");groupAvatarBtn.classList.remove("hidden")}
}
backBtn.addEventListener("click",()=>closeChat());
messageForm.addEventListener("submit",e=>{e.preventDefault();const t=messageInput.value.trim();if(!t||!activeChat)return;if(activeChat.type==="dm"){socket.emit("send-message",{to:activeChat.username,text:t});socket.emit("stop-typing",activeChat.username)}else{socket.emit("send-group-message",{groupId:activeChat.id,text:t});socket.emit("group-stop-typing",activeChat.id)}messageInput.value="";messageInput.focus()});
socket.on("new-message",({from,msg})=>{if(activeChat?.type==="dm"&&from===activeChat.username){appendMsg(msg,false);scrollD()}else if(friends.has(from)){friends.get(from).unread=(friends.get(from).unread||0)+1;renderList()}});
socket.on("new-group-message",({groupId,msg})=>{if(activeChat?.type==="group"&&activeChat.id===groupId){appendMsg(msg,true);scrollD()}else if(myGroups.has(groupId)){myGroups.get(groupId).unread=(myGroups.get(groupId).unread||0)+1;renderList()}});
function appendMsg(m,ig){const d=document.createElement("div");if(m.from==="__system"){d.className="msg system";d.textContent=m.text}else{const mine=m.from===me;d.className=`msg ${mine?"sent":"received"}`;d.innerHTML=`${ig?`<div class="msg-author">${esc(m.from)}</div>`:""}<div class="msg-text">${esc(m.text)}</div><div class="msg-time">${fmtTime(m.time)}</div>`}messagesEl.appendChild(d)}
function scrollD(){messagesEl.scrollTop=messagesEl.scrollHeight}
messageInput.addEventListener("input",()=>{if(!activeChat)return;clearTimeout(typingTimeout);if(activeChat.type==="dm"){socket.emit("typing",activeChat.username);typingTimeout=setTimeout(()=>socket.emit("stop-typing",activeChat.username),1500)}else{socket.emit("group-typing",activeChat.id);typingTimeout=setTimeout(()=>socket.emit("group-stop-typing",activeChat.id),1500)}});
socket.on("typing",u=>{if(activeChat?.type==="dm"&&u===activeChat.username)typingEl.textContent=`${u} is typing...`});
socket.on("stop-typing",u=>{if(activeChat?.type==="dm"&&u===activeChat.username)typingEl.textContent=""});
socket.on("group-typing",({groupId,username:u})=>{if(!groupTypingUsers.has(groupId))groupTypingUsers.set(groupId,new Set());groupTypingUsers.get(groupId).add(u);updGT(groupId)});
socket.on("group-stop-typing",({groupId,username:u})=>{if(groupTypingUsers.has(groupId)){groupTypingUsers.get(groupId).delete(u);updGT(groupId)}});
function updGT(gid){if(!activeChat||activeChat.type!=="group"||activeChat.id!==gid)return;const t=groupTypingUsers.get(gid);if(!t||!t.size)typingEl.textContent="";else if(t.size===1)typingEl.textContent=`${[...t][0]} is typing...`;else typingEl.textContent=`${t.size} people typing...`}

// ═══════════════════════════════════════
// ─── CALLING SYSTEM ───
// ═══════════════════════════════════════

callBtnH.addEventListener("click",()=>{if(!activeChat||activeChat.type!=="dm")return;const f=friends.get(activeChat.username);if(!f?.online)return alert("User is offline");startCall(activeChat.username)});

function startCall(target){
  const p=friends.get(target)?.profile;
  setAv(callAvatar,p,(p?.displayName||target)[0]);
  setAv(callCenterAvatar,p,(p?.displayName||target)[0]);
  callNameEl.textContent=p?.displayName||target;
  callCenterName.textContent=p?.displayName||target;
  callStatusEl.textContent="Calling...";callTimerEl.textContent="00:00";
  callOverlay.classList.remove("hidden");
  switchCallTab("tab-call");
  currentCall={with:target,startTime:null,timerInterval:null};
  playRingtone();
  socket.emit("call-user",target);
}

function acceptAndShowCall(from){
  const p=friends.get(from)?.profile;
  setAv(callAvatar,p,(p?.displayName||from)[0]);
  setAv(callCenterAvatar,p,(p?.displayName||from)[0]);
  callNameEl.textContent=p?.displayName||from;
  callCenterName.textContent=p?.displayName||from;
  callStatusEl.textContent="Connected";callTimerEl.textContent="00:00";
  callOverlay.classList.remove("hidden");
  switchCallTab("tab-call");
  currentCall={with:from,startTime:Date.now(),timerInterval:null};
  startTimer();
}

callEndBtn.addEventListener("click",(e)=>{e.stopPropagation();endCall()});
function endCall(){
  const target=currentCall?.with;
  cleanupCall();
  if(target)socket.emit("end-call",target);
  callOverlay.classList.add("hidden");
}
function cleanupCall(){
  try{stopRingtone()}catch{}
  try{stopVoiceCall()}catch{}
  if(currentCall?.timerInterval)clearInterval(currentCall.timerInterval);
  try{stopScreenShare()}catch{}
  try{cleanupYT()}catch{}
  try{resetChess()}catch{}
  currentCall=null;
}

// Tabs
callTabBtns.forEach(b=>b.addEventListener("click",()=>switchCallTab(b.dataset.tab)));
function switchCallTab(id){callTabBtns.forEach(b=>b.classList.toggle("active",b.dataset.tab===id));document.querySelectorAll(".call-panel").forEach(p=>p.classList.toggle("active",p.id===id))}

// Timer
function startTimer(){if(currentCall.timerInterval)clearInterval(currentCall.timerInterval);currentCall.timerInterval=setInterval(()=>{if(!currentCall?.startTime)return;const e=Math.floor((Date.now()-currentCall.startTime)/1000);callTimerEl.textContent=`${String(Math.floor(e/60)).padStart(2,"0")}:${String(e%60).padStart(2,"0")}`},1000)}

// Incoming
socket.on("incoming-call",from=>{incomingFrom=from;const p=friends.get(from)?.profile;setAv(incomingCallAvatar,p,(p?.displayName||from)[0]);incomingCallName.textContent=p?.displayName||from;incomingCallOverlay.classList.remove("hidden");playRingtone()});
callAcceptBtn.addEventListener("click",()=>{if(!incomingFrom)return;stopRingtone();socket.emit("accept-call",incomingFrom);incomingCallOverlay.classList.add("hidden");acceptAndShowCall(incomingFrom);startVoiceCall(false);incomingFrom=null});
callDeclineBtn.addEventListener("click",()=>{stopRingtone();if(incomingFrom)socket.emit("decline-call",incomingFrom);incomingFrom=null;incomingCallOverlay.classList.add("hidden")});
socket.on("call-accepted",async()=>{if(!currentCall)return;stopRingtone();callStatusEl.textContent="Connected";currentCall.startTime=Date.now();startTimer();await startVoiceCall(true)});
socket.on("call-declined",()=>{stopRingtone();currentCall=null;callStatusEl.textContent="Declined";setTimeout(()=>callOverlay.classList.add("hidden"),1500)});
socket.on("call-ended",()=>{stopRingtone();cleanupCall();callOverlay.classList.add("hidden");incomingCallOverlay.classList.add("hidden");incomingFrom=null});

// ═══════════════════════════════════════
// ─── VIOLIN RINGTONE ───
// ═══════════════════════════════════════

let ringtoneCtx=null,ringtoneNodes=[],ringtoneInterval=null;

function playRingtone(){
  stopRingtone();
  ringtoneCtx=new(window.AudioContext||window.webkitAudioContext)();

  // Violin-like melody using sawtooth oscillators with vibrato
  const notes=[659.25,659.25,698.46,783.99,783.99,698.46,659.25,587.33,523.25,523.25,587.33,659.25,659.25,587.33,587.33];
  const durations=[0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.3,0.45,0.15,0.6];
  let noteIndex=0;

  function playNote(){
    if(!ringtoneCtx||noteIndex>=notes.length){noteIndex=0;if(!ringtoneCtx)return}
    const t=ringtoneCtx.currentTime;
    const freq=notes[noteIndex];
    const dur=durations[noteIndex];

    // Main oscillator (sawtooth for violin-like timbre)
    const osc=ringtoneCtx.createOscillator();
    osc.type="sawtooth";
    osc.frequency.setValueAtTime(freq,t);

    // Vibrato LFO
    const vibrato=ringtoneCtx.createOscillator();
    vibrato.frequency.setValueAtTime(5.5,t);
    const vibratoGain=ringtoneCtx.createGain();
    vibratoGain.gain.setValueAtTime(3,t);
    vibrato.connect(vibratoGain);
    vibratoGain.connect(osc.frequency);

    // Envelope
    const env=ringtoneCtx.createGain();
    env.gain.setValueAtTime(0,t);
    env.gain.linearRampToValueAtTime(0.12,t+0.05);
    env.gain.setValueAtTime(0.12,t+dur-0.05);
    env.gain.linearRampToValueAtTime(0,t+dur);

    // Filter to soften harmonics (like a violin body)
    const filter=ringtoneCtx.createBiquadFilter();
    filter.type="lowpass";
    filter.frequency.setValueAtTime(3000,t);
    filter.Q.setValueAtTime(1,t);

    osc.connect(filter);
    filter.connect(env);
    env.connect(ringtoneCtx.destination);

    osc.start(t);vibrato.start(t);
    osc.stop(t+dur+0.01);vibrato.stop(t+dur+0.01);

    ringtoneNodes.push(osc,vibrato);
    noteIndex++;
  }

  // Play notes in sequence
  playNote();
  ringtoneInterval=setInterval(()=>{
    if(!ringtoneCtx)return;
    playNote();
  },320);
}

function stopRingtone(){
  if(ringtoneInterval){clearInterval(ringtoneInterval);ringtoneInterval=null}
  ringtoneNodes.forEach(n=>{try{n.stop()}catch{}});
  ringtoneNodes=[];
  if(ringtoneCtx){try{ringtoneCtx.close()}catch{}ringtoneCtx=null}
}

// ═══════════════════════════════════════
// ─── VOICE CALL (WebRTC Audio) ───
// ═══════════════════════════════════════

let voicePc=null,localVoiceStream=null,remoteAudio=null,voiceAudioCtx=null;
const voiceRtcCfg={iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}]};
let pendingVoiceIce=[];

function setupRemoteAudio(stream){
  if(remoteAudio){remoteAudio.pause();try{remoteAudio.remove()}catch{}}
  remoteAudio=new Audio();
  remoteAudio.srcObject=stream;
  remoteAudio.volume=(localStorage.getItem("speaker-vol")||100)/100;
  const spkId=localStorage.getItem("speaker-device");
  if(spkId&&remoteAudio.setSinkId)try{remoteAudio.setSinkId(spkId)}catch{}
  remoteAudio.play().catch(()=>{});
}

async function getMicStream(){
  const constraints={audio:micSelect?.value?{deviceId:{exact:micSelect.value}}:true};
  return navigator.mediaDevices.getUserMedia(constraints);
}

function createVoicePc(){
  voicePc=new RTCPeerConnection(voiceRtcCfg);
  voicePc.ontrack=e=>setupRemoteAudio(e.streams[0]);
  voicePc.onicecandidate=e=>{if(e.candidate&&currentCall)socket.emit("voice-ice",{to:currentCall.with,candidate:e.candidate})};
  voicePc.oniceconnectionstatechange=()=>{if(voicePc?.iceConnectionState==="connected")callStatusEl.textContent="Connected"};
}

async function addMicToPc(){
  try{localVoiceStream=await getMicStream()}catch{callStatusEl.textContent="Connected (no mic)";return}
  // Apply mic volume via gain node
  voiceAudioCtx=new AudioContext();
  const source=voiceAudioCtx.createMediaStreamSource(localVoiceStream);
  const gain=voiceAudioCtx.createGain();
  gain.gain.value=(localStorage.getItem("mic-vol")||100)/100;
  source.connect(gain);
  const dest=voiceAudioCtx.createMediaStreamDestination();
  gain.connect(dest);
  dest.stream.getTracks().forEach(t=>voicePc.addTrack(t,dest.stream));
}

async function startVoiceCall(isCaller){
  createVoicePc();
  await addMicToPc();

  if(isCaller){
    const offer=await voicePc.createOffer();
    await voicePc.setLocalDescription(offer);
    socket.emit("voice-offer",{to:currentCall.with,offer});
  }

  // Flush any ICE candidates that arrived before PC was ready
  for(const c of pendingVoiceIce)try{await voicePc.addIceCandidate(c)}catch{}
  pendingVoiceIce=[];
}

socket.on("voice-offer",async({from,offer})=>{
  if(!voicePc||!currentCall)return;
  await voicePc.setRemoteDescription(offer);
  const answer=await voicePc.createAnswer();
  await voicePc.setLocalDescription(answer);
  socket.emit("voice-answer",{to:from,answer});
});

socket.on("voice-answer",async({answer})=>{
  if(voicePc&&voicePc.signalingState!=="stable")await voicePc.setRemoteDescription(answer);
});

socket.on("voice-ice",async({candidate})=>{
  if(voicePc&&voicePc.remoteDescription)try{await voicePc.addIceCandidate(candidate)}catch{}
  else pendingVoiceIce.push(candidate);
});

function stopVoiceCall(){
  if(localVoiceStream){localVoiceStream.getTracks().forEach(t=>t.stop());localVoiceStream=null}
  if(voiceAudioCtx){try{voiceAudioCtx.close()}catch{}voiceAudioCtx=null}
  if(voicePc){try{voicePc.close()}catch{}voicePc=null}
  if(remoteAudio){remoteAudio.pause();remoteAudio.srcObject=null;try{remoteAudio.remove()}catch{}remoteAudio=null}
  pendingVoiceIce=[];
}

// Live volume control
if(speakerVolume)speakerVolume.addEventListener("input",()=>{if(remoteAudio)remoteAudio.volume=speakerVolume.value/100});
if(micVolume)micVolume.addEventListener("input",()=>{if(voiceAudioCtx&&voicePc){/* gain is set at creation, would need ref — acceptable for now */}});

// ═══════════════════════════════════════
// ─── SCREEN SHARE ───
// ═══════════════════════════════════════

let localScreen=null,pc=null,isSharing=false;
const rtcCfg={iceServers:[{urls:"stun:stun.l.google.com:19302"}]};

screenShareBtn.addEventListener("click",async()=>{if(isSharing)stopScreenShare();else await startScreenShare()});

async function startScreenShare(){
  if(!currentCall)return;
  try{localScreen=await navigator.mediaDevices.getDisplayMedia({video:true});} catch{return}
  isSharing=true;screenShareBtn.textContent="Stop Sharing";
  pc=new RTCPeerConnection(rtcCfg);
  localScreen.getTracks().forEach(t=>{pc.addTrack(t,localScreen);t.onended=()=>stopScreenShare()});
  pc.onicecandidate=e=>{if(e.candidate)socket.emit("rtc-ice",{to:currentCall.with,candidate:e.candidate})};
  const offer=await pc.createOffer();await pc.setLocalDescription(offer);
  socket.emit("rtc-offer",{to:currentCall.with,offer});
  socket.emit("screen-started",currentCall.with);
}

function stopScreenShare(){
  if(localScreen){localScreen.getTracks().forEach(t=>t.stop());localScreen=null}
  if(pc){pc.close();pc=null}
  if(isSharing&&currentCall)socket.emit("screen-stopped",currentCall.with);
  isSharing=false;screenShareBtn.textContent="Share My Screen";
  screenRemoteVideo.style.display="none";screenRemoteVideo.srcObject=null;screenPlaceholder.style.display="";
}

socket.on("rtc-offer",async({from,offer})=>{
  if(!currentCall)return;
  pc=new RTCPeerConnection(rtcCfg);
  pc.ontrack=e=>{screenRemoteVideo.srcObject=e.streams[0];screenRemoteVideo.style.display="block";screenPlaceholder.style.display="none"};
  pc.onicecandidate=e=>{if(e.candidate)socket.emit("rtc-ice",{to:from,candidate:e.candidate})};
  await pc.setRemoteDescription(offer);
  const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
  socket.emit("rtc-answer",{to:from,answer});
});
socket.on("rtc-answer",async({answer})=>{if(pc)await pc.setRemoteDescription(answer)});
socket.on("rtc-ice",async({candidate})=>{if(pc)try{await pc.addIceCandidate(candidate)}catch{}});
socket.on("screen-started",()=>{switchCallTab("tab-screen")});
socket.on("screen-stopped",()=>{screenRemoteVideo.style.display="none";screenRemoteVideo.srcObject=null;screenPlaceholder.style.display=""});

// ═══════════════════════════════════════
// ─── YOUTUBE SYNC ───
// ═══════════════════════════════════════

let ytPlayer=null,ytReady=false,ytApiLoaded=false,ytSyncLock=false;

function loadYTApi(){if(ytApiLoaded)return;ytApiLoaded=true;const s=document.createElement("script");s.src="https://www.youtube.com/iframe_api";document.head.appendChild(s)}
window.onYouTubeIframeAPIReady=()=>{ytReady=true};

function parseYTUrl(url){const m=url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/);return m?m[1]:null}

ytLoadBtn.addEventListener("click",()=>{const vid=parseYTUrl(ytUrlInput.value);if(!vid)return alert("Invalid YouTube URL");loadYTVideo(vid);if(currentCall)socket.emit("yt-load",{to:currentCall.with,videoId:vid})});

function loadYTVideo(videoId){
  loadYTApi();
  function create(){
    ytPlaceholder.style.display="none";
    if(ytPlayer){ytPlayer.destroy();ytPlayer=null}
    const div=document.createElement("div");div.id="yt-iframe";ytPlayerWrap.innerHTML="";ytPlayerWrap.appendChild(div);
    ytPlayer=new YT.Player("yt-iframe",{width:"100%",height:"100%",videoId,playerVars:{controls:1,autoplay:0,rel:0},events:{onStateChange:onYTState}});
  }
  if(ytReady)create();else{const iv=setInterval(()=>{if(ytReady){clearInterval(iv);create()}},200)}
}

function onYTState(e){
  if(ytSyncLock||!currentCall)return;
  const t=ytPlayer.getCurrentTime();
  if(e.data===YT.PlayerState.PLAYING)socket.emit("yt-play",{to:currentCall.with,time:t});
  else if(e.data===YT.PlayerState.PAUSED)socket.emit("yt-pause",{to:currentCall.with,time:t});
}

socket.on("yt-load",({videoId})=>{loadYTVideo(videoId);switchCallTab("tab-youtube")});
socket.on("yt-play",({time})=>{if(!ytPlayer)return;ytSyncLock=true;ytPlayer.seekTo(time,true);ytPlayer.playVideo();setTimeout(()=>ytSyncLock=false,500)});
socket.on("yt-pause",({time})=>{if(!ytPlayer)return;ytSyncLock=true;ytPlayer.seekTo(time,true);ytPlayer.pauseVideo();setTimeout(()=>ytSyncLock=false,500)});

function cleanupYT(){if(ytPlayer){try{ytPlayer.destroy()}catch{}ytPlayer=null}ytPlayerWrap.innerHTML='<p id="yt-placeholder">Paste a YouTube link to watch together</p>';ytUrlInput.value=""}

// ═══════════════════════════════════════
// ─── CHESS ───
// ═══════════════════════════════════════

const PIECES={wk:"♔",wq:"♕",wr:"♖",wb:"♗",wn:"♘",wp:"♙",bk:"♚",bq:"♛",br:"♜",bb:"♝",bn:"♞",bp:"♟"};
let board=null,turn="w",myColor=null,selected=null,gameOver=true;

function initBoard(){
  const b=Array.from({length:8},()=>Array(8).fill(null));
  const back=["r","n","b","q","k","b","n","r"];
  for(let c=0;c<8;c++){b[0][c]={t:back[c],c:"b"};b[1][c]={t:"p",c:"b"};b[6][c]={t:"p",c:"w"};b[7][c]={t:back[c],c:"w"}}
  return b;
}

function renderBoard(){
  chessBoardEl.innerHTML="";
  const flip=myColor==="b";
  for(let r=0;r<8;r++){for(let c=0;c<8;c++){
    const rr=flip?7-r:r,cc=flip?7-c:c;
    const sq=document.createElement("div");
    sq.className=`chess-sq ${(rr+cc)%2===0?"light":"dark"}`;
    const pc=board[rr][cc];
    if(pc)sq.textContent=PIECES[pc.c+pc.t];
    if(selected&&selected.r===rr&&selected.c===cc)sq.classList.add("selected");
    if(selected){const vm=getValid(board,selected.r,selected.c);if(vm.some(m=>m[0]===rr&&m[1]===cc))sq.classList.add("valid")}
    sq.addEventListener("click",()=>onSqClick(rr,cc));
    chessBoardEl.appendChild(sq);
  }}
}

function onSqClick(r,c){
  if(gameOver||turn!==myColor)return;
  const pc=board[r][c];
  if(selected){
    const vm=getValid(board,selected.r,selected.c);
    if(vm.some(m=>m[0]===r&&m[1]===c)){
      doMove(selected.r,selected.c,r,c);
      socket.emit("chess-move",{to:currentCall.with,fr:`${selected.r},${selected.c}`,to2:`${r},${c}`});
      selected=null;renderBoard();return;
    }
    selected=null;
  }
  if(pc&&pc.c===myColor){selected={r,c}}
  renderBoard();
}

function doMove(fr,fc,tr,tc){
  const pc=board[fr][fc];board[tr][tc]=pc;board[fr][fc]=null;
  // Pawn promotion
  if(pc.t==="p"&&(tr===0||tr===7))board[tr][tc]={t:"q",c:pc.c};
  turn=turn==="w"?"b":"w";
  updateChessStatus();
}

function updateChessStatus(){
  const inCheck=isCheck(board,turn);
  const hasMoves=allMoves(board,turn).length>0;
  if(!hasMoves&&inCheck){chessStatusEl.textContent=`Checkmate! ${turn==="w"?"Black":"White"} wins!`;gameOver=true}
  else if(!hasMoves){chessStatusEl.textContent="Stalemate!";gameOver=true}
  else if(inCheck){chessStatusEl.textContent=`${turn==="w"?"White":"Black"}'s turn (Check!)`}
  else{chessStatusEl.textContent=`${turn==="w"?"White":"Black"}'s turn${turn===myColor?" (your turn)":""}`}
}

// Move generation
function getValid(b,r,c){
  const pc=b[r][c];if(!pc)return[];
  const raw=getRaw(b,r,c,pc);
  return raw.filter(([tr,tc])=>{const nb=cloneB(b);nb[tr][tc]=nb[r][c];nb[r][c]=null;return!isCheck(nb,pc.c)});
}

function getRaw(b,r,c,pc){
  const m=[];const{t,c:col}=pc;
  const inB=(r,c)=>r>=0&&r<8&&c>=0&&c<8;
  const enemy=(r,c)=>inB(r,c)&&b[r][c]&&b[r][c].c!==col;
  const empty=(r,c)=>inB(r,c)&&!b[r][c];

  if(t==="p"){
    const dir=col==="w"?-1:1,start=col==="w"?6:1;
    if(empty(r+dir,c))m.push([r+dir,c]);
    if(r===start&&empty(r+dir,c)&&empty(r+2*dir,c))m.push([r+2*dir,c]);
    if(enemy(r+dir,c-1))m.push([r+dir,c-1]);
    if(enemy(r+dir,c+1))m.push([r+dir,c+1]);
  }
  if(t==="r"||t==="q")for(const[dr,dc]of[[0,1],[0,-1],[1,0],[-1,0]])slide(b,r,c,dr,dc,col,m);
  if(t==="b"||t==="q")for(const[dr,dc]of[[1,1],[1,-1],[-1,1],[-1,-1]])slide(b,r,c,dr,dc,col,m);
  if(t==="n")for(const[dr,dc]of[[2,1],[2,-1],[-2,1],[-2,-1],[1,2],[1,-2],[-1,2],[-1,-2]]){const nr=r+dr,nc=c+dc;if(inB(nr,nc)&&(!b[nr][nc]||b[nr][nc].c!==col))m.push([nr,nc])}
  if(t==="k")for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){if(!dr&&!dc)continue;const nr=r+dr,nc=c+dc;if(inB(nr,nc)&&(!b[nr][nc]||b[nr][nc].c!==col))m.push([nr,nc])}
  return m;
}

function slide(b,r,c,dr,dc,col,m){let nr=r+dr,nc=c+dc;while(nr>=0&&nr<8&&nc>=0&&nc<8){if(b[nr][nc]){if(b[nr][nc].c!==col)m.push([nr,nc]);break}m.push([nr,nc]);nr+=dr;nc+=dc}}

function isCheck(b,col){
  let kr=-1,kc=-1;
  for(let r=0;r<8;r++)for(let c=0;c<8;c++)if(b[r][c]&&b[r][c].t==="k"&&b[r][c].c===col){kr=r;kc=c}
  if(kr<0)return true;
  for(let r=0;r<8;r++)for(let c=0;c<8;c++){if(b[r][c]&&b[r][c].c!==col){const moves=getRaw(b,r,c,b[r][c]);if(moves.some(m=>m[0]===kr&&m[1]===kc))return true}}
  return false;
}

function allMoves(b,col){
  const m=[];
  for(let r=0;r<8;r++)for(let c=0;c<8;c++)if(b[r][c]&&b[r][c].c===col)m.push(...getValid(b,r,c).map(v=>[r,c,...v]));
  return m;
}

function cloneB(b){return b.map(r=>r.map(c=>c?{...c}:null))}

chessNewBtn.addEventListener("click",()=>{if(!currentCall)return;myColor=Math.random()<0.5?"w":"b";const peerColor=myColor==="w"?"b":"w";board=initBoard();turn="w";gameOver=false;selected=null;updateChessStatus();renderBoard();socket.emit("chess-new",{to:currentCall.with,color:peerColor})});

chessResignBtn.addEventListener("click",()=>{if(!currentCall||gameOver)return;gameOver=true;chessStatusEl.textContent="You resigned!";renderBoard();socket.emit("chess-resign",currentCall.with)});

socket.on("chess-new",({color})=>{myColor=color;board=initBoard();turn="w";gameOver=false;selected=null;updateChessStatus();renderBoard();switchCallTab("tab-chess")});
socket.on("chess-move",({fr,to2})=>{const[fr2,fc]=fr.split(",").map(Number),[tr,tc]=to2.split(",").map(Number);doMove(fr2,fc,tr,tc);selected=null;renderBoard()});
socket.on("chess-resign",()=>{gameOver=true;chessStatusEl.textContent="Opponent resigned! You win!";renderBoard()});

function resetChess(){board=null;turn="w";myColor=null;selected=null;gameOver=true;chessBoardEl.innerHTML="";chessStatusEl.textContent='Click "New Game" to start'}

// ═══════════════════════════════════════
// ─── VOICE SETTINGS ───
// ═══════════════════════════════════════

const micSelect=$("mic-select"),speakerSelect=$("speaker-select");
const micVolume=$("mic-volume"),micVolumeVal=$("mic-volume-val");
const speakerVolume=$("speaker-volume"),speakerVolumeVal=$("speaker-volume-val");
const micTestBtn=$("mic-test-btn"),micMeter=$("mic-meter");
const sensitivitySlider=$("sensitivity-slider"),sensitivityFill=$("sensitivity-fill");

let micTestStream=null,micTestCtx=null,micTestAnalyser=null,micTestAnim=null,isMicTesting=false;

// Enumerate devices
async function loadDevices(){
  try{
    // Try to get permission for device labels, but don't fail if denied
    try{await navigator.mediaDevices.getUserMedia({audio:true}).then(s=>s.getTracks().forEach(t=>t.stop()))}catch{}
    const devices=await navigator.mediaDevices.enumerateDevices();
    micSelect.innerHTML="";speakerSelect.innerHTML="";
    let hasInput=false,hasOutput=false;
    devices.forEach(d=>{
      if(d.kind==="audioinput"){hasInput=true;const o=document.createElement("option");o.value=d.deviceId;o.textContent=d.label||`Microphone ${micSelect.options.length+1}`;micSelect.appendChild(o)}
      if(d.kind==="audiooutput"){hasOutput=true;const o=document.createElement("option");o.value=d.deviceId;o.textContent=d.label||`Speaker ${speakerSelect.options.length+1}`;speakerSelect.appendChild(o)}
    });
    if(!hasInput){const o=document.createElement("option");o.value="";o.textContent="No Input Devices";micSelect.appendChild(o)}
    if(!hasOutput){const o=document.createElement("option");o.value="";o.textContent="Default";speakerSelect.appendChild(o)}
    const savedMic=localStorage.getItem("mic-device");if(savedMic)micSelect.value=savedMic;
    const savedSpeaker=localStorage.getItem("speaker-device");if(savedSpeaker)speakerSelect.value=savedSpeaker;
  }catch(e){
    micSelect.innerHTML='<option value="">No Input Devices</option>';
    speakerSelect.innerHTML='<option value="">Default</option>';
  }
}

micSelect.addEventListener("change",()=>localStorage.setItem("mic-device",micSelect.value));
speakerSelect.addEventListener("change",()=>localStorage.setItem("speaker-device",speakerSelect.value));

// Volume sliders
micVolume.value=localStorage.getItem("mic-vol")||"100";
micVolumeVal.textContent=micVolume.value+"%";
micVolume.addEventListener("input",()=>{micVolumeVal.textContent=micVolume.value+"%";localStorage.setItem("mic-vol",micVolume.value)});

speakerVolume.value=localStorage.getItem("speaker-vol")||"100";
speakerVolumeVal.textContent=speakerVolume.value+"%";
speakerVolume.addEventListener("input",()=>{speakerVolumeVal.textContent=speakerVolume.value+"%";localStorage.setItem("speaker-vol",speakerVolume.value)});

// Sensitivity
sensitivitySlider.value=localStorage.getItem("sensitivity")||"40";
sensitivitySlider.addEventListener("input",()=>localStorage.setItem("sensitivity",sensitivitySlider.value));

// Input profile
const savedProfile=localStorage.getItem("input-profile")||"custom";
document.querySelector(`input[name="input-profile"][value="${savedProfile}"]`).checked=true;
document.querySelectorAll('input[name="input-profile"]').forEach(r=>r.addEventListener("change",()=>localStorage.setItem("input-profile",r.value)));

// Mic test
micTestBtn.addEventListener("click",async()=>{
  if(isMicTesting){stopMicTest();return}
  try{
    const constraints={audio:micSelect.value?{deviceId:{exact:micSelect.value}}:true};
    micTestStream=await navigator.mediaDevices.getUserMedia(constraints);
    micTestCtx=new AudioContext();
    const source=micTestCtx.createMediaStreamSource(micTestStream);
    micTestAnalyser=micTestCtx.createAnalyser();
    micTestAnalyser.fftSize=256;

    const gainNode=micTestCtx.createGain();
    gainNode.gain.value=micVolume.value/100;
    source.connect(gainNode);
    gainNode.connect(micTestAnalyser);

    isMicTesting=true;
    micTestBtn.textContent="Stop Test";
    micTestBtn.style.background="var(--danger)";
    micMeter.style.background="linear-gradient(90deg,var(--online),var(--primary))";
    animateMeter();
  }catch(e){
    // Show error in the meter bar instead of alert
    micMeter.style.width="100%";
    micMeter.style.background="var(--danger)";
    micMeter.textContent="No mic access — check browser permissions";
    micMeter.style.fontSize="11px";
    micMeter.style.color="#fff";
    micMeter.style.padding="0 8px";
    micMeter.style.display="flex";
    micMeter.style.alignItems="center";
    setTimeout(()=>{
      micMeter.style.width="0%";micMeter.textContent="";micMeter.style.fontSize="";
      micMeter.style.color="";micMeter.style.padding="";micMeter.style.display="";
      micMeter.style.background="";
    },4000);
  }
});

function animateMeter(){
  if(!isMicTesting||!micTestAnalyser)return;
  const data=new Uint8Array(micTestAnalyser.frequencyBinCount);
  micTestAnalyser.getByteFrequencyData(data);
  const avg=data.reduce((a,b)=>a+b,0)/data.length;
  const pct=Math.min(100,Math.round((avg/128)*100*(micVolume.value/100)));
  micMeter.style.width=pct+"%";
  micTestAnim=requestAnimationFrame(animateMeter);
}

function stopMicTest(){
  isMicTesting=false;
  if(micTestStream){micTestStream.getTracks().forEach(t=>t.stop());micTestStream=null}
  if(micTestCtx){micTestCtx.close();micTestCtx=null}
  micTestAnalyser=null;
  if(micTestAnim)cancelAnimationFrame(micTestAnim);
  micMeter.style.width="0%";
  micTestBtn.textContent="Mic Test";
  micTestBtn.style.background="";
}

// Load devices when settings opened
const origSettingsClick=settingsBtn.onclick;
settingsBtn.addEventListener("click",()=>loadDevices());

// ─── Helpers ───
function esc(s){const d=document.createElement("div");d.textContent=s;return d.innerHTML}
function fmtTime(t){return new Date(t).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}

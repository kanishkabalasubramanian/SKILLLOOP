import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs,
  addDoc, onSnapshot, serverTimestamp, orderBy, limit, runTransaction
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyD08D27VyDZlPb67L2ZOQOvSWnxQ8dbogM",
  authDomain: "skillloop-2721a.firebaseapp.com",
  projectId: "skillloop-2721a",
  storageBucket: "skillloop-2721a.firebasestorage.app",
  messagingSenderId: "312663875718",
  appId: "1:312663875718:web:1661f2862db141fdee3107",
  measurementId: "G-X8PT38J1RB"
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app), db = getFirestore(app);

let currentUser = null, myProfile = {}, activeChatId = null, activeChatPartner = null;
let stopMessages = null, stopMeetings = null, allConnections = [], publicStudents = [];

const $ = id => document.getElementById(id);

const safe = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));

const initials = name => (name || "S").trim().charAt(0).toUpperCase();

function notify(message, type="success") {
  const n=$("notice");
  n.textContent=message;
  n.className=`notice show ${type}`;
  window.scrollTo({top:0,behavior:"smooth"});
  setTimeout(()=>n.classList.remove("show"),4500);
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

function chips(items) {
  return list(items).slice(0,7).map(x=>`<span class="chip">${safe(x)}</span>`).join("");
}

function levelFor(credits) {
  return credits>=5000?"Platinum":credits>=500?"Gold":credits>=50?"Silver":"Starter";
}

function chatId(a,b) {
  return [a,b].sort().join("_");
}

function showView(name) {
  document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id===`view-${name}`));
  document.querySelectorAll(".nav-item[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===name));

  const titles={
    overview:"Your learning space",
    explore:"Explore students",
    connections:"Your connections",
    messages:"Private messages",
    meetings:"Meetings & sessions",
    leaderboard:"Community leaderboard",
    profile:"My profile"
  };

  $("pageTitle").textContent=titles[name]||"SKILLLOOP";

  if(name==="explore") loadExplore();
  if(name==="connections") loadConnections();
  if(name==="messages") loadChatList();
  if(name==="meetings") loadMeetings();
  if(name==="leaderboard") loadLeaderboard();
}

document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.go)));

$("logoutBtn").addEventListener("click",async()=>{
  await signOut(auth);
  location.href="index.html";
});

$("modalClose").addEventListener("click",closeModal);
$("modal").addEventListener("click",e=>{
  if(e.target===$("modal"))closeModal();
});

function openModal(html) {
  $("modalContent").innerHTML=html;
  $("modal").classList.add("show");
}

function closeModal() {
  $("modal").classList.remove("show");
  $("modalContent").innerHTML="";
}

function personCard(p, actions="") {
  const teach=list(p.skillsToTeach), learn=list(p.skillsToLearn);

  return `<article class="person-card">
    <span class="avatar">${safe(initials(p.fullName))}</span>
    <div class="person-info">
      <h3>${safe(p.fullName||"Student")}</h3>
      <p>${safe(p.college||"College not added")} · ${safe(p.experience||"Beginner")}</p>
      <p>${safe(p.bio||"Student learning and sharing skills.")}</p>
      ${teach.length?`<small class="muted">TEACHES</small><div class="chips">${chips(teach)}</div>`:""}
      ${learn.length?`<small class="muted">WANTS TO LEARN</small><div class="chips">${chips(learn)}</div>`:""}
      <div class="person-actions">
        ${actions}
        <button class="small-btn danger" data-report="${safe(p.uid)}" data-name="${safe(p.fullName)}">Report</button>
      </div>
    </div>
  </article>`;
}

function wireReports(root=document) {
  root.querySelectorAll("[data-report]").forEach(b=>b.addEventListener("click",()=>reportUser(b.dataset.report,b.dataset.name)));
}

async function reportUser(uid,name) {
  if(!uid||uid===currentUser.uid)return;

  openModal(`
    <h2>Report ${safe(name)}</h2>
    <p>Tell us why you are reporting this account.</p>
    <label>Reason
      <select id="reportReason">
        <option>Inappropriate behaviour</option>
        <option>Spam or misleading profile</option>
        <option>Harassment</option>
        <option>Other safety concern</option>
      </select>
    </label>
    <label>Details
      <textarea id="reportDetails" rows="3" maxlength="500" placeholder="Optional details"></textarea>
    </label>
    <button class="btn" id="submitReport">Submit report</button>
  `);

  $("submitReport").onclick=async()=>{
    try {
      await addDoc(collection(db,"reports"),{
        reporterId:currentUser.uid,
        reportedUserId:uid,
        reason:$("reportReason").value,
        details:$("reportDetails").value.trim(),
        status:"open",
        createdAt:serverTimestamp()
      });

      closeModal();
      notify("Report submitted. Thank you for helping keep the community safe.");
    } catch(e) {
      notify(e.message,"error");
    }
  };
}

async function ensurePublicProfile() {
  const ref=doc(db,"students",currentUser.uid);
  const snap=await getDoc(ref);

  if(!snap.exists())throw new Error("Your student profile was not found. Please register again.");

  myProfile=snap.data();

  const publicData={
    uid:currentUser.uid,
    fullName:myProfile.fullName||currentUser.displayName||"Student",
    college:myProfile.college||"",
    bio:myProfile.bio||"",
    experience:myProfile.experience||"Beginner",
    skillsToTeach:list(myProfile.skillsToTeach),
    skillsToLearn:list(myProfile.skillsToLearn),
    availability:myProfile.availability||"",
    credits:Number(myProfile.credits||0),
    level:levelFor(Number(myProfile.credits||0)),
    updatedAt:serverTimestamp()
  };

  await setDoc(doc(db,"publicProfiles",currentUser.uid),publicData,{merge:true});
  renderProfile();
}

function renderProfile() {
  const name=myProfile.fullName||currentUser.displayName||"Student";

  $("sideName").textContent=name;
  $("topName").textContent=name;
  $("sideCollege").textContent=myProfile.college||"College not added";

  $("sideAvatar").textContent=initials(name);
  $("topAvatar").textContent=initials(name);

  $("creditCount").textContent=myProfile.credits||0;
  $("levelCount").textContent=levelFor(Number(myProfile.credits||0));

  const c=Number(myProfile.credits||0);
  const next=c<50?`${50-c} credits to Silver`:c<500?`${500-c} credits to Gold`:c<5000?`${5000-c} credits to Platinum`:"Top achievement unlocked";

  $("nextLevel").textContent=next;
  $("teachCount").textContent=list(myProfile.skillsToTeach).length;
  $("learnCount").textContent=list(myProfile.skillsToLearn).length;

  $("profileFullName").value=myProfile.fullName||"";
  $("profileCollege").value=myProfile.college||"";
  $("profileExperience").value=myProfile.experience||"Beginner";
  $("profileAvailability").value=myProfile.availability||"";
  $("profileBio").value=myProfile.bio||"";
  $("skillsTeach").value=list(myProfile.skillsToTeach).join(", ");
  $("skillsLearn").value=list(myProfile.skillsToLearn).join(", ");
}

$("profileForm").addEventListener("submit",async e=>{
  e.preventDefault();

  const data={
    fullName:$("profileFullName").value.trim(),
    college:$("profileCollege").value.trim(),
    experience:$("profileExperience").value,
    availability:$("profileAvailability").value.trim(),
    bio:$("profileBio").value.trim(),
    skillsToTeach:$("skillsTeach").value.split(",").map(x=>x.trim()).filter(Boolean).slice(0,20),
    skillsToLearn:$("skillsLearn").value.split(",").map(x=>x.trim()).filter(Boolean).slice(0,20)
  };

  try {
    await updateDoc(doc(db,"students",currentUser.uid),data);
    myProfile={...myProfile,...data};
    await ensurePublicProfile();
    notify("Profile updated successfully.");
  } catch(e) {
    notify(e.message,"error");
  }
});

async function loadExplore() {
  $("studentResults").innerHTML='<div class="empty-state">Loading students...</div>';

  try {
    const snap=await getDocs(query(collection(db,"publicProfiles"),limit(100)));
    publicStudents=snap.docs.map(d=>d.data()).filter(p=>p.uid!==currentUser.uid);
    renderExplore();
  } catch(e) {
    $("studentResults").innerHTML=`<div class="empty-state">Could not load students: ${safe(e.message)}</div>`;
  }
}

function renderExplore() {
  const term=$("studentSearch").value.trim().toLowerCase();
  const mode=$("searchMode").value;

  const matches=publicStudents.filter(p=>{
    const hay=[p.fullName,p.college,...list(p.skillsToTeach),...list(p.skillsToLearn)].join(" ").toLowerCase();

    if(term&&!hay.includes(term))return false;
    if(mode==="teach"&&term&&!list(p.skillsToTeach).join(" ").toLowerCase().includes(term))return false;
    if(mode==="learn"&&term&&!list(p.skillsToLearn).join(" ").toLowerCase().includes(term))return false;

    return true;
  });

  $("studentResults").innerHTML=matches.length
    ?matches.map(p=>personCard(p,`<button class="small-btn primary" data-connect="${safe(p.uid)}">Connect</button>`)).join("")
    :'<div class="empty-state">No matching students yet. Try another skill or search term.</div>';

  $("studentResults").querySelectorAll("[data-connect]").forEach(b=>b.onclick=()=>sendConnection(b.dataset.connect));
  wireReports($("studentResults"));
}

$("searchBtn").onclick=renderExplore;
$("studentSearch").addEventListener("keydown",e=>{if(e.key==="Enter")renderExplore();});
$("searchMode").onchange=renderExplore;

async function sendConnection(targetId) {
  try {
    const id=`${currentUser.uid}_${targetId}`;
    const reverse=`${targetId}_${currentUser.uid}`;

    const [a,b]=await Promise.all([
      getDoc(doc(db,"connections",id)),
      getDoc(doc(db,"connections",reverse))
    ]);

    if(a.exists()||b.exists()) {
      notify("A connection request already exists.","error");
      return;
    }

    await setDoc(doc(db,"connections",id),{
      from:currentUser.uid,
      to:targetId,
      status:"pending",
      createdAt:serverTimestamp()
    });

    notify("Connection request sent.");
  } catch(e) {
    notify(e.message,"error");
  }
}

async function loadConnections() {
  const snap=await getDocs(query(collection(db,"connections"),where("from","==",currentUser.uid)));
  const snap2=await getDocs(query(collection(db,"connections"),where("to","==",currentUser.uid)));

  const rows=[
    ...snap.docs.map(d=>({id:d.id,...d.data()})),
    ...snap2.docs.map(d=>({id:d.id,...d.data()}))
  ];

  allConnections=rows;

  const ids=[...new Set(rows.map(r=>r.from===currentUser.uid?r.to:r.from))];

  const profs=await Promise.all(ids.map(async id=>(await getDoc(doc(db,"publicProfiles",id))).data()));
  const byId=Object.fromEntries(profs.filter(Boolean).map(p=>[p.uid,p]));

  const received=rows.filter(r=>r.to===currentUser.uid&&r.status==="pending");
  const sent=rows.filter(r=>r.from===currentUser.uid&&r.status==="pending");
  const accepted=rows.filter(r=>r.status==="accepted");

  const render=(items,kind)=>items.length?items.map(r=>{
    const uid=r.from===currentUser.uid?r.to:r.from;
    const p=byId[uid]||{uid,fullName:"Student"};
    let act="";

    if(kind==="received")act=`<button class="small-btn primary" data-accept="${r.id}">Accept</button><button class="small-btn" data-reject="${r.id}">Decline</button>`;

    if(kind==="accepted")act=`<button class="small-btn primary" data-chat="${uid}">Message</button><button class="small-btn" data-meet="${uid}">Plan meeting</button><button class="small-btn danger" data-block="${uid}">Block</button>`;

    return personCard(p,act);
  }).join(""):'<div class="empty-state">Nothing here yet.</div>';

  $("receivedRequests").innerHTML=render(received,"received");
  $("sentRequests").innerHTML=render(sent,"sent");
  $("myConnections").innerHTML=render(accepted,"accepted");

  $("receivedRequests").querySelectorAll("[data-accept]").forEach(b=>b.onclick=()=>updateConnection(b.dataset.accept,"accepted"));
  $("receivedRequests").querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>updateConnection(b.dataset.reject,"rejected"));

  document.querySelectorAll("[data-chat]").forEach(b=>b.onclick=()=>{
    showView("messages");
    openChat(b.dataset.chat);
  });

  document.querySelectorAll("[data-meet]").forEach(b=>b.onclick=()=>{
    showView("meetings");
    $("meetingPartner").value=b.dataset.meet;
  });

  document.querySelectorAll("[data-block]").forEach(b=>b.onclick=()=>blockUser(b.dataset.block));

  wireReports($("view-connections"));
  fillMeetingPartners(accepted,byId);
}

async function updateConnection(id,status) {
  try {
    await updateDoc(doc(db,"connections",id),{status,updatedAt:serverTimestamp()});
    notify(status==="accepted"?"Connection accepted. Private chat is now available.":"Request declined.");
    loadConnections();
  } catch(e) {
    notify(e.message,"error");
  }
}

async function blockUser(uid) {
  if(!confirm("Block this student? They will be hidden from your discovery list."))return;

  try {
    await setDoc(doc(db,"blocks",`${currentUser.uid}_${uid}`),{
      blockerId:currentUser.uid,
      blockedUserId:uid,
      createdAt:serverTimestamp()
    });

    notify("Student blocked.");
    loadConnections();
  } catch(e) {
    notify(e.message,"error");
  }
}

async function getAccepted() {
  const a=await getDocs(query(collection(db,"connections"),where("from","==",currentUser.uid),where("status","==","accepted")));
  const b=await getDocs(query(collection(db,"connections"),where("to","==",currentUser.uid),where("status","==","accepted")));
  return [...a.docs,...b.docs].map(d=>({id:d.id,...d.data()}));
}

async function loadChatList() {
  const rows=await getAccepted();

  if(!rows.length) {
    $("chatList").innerHTML='<div class="empty-state">Accept a connection request to start messaging.</div>';
    return;
  }

  const ids=[...new Set(rows.map(r=>r.from===currentUser.uid?r.to:r.from))];

  const profs=await Promise.all(ids.map(async uid=>(await getDoc(doc(db,"publicProfiles",uid))).data()));

  $("chatList").innerHTML=profs.filter(Boolean).map(p=>`
    <div class="chat-person" data-open-chat="${safe(p.uid)}">
      <span class="avatar">${safe(initials(p.fullName))}</span>
      <div><b>${safe(p.fullName)}</b><small>${safe(p.college||"Student")}</small></div>
    </div>
  `).join("");

  $("chatList").querySelectorAll("[data-open-chat]").forEach(b=>b.onclick=()=>openChat(b.dataset.openChat));
}

async function openChat(uid) {
  if(!uid || uid===currentUser.uid)return;

  try {
    const accepted=await getAccepted();

    const isAccepted=accepted.some(r=>
      (r.from===currentUser.uid && r.to===uid) ||
      (r.to===currentUser.uid && r.from===uid)
    );

    if(!isAccepted) {
      notify("Chat is only available to accepted connections.","error");
      return;
    }

    const participants=[currentUser.uid,uid].sort();
    const id=participants.join("_");
    const chatRef=doc(db,"chats",id);
    const chatSnap=await getDoc(chatRef);

    if(!chatSnap.exists() || !Array.isArray(chatSnap.data().participants)) {
      await setDoc(chatRef,{
        participants,
        createdAt:serverTimestamp(),
        updatedAt:serverTimestamp()
      },{merge:true});
    } else {
      const saved=[...chatSnap.data().participants].sort();

      if(saved.length!==2 || saved[0]!==participants[0] || saved[1]!==participants[1]) {
        throw new Error("This chat record does not match these participants. Please contact support.");
      }
    }

    activeChatId=id;
    activeChatPartner=uid;

    const p=(await getDoc(doc(db,"publicProfiles",uid))).data();

    $("chatHeading").textContent=p?.fullName||"Connection";
    $("messageInput").disabled=false;
    $("sendMessageBtn").disabled=false;

    if(stopMessages)stopMessages();

    const q=query(collection(db,"chats",activeChatId,"messages"),orderBy("createdAt","asc"),limit(100));

    stopMessages=onSnapshot(q,s=>{
      $("messageList").innerHTML=s.docs.map(d=>{
        const m=d.data(),mine=m.senderId===currentUser.uid,dt=m.createdAt?.toDate?.();

        return `<div class="bubble ${mine?"mine":""}">${safe(m.text)}<time>${dt?dt.toLocaleString():"Sending..."}</time></div>`;
      }).join("");

      $("messageList").scrollTop=$("messageList").scrollHeight;
    },e=>notify(e.message,"error"));

  } catch(e) {
    notify(e.message,"error");
  }
}

$("messageForm").onsubmit=async e=>{
  e.preventDefault();

  const textValue=$("messageInput").value.trim();
  if(!textValue||!activeChatId)return;

  try {
    await addDoc(collection(db,"chats",activeChatId,"messages"),{
      senderId:currentUser.uid,
      text:textValue,
      createdAt:serverTimestamp()
    });

    $("messageInput").value="";
  } catch(e) {
    notify(e.message,"error");
  }
};
function fillMeetingPartners(rows,byId) {
  $("meetingPartner").innerHTML='<option value="">Choose a connection</option>'+rows.map(r=>{
    const uid=r.from===currentUser.uid?r.to:r.from;
    const p=byId[uid];
    return p?`<option value="${safe(uid)}">${safe(p.fullName)}</option>`:"";
  }).join("");
}

$("meetingDate").min=new Date().toISOString().slice(0,10);

$("meetingForm").onsubmit=async e=>{
  e.preventDefault();

  const partner=$("meetingPartner").value;
  const date=$("meetingDate").value;
  const time=$("meetingTime").value;
  const topic=$("meetingTopic").value.trim();

  if(!partner)return notify("Choose an accepted connection.","error");

  try {
    const room=`skillloop-${chatId(currentUser.uid,partner)}-${Date.now()}`;

    await addDoc(collection(db,"meetings"),{
      organizerId:currentUser.uid,
      participantId:partner,
      topic,
      date,
      time,
      status:"pending",
      room,
      createdAt:serverTimestamp(),
      confirmedBy:[]
    });

    notify("Meeting invitation sent.");
    $("meetingForm").reset();
    loadMeetings();
  } catch(e) {
    notify(e.message,"error");
  }
};

async function loadMeetings() {
  if(stopMeetings)stopMeetings();

  const a=query(collection(db,"meetings"),where("organizerId","==",currentUser.uid));
  const b=query(collection(db,"meetings"),where("participantId","==",currentUser.uid));

  const [s1,s2]=await Promise.all([getDocs(a),getDocs(b)]);

  const rows=[
    ...s1.docs.map(d=>({id:d.id,...d.data()})),
    ...s2.docs.map(d=>({id:d.id,...d.data()}))
  ].sort((x,y)=>(x.date+x.time).localeCompare(y.date+y.time));

  const ids=[...new Set(rows.map(r=>r.organizerId===currentUser.uid?r.participantId:r.organizerId))];

  const profs=await Promise.all(ids.map(async uid=>(await getDoc(doc(db,"publicProfiles",uid))).data()));

  const map=Object.fromEntries(profs.filter(Boolean).map(p=>[p.uid,p]));

  $("meetingList").innerHTML=rows.length?rows.map(m=>{
    const other=m.organizerId===currentUser.uid?m.participantId:m.organizerId;
    const name=map[other]?.fullName||"Student";
    const isInvite=m.participantId===currentUser.uid&&m.status==="pending";
    const done=m.status==="completed";

    return `<article class="meeting-item">
      <div>
        <h4>${safe(m.topic)} · ${safe(name)}</h4>
        <p>${safe(m.date)} at ${safe(m.time)} · ${safe(m.status)}</p>
        ${done?`<p>Confirmations: ${list(m.confirmedBy).length}/2</p>`:""}
      </div>
      <div class="meeting-actions">
        ${isInvite?`<button class="small-btn primary" data-meeting-accept="${m.id}">Accept</button><button class="small-btn" data-meeting-reject="${m.id}">Decline</button>`:""}
        ${m.status==="accepted"?`<button class="small-btn primary" data-join="${safe(m.room)}">Join session</button>${list(m.confirmedBy).includes(currentUser.uid)?'<span class="chip">You confirmed</span>':`<button class="small-btn" data-complete="${m.id}">Confirm completed</button>`}`:""}
        ${done&&list(m.confirmedBy).includes(currentUser.uid)?'<span class="chip">You confirmed</span>':""}
        ${done&&!list(m.confirmedBy).includes(currentUser.uid)?`<button class="small-btn primary" data-complete="${m.id}">Confirm completion</button>`:""}
      </div>
    </article>`;
 }).join("") : '<div class="empty-state">No meetings yet. Plan one with a connection.</div>';

$("meetingList").querySelectorAll("[data-meeting-accept]").forEach(b => {
    b.onclick = () => meetingStatus(b.dataset.meetingAccept, "accepted");
});

$("meetingList").querySelectorAll("[data-meeting-reject]").forEach(b => {
    b.onclick = () => meetingStatus(b.dataset.meetingReject, "rejected");
});

$("meetingList").querySelectorAll("[data-join]").forEach(b => {
    b.onclick = () => {
        window.open(
            `https://meet.jit.si/${encodeURIComponent(b.dataset.join)}`,
            "_blank",
            "noopener"
        );
    };
});

$("meetingList").querySelectorAll("[data-complete]").forEach(b => {
    b.onclick = () => confirmCompletion(b.dataset.complete);
});
}

async function meetingStatus(id,status) {
  try {
    await updateDoc(doc(db,"meetings",id),{status,updatedAt:serverTimestamp()});
    notify(`Meeting ${status}.`);
    loadMeetings();
  } catch(e) {
    notify(e.message,"error");
  }
}

async function confirmCompletion(id) {
  try {
    await runTransaction(db,async tx=>{
      const mref=doc(db,"meetings",id);
      const ms=await tx.get(mref);

      if(!ms.exists())throw new Error("Meeting not found.");

      const m=ms.data();

      if(m.status!=="accepted")throw new Error("This meeting is not awaiting completion confirmation.");
      if(![m.organizerId,m.participantId].includes(currentUser.uid))throw new Error("Not a participant.");

      const previous=list(m.confirmedBy);

      if(previous.includes(currentUser.uid))throw new Error("You have already confirmed this session.");

      const confirmed=[...new Set([...previous,currentUser.uid])];

      if(confirmed.length>2)throw new Error("Invalid meeting confirmation state.");

      if(confirmed.length===2) {
        tx.update(mref,{
          confirmedBy:confirmed,
          status:"completed",
          completedAt:serverTimestamp()
        });
      } else {
        tx.update(mref,{confirmedBy:confirmed});
      }
    });

    notify("Your confirmation was saved. Credit rewards are paused until secure server-side scoring is added.");
    loadMeetings();

  } catch(e) {
    notify(e.message,"error");
  }
}

async function loadLeaderboard() {
  try {
    const snap=await getDocs(query(collection(db,"publicProfiles"),orderBy("credits","desc"),limit(30)));

    $("leaderboardList").innerHTML=snap.docs.length?snap.docs.map((d,i)=>{
      const p=d.data();

      return `<div class="rank-item">
        <span class="rank">#${i+1}</span>
        <div class="rank-main">
          <b>${safe(p.fullName||"Student")}</b>
          <p>${safe(p.college||"")} · ${safe(levelFor(Number(p.credits||0)))}</p>
        </div>
        <span class="rank-credits">${Number(p.credits||0)} credits</span>
      </div>`;
    }).join(""):'<div class="empty-state">The leaderboard will appear as students earn credits.</div>';

  } catch(e) {
    $("leaderboardList").innerHTML=`<div class="empty-state">${safe(e.message)}</div>`;
  }
}
let stopConnectionNotifications = null;
let stopMeetingNotifications = null;

function setupSkillLoopUpgrades() {
  const topbar=document.querySelector(".topbar");

  if(topbar && !$("notificationArea")) {
    const area=document.createElement("div");
    area.id="notificationArea";

    area.innerHTML=`
      <button id="notificationButton" class="notification-button" type="button" aria-label="Notifications">
        🔔 <span id="notificationCount">0</span>
      </button>
      <div id="notificationPanel" class="notification-panel">
        <h3>Notifications</h3>
        <div id="notificationItems"><p>No new notifications.</p></div>
      </div>
    `;

    topbar.appendChild(area);

    $("notificationButton").onclick=()=>
      $("notificationPanel").classList.toggle("show");

    document.addEventListener("click",event=>{
      if(!area.contains(event.target)) {
        $("notificationPanel")?.classList.remove("show");
      }
    });
  }

  const overview=$("view-overview");

  if(overview && !$("achievementArea")) {
    const area=document.createElement("section");
    area.id="achievementArea";
    area.className="achievement-area";

    area.innerHTML=`
      <div class="section-heading">
        <div>
          <span class="eyebrow">YOUR PROGRESS</span>
          <h2>Achievements</h2>
          <p>Every skill shared brings you forward.</p>
        </div>
      </div>
      <div id="achievementCards" class="achievement-grid"></div>
    `;

    overview.appendChild(area);
  }

  renderAchievements();
  listenForNotifications();
}

function renderAchievements() {
  const container=$("achievementCards");
  if(!container)return;

  const credits=Number(myProfile.credits||0);

  const achievements=[
    {name:"Starter",icon:"🌱",requirement:"Getting started",unlocked:true},
    {name:"Silver",icon:"🥈",requirement:"50 credits",unlocked:credits>=50},
    {name:"Gold",icon:"🥇",requirement:"500 credits",unlocked:credits>=500},
    {name:"Platinum",icon:"💎",requirement:"5000 credits",unlocked:credits>=5000}
  ];

  container.innerHTML=achievements.map(a=>`
    <article class="achievement-card ${a.unlocked?"unlocked":"locked"}">
      <span class="achievement-icon">${a.icon}</span>
      <strong>${safe(a.name)}</strong>
      <small>${a.unlocked?"Unlocked":safe(a.requirement)}</small>
    </article>
  `).join("");
}

function listenForNotifications() {
  if(stopConnectionNotifications)stopConnectionNotifications();
  if(stopMeetingNotifications)stopMeetingNotifications();

  let connectionRows=[];
  let meetingRows=[];

  function updateNotificationPanel() {
    const items=[
      ...connectionRows.map(r=>({
        text:"New connection request received",
        detail:"Someone wants to connect with you."
      })),
      ...meetingRows.map(r=>({
        text:"New meeting invitation",
        detail:`${r.topic||"A meeting"} · ${r.date||""} ${r.time||""}`
      }))
    ];

    const badge=$("notificationCount");
    const listArea=$("notificationItems");

    if(badge) {
      badge.textContent=String(items.length);
      badge.style.display=items.length?"inline-grid":"none";
    }

    if(listArea) {
      listArea.innerHTML=items.length
        ?items.map(item=>`
          <div class="notification-item">
            <strong>${safe(item.text)}</strong>
            <small>${safe(item.detail)}</small>
          </div>
        `).join("")
        :"<p>No new notifications.</p>";
    }
  }

  stopConnectionNotifications=onSnapshot(
    query(
      collection(db,"connections"),
      where("to","==",currentUser.uid),
      where("status","==","pending")
    ),
    snapshot=>{
      connectionRows=snapshot.docs.map(d=>d.data());
      updateNotificationPanel();
    },
    error=>console.error("Connection notifications:",error)
  );

  stopMeetingNotifications=onSnapshot(
    query(
      collection(db,"meetings"),
      where("participantId","==",currentUser.uid),
      where("status","==","pending")
    ),
    snapshot=>{
      meetingRows=snapshot.docs.map(d=>d.data());
      updateNotificationPanel();
    },
    error=>console.error("Meeting notifications:",error)
  );
}

const originalRenderProfile=renderProfile;

renderProfile=function() {
  originalRenderProfile();
  renderAchievements();
};

onAuthStateChanged(auth, async user => {
    if (!user) {
        location.href = "index.html";
        return;
    }

    currentUser = user;

    try {
        await ensurePublicProfile();
        showView("overview");
        setupSkillLoopUpgrades();

        console.log("SKILLLOOP upgrades loaded successfully!");

    } catch (error) {
        console.error("Dashboard error:", error);
        notify(error.message, "error");
    }
});
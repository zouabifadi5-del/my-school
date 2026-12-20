(()=>{
"use strict";
const APP_VERSION="1.11.1";
const API_BASE="https://my-school-api.zouabifadi5.workers.dev";
const KEY="myschool.data.v1";
const initial={version:1,levels:[1,2,3,4,5,6].map(n=>({id:"L"+n,name:"مستوى "+n,subjects:[]})),classes:[],students:[],terms:["الثلاثي الأول","الثلاثي الثاني","الثلاثي الثالث"],grades:[],attendance:[]};
let data;try{data=JSON.parse(localStorage.getItem(KEY))||initial}catch{data=initial}
data.teachers ||= [];data.teacherAssignments ||= [];data.assessments ||= [];data.notes ||= [];data.subjectCatalog ||= [];
let view={page:"login",levelId:null,classId:null,studentId:null,teacherClassId:null,teacherSubjectId:null};

const $=s=>document.querySelector(s), esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let cloudToken=null,cloudRole=null,cloudRevision=0,cloudSyncQueue=Promise.resolve(),cloudSyncPaused=false;let cloudSyncLabel="";
const setSyncStatus=value=>{cloudSyncLabel=value;const el=document.querySelector("#cloud-sync-status");if(el)el.textContent=value;};
const save=()=>{
 localStorage.setItem(KEY,JSON.stringify(data));
 if(cloudRole==="manager"&&cloudToken&&!cloudSyncPaused){
  setSyncStatus("جارٍ الحفظ سحابياً...");
  const snapshot=JSON.stringify(data);
  cloudSyncQueue=cloudSyncQueue.then(async()=>{
   const response=await fetch(API_BASE+"/api/state",{method:"PUT",headers:{"Content-Type":"application/json","Authorization":"Bearer "+cloudToken},body:JSON.stringify({data:JSON.parse(snapshot),revision:cloudRevision})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(result.error||"تعذر مزامنة البيانات مع الخادم");
   cloudRevision=result.revision;setSyncStatus("تم الحفظ سحابياً");
  }).catch(error=>{cloudSyncPaused=true;setSyncStatus("تعذرت المزامنة — أوقفنا الحفظ لحماية البيانات");console.error("My School cloud sync:",error);alert("تعذرت مزامنة التغييرات مع قاعدة البيانات المركزية. لم تُحذف بياناتك المحلية. سجّل الدخول مجدداً وأعد تحميل البيانات قبل متابعة التعديل. التفاصيل: "+error.message)});
 }
}, id=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const clearCloudSession=()=>{cloudToken=null;cloudRole=null;cloudSyncPaused=false;cloudRevision=0;};

function normalizeLevelSubjects(){
 let changed=false;
 const normalizeName=value=>String(value||"").trim().toLowerCase();
 for(const lv of (data.levels||[])){
  const classIds=new Set((data.classes||[]).filter(c=>c.levelId===lv.id).map(c=>c.id));
  const oldLevel=Array.isArray(lv.subjects)?lv.subjects:[];
  const canonical=[],byName=new Map();
  const addSubject=source=>{
   const name=String(source?.name||"").trim(),key=normalizeName(name);
   if(!key)return;
   if(byName.has(key))return;
   const subject={id:source.id||id(),name,coefficient:Number(source.coefficient||1)};
   byName.set(key,subject);canonical.push(subject);
  };
  oldLevel.forEach(addSubject);
  const levelStudents=(data.students||[]).filter(st=>classIds.has(st.classId));
  levelStudents.forEach(st=>(Array.isArray(st.subjects)?st.subjects:[]).forEach(addSubject));
  (data.teacherAssignments||[]).filter(as=>classIds.has(as.classId)).forEach(as=>addSubject({id:as.subjectId,name:as.subjectName,coefficient:1}));
  for(const st of levelStudents){
   const previous=Array.isArray(st.subjects)?st.subjects:[];
   const remap=new Map();
   previous.forEach(old=>{const subject=byName.get(normalizeName(old.name));if(subject&&old.id!==subject.id)remap.set(old.id,subject.id)});
   if(remap.size){
    for(const collection of [data.grades||[],data.attendance||[],data.assessments||[]]){
     collection.forEach(record=>{if(record.studentId===st.id&&remap.has(record.subjectId)){record.subjectId=remap.get(record.subjectId);changed=true}});
    }
   }
   const next=canonical.map(subject=>({...subject}));
   if(JSON.stringify(previous)!==JSON.stringify(next)){st.subjects=next;changed=true}
  }
  if(JSON.stringify(oldLevel)!==JSON.stringify(canonical)){lv.subjects=canonical;changed=true}
  (data.teacherAssignments||[]).filter(as=>classIds.has(as.classId)).forEach(as=>{
   const subject=byName.get(normalizeName(as.subjectName));
   if(subject&&as.subjectId!==subject.id){as.subjectId=subject.id;changed=true}
  });
 }
 return changed;
}

// Move legacy level subjects into each student's own subject list, preserving grades and attendance.
let subjectsMigrated=false;
data.students.forEach(st=>{if(!Array.isArray(st.subjects)){const cl=data.classes.find(x=>x.id===st.classId),lv=data.levels.find(x=>x.id===cl?.levelId),map=new Map();st.subjects=(lv?.subjects||[]).map(sub=>{const fresh={...sub,id:id()};map.set(sub.id,fresh.id);return fresh});data.grades.forEach(g=>{if(g.studentId===st.id&&map.has(g.subjectId))g.subjectId=map.get(g.subjectId)});data.attendance.forEach(a=>{if(a.studentId===st.id&&map.has(a.subjectId))a.subjectId=map.get(a.subjectId)});subjectsMigrated=true}});
if(subjectsMigrated)save();
function nextStudentCode(){let used=new Set(data.students.map(s=>String(s.code||"").trim().toUpperCase()).filter(Boolean));let max=0;data.students.forEach(s=>{let m=String(s.code||"").match(/^MS-(\\d+)$/i);if(m)max=Math.max(max,Number(m[1]))});let n=max+1,code;do{code="MS-"+String(n++).padStart(6,"0")}while(used.has(code));return code}
let repairedCodes=false,seenCodes=new Set();data.students.forEach(s=>{let code=String(s.code||"").trim(),key=code.toUpperCase();if(!code||seenCodes.has(key)){s.code=nextStudentCode();key=s.code.toUpperCase();repairedCodes=true}seenCodes.add(key)});if(repairedCodes)save();
const level=()=>data.levels.find(x=>x.id===view.levelId), cls=()=>data.classes.find(x=>x.id===view.classId), pupil=()=>data.students.find(x=>x.id===view.studentId);
function shell(html){document.querySelector(".app-shell").classList.toggle("login-screen",view.page==="login");$("#main").innerHTML=html;const backTargets={home:"login",level:"home",class:"level",student:"class",subjects:"level",teachers:"home",reports:"home","teacher-home":"login","demo-role":"login"};const backTarget=backTargets[view.page]||"login";$("#header-actions").innerHTML=view.page==="login"?"":(cloudRole==="manager"?'<span id="cloud-sync-status" class="muted small" style="align-self:center;max-width:220px">'+esc(cloudSyncLabel||"متصل")+'</span>':"")+'<button class="secondary" id="go-back">↩ رجوع</button><button class="secondary" id="logout">تسجيل الخروج</button>';$("#go-back")?.addEventListener("click",()=>{if(backTarget==="login")clearCloudSession();go(backTarget)});$("#logout")?.addEventListener("click",()=>{clearCloudSession();go("login")})}
function go(page){view.page=page;view.query="";render()}
function render(){if(view.page==="login")return login();if(view.page==="home")return home();if(view.page==="students")return studentsPage();if(view.page==="level")return levelPage();if(view.page==="class")return classPage();if(view.page==="student")return studentPage();if(view.page==="subjects")return subjectsPage();if(view.page==="teachers")return teachersPage();if(view.page==="teacher-home")return teacherHome();if(view.page==="teacher-class")return teacherClassPage();if(view.page==="demo-role")return demoRolePage();if(view.page==="reports")return reportsPage()}
let selectedRole="";
function login(){shell('<section class="login-artboard"><header class="login-brand"><span class="brand-rule"></span><div class="brand-lockup"><div class="cap-mark">🎓</div><div><div class="login-brand-name">My School</div><div class="login-brand-tag">Learn • Progress • Excel</div></div></div><span class="brand-rule"></span></header><div class="login-welcome"><h1>اختر نوع الدخول</h1><p>يرجى تحديد الدور الذي ترغب في الدخول به</p></div><div id="role-step" class="illustrated-roles"><button type="button" class="illustrated-role manager-role" data-role="manager"><span class="role-art">👨🏻‍💼⚙️</span><span class="role-divider"></span><span class="role-copy"><strong>المدير العام</strong><small>إدارة شاملة لجميع بيانات المدرسة</small></span><span class="role-arrow">➜</span></button><button type="button" class="illustrated-role teacher-role" data-role="teacher"><span class="role-art">👨🏻‍🏫</span><span class="role-divider"></span><span class="role-copy"><strong>المعلّم</strong><small>الوصول إلى الأقسام والمواد الموكلة إليك</small></span><span class="role-arrow">➜</span></button><button type="button" class="illustrated-role parent-role" data-role="parent"><span class="role-art">👨‍👧</span><span class="role-divider"></span><span class="role-copy"><strong>وليّ الأمر</strong><small>متابعة بيانات التلميذ فقط</small></span><span class="role-arrow">➜</span></button></div><div id="credentials-step" class="credentials-panel" hidden><button type="button" id="change-role" class="text-button">↩ تغيير نوع الدخول</button><h3 id="chosen-role-title" class="login-step-title"></h3><form id="login-form"><label id="login-id-label">اسم المستخدم</label><input id="username" autocomplete="username" required><label>كلمة المرور</label><input id="password" type="password" autocomplete="current-password" required><div id="login-error" class="error"></div><button class="full">تسجيل الدخول</button></form><p id="login-help" class="muted small"></p></div><div class="login-version" style="text-align:center;font-size:12px;color:#64748b;margin:12px 0 4px">إصدار التطبيق: v'+APP_VERSION+'</div><div class="login-motto">معاً .. من أجل مستقبل أفضل</div><div class="school-scene"><div class="school-building"><div class="school-roof"></div><div class="school-windows">▦　▦　▦　▦　▦　▦</div><div class="school-door"></div></div><div class="tree tree-left">🌳</div><div class="tree tree-right">🌳</div><div class="bottom-wave"></div></div></section>');
const roleNames={manager:"المدير العام",teacher:"المعلّم",student:"التلميذ",parent:"وليّ الأمر"};
document.querySelectorAll("[data-role]").forEach(b=>b.onclick=()=>{selectedRole=b.dataset.role;$("#role-step").hidden=true;$("#credentials-step").hidden=false;$("#chosen-role-title").textContent="الدخول بصفة: "+roleNames[selectedRole];$("#login-id-label").textContent="اسم المستخدم";$("#username").placeholder="admin";$("#username").inputMode="text";$("#username").maxLength=64;$("#username").value="admin";$("#password").value="admin";$("#login-help").textContent="بيانات الدخول التجريبية لجميع الأدوار: admin / admin. احذفها قبل الإطلاق الفعلي.";});
$("#change-role").onclick=()=>{$("#credentials-step").hidden=true;$("#role-step").hidden=false;$("#login-error").textContent="";};
$("#login-form").onsubmit=async e=>{
 e.preventDefault();
 const username=$("#username").value.trim(),password=$("#password").value,submit=$("#login-form").querySelector("button[type=submit],button:not([type])");
 $("#login-error").textContent="";
 if(submit){submit.disabled=true;submit.textContent="جارٍ تسجيل الدخول..."}
 try{
  const loginResponse=await fetch(API_BASE+"/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:selectedRole,username,password})});
  const auth=await loginResponse.json().catch(()=>({}));
  if(!loginResponse.ok)throw new Error(auth.error||"تعذر تسجيل الدخول");
  const stateResponse=await fetch(API_BASE+"/api/state",{headers:{"Authorization":"Bearer "+auth.token}});
  const state=await stateResponse.json().catch(()=>({}));
  if(!stateResponse.ok)throw new Error(state.error||"تعذر تحميل بيانات المدرسة المركزية");
  if(!state.data)throw new Error("لا توجد بيانات مدرسية في قاعدة البيانات المركزية");
  data=state.data;
  data.teachers ||= [];data.teacherAssignments ||= [];data.assessments ||= [];data.notes ||= [];data.subjectCatalog ||= [];
  const subjectsNormalized=selectedRole==="manager"?normalizeLevelSubjects():false;
  cloudToken=auth.token;cloudRole=auth.role;cloudRevision=state.revision;cloudSyncPaused=false;cloudSyncLabel="تم تحميل البيانات المركزية";
  localStorage.setItem(KEY,JSON.stringify(data));
  if(selectedRole==="manager"){if(subjectsNormalized){save();await cloudSyncQueue;if(cloudSyncPaused)throw new Error("تعذرت مزامنة توحيد مواد المستويات؛ أعد تسجيل الدخول قبل المتابعة.");}view.demoRole=null;go("home");return}
  if(selectedRole==="teacher"&&!(username==="admin"&&password==="admin")){view.teacherId=auth.userId;go("teacher-home");return}
  view.demoRole=selectedRole;go("demo-role");
 }catch(error){
  $("#login-error").textContent=error.message||"تعذر الاتصال بقاعدة البيانات المركزية";
 }finally{
  if(submit){submit.disabled=false;submit.textContent="تسجيل الدخول"}
 }
};
}
function home(){shell('<div class="page-head"><div><h1>لوحة إدارة المدرسة</h1><p class="muted">اختر المهمة التي تريد إنجازها</p></div></div><div class="stats"><div class="stat">المعلمون<strong>'+data.teachers.length+'</strong></div><div class="stat">الأقسام<strong>'+data.classes.length+'</strong></div><div class="stat">التلاميذ<strong>'+data.students.length+'</strong></div></div><div class="grid"><button class="card level-card" id="open-structure"><span class="level-num">🏫</span><span class="level-title">هيكلة المدرسة</span><span class="muted small">المستويات والمواد والأقسام</span></button><button class="card level-card" id="open-students"><span class="level-num">👨‍🎓</span><span class="level-title">إدارة التلاميذ</span><span class="muted small">اختر المستوى والقسم لإضافة التلاميذ</span></button><button class="card level-card" id="open-teachers"><span class="level-num">👩‍🏫</span><span class="level-title">إدارة المعلمين</span><span class="muted small">الحسابات والأقسام والمواد</span></button><button class="card level-card" id="open-reports"><span class="level-num">📊</span><span class="level-title">التقارير والإحصاءات</span><span class="muted small">متابعة مؤشرات المدرسة</span></button></div><div class="page-head"><h2 id="level-selector">المستويات الدراسية</h2><button id="add-level">＋ إضافة مستوى</button></div><div class="grid">'+data.levels.map(l=>'<button class="card level-card" data-level="'+l.id+'"><span class="level-num">'+esc(l.name)+'</span><span class="level-title">'+esc(l.name)+'</span><span class="muted small">'+data.classes.filter(c=>c.levelId===l.id).length+' أقسام · '+data.students.filter(s=>data.classes.some(c=>c.id===s.classId&&c.levelId===l.id)).length+' تلاميذ</span></button>').join("")+'</div>');document.querySelectorAll("[data-level]").forEach(b=>b.onclick=()=>{view.levelId=b.dataset.level;go("level")});$("#add-level").onclick=()=>{const name=prompt("اسم المستوى الجديد:");if(!name?.trim())return;if(data.levels.some(x=>x.name.trim().toLowerCase()===name.trim().toLowerCase())){alert("يوجد مستوى بهذا الاسم بالفعل.");return}data.levels.push({id:"L"+id(),name:name.trim(),subjects:[]});save();home()};$("#open-structure").onclick=()=>$("#level-selector").scrollIntoView({behavior:"smooth",block:"start"});$("#open-students").onclick=()=>go("students");$("#open-teachers").onclick=()=>go("teachers");$("#open-reports").onclick=()=>go("reports")}
 function levelPage(){let l=level();if(!l)return go("home");let cs=data.classes.filter(c=>c.levelId===l.id);shell('<div class="breadcrumb"><a id="back-home">المستويات</a> / '+esc(l.name)+'</div><div class="page-head"><div><h1>'+esc(l.name)+'</h1><p class="muted">إدارة المواد المشتركة والأقسام والتلاميذ</p></div><div class="actions"><button class="secondary" id="rename-level">تعديل اسم المستوى</button><button class="secondary" id="manage-subjects">إدارة مواد المستوى</button><button id="add-class">＋ إضافة قسم</button><button class="danger" id="delete-level">حذف المستوى</button></div></div><div class="stats"><div class="stat">المواد<strong>'+l.subjects.length+'</strong></div><div class="stat">الأقسام<strong>'+cs.length+'</strong></div><div class="stat">التلاميذ<strong>'+data.students.filter(s=>cs.some(c=>c.id===s.classId)).length+'</strong></div></div><div class="list">'+(cs.length?cs.map(c=>'<div class="list-row"><strong>'+esc(c.name)+'</strong><div class="row-actions"><button data-open="'+c.id+'">فتح القسم</button><button class="danger" data-del="'+c.id+'">حذف</button></div></div>').join(""):'<div class="empty">لا توجد أقسام بعد. أضف القسم الأول.</div>')+'</div>');$("#back-home").onclick=()=>go("home");$("#rename-level").onclick=()=>{const name=prompt("اسم المستوى:",l.name);if(name===null)return;const clean=name.trim();if(!clean)return;if(data.levels.some(x=>x.id!==l.id&&x.name.trim().toLowerCase()===clean.toLowerCase())){alert("يوجد مستوى بهذا الاسم بالفعل.");return}l.name=clean;save();levelPage()};$("#delete-level").onclick=()=>{const hasClasses=data.classes.some(c=>c.levelId===l.id),hasAssignments=data.teacherAssignments.some(x=>x.levelId===l.id||data.classes.some(c=>c.id===x.classId&&c.levelId===l.id));if(hasClasses||hasAssignments){alert("لا يمكن حذف هذا المستوى لأنه يحتوي على أقسام أو إسنادات مرتبطة. انقل البيانات أو أزل الارتباطات أولاً. ستبقى السجلات التاريخية محفوظة.");return}if(data.levels.length<=1){alert("يجب الاحتفاظ بمستوى واحد على الأقل.");return}if(confirm("حذف المستوى \""+l.name+"\"؟ لا يمكن التراجع عن هذا الإجراء.")){data.levels=data.levels.filter(x=>x.id!==l.id);save();go("home")}};$("#manage-subjects").onclick=()=>go("subjects");$("#add-class").onclick=()=>{let n=prompt("اسم القسم:","القسم "+(cs.length+1));if(n?.trim()){data.classes.push({id:id(),levelId:l.id,name:n.trim()});save();render()}};document.querySelectorAll("[data-open]").forEach(b=>b.onclick=()=>{view.classId=b.dataset.open;go("class")});document.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{let cid=b.dataset.del;const hasStudents=data.students.some(s=>s.classId===cid),hasAssignments=data.teacherAssignments.some(x=>x.classId===cid);if(hasStudents||hasAssignments){alert("لا يمكن حذف قسم يحتوي على تلاميذ أو إسنادات معلّمين. انقل التلاميذ أو أزل الإسنادات أولاً؛ لن تُحذف السجلات التاريخية.");return}if(confirm("حذف هذا القسم الفارغ؟")){data.classes=data.classes.filter(c=>c.id!==cid);save();render()}})}
function classPage(){let c=cls(),l=level();if(!c||!l)return go("home");let ss=data.students.filter(s=>s.classId===c.id),q=(view.query||"").toLowerCase(),filtered=ss.filter(s=>s.name.toLowerCase().includes(q));shell('<div class="breadcrumb"><a id="back-level">'+esc(l.name)+'</a> / '+esc(c.name)+'</div><div class="page-head"><div><h1>'+esc(c.name)+'</h1><p class="muted">'+esc(l.name)+'</p></div><div class="actions"><button id="add-student">＋ إضافة تلميذ</button><button class="secondary" id="bulk-students">＋ إضافة مجموعة</button></div></div><div class="toolbar"><h3>التلاميذ ('+ss.length+')</h3><input id="search" placeholder="ابحث عن تلميذ..." value="'+esc(view.query||"")+'"></div><div class="list">'+(filtered.length?filtered.map(s=>'<div class="list-row"><div><strong>'+esc(s.name)+'</strong><div class="muted small">'+esc(s.code||"")+'</div></div><div class="row-actions"><button data-student="'+s.id+'">الملف</button><button class="danger" data-remove="'+s.id+'">حذف</button></div></div>').join(""):'<div class="empty">لا يوجد تلاميذ مطابقون.</div>')+'</div>');$("#back-level").onclick=()=>go("level");$("#add-student").onclick=()=>studentForm();$("#bulk-students").onclick=()=>{const raw=prompt("أدخل أسماء التلاميذ، اسماً واحداً في كل سطر:");if(raw===null)return;const names=[...new Set(raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean))];if(!names.length)return;const existing=new Set(data.students.filter(s=>s.classId===view.classId).map(s=>s.name.trim().toLowerCase()));const fresh=names.filter(n=>!existing.has(n.toLowerCase()));if(!fresh.length){alert("كل الأسماء موجودة بالفعل في هذا القسم.");return}const cl=data.classes.find(x=>x.id===view.classId),lv=data.levels.find(x=>x.id===cl?.levelId);fresh.forEach(name=>data.students.push({id:id(),classId:view.classId,name,code:nextStudentCode(),birth:"",gender:"",guardian:"",phone:"",address:"",subjects:(lv?.subjects||[]).map(x=>({...x}))}));save();alert("تمت إضافة "+fresh.length+" تلميذاً بنجاح.");classPage()};$("#search").oninput=e=>{view.query=e.target.value;classPage();$("#search").focus()};document.querySelectorAll("[data-student]").forEach(b=>b.onclick=()=>{view.studentId=b.dataset.student;go("student")});document.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{if(confirm("حذف هذا التلميذ؟")){let sid=b.dataset.remove;data.students=data.students.filter(s=>s.id!==sid);data.grades=data.grades.filter(g=>g.studentId!==sid);save();render()}})}
 
function studentsPage(){
 const sections=data.classes.map(c=>({...c,level:data.levels.find(l=>l.id===c.levelId)}));
 const all=data.students.slice();
 shell('<div class="breadcrumb"><a id="students-home">لوحة الإدارة</a> / إدارة التلاميذ</div><div class="page-head"><div><h1>إدارة التلاميذ</h1><p class="muted">بحث شامل، فتح الملفات، ونقل التلاميذ بين الأقسام دون حذف سجلاتهم.</p></div></div><section class="card"><div class="toolbar"><input id="student-global-search" placeholder="ابحث بالاسم أو رقم التلميذ..." style="flex:1"><select id="student-level-filter"><option value="">كل المستويات</option>'+data.levels.map(l=>'<option value="'+l.id+'">'+esc(l.name)+'</option>').join("")+'</select><select id="student-section-filter"><option value="">كل الأقسام</option>'+sections.map(c=>'<option value="'+c.id+'">'+esc(c.level?.name||"")+' — '+esc(c.name)+'</option>').join("")+'</select></div><div class="stats"><div class="stat">إجمالي التلاميذ<strong>'+all.length+'</strong></div><div class="stat">المستويات<strong>'+data.levels.length+'</strong></div><div class="stat">الأقسام<strong>'+data.classes.length+'</strong></div></div><div id="global-student-results" class="list"></div></section>');
 $("#students-home").onclick=()=>go("home");
 const search=$("#student-global-search"),levelFilter=$("#student-level-filter"),sectionFilter=$("#student-section-filter"),host=$("#global-student-results");
 function draw(){
  const q=search.value.trim().toLocaleLowerCase(),lid=levelFilter.value,cid=sectionFilter.value;
  const rows=all.filter(st=>{const c=data.classes.find(x=>x.id===st.classId);return (!q||String(st.name||"").toLocaleLowerCase().includes(q)||String(st.code||"").toLocaleLowerCase().includes(q))&&(!lid||c?.levelId===lid)&&(!cid||st.classId===cid)});
  host.innerHTML=rows.length?rows.map(st=>{const c=data.classes.find(x=>x.id===st.classId),l=data.levels.find(x=>x.id===c?.levelId);return '<div class="list-row"><div><strong>'+esc(st.name)+'</strong><div class="muted small">'+esc(st.code||"—")+' · '+esc(l?.name||"دون مستوى")+' / '+esc(c?.name||"دون قسم")+'</div></div><div class="row-actions"><button data-open-global-student="'+st.id+'">الملف</button><button class="secondary" data-transfer-student="'+st.id+'">نقل القسم</button></div></div>'}).join(""):'<div class="empty">لا توجد نتائج مطابقة.</div>';
  host.querySelectorAll("[data-open-global-student]").forEach(b=>b.onclick=()=>{const st=data.students.find(x=>x.id===b.dataset.openGlobalStudent),c=st&&data.classes.find(x=>x.id===st.classId);if(!st||!c)return alert("تعذر تحديد قسم التلميذ.");view.levelId=c.levelId;view.classId=c.id;view.studentId=st.id;go("student")});
  host.querySelectorAll("[data-transfer-student]").forEach(b=>b.onclick=()=>transferStudent(b.dataset.transferStudent));
 }
 function transferStudent(studentId){
  const st=data.students.find(x=>x.id===studentId);if(!st)return;
  const choices=sections.filter(c=>c.id!==st.classId);
  if(!choices.length)return alert("لا توجد أقسام أخرى متاحة للنقل.");
  const menu=choices.map((c,i)=>(i+1)+". "+(c.level?.name||"")+"/"+c.name).join(String.fromCharCode(10));
  const answer=prompt("اختر القسم الجديد بكتابة رقمه:"+String.fromCharCode(10)+menu);
  if(answer===null)return;
  const index=Number(answer)-1,target=choices[index];
  if(!Number.isInteger(index)||!target)return alert("رقم القسم غير صحيح.");
  const targetLevel=target.level;
  if(!confirm("نقل "+st.name+" إلى "+targetLevel.name+" / "+target.name+"؟ ستبقى سجلات الحضور والأعداد والتقييمات محفوظة."))return;
  const oldSubjects=Array.isArray(st.subjects)?st.subjects:[];
  const next=(targetLevel.subjects||[]).map(sub=>({...sub}));
  const byName=new Map(next.map(sub=>[String(sub.name||"").trim().toLocaleLowerCase(),sub]));
  const remap=new Map();
  oldSubjects.forEach(old=>{const match=byName.get(String(old.name||"").trim().toLocaleLowerCase());if(match)remap.set(old.id,match.id);else if(!next.some(x=>x.id===old.id))next.push({...old})});
  for(const records of [data.grades||[],data.attendance||[],data.assessments||[]])records.forEach(record=>{if(record.studentId===st.id&&remap.has(record.subjectId))record.subjectId=remap.get(record.subjectId)});
  st.classId=target.id;st.subjects=next;save();alert("تم نقل التلميذ مع الحفاظ على سجلاته التاريخية.");draw();
 }
 search.oninput=draw;levelFilter.onchange=()=>{sectionFilter.value="";draw()};sectionFilter.onchange=draw;draw();
}

function studentForm(){let n=prompt("الاسم الكامل للتلميذ:");if(!n?.trim())return;let code=nextStudentCode(),cl=data.classes.find(x=>x.id===view.classId),lv=data.levels.find(x=>x.id===cl?.levelId);data.students.push({id:id(),classId:view.classId,name:n.trim(),code,birth:"",gender:"",guardian:"",phone:"",address:"",subjects:(lv?.subjects||[]).map(x=>({...x}))});save();alert("تم إنشاء رقم التلميذ تلقائياً: "+code);render()}
function attendanceCalendar(s,year,month,selectedDate){
const names=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"];
const first=new Date(year,month,1).getDay(),count=new Date(year,month+1,0).getDate();
let out='<div class="attendance-calendar"><div class="attendance-month-nav"><button type="button" class="secondary" data-month-shift="-1" aria-label="الشهر السابق">‹ السابق</button><h4>'+names[month]+' '+year+'</h4><button type="button" class="secondary" data-month-shift="1" aria-label="الشهر القادم">التالي ›</button></div><div class="calendar-grid calendar-week"><span>أ</span><span>ن</span><span>ث</span><span>ر</span><span>خ</span><span>ج</span><span>س</span></div><div class="calendar-grid">';
for(let i=0;i<first;i++)out+='<span class="calendar-empty"></span>';
for(let d=1;d<=count;d++){const date=year+'-'+String(month+1).padStart(2,'0')+'-'+String(d).padStart(2,'0'),absences=data.attendance.filter(x=>x.studentId===s.id&&x.date===date&&x.status==="غائب"),sunday=new Date(year,month,d).getDay()===0,cls=absences.length?'absent':(sunday?'non-school':'present');out+='<button type="button" class="calendar-day '+cls+(date===selectedDate?' selected':'')+'" data-attendance-day="'+date+'" title="'+(absences.length?'غياب مسجل':sunday?'يوم عطلة أسبوعية':'لا يوجد غياب مسجل')+'"><span>'+d+'</span><small>'+(absences.length?'✕':sunday?'—':'✓')+'</small></button>'}
return out+'</div></div>'}
function attendanceDetails(s,date){const rows=data.attendance.filter(x=>x.studentId===s.id&&x.date===date&&x.status==="غائب");if(!rows.length)return '<div class="empty">لا يوجد غياب مسجل في هذا اليوم.</div>';return '<div class="list">'+rows.map(x=>{const sub=s.subjects.find(y=>y.id===x.subjectId);return '<div class="list-row"><strong>'+esc(sub?.name||"مادة محذوفة")+'</strong><span class="danger-text">غائب</span></div>'}).join("")+'</div>'}
function studentPage(){let s=pupil(),c=cls(),l=level();if(!s||!c||!l)return go("home");
const extra='<section class="card" id="assessment-card"><h3>الفروض والامتحانات</h3><p class="muted small">يمكن تسجيل عدة تقييمات للمادة نفسها في كل ثلاثي، مع تحديد العدد الأقصى.</p><form id="assessment-form" class="form-grid"><div><label>المادة</label><select id="assessment-subject" required><option value="">اختر المادة</option>'+s.subjects.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("")+'</select></div><div><label>الثلاثي</label><select id="assessment-term">'+data.terms.map((t,i)=>'<option value="'+i+'">'+esc(t)+'</option>').join("")+'</select></div><div><label>نوع التقييم</label><select id="assessment-type"><option>فرض مراقبة</option><option>امتحان</option><option>شفاهي</option><option>تطبيقي</option></select></div><div><label>العدد المتحصل عليه</label><input id="assessment-score" type="number" min="0" step=".25" required></div><div><label>العدد الأقصى</label><input id="assessment-max" type="number" min=".25" step=".25" value="20" required></div><button type="submit">＋ حفظ التقييم</button></form><div class="list">'+(data.assessments.filter(x=>x.studentId===s.id).map(x=>'<div class="list-row"><span>'+esc(s.subjects.find(y=>y.id===x.subjectId)?.name||"مادة")+' — '+esc(x.title||x.type)+' — '+esc(x.type)+' — '+esc(data.terms[x.term])+'</span><b>'+x.score+' / '+x.maxScore+'</b><button class="danger" data-assess-del="'+x.id+'">حذف</button></div>').join("")||'<div class="empty">لا توجد تقييمات بعد.</div>')+'</div></section>';
shell('<div class="breadcrumb"><a id="back-class">'+esc(c.name)+'</a> / الملف الشخصي</div><div class="page-head"><div><h1>'+esc(s.name)+'</h1><p class="muted">'+esc(l.name)+' — '+esc(c.name)+'</p></div><button id="edit-student">تعديل البيانات</button></div><section class="card" id="student-details"><h3>البيانات الشخصية</h3><p>الاسم الكامل: '+esc(s.name)+'</p><p>المعرّف: '+esc(s.code||"—")+'</p><p>تاريخ الميلاد: '+esc(s.birth||"—")+'</p><p>الجنس: '+esc(s.gender||"—")+'</p><p>ولي الأمر: '+esc(s.guardian||"—")+'</p><p>الهاتف: '+esc(s.phone||"—")+'</p><p>العنوان: '+esc(s.address||"—")+'</p></section><section class="card" id="student-subjects-card"><h3>مواد المستوى</h3><p class="muted small">هذه المواد موحدة لجميع التلاميذ في المستوى، ويحدد المدير العام قائمتها.</p><div class="list">'+(s.subjects.length?s.subjects.map(sub=>'<div class="list-row"><div><strong>'+esc(sub.name)+'</strong><div class="muted small">الكوفيسيون: '+Number(sub.coefficient||1)+'</div></div><div class="row-actions"><button data-edit-student-sub="'+sub.id+'">تعديل الكوفيسيون</button><button class="danger" data-remove-student-sub="'+sub.id+'">حذف</button></div></div>').join(""):'<div class="empty">لم تتم إضافة مواد لهذا التلميذ بعد.</div>')+'</div></section><section class="card" id="attendance-card"><h3>تقويم الغياب الشهري</h3><p class="muted small">الأخضر: لا يوجد غياب مسجل · الأحمر: يوجد غياب · الرمز المحايد: يوم الأحد.</p><form id="attendance-form" class="toolbar"><label>تاريخ الغياب</label><input id="attendance-date" type="date" value="'+new Date().toLocaleDateString("en-CA")+'" required><label>المادة</label><select id="attendance-subject" required><option value="">اختر المادة</option>'+s.subjects.map(sub=>'<option value="'+sub.id+'">'+esc(sub.name)+'</option>').join("")+'</select><button type="submit">＋ تسجيل الغياب</button></form><div id="attendance-calendar">'+attendanceCalendar(s,new Date().getFullYear(),new Date().getMonth(),new Date().toLocaleDateString("en-CA"))+'</div><div class="card" id="attendance-details"><h4>تفاصيل يوم '+new Date().toLocaleDateString("en-CA")+'</h4>'+attendanceDetails(s,new Date().toLocaleDateString("en-CA"))+'</div></section></section><section class="card"><h3>الأعداد حسب المادة والثلاثي</h3><div style="overflow:auto"><table><thead><tr><th>المادة</th><th>الكوفيسيون</th>'+data.terms.map(t=>'<th>'+t+'</th>').join("")+'</tr></thead><tbody>'+s.subjects.map(sub=>'<tr><td>'+esc(sub.name)+'</td><td>'+Number(sub.coefficient||1)+'</td>'+data.terms.map((t,i)=>{let g=data.grades.find(x=>x.studentId===s.id&&x.subjectId===sub.id&&x.term===i);return '<td><input style="width:82px" type="number" min="0" max="20" step=".25" data-grade="'+sub.id+'" data-term="'+i+'" value="'+(g?g.score:"")+'"></td>'}).join("")+'</tr>').join("")+'</tbody><tfoot><tr><th colspan="2">المعدّل العام الموزون</th>'+data.terms.map((t,i)=>{let rows=s.subjects.map(sub=>({grade:data.grades.find(x=>x.studentId===s.id&&x.subjectId===sub.id&&x.term===i),coefficient:Number(sub.coefficient||1)})).filter(x=>x.grade);let total=rows.reduce((a,x)=>a+x.coefficient,0);let avg=total?rows.reduce((a,x)=>a+x.grade.score*x.coefficient,0)/total:null;return '<td><strong>'+(avg===null?'—':avg.toFixed(2)+'/20')+'</strong></td>'}).join("")+'</tr></tfoot></table></div><p class="muted small">الكوفيسيون الخاص بكل مادة يظهر بجانب اسمها ويُستخدم في احتساب المعدّل العام.</p><button id="save-grades">حفظ الأعداد</button></section>'+extra);$("#attendance-form").onsubmit=e=>{e.preventDefault();let date=$("#attendance-date").value,subjectId=$("#attendance-subject").value;if(!date||!subjectId)return;let existing=data.attendance.find(a=>a.studentId===s.id&&a.subjectId===subjectId&&a.date===date);if(existing)existing.status="غائب";else data.attendance.push({id:id(),studentId:s.id,subjectId,date,status:"غائب"});save();studentPage()};let attendanceViewDate=new Date();function renderAttendanceMonth(selected){attendanceViewDate=new Date(Number(selected.slice(0,4)),Number(selected.slice(5,7))-1,1);$("#attendance-calendar").innerHTML=attendanceCalendar(s,attendanceViewDate.getFullYear(),attendanceViewDate.getMonth(),selected);$("#attendance-details").innerHTML='<h4>تفاصيل يوم '+selected+'</h4>'+attendanceDetails(s,selected);bindAttendanceDays()};function bindAttendanceDays(){document.querySelectorAll("[data-attendance-day]").forEach(btn=>btn.onclick=()=>{let date=btn.dataset.attendanceDay;document.querySelectorAll("[data-attendance-day]").forEach(x=>x.classList.toggle("selected",x===btn));$("#attendance-details").innerHTML='<h4>تفاصيل يوم '+date+'</h4>'+attendanceDetails(s,date)});document.querySelectorAll("[data-month-shift]").forEach(btn=>btn.onclick=()=>{attendanceViewDate.setMonth(attendanceViewDate.getMonth()+Number(btn.dataset.monthShift));const y=attendanceViewDate.getFullYear(),m=String(attendanceViewDate.getMonth()+1).padStart(2,"0"),d=String(Math.min(new Date(y,attendanceViewDate.getMonth()+1,0).getDate(),new Date().getDate())).padStart(2,"0");const selected=y+"-"+m+"-"+d;$("#attendance-calendar").innerHTML=attendanceCalendar(s,y,attendanceViewDate.getMonth(),selected);$("#attendance-details").innerHTML='<h4>تفاصيل يوم '+selected+'</h4>'+attendanceDetails(s,selected);bindAttendanceDays()})}bindAttendanceDays();$("#back-class").onclick=()=>go("class");$("#edit-student").onclick=()=>{let d=$("#student-details");d.innerHTML='<h3>تعديل بيانات التلميذ</h3><form id="student-edit-form"><label>الاسم الكامل</label><input name="name" value="'+esc(s.name)+'" required><label>رقم التلميذ (تلقائي وثابت)</label><input value="'+esc(s.code)+'" readonly><p class="muted small">هذا الرقم فريد على مستوى المدرسة ولا يمكن تغييره.</p><label>تاريخ الميلاد</label><input name="birth" type="date" value="'+esc(s.birth)+'"><label>الجنس</label><select name="gender"><option value="">— اختر —</option><option value="ذكر" '+(s.gender==="ذكر"?"selected":"")+'>ذكر</option><option value="أنثى" '+(s.gender==="أنثى"?"selected":"")+'>أنثى</option></select><label>اسم ولي الأمر</label><input name="guardian" value="'+esc(s.guardian)+'"><label>رقم الهاتف</label><input name="phone" type="tel" value="'+esc(s.phone)+'"><label>العنوان</label><textarea name="address" rows="3">'+esc(s.address)+'</textarea><div class="actions"><button type="submit">حفظ التعديلات</button><button type="button" class="secondary" id="cancel-edit">إلغاء</button></div></form>';$("#student-edit-form").onsubmit=e=>{e.preventDefault();let fd=new FormData(e.target);s.name=String(fd.get("name")||"").trim();s.birth=String(fd.get("birth")||"");s.gender=String(fd.get("gender")||"");s.guardian=String(fd.get("guardian")||"").trim();s.phone=String(fd.get("phone")||"").trim();s.address=String(fd.get("address")||"").trim();save();studentPage()};$("#cancel-edit").onclick=()=>studentPage()};$("#save-grades").onclick=()=>{document.querySelectorAll("[data-grade]").forEach(inp=>{data.grades=data.grades.filter(g=>!(g.studentId===s.id&&g.subjectId===inp.dataset.grade&&g.term===Number(inp.dataset.term)));if(inp.value!==""){let score=Number(inp.value);if(score>=0&&score<=20)data.grades.push({id:id(),studentId:s.id,subjectId:inp.dataset.grade,term:Number(inp.dataset.term),score})}});save();alert("تم حفظ الأعداد");studentPage()}
$("#assessment-form").onsubmit=e=>{e.preventDefault();const subjectId=$("#assessment-subject").value,term=Number($("#assessment-term").value),score=Number($("#assessment-score").value),maxScore=Number($("#assessment-max").value);if(!subjectId||!Number.isFinite(score)||!Number.isFinite(maxScore)||maxScore<=0||score<0||score>maxScore){alert("تحقق من الأعداد.");return}data.assessments.push({id:id(),studentId:s.id,subjectId,term,type:$("#assessment-type").value,score,maxScore,date:new Date().toISOString().slice(0,10)});save();studentPage()};
document.querySelectorAll("[data-assess-del]").forEach(b=>b.onclick=()=>{if(confirm("حذف التقييم؟")){data.assessments=data.assessments.filter(x=>x.id!==b.dataset.assessDel);save();studentPage()}});

}
function generateTeacherCode(){
 const used=new Set(data.teachers.map(t=>String(t.code||"")));
 const digits="0123456789";let code;
 do{let arr=[];while(arr.length<7){const x=digits[crypto.getRandomValues(new Uint8Array(1))[0]%10];arr.push(x)}code=arr.join("")}while(new Set(code).size<5||used.has(code));
 return code;
}
function generateTeacherPassword(){
 const chars="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$%";const bytes=crypto.getRandomValues(new Uint8Array(14));return Array.from(bytes,b=>chars[b%chars.length]).join("");
}
async function hashTeacherPassword(password,salt){
 const bytes=new TextEncoder().encode(salt+":"+password);const digest=await crypto.subtle.digest("SHA-256",bytes);return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
async function generateUniqueTeacherPassword(excludeTeacherId=null){
 for(let attempt=0;attempt<1000;attempt++){
  const candidate=generateTeacherPassword();let duplicate=false;
  for(const teacher of data.teachers){if(teacher.id===excludeTeacherId||!teacher.passwordSalt||!teacher.passwordHash)continue;const candidateHash=await hashTeacherPassword(candidate,teacher.passwordSalt);if(candidateHash===teacher.passwordHash){duplicate=true;break}}
  if(!duplicate)return candidate;
 }
 throw new Error("تعذر إنشاء كلمة مرور فريدة. حاول مجدداً.");
}
function demoRolePage(){
 const role=view.demoRole||"parent";
 if(role==="teacher"){
  const t=data.teachers[0];
  const assignments=t?data.teacherAssignments.filter(x=>x.teacherId===t.id):[];
  let rows=assignments.map(x=>{const c=data.classes.find(z=>z.id===x.classId),l=data.levels.find(z=>z.id===c?.levelId);return '<div class="list-row"><strong>'+esc(l?.name||"")+" / "+esc(c?.name||"")+"</strong><span>"+esc(x.subjectName||"كل المواد")+"</span></div>"}).join("");
  shell('<h1>واجهة المعلّم — وضع الاختبار</h1><p class="muted">دخول تجريبي عام: admin / admin</p><section class="card"><h3>الأقسام والمواد الموكلة</h3><div class="list">'+(rows||'<div class="empty">لا توجد تعيينات بعد. أضف معلّماً وعيّن له قسماً من حساب المدير.</div>')+'</div></section><button class="secondary" id="demo-back">تسجيل الخروج</button>');
 }else{
  const st=data.students[0],c=st?data.classes.find(x=>x.id===st.classId):null,l=c?data.levels.find(x=>x.id===c.levelId):null;
  const roleName=role==="student"?"التلميذ":"وليّ الأمر";
  const absences=st?data.attendance.filter(x=>x.studentId===st.id&&x.status==="غائب").sort((a,b)=>String(b.date).localeCompare(String(a.date))):[];
  const rows=absences.map(x=>{const subject=(st.subjects||[]).find(y=>y.id===x.subjectId);return '<div class="list-row"><div><strong>'+esc(x.date||"تاريخ غير محدد")+'</strong><div class="muted small">المادة: '+esc(subject?.name||"غير محددة")+'</div></div><span class="danger-text">غائب</span></div>'}).join("");
  const details=st?'<p><b>الاسم:</b> '+esc(st.name)+'</p><p><b>المستوى:</b> '+esc(l?.name||"غير محدد")+'</p><p><b>القسم:</b> '+esc(c?.name||"غير محدد")+'</p>'+(role==="parent"?'<section class="card"><h3>متابعة الغياب</h3><p><b>مجموع الغيابات المسجلة:</b> '+absences.length+'</p><div class="list">'+(rows||'<div class="empty">لا توجد غيابات مسجلة.</div>')+'</div><p class="muted small">يعرض كل غياب تاريخه والمادة المرتبطة به.</p></section>':'<p><b>المواد:</b> '+esc((st.subjects||[]).map(x=>x.name).join("، ")||"لا توجد مواد")+'</p><p><b>التقييمات:</b> '+data.assessments.filter(x=>x.studentId===st.id).length+'</p><p><b>الغيابات:</b> '+absences.length+'</p>'):'<div class="empty">لا يوجد تلميذ مرتبط بهذا الحساب بعد. أضف تلميذاً من حساب المدير لتجربة هذه الواجهة.</div>';
  shell('<h1>واجهة '+roleName+' — وضع الاختبار</h1><p class="muted">دخول تجريبي عام: admin / admin</p><section class="card"><h3>متابعة التلميذ</h3>'+details+'</section><button class="secondary" id="demo-back">تسجيل الخروج</button>');
 }
 $("#demo-back").onclick=()=>{view.demoRole=null;clearCloudSession();go("login")};
}
function teacherHome(){
 const t=data.teachers.find(x=>x.id===view.teacherId);if(!t)return go("login");
 const assignments=data.teacherAssignments.filter(x=>x.teacherId===t.id);
 const rows=assignments.map(x=>{const c=data.classes.find(z=>z.id===x.classId),l=data.levels.find(z=>z.id===c?.levelId);return '<button class="list-row" type="button" data-teacher-class="'+x.classId+'" data-teacher-subject="'+x.subjectId+'"><span><strong>'+esc(l?.name||"")+' / '+esc(c?.name||"")+'</strong><small class="muted" style="display:block">'+esc(x.subjectName||"المادة")+'</small></span><span>فتح ←</span></button>'}).join("");
 shell('<div class="page-head"><div><h1>مرحباً '+esc(t.name+' '+(t.surname||''))+'</h1><p class="muted">اختر القسم والمادة لبدء العمل</p></div></div><section class="card"><h3>مهامي الدراسية</h3><div class="list">'+(rows||'<div class="empty">لم يتم إسناد أي قسم أو مادة إليك بعد. يرجى التواصل مع المدير العام.</div>')+'</div></section><button class="secondary" id="teacher-logout">تسجيل الخروج</button>');
 document.querySelectorAll("[data-teacher-class]").forEach(b=>b.onclick=()=>{view.teacherClassId=b.dataset.teacherClass;view.teacherSubjectId=b.dataset.teacherSubject;go("teacher-class")});
 $("#teacher-logout").onclick=()=>{view.teacherId=null;clearCloudSession();go("login")};
}
async function refreshTeacherState(){
 const response=await fetch(API_BASE+"/api/state",{headers:{"Authorization":"Bearer "+cloudToken}});
 const result=await response.json().catch(()=>({}));
 if(!response.ok||!result.data)throw new Error(result.error||"تعذر تحديث بيانات المعلّم");
 data=result.data;localStorage.setItem(KEY,JSON.stringify(data));
}
async function teacherPost(path,payload){
 const response=await fetch(API_BASE+path,{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+cloudToken},body:JSON.stringify(payload)});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(result.error||"تعذر حفظ البيانات");
 await refreshTeacherState();return result;
}
function teacherClassPage(){
 const c=data.classes.find(x=>x.id===view.teacherClassId),lv=c&&data.levels.find(x=>x.id===c.levelId),subject=lv?.subjects.find(x=>x.id===view.teacherSubjectId);
 if(!c||!subject)return go("teacher-home");
 const roster=data.students.filter(s=>s.classId===c.id),today=new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
 const date=data.attendance.find(x=>x.subjectId===subject.id&&x.studentId===roster[0]?.id)?.date||today;
 const attendanceRows=roster.map(s=>{const record=data.attendance.find(x=>x.studentId===s.id&&x.subjectId===subject.id&&x.date===today);const status=record?.status||"حاضر";return '<tr><td>'+esc(s.name)+'</td><td><button type="button" class="attendance-toggle '+(status==="غائب"?"danger":"secondary")+'" data-attendance-student="'+s.id+'" data-status="'+status+'">'+status+'</button></td></tr>'}).join("");
 const gradeRows=roster.map(s=>'<tr><td>'+esc(s.name)+'</td><td><input type="number" min="0" step=".25" max="20" data-assessment-score="'+s.id+'" placeholder="—" style="max-width:100px"></td></tr>').join("");
 shell('<div class="breadcrumb"><a id="teacher-back">مهامي الدراسية</a> / '+esc(c.name)+' / '+esc(subject.name)+'</div><div class="page-head"><div><h1>'+esc(subject.name)+'</h1><p class="muted">'+esc(lv.name)+' — '+esc(c.name)+' · '+roster.length+' تلاميذ</p></div></div><section class="card"><h3>تسجيل الحضور</h3><label>تاريخ الحصة</label><input id="teacher-attendance-date" type="date" value="'+today+'"><p class="muted small">كل التلاميذ حاضرون افتراضياً. اضغط على الحالة لتغييرها إلى غائب أو حاضر.</p><div style="overflow:auto"><table><thead><tr><th>التلميذ</th><th>الحالة</th></tr></thead><tbody>'+attendanceRows+'</tbody></table></div><button id="save-teacher-attendance">حفظ الحضور</button></section><section class="card"><h3>إدخال الأعداد</h3><form id="teacher-assessment-form"><div class="form-grid"><div><label>اسم التقييم</label><input id="teacher-assessment-title" required placeholder="مثال: الفرض الأول"></div><div><label>نوع التقييم</label><select id="teacher-assessment-type"><option>فرض مراقبة</option><option>امتحان</option><option>شفاهي</option><option>تطبيقي</option></select></div><div><label>الثلاثي</label><select id="teacher-assessment-term">'+data.terms.map((t,i)=>'<option value="'+i+'">'+esc(t)+'</option>').join("")+'</select></div><div><label>تاريخ التقييم</label><input id="teacher-assessment-date" type="date" value="'+today+'" required></div><div><label>العدد الأقصى</label><input id="teacher-assessment-max" type="number" min=".25" step=".25" value="20" required></div></div><div style="overflow:auto"><table><thead><tr><th>التلميذ</th><th>العدد</th></tr></thead><tbody>'+gradeRows+'</tbody></table></div><button type="submit">حفظ أعداد التلاميذ</button></form></section>');
 $("#teacher-back").onclick=()=>go("teacher-home");
 $("#teacher-attendance-date").onchange=()=>{const selected=$("#teacher-attendance-date").value;document.querySelectorAll("[data-attendance-student]").forEach(b=>{const record=data.attendance.find(x=>x.studentId===b.dataset.attendanceStudent&&x.subjectId===subject.id&&x.date===selected);const status=record?.status||"حاضر";b.dataset.status=status;b.textContent=status;b.classList.toggle("danger",status==="غائب");b.classList.toggle("secondary",status==="حاضر")})};
 document.querySelectorAll("[data-attendance-student]").forEach(b=>b.onclick=()=>{const next=b.dataset.status==="حاضر"?"غائب":"حاضر";b.dataset.status=next;b.textContent=next;b.classList.toggle("danger",next==="غائب");b.classList.toggle("secondary",next==="حاضر")});
 $("#save-teacher-attendance").onclick=async()=>{const date=$("#teacher-attendance-date").value;if(!date){alert("اختر تاريخ الحصة.");return}const records=[...document.querySelectorAll("[data-attendance-student]")].map(b=>({studentId:b.dataset.attendanceStudent,status:b.dataset.status}));try{await teacherPost("/api/teacher/attendance",{classId:c.id,subjectId:subject.id,date,records});alert("تم حفظ حضور "+records.length+" تلاميذ.");teacherClassPage()}catch(e){alert(e.message)}};
 $("#teacher-assessment-form").onsubmit=async e=>{e.preventDefault();const maxScore=Number($("#teacher-assessment-max").value),records=[...document.querySelectorAll("[data-assessment-score]")].map(i=>({studentId:i.dataset.assessmentScore,score:i.value}));try{const result=await teacherPost("/api/teacher/assessments",{classId:c.id,subjectId:subject.id,title:$("#teacher-assessment-title").value.trim(),type:$("#teacher-assessment-type").value,term:Number($("#teacher-assessment-term").value),date:$("#teacher-assessment-date").value,maxScore,records});alert("تم حفظ أعداد "+result.saved+" تلاميذ.");teacherClassPage()}catch(err){alert(err.message)}};
}
function teachersPage(){
 const rows=data.teachers.map(t=>{const as=data.teacherAssignments.filter(x=>x.teacherId===t.id);return '<div class="card teacher-card" id="teacher-'+t.id+'"><div class="list-row"><div><strong>'+esc(t.name+' '+(t.surname||''))+'</strong><div class="muted small">رقم المعلّم: '+esc(t.code||"غير مُنشأ")+'</div><div class="muted small">'+esc(t.phone||"")+' · '+esc(t.address||"")+'</div></div><div class="row-actions"><button data-assign="'+t.id+'">تعيين الأقسام والمواد</button><button class="secondary" data-edit-t="'+t.id+'">تعديل البيانات</button><button class="secondary" data-reset-t="'+t.id+'">إعادة كلمة المرور</button><button class="danger" data-del-t="'+t.id+'">حذف</button></div></div>'+(as.length?as.map(x=>{const c=data.classes.find(z=>z.id===x.classId),l=data.levels.find(z=>z.id===c?.levelId);return '<div class="assignment-row">'+esc(l?.name||"")+' / '+esc(c?.name||"")+(x.subjectName?' — '+esc(x.subjectName):'')+' <button class="ghost" data-unassign="'+x.id+'">إزالة</button></div>'}).join(""):'<p class="muted small">لا توجد إسنادات حالياً.</p>')+'</div>'}).join("");
 shell('<div class="breadcrumb"><a id="th-home">لوحة الإدارة</a> / المعلمون</div><h1>إدارة المعلمين</h1><section class="card"><h3>إضافة معلّم جديد</h3><form id="new-teacher" class="form-grid"><div><label>الاسم</label><input id="new-teacher-name" required></div><div><label>اللقب</label><input id="new-teacher-surname" required></div><div><label>رقم الهاتف</label><input id="new-teacher-phone" type="tel" required></div><div><label>مكان السكن</label><input id="new-teacher-address" required></div><button type="submit">＋ إنشاء حساب المعلّم</button></form><p class="muted small">سيُنشئ النظام رقم تعريف من 7 أرقام وكلمة مرور خاصة بعد حفظ البيانات.</p></section><div class="list">'+(rows||'<div class="empty">لا يوجد معلمون بعد.</div>')+'</div>');
 $("#th-home").onclick=()=>go("home");
 $("#new-teacher").onsubmit=async e=>{e.preventDefault();const name=$("#new-teacher-name").value.trim(),surname=$("#new-teacher-surname").value.trim(),phone=$("#new-teacher-phone").value.trim(),address=$("#new-teacher-address").value.trim();if(!name||!surname||!phone||!address)return;const code=generateTeacherCode(),password=await generateUniqueTeacherPassword(),salt=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join(""),passwordHash=await hashTeacherPassword(password,salt);data.teachers.push({id:id(),code,name,surname,phone,address,passwordSalt:salt,passwordHash});save();teachersPage();alert("تم إنشاء حساب المعلّم بنجاح.\nرقم المعلّم: "+code+"\nكلمة المرور: "+password+"\n\nانسخ بيانات الدخول واحتفظ بها؛ لن تظهر كلمة المرور مجدداً.");
 };
 document.querySelectorAll("[data-edit-t]").forEach(b=>b.onclick=()=>{const t=data.teachers.find(x=>x.id===b.dataset.editT);if(!t)return;const name=prompt("الاسم:",t.name);if(name===null)return;const surname=prompt("اللقب:",t.surname||"");if(surname===null)return;const phone=prompt("رقم الهاتف:",t.phone||"");if(phone===null)return;const address=prompt("مكان السكن:",t.address||"");if(address===null)return;t.name=name.trim();t.surname=surname.trim();t.phone=phone.trim();t.address=address.trim();save();teachersPage()});
 document.querySelectorAll("[data-reset-t]").forEach(b=>b.onclick=async()=>{const t=data.teachers.find(x=>x.id===b.dataset.resetT);if(!t||!confirm("إنشاء كلمة مرور جديدة لهذا المعلّم؟"))return;const password=await generateUniqueTeacherPassword(t.id),salt=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");t.passwordSalt=salt;t.passwordHash=await hashTeacherPassword(password,salt);save();alert("رقم المعلّم: "+t.code+"\nكلمة المرور الجديدة: "+password+"\n\nأرسلها للمعلّم واحفظها؛ لن تظهر مجدداً.")});
 document.querySelectorAll("[data-del-t]").forEach(b=>b.onclick=()=>{if(confirm("حذف حساب المعلّم وإسناداته؟")){let tid=b.dataset.delT;data.teachers=data.teachers.filter(x=>x.id!==tid);data.teacherAssignments=data.teacherAssignments.filter(x=>x.teacherId!==tid);save();teachersPage()}});
  document.querySelectorAll("[data-assign]").forEach(b=>b.onclick=()=>{
   const tid=b.dataset.assign,host=$("#teacher-"+tid),levels=data.levels;
   const levelOptions=levels.map(l=>'<option value="'+l.id+'">'+esc(l.name)+'</option>').join("");
   host.insertAdjacentHTML("beforeend",'<form class="teacher-assign-form card" id="assign-form-'+tid+'"><h4>تعيين الأقسام والمواد للمعلّم</h4><label>المستوى</label><select class="assign-level" required><option value="">اختر المستوى</option>'+levelOptions+'</select><div class="assign-sections"><p class="muted small">اختر المستوى أولاً لعرض أقسامه.</p></div><div class="actions"><button type="submit">حفظ جميع التعيينات</button><button type="button" class="secondary assign-cancel">إلغاء</button></div></form>');
   const form=$("#assign-form-"+tid),ls=form.querySelector(".assign-level"),sections=form.querySelector(".assign-sections");
   const renderSections=()=>{
    const lv=data.levels.find(x=>x.id===ls.value),choices=data.classes.filter(c=>c.levelId===ls.value);
    if(!lv){sections.innerHTML='<p class="muted small">اختر المستوى أولاً.</p>';return}
    if(!choices.length){sections.innerHTML='<div class="empty">لا توجد أقسام في هذا المستوى بعد.</div>';return}
    sections.innerHTML='<p class="muted small">فعّل كل قسم، ثم حدد المواد التي سيدرّسها المعلّم فيه.</p>'+choices.map(c=>'<div class="card assign-section" style="margin:10px 0;padding:12px"><label style="display:flex;gap:8px;align-items:center;font-weight:700"><input type="checkbox" class="assign-section-toggle" value="'+c.id+'"> '+esc(c.name)+'</label><div class="assign-section-subjects" data-section="'+c.id+'" style="padding-inline-start:24px;opacity:.55">'+(lv.subjects.length?lv.subjects.map(s=>'<label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input type="checkbox" class="assign-subject" data-section="'+c.id+'" value="'+s.id+'" disabled> '+esc(s.name)+'</label>').join(""):'<span class="muted small">لا توجد مواد معرفة لهذا المستوى.</span>')+'</div></div>').join("");
    sections.querySelectorAll(".assign-section-toggle").forEach(toggle=>toggle.onchange=()=>{
     const card=toggle.closest(".assign-section"),subjectInputs=card.querySelectorAll(".assign-subject");
     subjectInputs.forEach(input=>{input.disabled=!toggle.checked;if(!toggle.checked)input.checked=false});
     card.querySelector(".assign-section-subjects").style.opacity=toggle.checked?"1":".55";
    });
   };
   ls.onchange=renderSections;form.querySelector(".assign-cancel").onclick=()=>form.remove();
   form.onsubmit=e=>{
    e.preventDefault();const selectedSections=[...form.querySelectorAll(".assign-section-toggle:checked")];
    if(!selectedSections.length){alert("اختر قسماً واحداً على الأقل.");return}
    const pending=[];
    for(const toggle of selectedSections){
     const classId=toggle.value,selected=[...form.querySelectorAll('.assign-subject[data-section="'+classId+'"]:checked')];
     if(!selected.length){alert("اختر مادة واحدة على الأقل لكل قسم محدد: "+(data.classes.find(c=>c.id===classId)?.name||""));return}
     const cl=data.classes.find(x=>x.id===classId),lv=data.levels.find(x=>x.id===cl?.levelId);
     for(const input of selected){const sub=lv?.subjects.find(x=>x.id===input.value);if(!sub)continue;const duplicate=data.teacherAssignments.some(x=>x.teacherId===tid&&x.classId===classId&&x.subjectId===sub.id);if(!duplicate)pending.push({id:id(),teacherId:tid,classId,levelId:lv.id,subjectId:sub.id,subjectName:sub.name})}
    }
    if(!pending.length){alert("كل التعيينات المحددة موجودة مسبقاً.");form.remove();return}
    data.teacherAssignments.push(...pending);save();teachersPage();
   };
  });
 document.querySelectorAll("[data-unassign]").forEach(b=>b.onclick=()=>{data.teacherAssignments=data.teacherAssignments.filter(x=>x.id!==b.dataset.unassign);save();teachersPage()});
}
function exportBackup(){
 try{
  const backup={app:"My School",formatVersion:1,exportedAt:new Date().toISOString(),data};
  const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  const stamp=new Date().toISOString().replace(/[:.]/g,"-");
  a.href=url;a.download="my-school-backup-"+stamp+".json";
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
  alert("تم تنزيل ملف النسخة الاحتياطية. احتفظ به في مكان آمن خارج الهاتف أيضاً.");
 }catch(error){alert("تعذر إنشاء النسخة الاحتياطية: "+error.message)}
}
function reportsPage(){
 const terms=data.terms.map((t,i)=>'<div class="stat">'+esc(t)+'<strong>'+data.assessments.filter(x=>x.term===i).length+'</strong><span class="muted small">تقييمات</span></div>').join("");
 shell('<div class="breadcrumb"><a id="rp-home">لوحة الإدارة</a> / التقارير</div><h1>التقارير والإحصاءات</h1><section class="card"><h3>النسخ الاحتياطي والاستعادة</h3><p class="muted small">نزّل نسخة كاملة من بيانات المدرسة، أو استعد نسخة سابقة. الاستعادة تستبدل البيانات الحالية بعد التأكيد.</p><div class="actions"><button type="button" id="download-backup">تنزيل نسخة احتياطية</button><button type="button" class="secondary" id="choose-restore">استعادة نسخة</button><input id="restore-backup-file" type="file" accept=".json,application/json" hidden></div><p class="muted small">احتفظ بنسخة خارج الهاتف وبشكل دوري.</p></section><div class="stats">'+terms+'</div><section class="card"><h3>التلاميذ حسب المستوى</h3><div class="list">'+data.levels.map(l=>{let cs=data.classes.filter(c=>c.levelId===l.id);return '<div class="list-row"><b>'+esc(l.name)+'</b><span>'+cs.length+' أقسام · '+data.students.filter(s=>cs.some(c=>c.id===s.classId)).length+' تلاميذ</span></div>'}).join("")+'</div></section><p class="muted small">إحصاءات أولية للبيانات المحفوظة محلياً.</p>');
 $("#rp-home").onclick=()=>go("home");
 $("#download-backup").onclick=exportBackup;
 $("#choose-restore").onclick=()=>$("#restore-backup-file").click();
 $("#restore-backup-file").onchange=async e=>{
  const file=e.target.files?.[0];if(!file)return;
  let previous=null,swapped=false;
  try{
   if(file.size>10*1024*1024)throw new Error("حجم النسخة يتجاوز الحد المسموح (10 MB).");
   const parsed=JSON.parse(await file.text()),next=parsed?.data;
   const arrays=["levels","classes","students","teachers","teacherAssignments","grades","attendance","assessments","terms"];
   if(parsed?.app!=="My School"||parsed?.formatVersion!==1||!next||arrays.some(key=>!Array.isArray(next[key])))throw new Error("صيغة النسخة الاحتياطية غير معروفة أو ناقصة.");
   if(!next.levels.length)throw new Error("يجب أن تحتوي النسخة على مستوى دراسي واحد على الأقل.");
   if(!confirm("سيتم استبدال جميع بيانات المدرسة الحالية بالنسخة المؤرخة "+(parsed.exportedAt||"غير معروف")+". هل تريد المتابعة؟"))return;
   previous=data;data=next;data.notes ||= [];data.subjectCatalog ||= [];swapped=true;
   save();await cloudSyncQueue;
   if(cloudSyncPaused)throw new Error("لم يكتمل الحفظ المركزي. سجّل الخروج ثم أعد تحميل البيانات قبل المتابعة.");
   alert("تمت استعادة النسخة الاحتياطية ومزامنتها مع قاعدة البيانات المركزية.");
   reportsPage();
  }catch(error){if(swapped&&previous){data=previous;localStorage.setItem(KEY,JSON.stringify(previous));}alert("تعذرت استعادة النسخة: "+error.message);}
  finally{e.target.value="";}
 };
}

 function subjectsPage(){let l=level();if(!l)return go("home");const levelClassIds=data.classes.filter(c=>c.levelId===l.id).map(c=>c.id),levelStudents=data.students.filter(s=>levelClassIds.includes(s.classId));shell('<div class="breadcrumb"><a id="back-level">عودة إلى '+esc(l.name)+'</a></div><section class="card"><h2>المواد الدراسية المشتركة — '+esc(l.name)+'</h2><p class="muted small">كل الأقسام والتلاميذ في هذا المستوى يعتمدون قائمة المواد نفسها.</p><form id="subject-form" class="toolbar"><input id="subject-name" placeholder="اسم المادة" required><label>الكوفيسيون</label><input id="subject-coefficient" type="number" min="0.1" max="20" step="0.1" value="1" required style="max-width:100px"><button>＋ إضافة مادة للمستوى</button></form><div class="list">'+(l.subjects.length?l.subjects.map(s=>'<div class="list-row"><div><strong>'+esc(s.name)+'</strong><div class="muted small">الكوفيسيون: '+Number(s.coefficient||1)+'</div></div><div class="row-actions"><button data-edit-sub="'+s.id+'">تعديل الكوفيسيون</button><button class="danger" data-del-sub="'+s.id+'">حذف</button></div></div>').join(""):'<div class="empty">لم تتم إضافة مواد بعد.</div>')+'</div><p class="muted small">عدد الأقسام: '+levelClassIds.length+' · عدد التلاميذ: '+levelStudents.length+'</p></section>');$("#back-level").onclick=()=>go("level");$("#subject-form").onsubmit=e=>{e.preventDefault();let n=$("#subject-name").value.trim(),coefficient=Number($("#subject-coefficient").value);if(!n)return;if(l.subjects.some(s=>s.name.trim().toLowerCase()===n.toLowerCase())){alert("هذه المادة موجودة بالفعل في المستوى.");return}if(!Number.isFinite(coefficient)||coefficient<=0){alert("يجب أن يكون الكوفيسيون أكبر من صفر");return}const sub={id:id(),name:n,coefficient};l.subjects.push(sub);levelStudents.forEach(st=>{st.subjects ||= [];st.subjects.push({...sub})});save();render()};document.querySelectorAll("[data-edit-sub]").forEach(b=>b.onclick=()=>{let sub=l.subjects.find(x=>x.id===b.dataset.editSub);if(!sub)return;let value=prompt("الكوفيسيون الجديد للمادة "+sub.name+":",String(sub.coefficient||1));if(value===null)return;let coefficient=Number(value);if(!Number.isFinite(coefficient)||coefficient<=0){alert("يجب أن يكون الكوفيسيون أكبر من صفر");return}sub.coefficient=coefficient;levelStudents.forEach(st=>{const own=st.subjects?.find(x=>x.id===sub.id);if(own)own.coefficient=coefficient});save();render()});document.querySelectorAll("[data-del-sub]").forEach(b=>b.onclick=()=>{if(!confirm("إزالة المادة من المنهج النشط؟ ستبقى الأعداد والغيابات والتقييمات التاريخية محفوظة، لكن إسنادات التدريس لهذه المادة ستُلغى."))return;const sid=b.dataset.delSub;l.subjects=l.subjects.filter(s=>s.id!==sid);levelStudents.forEach(st=>{st.subjects=(st.subjects||[]).filter(s=>s.id!==sid)});data.teacherAssignments=data.teacherAssignments.filter(x=>x.subjectId!==sid);save();render()})}
render();
})();
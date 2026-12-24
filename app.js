'use strict';
const SERVICES=['کاشت','ژل پولیش','لمینت','کاور','ریموو','ترمیم','تعویض لاک','خدمات پا'];
const METHODS=['کارت به کارت','دستگاه پوز','نقد'];
const SOURCES=['معرفی از طرف سالن','معرفی از طرف مشتری','پیج اینستاگرام','ارتباط شخصی'];
const STATUSES=['رزرو','انجام شد','لغو','نیامد'];
const $=(s,e=document)=>e.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const en=v=>String(v??'').replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
const num=n=>Number(n||0).toLocaleString('fa-IR');
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const date=s=>new Date(s+'T12:00:00');
const add=(s,n)=>{const d=date(s);d.setDate(d.getDate()+n);return iso(d)};
// تاریخ شمسی با تقویم داخلی مرورگر
const jf=new Intl.DateTimeFormat('en-US-u-ca-persian',{year:'numeric',month:'numeric',day:'numeric'});
const J=s=>{const p=Object.fromEntries(jf.formatToParts(date(s)).map(x=>[x.type,x.value]));return{y:+p.year,m:+p.month,d:+p.day}};
const MONTHS=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const WD=['یک','دو','سه','چهار','پنج','جمعه','شنبه'];
const jstr=s=>{const j=J(s);return`${j.y}/${String(j.m).padStart(2,'0')}/${String(j.d).padStart(2,'0')}`};
function fromJ(str){
  const m=en(str).match(/^(1[34]\d\d)[\/\-](\d{1,2})[\/\-](\d{1,2})$/);if(!m)return null;
  const[y,mo,d]=m.slice(1).map(Number);
  let s=add(`${y+621}-03-15`,(mo<=7?(mo-1)*31:(mo-1)*30+6)+d-1);
  for(let i=0;i<15;i++){const t=add(s,i),j=J(t);if(j.y===y&&j.m===mo&&j.d===d)return t}
  return null;
}
let db={customers:[],appts:[]},me='',tab='day',day=iso(new Date()),query='',month=J(day),snapshot='';

async function api(a,body){
  const r=await fetch('api.php?a='+a,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({error:'پاسخ نامعتبر از سرور'}));
  if(r.status===401&&a!=='login'){me='';$('#dlg').close();loginView();throw Error(d.error)}
  if(!r.ok||d.error)throw Error(d.error||'خطا');
  return d;
}
function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(t._t);t._t=setTimeout(()=>t.style.display='none',3500)}
async function load(force){
  const d=await api('data'),s=JSON.stringify(d);
  if(force||s!==snapshot){snapshot=s;db=d;render()}
}
const cust=id=>db.customers.find(c=>c.id==id)||{name:'؟',phone:''};

function loginView(){
  $('#app').innerHTML=`<h1>ورود</h1><form class="card"><label>نام کاربری<input name="username" autocomplete="username" required></label><label>رمز<input name="password" type="password" autocomplete="current-password" required></label><p class="err"></p><button class="primary">ورود</button></form>`;
  submit($('#app form'),async f=>{await api('login',f);start()});
}
function setupView(){
  const u=i=>`<h2>کاربر ${num(i)}</h2><label>نام<input name="name${i}" required></label><label>نام کاربری<input name="username${i}" required></label><label>رمز (حداقل ۸ نویسه)<input name="password${i}" type="password" minlength="8" required></label>`;
  $('#app').innerHTML=`<h1>راه‌اندازی اولیه</h1><form class="card">${u(1)}${u(2)}<p class="err"></p><button class="primary">ساخت دو کاربر</button></form>`;
  submit($('#app form'),async f=>{await api('setup',{users:[1,2].map(i=>({name:f['name'+i],username:f['username'+i],password:f['password'+i]}))});loginView()});
}
function submit(form,fn){
  form.onsubmit=async e=>{e.preventDefault();const b=$('button.primary',form);b.disabled=true;$('.err',form).textContent='';
    try{await fn(Object.fromEntries(new FormData(form)))}catch(x){$('.err',form).textContent=x.message}b.disabled=false};
}

function apptCard(a,withDate){
  const c=cust(a.customer_id),rest=a.amount-a.deposit;
  return`<div class="card" data-appt="${a.id}" tabindex="0"><div class="row between"><b>${esc(withDate?jstr(a.date):c.name)}</b><span dir="ltr">${a.start} – ${a.end}</span></div>
  <div class="row between"><span class="mute">${esc(a.service||'خدمت نامشخص')}${a.design?' + طراحی':''}${a.effect?' + افکت':''}</span><span class="tag ${a.status==='انجام شد'?'ok':a.status==='رزرو'?'':'bad'}">${a.status}</span></div>
  ${a.amount?`<div class="mute">${num(a.amount)} تومان${a.status==='رزرو'&&a.deposit?` · مانده ${num(rest)}`:''}</div>`:''}</div>`;
}
const views={
  day(){
    const offset=(date(day).getDay()+1)%7,first=add(day,-offset);
    const week=[...Array(7)].map((_,i)=>{const s=add(first,i),n=db.appts.filter(a=>a.date===s&&a.status!=='لغو').length;
      return`<button data-day="${s}" class="${s===day?'on':''}">${WD[date(s).getDay()]}<br><b>${num(J(s).d)}</b><br>${n?'● '+num(n):'–'}</button>`}).join('');
    const list=db.appts.filter(a=>a.date===day);
    const j=J(day);
    return`<div class="row between"><button data-day="${add(day,-7)}">هفته قبل</button><button data-day="${iso(new Date())}">امروز</button><button data-day="${add(day,7)}">هفته بعد</button></div>
    <h1>${WD[date(day).getDay()]}${[5,6].includes(date(day).getDay())?'':'‌شنبه'}، ${num(j.d)} ${MONTHS[j.m-1]}</h1><div class="week">${week}</div>
    <p><button class="primary" data-new="appt">+ وقت جدید</button></p>${list.map(a=>apptCard(a)).join('')||'<p class="mute">وقتی برای این روز ثبت نشده است.</p>'}`;
  },
  customers(){
    return`<h1>مشتریان</h1><div class="row"><input id="q" placeholder="جستجوی نام یا موبایل" value="${esc(query)}"></div><p><button class="primary" data-new="customer">+ مشتری جدید</button></p><div id="list">${custList()}</div>`;
  },
  report(){
    const rows=db.appts.filter(a=>{const j=J(a.date);return j.y===month.y&&j.m===month.m});
    const done=rows.filter(a=>a.status==='انجام شد'),total=done.reduce((s,a)=>s+a.amount,0),people=new Set(done.map(a=>a.customer_id)).size;
    const group=(key,title)=>{const g={};done.forEach(a=>{const k=a[key]||'نامشخص';g[k]??=[0,0];g[k][0]++;g[k][1]+=a.amount});
      return`<h2>${title}</h2><table><tr><th>${title}</th><th>تعداد</th><th>تومان</th></tr>${Object.entries(g).map(([k,v])=>`<tr><td>${esc(k)}</td><td>${num(v[0])}</td><td>${num(v[1])}</td></tr>`).join('')}</table>`};
    return`<div class="row between"><button data-month="-1">ماه قبل</button><h1>${MONTHS[month.m-1]} ${String(month.y).replace(/\d/g,d=>'۰۱۲۳۴۵۶۷۸۹'[d])}</h1><button data-month="1">ماه بعد</button></div>
    <div class="stats"><div>درآمد (تومان)<b>${num(total)}</b></div><div>خدمات انجام‌شده<b>${num(done.length)}</b></div><div>تعداد مشتری<b>${num(people)}</b></div><div>میانگین هر مشتری<b>${num(people?Math.round(total/people):0)}</b></div></div>
    ${group('service','خدمت')}${group('method','روش پرداخت')}
    <p class="row"><button data-csv>دریافت خروجی اکسل وقت‌ها</button><button data-logout>خروج</button></p>`;
  }
};
function custList(){
  const q=en(query);
  return db.customers.filter(c=>!q||c.name.includes(query.trim())||c.phone.includes(q)).map(c=>{
    const v=db.appts.filter(a=>a.customer_id===c.id&&a.status==='انجام شد');
    return`<div class="card" data-cust="${c.id}" tabindex="0"><div class="row between"><b>${esc(c.name)}</b><span dir="ltr" class="mute">${c.phone}</span></div><div class="mute">${num(v.length)} مراجعه · ${num(v.reduce((s,a)=>s+a.amount,0))} تومان</div></div>`}).join('')||'<p class="mute">مشتری‌ای پیدا نشد.</p>';
}
function render(){
  if(!me)return;
  $('#app').innerHTML=`<div class="mute">کاربر: ${esc(me)}</div>${views[tab]()}<nav>${[['day','تقویم'],['customers','مشتریان'],['report','گزارش']].map(([k,t])=>`<button data-tab="${k}" class="${tab===k?'on':''}">${t}</button>`).join('')}</nav>`;
}

const opts=(list,v,empty)=>(empty!==undefined?`<option value="">${empty}</option>`:'')+list.map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('');
const inp=(label,name,v,extra='')=>`<label>${label}<input name="${name}" value="${esc(v)}" ${extra}></label>`;
function open(title,body,del){
  const d=$('#dlg');
  d.innerHTML=`<form><h2>${title}</h2><div class="grid">${body}</div><p class="err"></p><div class="row between"><span class="row"><button class="primary">ذخیره</button><button type="button" data-close>بستن</button></span>${del?'<button type="button" class="danger" data-del>حذف</button>':''}</div></form>`;
  d.showModal();$('[data-close]',d).onclick=()=>d.close();
  if(del)$('[data-del]',d).onclick=async()=>{if(!confirm('حذف شود؟ قابل بازگشت نیست.'))return;try{await api('delete',del);d.close();await load()}catch(x){$('.err',d).textContent=x.message}};
  return $('form',d);
}
function customerForm(c={},after){
  const refs=db.customers.filter(x=>x.id!==c.id).map(x=>`<option value="${x.id}" ${x.id===c.referrer_id?'selected':''}>${esc(x.name)} – ${x.phone}</option>`).join('');
  const history=c.id?db.appts.filter(a=>a.customer_id===c.id).reverse():[];
  const referred=db.customers.filter(x=>c.id&&x.referrer_id===c.id).length;
  const f=open(c.id?'پرونده مشتری':'مشتری جدید',
    inp('نام و نام خانوادگی','name',c.name,'required')+inp('موبایل','phone',c.phone,'required inputmode="tel" dir="ltr"')+
    inp('تاریخ تولد (مثلاً 1375/06/20)','birth',c.birth,'dir="ltr"')+inp('شغل','job',c.job)+
    `<label>نحوه آشنایی<select name="source">${opts(SOURCES,c.source,'—')}</select></label><label>معرف<select name="referrer_id"><option value="">—</option>${refs}</select></label>
    <label>وضعیت<select name="rating">${opts(['خوب','متوسط','بد'],c.rating,'—')}</select></label><label class="full">توضیحات<textarea name="note" rows="2">${esc(c.note)}</textarea></label>`+
    (c.id?`<div class="full"><div class="mute">تعداد معرفی: ${num(referred)}</div>${history.map(a=>apptCard(a,true)).join('')}</div>`:''),
    c.id&&{type:'customer',id:c.id});
  submit(f,async v=>{v.phone=en(v.phone);const r=await api('customer',{...v,id:c.id,version:c.version});$('#dlg').close();await load();after?.(r.id)});
}
function apptForm(a){
  a??={date:day,start:'11:00',end:'13:00',status:'رزرو'};
  const label=c=>`${c.name} - ${c.phone}`;
  const f=open(a.id?'ویرایش وقت':'وقت جدید',
    `<label class="full">مشتری (نام یا موبایل را بنویسید و انتخاب کنید)<input name="who" list="cl" autocomplete="off" required value="${a.customer_id?esc(label(cust(a.customer_id))):''}"><datalist id="cl">${db.customers.map(c=>`<option value="${esc(label(c))}">`).join('')}</datalist></label>
    <button type="button" class="full" data-addc>+ مشتری جدید</button>`+
    inp('تاریخ (شمسی)','jdate',jstr(a.date),'required dir="ltr"')+`<label>وضعیت<select name="status">${opts(STATUSES,a.status)}</select></label>`+
    inp('شروع','start',a.start,'type="time" required')+inp('پایان','end',a.end,'type="time" required')+
    `<label>خدمت<select name="service">${opts(SERVICES,a.service,'—')}</select></label><label>روش پرداخت<select name="method">${opts(METHODS,a.method,'—')}</select></label>`+
    inp('مبلغ کل (تومان)','amount',a.amount||'','inputmode="numeric" dir="ltr"')+inp('بیعانه (تومان)','deposit',a.deposit||'','inputmode="numeric" dir="ltr"')+
    `<label><input type="checkbox" name="design" ${a.design?'checked':''}> طراحی</label><label><input type="checkbox" name="effect" ${a.effect?'checked':''}> افکت</label>
    <label class="full">توضیحات<textarea name="note" rows="2">${esc(a.note)}</textarea></label>`+(a.by_name?`<div class="full mute">آخرین تغییر: ${esc(a.by_name)}</div>`:''),
    a.id&&{type:'appt',id:a.id});
  $('[data-addc]',f).onclick=()=>{
    const keep=Object.fromEntries(new FormData(f));
    const draft={...a,...keep,date:fromJ(keep.jdate)||a.date,design:!!keep.design,effect:!!keep.effect};
    customerForm({},id=>apptForm({...draft,customer_id:id}));
  };
  submit(f,async v=>{
    const c=db.customers.find(c=>label(c)===v.who.trim());
    if(!c)throw Error('مشتری را از فهرست انتخاب کنید یا «مشتری جدید» را بزنید');
    const d=fromJ(v.jdate);if(!d)throw Error('تاریخ را به شکل 1405/10/03 بنویسید');
    const money=x=>{const t=en(x).replace(/[,٬،\s]/g,'');if(t&&!/^\d+$/.test(t))throw Error('مبلغ فقط عدد باشد');return+t};
    const body={...v,id:a.id,version:a.version,customer_id:c.id,date:d,amount:money(v.amount),deposit:money(v.deposit)};
    let r=await api('appt',body);
    if(r.conflict){if(!confirm(r.conflict+'\nبا این حال ثبت شود؟'))return;r=await api('appt',{...body,force:true})}
    $('#dlg').close();day=d;await load(true);toast('ذخیره شد');
  });
}
function csv(){
  const cell=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return'"'+s.replace(/"/g,'""')+'"'};
  const rows=[['تاریخ','شروع','پایان','نام','موبایل','خدمت','طراحی','افکت','وضعیت','مبلغ','بیعانه','روش پرداخت','توضیحات'],
    ...db.appts.map(a=>{const c=cust(a.customer_id);return[jstr(a.date),a.start,a.end,c.name,'\t'+c.phone,a.service,a.design?'بله':'',a.effect?'بله':'',a.status,a.amount,a.deposit,a.method,a.note]})];
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv'}));
  link.download='nobat-'+iso(new Date())+'.csv';link.click();
}
document.addEventListener('click',async e=>{
  const t=e.target.closest('[data-tab],[data-day],[data-month],[data-new],[data-appt],[data-cust],[data-csv],[data-logout]');if(!t)return;
  const d=t.dataset;
  if(d.tab){tab=d.tab;render()}
  else if(d.day){day=d.day;render()}
  else if(d.month){let m=month.m+ +d.month,y=month.y;if(m<1){m=12;y--}if(m>12){m=1;y++}month={y,m};render()}
  else if(d.new==='appt')apptForm();
  else if(d.new==='customer')customerForm();
  else if(d.appt)apptForm(db.appts.find(a=>a.id==d.appt));
  else if(d.cust)customerForm(db.customers.find(c=>c.id==d.cust));
  else if('csv'in d)csv();
  else if('logout'in d){await api('logout',{});me='';loginView()}
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('.card[tabindex]'))e.target.click()});
document.addEventListener('input',e=>{if(e.target.id==='q'){query=e.target.value;$('#list').innerHTML=custList()}});
async function start(){
  try{const s=await api('status');if(s.setup)return setupView();if(!s.user)return loginView();me=s.user;await load(true)}
  catch(x){if(!$('#app form'))$('#app').textContent=x.message}
}
// دریافت تغییرات نفر دیگر
setInterval(()=>{if(me&&!$('#dlg').open&&document.activeElement?.id!=='q'&&!document.hidden)load().catch(()=>{})},10000);
start();

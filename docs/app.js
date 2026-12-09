import {supabaseUrl,supabaseKey} from "./config.js";
import {demo} from "./demo.js";
import {connect} from "./online.js";

const $=selector=>document.querySelector(selector);
const dialog=$("#dialog");
const online=Boolean(supabaseUrl&&supabaseKey);
const esc=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const plural=(n,one,few,many)=>n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many;
let api, user, data, group="", toastTimer, activeFilm=null;
const pendingInvite=new URLSearchParams(location.search).get("invite")||"";

function notice(message=""){ $("#notice").textContent=message; }
function toast(message){
  $("#toast").textContent=message;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$("#toast").textContent="",3000);
}
function groupName(id){return data.groups.find(item=>item.id===id)?.name;}
function memberName(id){return data.members.find(item=>item.user_id===id)?.name||"Участник";}
function avatar(member,index){
  return `<span class="avatar ${index?"second":""}" aria-hidden="true">${esc(member.name[0]?.toUpperCase())}</span>`;
}
function dropdownGroups(id){
  return `<option value="">Без подборки</option>${data.groups.map(item=>`<option value="${esc(item.id)}" ${id===item.id?"selected":""}>${esc(item.name)}</option>`).join("")}`;
}
function render(){
  const member=data?.members.find(item=>item.user_id===user?.id);
  $("#account").innerHTML=member?`<button class="profile" data-action="profile">${avatar(member,data.members.indexOf(member))}${esc(member.name)} <span aria-hidden="true">⌄</span></button>`:
    `<button class="secondary" data-action="profile">${user?"Настроить фильмотеку":"Войти"}</button>`;
  $("#mode").textContent=online?"Общая фильмотека":"Демо · данные в этом браузере";
  $("#groups").innerHTML=data?[[ "", "Все фильмы" ],...data.groups.map(item=>[item.id,item.name])].map(([id,name])=>
    `<button class="tab ${group===id?"active":""}" data-action="filter" data-id="${esc(id)}" aria-pressed="${group===id}">${esc(name)}</button>`).join("")+
    '<button class="tab" data-action="group">＋ Подборка</button>':"";
  renderFilms();
}
function renderFilms(){
  const q=$("#query").value.trim().toLocaleLowerCase("ru");
  const films=data?.films.filter(film=>(!group||film.group_id===group)&&[film.title,film.genre,film.year].some(value=>String(value??"").toLocaleLowerCase("ru").includes(q)))||[];
  $("#count").textContent=data?`${films.length} ${plural(films.length,"фильм","фильма","фильмов")} · ${data.groups.length} ${plural(data.groups.length,"подборка","подборки","подборок")}`:"";
  $("#films").innerHTML=films.map(film=>{
    const name=groupName(film.group_id);
    const details=[film.year,film.genre].filter(Boolean).join(" · ");
    const image=film.image&&(/^[a-z]+\.jpg$/.test(film.image)||/^https:\/\//.test(film.image))?film.image:"";
    return `<button class="card" data-action="film" data-id="${esc(film.id)}"><span class="poster"><span aria-hidden="true">${esc(film.title.slice(0,1).toUpperCase())}</span>${image?`<img src="${esc(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:""}${name?`<span class="pill">${esc(name)}</span>`:""}</span><span class="card-body"><span class="card-title">${esc(film.title)}</span><span class="meta">${esc(details)||" "}</span><span class="scores">${data.members.map((member,i)=>{const score=film.ratings.find(rating=>rating.user_id===member.user_id)?.score;return `<span class="score" title="${esc(member.name)}" aria-label="${esc(member.name)}: ${score??"без оценки"}">${avatar(member,i)} ${score??"—"}</span>`;}).join("")}</span></span></button>`;
  }).join("")||`<div class="empty">${!data?"Войдите, чтобы создать фильмотеку или присоединиться по приглашению.":q?"По вашему запросу ничего не нашлось.":"В этой подборке пока нет фильмов."}</div>`;
}
$("#films").addEventListener("error",event=>{if(event.target.tagName==="IMG")event.target.remove();},true);
$("#query").addEventListener("input",renderFilms);

function show(title,body){
  activeFilm=null;
  dialog.innerHTML=`<div class="dialog-head"><h2>${esc(title)}</h2><button class="close" data-action="close" aria-label="Закрыть">×</button></div>${body}`;
  if(!dialog.open) dialog.showModal();
}
function form(action,fields,label){
  return `<form class="form" data-form="${action}">${fields}<p class="error" role="alert"></p><div class="actions"><button type="submit" class="primary">${label}</button></div></form>`;
}
function field(label,name,attributes=""){
  return `<label>${label}<input name="${name}" ${attributes}></label>`;
}
function filmForm(film){
  show(film?"Изменить фильм":"Добавить фильм",form("save-film",
    `<input type="hidden" name="id" value="${esc(film?.id)}">`+
    field("Название","title",`required maxlength="150" value="${esc(film?.title)}"`)+
    field("Год","year",`type="number" min="1888" max="2200" value="${esc(film?.year)}"`)+
    field("Жанр","genre",`maxlength="60" value="${esc(film?.genre)}"`)+
    field("Ссылка на постер","image",`maxlength="1500" placeholder="https://…" value="${esc(film?.image)}"`)+
    `<label>Подборка<select name="group_id">${dropdownGroups(film?.group_id??group)}</select></label>`,"Сохранить"));
}
function filmDetails(id){
  const film=data?.films.find(item=>item.id===id);
  if(!film) return;
  const myScore=film.ratings.find(rating=>rating.user_id===user.id)?.score??0;
  const date=new Intl.DateTimeFormat("ru",{dateStyle:"medium",timeStyle:"short"});
  const scores=data.members.map((item,i)=>`<span class="score">${avatar(item,i)} ${esc(item.name)} · ${film.ratings.find(rating=>rating.user_id===item.user_id)?.score??"—"}</span>`).join("");
  const comments=[...film.comments].sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(item=>`<article class="comment"><strong>${esc(memberName(item.user_id))}</strong> <time datetime="${esc(item.created_at)}">${esc(date.format(new Date(item.created_at)))}</time><p>${esc(item.body)}</p></article>`).join("");
  show(film.title,`<div class="actions"><button class="secondary" data-action="edit" data-id="${esc(id)}">Изменить фильм</button></div>
    <section class="dialog-section"><h3>Оценки</h3><div class="score-list">${scores}</div>${form("rate",`<input type="hidden" name="id" value="${esc(id)}"><label>Моя оценка<select name="score">${Array.from({length:11},(_,n)=>`<option value="${n}" ${n===myScore?"selected":""}>${n||"Без оценки"}</option>`).join("")}</select></label>`,"Сохранить оценку")}</section>
    <section class="dialog-section"><h3>Комментарии</h3>${comments||'<p class="small">Комментариев пока нет.</p>'}<div class="comment-form">${form("comment",`<input type="hidden" name="id" value="${esc(id)}"><label>Ваш комментарий<textarea name="body" maxlength="1500" required placeholder="Поделитесь впечатлением"></textarea></label>`,"Отправить")}</div></section>`);
  activeFilm=id;
}
function profile(signUp=false){
  if(!online){
    show("Демо-профили",`<div class="actions">${data.members.map((m,i)=>`<button class="profile" data-action="demo-user" data-id="${esc(m.user_id)}">${avatar(m,i)}${esc(m.name)}${m.user_id===user.id?" ✓":""}</button>`).join("")}</div><p class="small dialog-section">Переключайте профили, чтобы попробовать отдельные оценки и комментарии.</p>`);
    return;
  }
  if(!user){
    show(signUp?"Создать аккаунт":"Войти",form(signUp?"signup":"signin",
      field("Email","email","type=email autocomplete=email required")+
      field("Пароль","password",`type=password minlength=8 autocomplete=${signUp?"new-password":"current-password"} required`),
      signUp?"Зарегистрироваться":"Войти")+
      `<div class="dialog-section"><button class="secondary" data-action="${signUp?"profile":"signup"}">${signUp?"Уже есть аккаунт":"Создать аккаунт"}</button></div>`);
    return;
  }
  const signOut='<button class="secondary" data-action="signout">Выйти</button>';
  if(!data){
    const name=field("Ваше имя","name","required maxlength=40");
    show("Ваша фильмотека",form("join",name+field("Код приглашения","code",`required maxlength=64 value="${esc(pendingInvite)}"`),"Присоединиться")+
      `<div class="dialog-section">${form("create",name,"Создать фильмотеку")}</div><div class="dialog-section">${signOut}</div>`);
    return;
  }
  const invite=data.members.length<2&&data.space.owner_id===user.id?
    `<p class="small">Отправьте партнёру ссылку. После регистрации он сможет присоединиться к вашей фильмотеке.</p><div class="actions dialog-section"><button class="primary" data-action="copy">Скопировать приглашение</button></div>`:"";
  show("Участники",`<div class="score-list">${data.members.map((m,i)=>`<span class="score">${avatar(m,i)} ${esc(m.name)}</span>`).join("")}</div>${invite}<div class="dialog-section">${signOut}</div>`);
}
async function refresh(){
  user=await api.user();
  data=await api.load(user);
  render();
}
const actions={
  profile:()=>profile(),
  signup:()=>profile(true),
  close:()=>dialog.close(),
  add:()=>data?filmForm():profile(),
  group:()=>show("Новая подборка",form("group",field("Название","name","required maxlength=60"),"Создать подборку")),
  filter:id=>{group=id;render();},
  film:filmDetails,
  edit:id=>filmForm(data.films.find(item=>item.id===id)),
  "demo-user":async id=>{api.selectUser(id);await refresh();dialog.close();},
  signout:async()=>{await api.signOut();group="";await refresh();dialog.close();},
  copy:async()=>{
    const link=new URL("./",location.href);
    link.searchParams.set("invite",data.space.invite);
    try{await navigator.clipboard.writeText(link.href);dialog.close();toast("Ссылка скопирована");}
    catch{show("Ссылка-приглашение",`<p class="code">${esc(link.href)}</p>`);}
  }
};
document.addEventListener("click",async event=>{
  const button=event.target.closest("[data-action]");
  if(!button||!api) return;
  try{await actions[button.dataset.action](button.dataset.id);}
  catch(error){toast(error.message);}
});
dialog.addEventListener("close",()=>{activeFilm=null;});

const value=(fields,name)=>String(fields.get(name)||"").trim();
const required=(fields,name)=>{
  const result=value(fields,name);
  if(!result) throw new Error("Заполните обязательные поля.");
  return result;
};
const submit={
  "save-film":async fields=>{
    const id=value(fields,"id");
    const image=value(fields,"image");
    const prior=data.films.find(item=>item.id===id);
    if(image&&image!==prior?.image){
      let url;
      try{url=new URL(image);}catch{throw new Error("Введите ссылку на постер, начинающуюся с https://.");}
      if(url.protocol!=="https:") throw new Error("Введите ссылку на постер, начинающуюся с https://.");
    }
    await api.saveFilm(data.space.id,{title:required(fields,"title"),year:Number(value(fields,"year"))||null,genre:value(fields,"genre"),image,group_id:value(fields,"group_id")||null},id);
    return id?{film:id}:{message:"Фильм добавлен"};
  },
  group:async fields=>{
    const name=required(fields,"name");
    if(data.groups.some(item=>item.name.toLocaleLowerCase("ru")===name.toLocaleLowerCase("ru"))) throw new Error("Такая подборка уже есть.");
    await api.addGroup(data.space.id,name);
    return {groupName:name};
  },
  rate:async fields=>{
    const id=value(fields,"id");
    await api.rate(data.space.id,id,user.id,Number(value(fields,"score")));
    return {film:id};
  },
  comment:async fields=>{
    const id=value(fields,"id");
    await api.comment(data.space.id,id,user.id,required(fields,"body"));
    return {film:id};
  },
  signin:async fields=>{
    await api.signIn(required(fields,"email"),String(fields.get("password")));
    return {onboard:true};
  },
  signup:async fields=>{
    const result=await api.signUp(required(fields,"email"),String(fields.get("password")));
    return result.session?{onboard:true}:{message:"Проверьте почту и подтвердите регистрацию."};
  },
  create:async fields=>{await api.create(required(fields,"name"));return {onboard:true};},
  join:async fields=>{await api.join(required(fields,"name"),required(fields,"code"));return {};}
};
dialog.addEventListener("submit",async event=>{
  event.preventDefault();
  const element=event.target;
  const button=element.querySelector('button[type="submit"]');
  const errorSlot=element.querySelector(".error");
  errorSlot.textContent="";
  button.disabled=true;
  try{
    const result=await submit[element.dataset.form](new FormData(element));
    await refresh();
    if(result.groupName){group=data.groups.find(item=>item.name===result.groupName)?.id||"";render();}
    if(result.film) filmDetails(result.film);
    else if(result.onboard) profile();
    else dialog.close();
    if(result.message) toast(result.message);
  }catch(error){errorSlot.textContent=error.message;}
  finally{button.disabled=false;}
});
try{
  api=online?await connect(supabaseUrl,supabaseKey):demo;
  await refresh();
  if(online&&pendingInvite&&!data) profile();
  if(online) setInterval(async()=>{
    if(!user||!data||document.hidden) return;
    try{
      const changed=await api.load(user);
      if(JSON.stringify(changed)===JSON.stringify(data)) return;
      data=changed;
      render();
      if(activeFilm&&!dialog.contains(document.activeElement)) filmDetails(activeFilm);
    }catch{ /* Keep the last successfully loaded library during a network interruption. */ }
  },12000);
  else window.addEventListener("storage",()=>refresh());
}catch(error){notice(`Не удалось загрузить фильмотеку. ${error.message}`);}

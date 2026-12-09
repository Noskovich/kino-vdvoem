import {supabaseUrl,supabaseKey} from "./config.js";
import {demo} from "./demo.js?v=7";
import {connect} from "./online.js?v=8";

const $=selector=>document.querySelector(selector);
const dialog=$("#dialog");
const online=Boolean(supabaseUrl&&supabaseKey);
const esc=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const plural=(n,one,few,many)=>n%100>=11&&n%100<=14?many:n%10===1?one:n%10>=2&&n%10<=4?few:many;
let api, user, data, group="", toastTimer, activeFilm=null;
let refreshVersion=0, polling=false;
const seenByAccount=new Map();
const commentIcon='<svg class="activity-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M5 4.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 3v-3H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z"/><path d="M7.5 9h9m-9 4h6"/></svg>';
const bellIcon='<svg class="activity-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2.1 2.1 0 0 0 4 0"/></svg>';
const reactionOptions=[["❤️","Сердце"],["👍","Нравится"],["😂","Смешно"]];
const pendingReactions=new Set();
const date=new Intl.DateTimeFormat("ru",{dateStyle:"medium",timeStyle:"short"});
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
function seenKey(){
  return `kino-seen-comments-v1:${data.space.id}:${user.id}`;
}
function seenComments(){
  const key=seenKey();
  if(!seenByAccount.has(key)){
    let ids=[];
    try{ids=JSON.parse(localStorage.getItem(key))||[];}catch{}
    seenByAccount.set(key,new Set(ids));
  }
  return seenByAccount.get(key);
}
function commentEntries(film){
  return film.comments.map((comment,index)=>({...comment,key:comment.id??`${film.id}:${index}:${comment.created_at}`}));
}
function unreadComments(film){
  const seen=seenComments();
  return commentEntries(film).filter(comment=>comment.user_id!==user.id&&!seen.has(comment.key));
}
function markRead(film){
  const unread=unreadComments(film);
  if(!unread.length) return;
  const seen=seenComments();
  unread.forEach(comment=>seen.add(comment.key));
  try{localStorage.setItem(seenKey(),JSON.stringify([...seen]));}catch{}
}
function renderNotifications(){
  const button=$("#notifications");
  button.hidden=!data;
  if(!data) return;
  const count=data.films.reduce((sum,film)=>sum+unreadComments(film).length,0);
  button.classList.toggle("has-unread",count>0);
  button.setAttribute("aria-label",count?`Уведомления · новых комментариев: ${count}`:"Уведомления");
  button.innerHTML=bellIcon+(count?`<span aria-hidden="true">${count>99?"99+":count}</span>`:"");
  const list=$("#notification-list");
  if(list) list.innerHTML=notificationItems();
}
function notificationItems(){
  const incoming=data.films.flatMap(film=>unreadComments(film).map(comment=>({film,comment})));
  incoming.sort((a,b)=>Date.parse(b.comment.created_at)-Date.parse(a.comment.created_at));
  return incoming.map(({film,comment})=>`<button class="secondary notification-item" data-action="film" data-id="${esc(film.id)}"><strong>${esc(film.title)}</strong><span>${esc(memberName(comment.user_id))} · ${esc(date.format(new Date(comment.created_at)))}</span><span>${esc(comment.body)}</span></button>`).join("")||
    '<p class="small">Новых комментариев пока нет.</p>';
}
function commentBadge(film){
  const count=film.comments.length;
  if(!count) return "";
  const unread=unreadComments(film).length;
  const label=`Комментарии: ${count}${unread?`, новых: ${unread}`:""}`;
  return `<span class="comment-badge ${unread?"has-unread":""}" aria-label="${label}" title="${label}">${commentIcon}<span aria-hidden="true">${count}</span></span>`;
}
function render(){
  if(group&&!data?.groups.some(item=>item.id===group)) group="";
  const member=data?.members.find(item=>item.user_id===user?.id);
  $("#account").innerHTML=member?`<button class="profile" data-action="profile">${avatar(member,data.members.indexOf(member))}${esc(member.name)} <span class="ui-icon icon-chevron" aria-hidden="true"></span></button>`:
    `<button class="secondary" data-action="profile">${user?"Настроить фильмотеку":"Войти"}</button>`;
  $("#mode").textContent=online?"Общая фильмотека":"Демо · данные в этом браузере";
  $("#groups").innerHTML=data?[[ "", "Все фильмы" ],...data.groups.map(item=>[item.id,item.name])].map(([id,name])=>
    `<button class="tab ${group===id?"active":""}" data-action="filter" data-id="${esc(id)}" aria-pressed="${group===id}">${esc(name)}</button>`).join("")+
    '<button class="tab" data-action="group"><span class="ui-icon icon-plus" aria-hidden="true"></span>Подборка</button>'+
    (group?'<button class="tab collection-remove" data-action="delete-group">Удалить подборку</button>':""):"";
  renderNotifications();
  renderFilms();
}
function isWatched(film){
  return film.watched??(groupName(film.group_id)==="Посмотрели");
}
function interestedMembers(film){
  return data.members.filter(member=>film.voters?.includes(member.user_id));
}
function interestLabel(film){
  if(!data.interestEnabled) return "";
  const members=interestedMembers(film);
  if(!members.length) return "";
  return `<span class="watch-label interest-label">${members.length===2?"Хотят оба":`Хочет: ${esc(members[0].name)}`}</span>`;
}
function renderFilms(){
  const q=$("#query").value.trim().toLocaleLowerCase("ru");
  const films=data?.films.filter(film=>(!group||film.group_id===group)&&[film.title,film.genre,film.year].some(value=>String(value??"").toLocaleLowerCase("ru").includes(q)))||[];
  $("#count").textContent=data?`${films.length} ${plural(films.length,"фильм","фильма","фильмов")} · ${data.groups.length} ${plural(data.groups.length,"подборка","подборки","подборок")}`:"";
  $("#films").innerHTML=films.map(film=>{
    const name=groupName(film.group_id);
    const details=[film.year,film.genre].filter(Boolean).join(" · ");
    const image=film.image&&(/^[a-z]+\.jpg$/.test(film.image)||/^https:\/\//.test(film.image))?film.image:"";
    return `<button class="card" data-action="film" data-id="${esc(film.id)}"><span class="poster"><span aria-hidden="true">${esc(film.title.slice(0,1).toUpperCase())}</span>${image?`<img src="${esc(image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:""}${name?`<span class="pill">${esc(name)}</span>`:""}${commentBadge(film)}</span><span class="card-body"><span class="card-title">${esc(film.title)}</span><span class="meta">${esc(details)||" "}</span><span class="watch-label ${isWatched(film)?"watched":""}">${isWatched(film)?"Просмотрено":"Не просмотрено"}</span>${interestLabel(film)}<span class="scores">${data.members.map((member,i)=>{const score=film.ratings.find(rating=>rating.user_id===member.user_id)?.score;return `<span class="score" title="${esc(member.name)}" aria-label="${esc(member.name)}: ${score??"без оценки"}">${avatar(member,i)} ${score??"—"}</span>`;}).join("")}</span></span></button>`;
  }).join("")||`<div class="empty">${!data?"Войдите, чтобы создать фильмотеку или присоединиться по приглашению.":q?"По вашему запросу ничего не нашлось.":"В этой подборке пока нет фильмов."}</div>`;
}
$("#films").addEventListener("error",event=>{if(event.target.tagName==="IMG")event.target.remove();},true);
$("#query").addEventListener("input",renderFilms);

function show(title,body){
  activeFilm=null;
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2><button class="close" data-action="close" aria-label="Закрыть"><span class="ui-icon icon-close" aria-hidden="true"></span></button></div>${body}`;
  if(!dialog.open) dialog.showModal();
}
function form(action,fields,label){
  return `<form class="form" data-form="${action}">${fields}<p class="error" role="alert"></p><div class="actions"><button type="submit" class="primary">${label}</button></div></form>`;
}
function field(label,name,attributes=""){
  return `<label>${label}<input name="${name}" ${attributes}></label>`;
}
function filmForm(film){
  const importField=!film&&api.lookupFilm?`<fieldset class="form film-placement">
    <legend>Импорт с Кинопоиска</legend>
    ${field("Ссылка на Кинопоиск","kinopoisk_url",'type="text" inputmode="url" maxlength="400" placeholder="https://www.kinopoisk.ru/film/…"')}
    <div class="actions"><button type="button" class="secondary" data-action="lookup-film">Подставить данные</button></div>
    <p class="small" role="status" id="lookup-status"></p>
    <img id="lookup-poster" class="lookup-poster" alt="Предпросмотр постера" referrerpolicy="no-referrer" hidden>
  </fieldset>`:"";
  show(film?"Изменить фильм":"Добавить фильм",form("save-film",
    importField+`<input type="hidden" name="id" value="${esc(film?.id)}">`+
    field("Название","title",`required maxlength="150" value="${esc(film?.title)}"`)+
    field("Год","year",`type="number" min="1888" max="2200" value="${esc(film?.year)}"`)+
    field("Жанр","genre",`maxlength="60" value="${esc(film?.genre)}"`)+
    field("Ссылка на постер","image",`maxlength="1500" placeholder="https://…" value="${esc(film?.image)}"`)+
    `<label>Подборка<select name="group_id">${dropdownGroups(film?.group_id??group)}</select></label>`,"Сохранить"));
}
function reactionButtons(comment){
  if(!data.reactionsEnabled) return "";
  return `<div class="comment-reactions" role="group" aria-label="Реакции">${reactionOptions.map(([emoji,label])=>{
    const matching=(comment.reactions??[]).filter(item=>item.emoji===emoji);
    const mine=matching.some(item=>item.user_id===user.id);
    return `<button type="button" class="reaction" data-comment="${esc(comment.id)}" data-emoji="${emoji}" aria-pressed="${mine}" aria-label="${label}${matching.length?` · ${matching.length}`:""}"><span aria-hidden="true">${emoji}</span>${matching.length?`<span aria-hidden="true">${matching.length}</span>`:""}</button>`;
  }).join("")}</div>`;
}
async function toggleReaction(button){
  const film=data?.films.find(item=>item.id===activeFilm);
  const comment=film?.comments.find(item=>item.id===button.dataset.comment);
  const emoji=button.dataset.emoji;
  if(!comment||!reactionOptions.some(([option])=>option===emoji)) return;
  const key=`${comment.id}:${emoji}`;
  if(pendingReactions.has(key)) return;
  const spaceId=data.space.id;
  const actor=user.id;
  const add=!(comment.reactions??[]).some(item=>item.user_id===actor&&item.emoji===emoji);
  $("#reaction-status").textContent="";
  pendingReactions.add(key);
  button.setAttribute("aria-busy","true");
  try{
    await api.react(spaceId,comment.id,actor,emoji,add);
    ++refreshVersion;
    if(data?.space.id!==spaceId||user.id!==actor) return;
    const updated=data.films.find(item=>item.id===film.id)?.comments.find(item=>item.id===comment.id);
    if(!updated) return;
    updated.reactions=(updated.reactions??[]).filter(item=>item.user_id!==actor||item.emoji!==emoji);
    if(add) updated.reactions.push({user_id:actor,emoji});
    const current=[...dialog.querySelectorAll("[data-comment][data-emoji]")].find(item=>item.dataset.comment===comment.id&&item.dataset.emoji===emoji);
    if(current){
      const count=updated.reactions.filter(item=>item.emoji===emoji).length;
      const label=reactionOptions.find(([option])=>option===emoji)[1];
      current.setAttribute("aria-pressed",String(add));
      current.setAttribute("aria-label",`${label}${count?` · ${count}`:""}`);
      current.innerHTML=`<span aria-hidden="true">${emoji}</span>${count?`<span aria-hidden="true">${count}</span>`:""}`;
    }
  }catch{
    const status=$("#reaction-status");
    if(status) status.textContent="Не удалось сохранить реакцию. Попробуйте ещё раз.";
  }finally{
    pendingReactions.delete(key);
    button.removeAttribute("aria-busy");
  }
}
function commentEditing(comment){
  if(comment.user_id!==user.id||!comment.id) return "";
  return `<details class="comment-edit">
    <summary>Редактировать комментарий</summary>
    ${form("edit-comment",`<input type="hidden" name="id" value="${esc(comment.id)}"><label>Текст комментария<textarea name="body" maxlength="1500" required>${esc(comment.body)}</textarea></label>`,"Сохранить правку")}
  </details>`;
}
async function editComment(element){
  const film=data?.films.find(item=>item.id===activeFilm);
  const fields=new FormData(element);
  const id=value(fields,"id");
  const comment=film?.comments.find(item=>item.id===id&&item.user_id===user.id);
  const button=element.querySelector('button[type="submit"]');
  const errorSlot=element.querySelector(".error");
  if(!comment||button.disabled) return;
  const spaceId=data.space.id;
  const actor=user.id;
  errorSlot.textContent="";
  button.disabled=true;
  try{
    const body=required(fields,"body");
    if(body!==comment.body) await api.editComment(spaceId,film.id,id,actor,body);
    ++refreshVersion;
    if(data?.space.id!==spaceId||user?.id!==actor) return;
    const updated=data.films.find(item=>item.id===film.id)?.comments.find(item=>item.id===id);
    if(!updated) return;
    updated.body=body;
    if(element.isConnected&&activeFilm===film.id){
      element.closest("article").querySelector(".comment-body").textContent=body;
      element.elements.body.defaultValue=body;
      element.closest("details").open=false;
      element.closest("details").querySelector("summary").focus();
    }
    renderNotifications();
  }catch(error){
    errorSlot.textContent=error.message.includes("permission denied for table comments")?
      "Редактирование ещё не подключено в Supabase.":error.message;
  }finally{button.disabled=false;}
}
function commentDeletion(comment){
  if(comment.user_id!==user.id||!comment.id) return "";
  return `<details class="comment-delete">
    <summary>Удалить комментарий</summary>
    <p class="small">Комментарий и реакции к нему исчезнут у обоих участников.</p>
    <button type="button" class="reaction danger" data-delete-comment="${esc(comment.id)}">Подтвердить удаление комментария</button>
    <p class="error" role="alert"></p>
  </details>`;
}
async function deleteComment(button){
  const film=data?.films.find(item=>item.id===activeFilm);
  const id=button.dataset.deleteComment;
  const comment=film?.comments.find(item=>item.id===id&&item.user_id===user.id);
  if(!comment||button.disabled) return;
  const spaceId=data.space.id;
  const actor=user.id;
  const errorSlot=button.closest("details").querySelector(".error");
  errorSlot.textContent="";
  button.disabled=true;
  try{
    await api.deleteComment(spaceId,film.id,id,actor);
    ++refreshVersion;
    if(data?.space.id!==spaceId||user?.id!==actor) return;
    const updated=data.films.find(item=>item.id===film.id);
    if(!updated) return;
    updated.comments=updated.comments.filter(item=>item.id!==id);
    if(dialog.open&&activeFilm===film.id){
      $("#film-comments").innerHTML=commentsMarkup(updated);
      dialog.querySelector('[name="body"]').focus();
    }
    renderNotifications();
    renderFilms();
  }catch(error){
    errorSlot.textContent=error.message.includes("permission denied for table comments")?
      "Удаление комментариев ещё не подключено в Supabase.":error.message;
  }finally{button.disabled=false;}
}
function commentsMarkup(film){
  return [...film.comments].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)).map(item=>`<article class="comment"><strong>${esc(memberName(item.user_id))}</strong> <time datetime="${esc(item.created_at)}">${esc(date.format(new Date(item.created_at)))}</time><p class="comment-body">${esc(item.body)}</p>${reactionButtons(item)}${commentEditing(item)}${commentDeletion(item)}</article>`).join("")||'<p class="small">Комментариев пока нет.</p>';
}
function filmPlacement(film){
  return `<fieldset class="form film-placement">
    <legend>Просмотр и подборка</legend>
    <div class="actions" role="group" aria-label="Статус просмотра">
      <button type="button" class="tab" data-watched="true" aria-pressed="${isWatched(film)}">Просмотрено</button>
      <button type="button" class="tab" data-watched="false" aria-pressed="${!isWatched(film)}">Не просмотрено</button>
    </div>
    <label>Подборка<select name="quick_group">${dropdownGroups(film.group_id)}</select></label>
    <p class="error" role="alert"></p>
  </fieldset>`;
}
function updatePlacement(placement,film){
  placement.querySelector("select").value=film.group_id??"";
  placement.querySelectorAll("[data-watched]").forEach(button=>{
    button.setAttribute("aria-pressed",String((button.dataset.watched==="true")===isWatched(film)));
  });
}
async function updateFilmPlacement(placement,changes){
  if(placement.disabled||!dialog.open||!data) return;
  const film=data.films.find(item=>item.id===activeFilm);
  if(!film||Object.entries(changes).every(([key,value])=>film[key]===value)) return;
  const spaceId=data.space.id;
  const errorSlot=placement.querySelector(".error");
  errorSlot.textContent="";
  placement.disabled=true;
  try{
    await api.saveFilm(spaceId,changes,film.id);
    // Invalidate any poll that started before the move completed.
    ++refreshVersion;
    if(data?.space.id!==spaceId) return;
    const updated=data.films.find(item=>item.id===film.id);
    if(!updated) return;
    Object.assign(updated,changes);
    if(placement.isConnected) updatePlacement(placement,updated);
    renderFilms();
    if(!dialog.open) toast("Карточка обновлена");
  }catch(error){
    const current=data?.films.find(item=>item.id===film.id);
    if(current) updatePlacement(placement,current);
    errorSlot.textContent=Object.hasOwn(changes,"watched")&&/watched|permission denied for table films/.test(error.message)?
      "Статус просмотра ещё не подключён в Supabase.":error.message;
  }finally{placement.disabled=false;}
}
function interestSection(film){
  if(!data.interestEnabled) return "";
  const members=interestedMembers(film);
  const label=members.length===2?"Хотят оба":members.length?`Хочет: ${members[0].name}`:"";
  return `<div class="film-interest"><button type="button" class="secondary interest-toggle" data-action="interest" data-id="${esc(film.id)}" aria-pressed="${members.some(item=>item.user_id===user.id)}">Хочу посмотреть</button><span class="small" role="status">${esc(label)}</span><p class="error" role="alert"></p></div>`;
}
let interestPending=false;
async function toggleInterest(id){
  const film=data?.films.find(item=>item.id===id);
  if(!film||interestPending) return;
  const section=$(".film-interest");
  if(!section) return;
  const button=section.querySelector("button");
  const errorSlot=section.querySelector(".error");
  const spaceId=data.space.id;
  const actor=user.id;
  const add=!(film.voters??[]).includes(actor);
  interestPending=true;
  button.disabled=true;
  errorSlot.textContent="";
  try{
    await api.setInterest(spaceId,id,actor,add);
    ++refreshVersion;
    if(data?.space.id!==spaceId||user?.id!==actor) return;
    const updated=data.films.find(item=>item.id===id);
    if(!updated) return;
    updated.voters=(updated.voters??[]).filter(voter=>voter!==actor);
    if(add) updated.voters.push(actor);
    if(section.isConnected) refreshInterest(updated);
    renderFilms();
  }catch(error){errorSlot.textContent=error.message;}
  finally{
    interestPending=false;
    button.disabled=false;
  }
}
function refreshInterest(film){
  const section=$(".film-interest");
  if(!section) return;
  const members=interestedMembers(film);
  section.querySelector("button").setAttribute("aria-pressed",String(members.some(item=>item.user_id===user.id)));
  section.querySelector('[role="status"]').textContent=members.length===2?"Хотят оба":members.length?`Хочет: ${members[0].name}`:"";
}
function filmDetails(id){
  const film=data?.films.find(item=>item.id===id);
  if(!film) return;
  const myScore=film.ratings.find(rating=>rating.user_id===user.id)?.score??0;
  const scores=data.members.map((item,i)=>`<span class="score">${avatar(item,i)} ${esc(item.name)} · ${film.ratings.find(rating=>rating.user_id===item.user_id)?.score??"—"}</span>`).join("");
  show(film.title,`${interestSection(film)}${filmPlacement(film)}<div class="actions"><button class="secondary" data-action="edit" data-id="${esc(id)}">Изменить фильм</button><button type="button" class="secondary danger" data-action="confirm-film-delete" aria-controls="film-delete" aria-expanded="false">Удалить фильм</button></div>
    <section class="dialog-section film-delete" id="film-delete" hidden aria-label="Подтверждение удаления">
      <p class="small">Фильм, оценки, комментарии и реакции будут удалены из общей фильмотеки. Восстановить их через сайт нельзя.</p>
      ${form("delete-film",`<input type="hidden" name="id" value="${esc(id)}">`,"Подтвердить удаление")}
      <button type="button" class="secondary" data-action="cancel-film-delete">Отмена</button>
    </section>
    <section class="dialog-section"><h3>Оценки</h3><div class="score-list">${scores}</div>${form("rate",`<input type="hidden" name="id" value="${esc(id)}"><label>Моя оценка<select name="score">${Array.from({length:11},(_,n)=>`<option value="${n}" ${n===myScore?"selected":""}>${n||"Без оценки"}</option>`).join("")}</select></label>`,"Сохранить оценку")}</section>
    <section class="dialog-section"><h3>Комментарии</h3><div id="film-comments" aria-live="polite">${commentsMarkup(film)}</div><p class="error" id="reaction-status" role="status"></p><div class="comment-form">${form("comment",`<input type="hidden" name="id" value="${esc(id)}"><label>Ваш комментарий<textarea name="body" maxlength="1500" required placeholder="Поделитесь впечатлением"></textarea></label>`,"Отправить")}</div></section>`);
  activeFilm=id;
  markRead(film);
  renderNotifications();
  renderFilms();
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
  const version=++refreshVersion;
  const currentUser=await api.user();
  const library=await api.load(currentUser);
  if(version!==refreshVersion) return;
  user=currentUser;
  data=library;
  render();
}
async function checkForComments(){
  if(!user||!data||document.hidden||polling||$(".film-placement:disabled")) return;
  const version=refreshVersion;
  polling=true;
  try{
    const library=await api.load(user);
    if(version!==refreshVersion||document.hidden||!library||JSON.stringify(library)===JSON.stringify(data)) return;
    const known=new Set(data.films.flatMap(film=>commentEntries(film).map(comment=>comment.key)));
    data=library;
    const openFilm=dialog.open&&data.films.find(film=>film.id===activeFilm);
    if(openFilm){
      const comments=$("#film-comments");
      const markup=commentsMarkup(openFilm);
      if(!comments.querySelector(".comment-edit[open]")&&comments.innerHTML!==markup){
        const openIds=new Set([...comments.querySelectorAll(".comment-delete[open] [data-delete-comment]")].map(button=>button.dataset.deleteComment));
        comments.innerHTML=markup;
        for(const button of comments.querySelectorAll("[data-delete-comment]")){
          if(openIds.has(button.dataset.deleteComment)) button.closest("details").open=true;
        }
      }
      refreshInterest(openFilm);
      const placement=$(".film-placement");
      if(!placement.disabled) updatePlacement(placement,openFilm);
      markRead(openFilm);
    }
    const arrived=data.films.flatMap(unreadComments).filter(comment=>!known.has(comment.key));
    render();
    if(arrived.length) toast(arrived.length===1?"Новый комментарий":`Новых комментариев: ${arrived.length}`);
  }catch{ /* Keep the last successfully loaded library during a network interruption. */ }
  finally{polling=false;}
}
const actions={
  profile:()=>profile(),
  interest:toggleInterest,
  "lookup-film":async()=>{
    const form=dialog.querySelector('[data-form="save-film"]');
    const status=form.querySelector("#lookup-status");
    const link=form.elements.kinopoisk_url;
    let url;
    try{url=new URL(link.value.trim());}catch{}
    const id=url?.pathname.match(/^\/(?:film|series)\/([1-9]\d{0,9})(?:\/|$)/)?.[1];
    if(!id||url.protocol!=="https:"||!["www.kinopoisk.ru","kinopoisk.ru"].includes(url.hostname)){
      status.textContent="Вставьте полную ссылку на фильм или сериал с Кинопоиска.";
      return;
    }
    const button=form.querySelector('[data-action="lookup-film"]');
    const save=form.querySelector('button[type="submit"]');
    const preview=form.querySelector("#lookup-poster");
    const initial=new FormData(form);
    button.disabled=save.disabled=true;
    preview.hidden=true;
    status.textContent="Загружаем данные…";
    try{
      const movie=await api.lookupFilm(id);
      if(!form.isConnected||!dialog.open||link.value!==initial.get("kinopoisk_url")) return;
      for(const field of ["title","year","genre","image"]){
        if(form.elements[field].value===initial.get(field)&&movie[field]) form.elements[field].value=movie[field];
      }
      if(movie.image&&form.elements.image.value===movie.image){
        preview.onerror=()=>{preview.hidden=true;status.textContent="Данные загружены, но постер не открылся. Можно указать другую ссылку.";};
        preview.src=movie.image;
        preview.hidden=false;
      }
      status.textContent=movie.image?"Проверьте данные и нажмите «Сохранить».":"Данные загружены. Постер можно добавить вручную.";
    }catch(error){status.textContent=error.message;}
    finally{
      if(status.textContent==="Загружаем данные…") status.textContent="";
      button.disabled=save.disabled=false;
    }
  },
  notifications:()=>show("Уведомления",`<div id="notification-list">${notificationItems()}</div>`),
  signup:()=>profile(true),
  close:()=>dialog.close(),
  add:()=>data?filmForm():profile(),
  group:()=>show("Новая подборка",form("group",field("Название","name","required maxlength=60"),"Создать подборку")),
  "delete-group":()=>{
    const collection=data.groups.find(item=>item.id===group);
    if(!collection) return;
    show(`Удалить «${collection.name}»?`,`<p class="small">Фильмы останутся в разделе «Все фильмы», а их оценки и комментарии сохранятся.</p><div class="dialog-section">${form("delete-group",`<input type="hidden" name="id" value="${esc(collection.id)}">`,"Удалить подборку")}</div>`);
  },
  filter:id=>{group=id;render();},
  film:filmDetails,
  edit:id=>filmForm(data.films.find(item=>item.id===id)),
  "confirm-film-delete":()=>{
    const section=$("#film-delete");
    section.hidden=false;
    dialog.querySelector('[data-action="confirm-film-delete"]').setAttribute("aria-expanded","true");
    section.querySelector('[data-action="cancel-film-delete"]').focus();
  },
  "cancel-film-delete":()=>{
    $("#film-delete").hidden=true;
    const trigger=dialog.querySelector('[data-action="confirm-film-delete"]');
    trigger.setAttribute("aria-expanded","false");
    trigger.focus();
  },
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
dialog.addEventListener("click",event=>{
  const deletion=event.target.closest("[data-delete-comment]");
  if(deletion) deleteComment(deletion);
  const reaction=event.target.closest("[data-comment][data-emoji]");
  if(reaction) toggleReaction(reaction);
  const button=event.target.closest("[data-watched]");
  if(button) updateFilmPlacement(button.closest("fieldset"),{watched:button.dataset.watched==="true"});
});
dialog.addEventListener("change",event=>{
  if(event.target.name==="quick_group") updateFilmPlacement(event.target.closest("fieldset"),{group_id:event.target.value||null});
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
  "delete-film":async fields=>{
    try{await api.deleteFilm(data.space.id,value(fields,"id"));}
    catch(error){
      if(error.message.includes("permission denied for table films")) throw new Error("Удаление фильмов ещё не подключено в Supabase.");
      throw error;
    }
    return {message:"Фильм удалён"};
  },
  "delete-group":async fields=>{
    try{await api.deleteGroup(data.space.id,value(fields,"id"));}
    catch(error){
      if(error.message.includes("permission denied for table collections")){
        throw new Error("Удаление ещё не подключено в Supabase.");
      }
      throw error;
    }
    return {message:"Подборка удалена"};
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
  if(element.dataset.form==="edit-comment") return editComment(element);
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
  if(online){
    setInterval(checkForComments,12000);
    document.addEventListener("visibilitychange",checkForComments);
  }else window.addEventListener("storage",event=>{
    if(event.key==="kino-demo-v1") checkForComments();
  });
  window.addEventListener("storage",event=>{
    if(!data||event.key!==seenKey()) return;
    seenByAccount.delete(event.key);
    renderNotifications();
    renderFilms();
  });
}catch(error){notice(`Не удалось загрузить фильмотеку. ${error.message}`);}

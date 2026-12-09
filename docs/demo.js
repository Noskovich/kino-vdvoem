const examples = [
  ["Интерстеллар",2014,"Фантастика","interstellar","watched",10,9],
  ["Дюна: Часть вторая",2024,"Фантастика","dune","queue",null,null],
  ["Отель «Гранд Будапешт»",2014,"Комедия","grand","watched",9,8],
  ["Она",2013,"Романтика","her","evening",null,null],
  ["Прошлые жизни",2023,"Драма","past","evening",null,null],
  ["Прибытие",2016,"Фантастика","arrival","queue",null,null]
];
const seed = {
  groups:[{id:"queue",name:"Хотим посмотреть"},{id:"watched",name:"Посмотрели"},{id:"evening",name:"На вечер"}],
  members:[{user_id:"one",name:"Маша"},{user_id:"two",name:"Саша"}],
  films:examples.map(([title,year,genre,image,group_id,a,b], index)=>({
    id:String(index),title,year,genre,image:image+".jpg",group_id,
    ratings:[a,b].flatMap((score,i)=>score?[{user_id:i?"two":"one",score}]:[]),
    comments:index===0?[{user_id:"one",body:"Теперь хочу переслушать весь саундтрек.",created_at:"2026-01-14T19:00:00Z"}]:[]
  }))
};
function read() {
  const data=JSON.parse(localStorage.getItem("kino-demo-v1")||"null")||structuredClone(seed);
  const watchedId=data.groups.find(item=>item.name==="Посмотрели")?.id;
  for(const film of data.films){
    film.watched??=film.group_id===watchedId;
    film.comments.forEach((comment,index)=>{comment.id??=`${film.id}:${index}:${comment.created_at}`;});
  }
  return data;
}
function write(change) {
  const data = read();
  change(data);
  localStorage.setItem("kino-demo-v1", JSON.stringify(data));
}
export const demo = {
  user:async()=>({id:localStorage.getItem("kino-profile")||"one"}),
  selectUser(id){localStorage.setItem("kino-profile",id)},
  load:async()=>({...read(),space:{id:"demo"},reactionsEnabled:true,interestEnabled:true}),
  addGroup:async(_,name)=>write(data=>data.groups.push({id:crypto.randomUUID(),name})),
  deleteGroup:async(_,id)=>write(data=>{
    data.groups=data.groups.filter(item=>item.id!==id);
    data.films.forEach(film=>{if(film.group_id===id) film.group_id=null;});
  }),
  deleteFilm:async(_,id)=>write(data=>{data.films=data.films.filter(film=>film.id!==id);}),
  saveFilm:async(_,film,id)=>write(data=>{
    if(id) Object.assign(data.films.find(movie=>movie.id===id),film);
    else data.films.unshift({watched:false,...film,id:crypto.randomUUID(),ratings:[],comments:[]});
  }),
  rate:async(_,id,user_id,score)=>write(data=>{
    const film=data.films.find(item=>item.id===id);
    film.ratings=film.ratings.filter(rating=>rating.user_id!==user_id);
    if(score) film.ratings.push({user_id,score});
  }),
  placeFilm:async(_,id,userId,action)=>{
    let result;
    write(data=>{
      const film=data.films.find(item=>item.id===id);
      if(!film) throw new Error("Фильм уже недоступен.");
      const voters=new Set(film.voters??[]);
      if(action==="want") voters.add(userId);
      if(action==="unwant") voters.delete(userId);
      film.voters=[...voters];
      if(action!=="unwant"){
        const name=action==="watched"?"Посмотрели":"Хотим посмотреть";
        let collection=data.groups.find(item=>item.name.trim().toLocaleLowerCase("ru")===name.toLocaleLowerCase("ru"));
        if(!collection){
          collection={id:crypto.randomUUID(),name};
          data.groups.push(collection);
        }
        film.group_id=collection.id;
        film.watched=action==="watched";
      }
      result={group_id:film.group_id,watched:film.watched,voters:film.voters,
        collection_name:data.groups.find(item=>item.id===film.group_id)?.name};
    });
    return result;
  },
  editComment:async(_,filmId,id,userId,body)=>write(data=>{
    const comment=data.films.find(item=>item.id===filmId)?.comments.find(item=>item.id===id&&item.user_id===userId);
    if(!comment) throw new Error("Комментарий уже недоступен.");
    comment.body=body;
  }),
  deleteComment:async(_,filmId,id,userId)=>write(data=>{
    const film=data.films.find(item=>item.id===filmId);
    if(film) film.comments=film.comments.filter(item=>item.id!==id||item.user_id!==userId);
  }),
  comment:async(_,id,user_id,body)=>write(data=>data.films.find(item=>item.id===id).comments.push({id:crypto.randomUUID(),user_id,body,created_at:new Date().toISOString()})),
  react:async(_,commentId,user_id,emoji,add)=>write(data=>{
    const comment=data.films.flatMap(film=>film.comments).find(item=>item.id===commentId);
    if(!comment) return;
    comment.reactions=(comment.reactions??[]).filter(item=>item.user_id!==user_id||item.emoji!==emoji);
    if(add) comment.reactions.push({user_id,emoji});
  })
};

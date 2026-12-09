export async function connect(url,key) {
  const {createClient}=await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  const client=createClient(url,key);
  const unwrap=({data,error})=>{
    if(error) throw new Error(error.message);
    return data;
  };
  return {
    user:async()=>unwrap(await client.auth.getSession()).session?.user??null,
    signIn:async(email,password)=>unwrap(await client.auth.signInWithPassword({email,password})),
    signUp:async(email,password)=>unwrap(await client.auth.signUp({email,password,options:{emailRedirectTo:location.origin + location.pathname + location.search}})),
    signOut:async()=>unwrap(await client.auth.signOut()),
    create:async(name)=>unwrap(await client.rpc("create_cinema",{display_name:name})),
    join:async(name,code)=>unwrap(await client.rpc("join_cinema",{display_name:name,invite_code:code})),
    load:async(user)=>{
      if(!user) return null;
      const membership=unwrap(await client.from("members").select("space_id").eq("user_id",user.id).maybeSingle());
      if(!membership) return null;
      const id=membership.space_id;
      const filmsQuery=select=>client.from("films").select(select).eq("space_id",id).order("created_at",{ascending:false});
      const [space,groups,members,withReactions,interest]=await Promise.all([
        client.from("spaces").select("*").eq("id",id).single(),
        client.from("collections").select("id,name").eq("space_id",id).order("created_at"),
        client.from("members").select("user_id,name").eq("space_id",id).order("created_at"),
        filmsQuery("*,ratings(user_id,score),comments(id,user_id,body,created_at,reactions:comment_reactions(user_id,emoji))"),
        client.from("film_interest").select("film_id,user_id").eq("space_id",id).order("film_id").order("user_id")
      ]);
      const reactionsEnabled=withReactions.error?.code!=="PGRST200";
      const films=reactionsEnabled?withReactions:await filmsQuery("*,ratings(user_id,score),comments(id,user_id,body,created_at)");
      const interestEnabled=interest.error?.code!=="PGRST205";
      const voters=new Map();
      for(const row of interestEnabled?unwrap(interest):[]){
        if(!voters.has(row.film_id)) voters.set(row.film_id,[]);
        voters.get(row.film_id).push(row.user_id);
      }
      return {space:unwrap(space),groups:unwrap(groups),members:unwrap(members),
        films:unwrap(films).map(film=>({...film,voters:voters.get(film.id)??[]})),reactionsEnabled,interestEnabled};
    },
    lookupFilm:async id=>{
      const result=await client.functions.invoke("kinopoisk",{body:{id}});
      if(!result.error) return result.data;
      const response=result.error.context;
      let message;
      if(response instanceof Response){
        try{message=(await response.json()).error;}catch{}
      }
      throw new Error(typeof message==="string"&&message||"Автозаполнение недоступно. Фильм можно добавить вручную.");
    },
    addGroup:async(space_id,name)=>unwrap(await client.from("collections").insert({space_id,name})),
    deleteGroup:async(spaceId,id)=>unwrap(await client.from("collections").delete().eq("id",id).eq("space_id",spaceId)),
    deleteFilm:async(spaceId,id)=>unwrap(await client.from("films").delete().eq("id",id).eq("space_id",spaceId)),
    saveFilm:async(space_id,film,id)=>unwrap(await (id?client.from("films").update(film).eq("id",id).eq("space_id",space_id):client.from("films").insert({...film,space_id}))),
    rate:async(space_id,film_id,user_id,score)=>unwrap(await (score?client.from("ratings").upsert({space_id,film_id,user_id,score}):client.from("ratings").delete().eq("film_id",film_id).eq("user_id",user_id).eq("space_id",space_id))),
    setInterest:async(space_id,film_id,user_id,add)=>unwrap(await (add?
      client.from("film_interest").upsert({space_id,film_id,user_id},{ignoreDuplicates:true}):
      client.from("film_interest").delete().eq("space_id",space_id).eq("film_id",film_id).eq("user_id",user_id))),
    editComment:async(spaceId,filmId,id,userId,body)=>unwrap(await client.from("comments").update({body}).eq("id",id).eq("film_id",filmId).eq("space_id",spaceId).eq("user_id",userId).select("id").single()),
    deleteComment:async(spaceId,filmId,id,userId)=>unwrap(await client.from("comments").delete().eq("id",id).eq("film_id",filmId).eq("space_id",spaceId).eq("user_id",userId)),
    comment:async(space_id,film_id,user_id,body)=>unwrap(await client.from("comments").insert({space_id,film_id,user_id,body})),
    react:async(space_id,comment_id,user_id,emoji,add)=>unwrap(await (add?
      client.from("comment_reactions").upsert({space_id,comment_id,user_id,emoji},{ignoreDuplicates:true}):
      client.from("comment_reactions").delete().eq("space_id",space_id).eq("comment_id",comment_id).eq("user_id",user_id).eq("emoji",emoji)))
  };
}

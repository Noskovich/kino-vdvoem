const allowedOrigin = "https://noskovich.github.io";
const cors = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: object, status = 200) {
  return Response.json(body, { status, headers: { ...cors, "Cache-Control": "no-store" } });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ error: "Используйте POST." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Войдите в аккаунт." }, 401);

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const providerKey = Deno.env.get("POISKKINO_API_KEY");
  if (!projectUrl || !anonKey || !providerKey) {
    return json({ error: "Автозаполнение ещё не подключено. Фильм можно добавить вручную." }, 503);
  }

  let payload: { id?: unknown } | null;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "Проверьте ссылку на фильм." }, 400);
  }
  const id = payload?.id;
  if (typeof id !== "string" || !/^[1-9]\d{0,9}$/.test(id)) {
    return json({ error: "Проверьте ссылку на фильм." }, 400);
  }

  try {
    const headers = { apikey: anonKey, Authorization: authorization };
    const auth = await fetch(`${projectUrl}/auth/v1/user`, { headers, signal: AbortSignal.timeout(6000) });
    if (auth.status === 401 || auth.status === 403) return json({ error: "Войдите в аккаунт снова." }, 401);
    if (!auth.ok) return json({ error: "Не удалось проверить вход. Попробуйте ещё раз." }, 502);
    const user = await auth.json();
    const membership = await fetch(`${projectUrl}/rest/v1/members?select=user_id&user_id=eq.${encodeURIComponent(user.id)}&limit=1`, {
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!membership.ok) return json({ error: "Не удалось проверить доступ к фильмотеке." }, 502);
    if (!(await membership.json()).length) return json({ error: "Сначала создайте фильмотеку или присоединитесь к ней." }, 403);

    const upstream = await fetch(`https://api.poiskkino.dev/v1.5/movie/${id}`, {
      headers: { "X-API-KEY": providerKey, Accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (upstream.status === 404) return json({ error: "Фильм по этой ссылке не найден." }, 404);
    if (upstream.status === 429) return json({ error: "Лимит запросов исчерпан. Попробуйте позже." }, 429);
    if (upstream.status === 401 || upstream.status === 403) return json({ error: "ПоискКино не принял ключ. Проверьте настройки функции." }, 503);
    if (!upstream.ok) return json({ error: "ПоискКино временно недоступен. Попробуйте позже." }, 502);

    const film = await upstream.json();
    const title = [film.name, film.alternativeName, film.enName].find(item => typeof item === "string" && item.trim());
    if (!title) return json({ error: "У фильма нет названия в каталоге." }, 422);
    const image = [film.poster?.url, film.poster?.previewUrl].find(item =>
      typeof item === "string" && item.startsWith("https://") && item.length <= 1500
    );
    const description = [film.description, film.shortDescription].find(item =>
      typeof item === "string" && item.trim()
    );
    return json({
      description: description ? Array.from(description.trim()).slice(0, 4000).join("") : "",
      title: title.trim().slice(0, 150),
      year: Number.isInteger(film.year) && film.year >= 1888 && film.year <= 2200 ? film.year : null,
      genre: typeof film.genres?.[0]?.name === "string" ? film.genres[0].name.slice(0, 60) : "",
      image: image ?? "",
    });
  } catch {
    return json({ error: "Не удалось загрузить данные фильма. Попробуйте ещё раз." }, 502);
  }
});

/**
 * Mock do ambiente NUI/FiveM usado exclusivamente no navegador durante o dev.
 * Simula os callbacks do servidor e o estado do programa de influencers.
 *
 * Como o painel serve dois públicos (influencer e admin) e o modo é decidido no
 * servidor, `window.nui` expõe uma persona por estado da interface — é o
 * principal recurso de teste aqui. Junto vão interruptores (`fillQueue`,
 * `setBalance`, `breakDelivery`), porque vários estados da tela só existem em
 * situações que não acontecem sozinhas no seed.
 *
 * O catálogo de itens NÃO é simulado: vem do mesmo `Theme` que o painel busca no
 * CDN, então as chaves usadas na loja abaixo são as reais do vRP.
 */
import isBrowser from "@utils/isBrowser";
import { theme } from "@stores/theme";
import { panel } from "@stores/panel";

if (import.meta.env.DEV && isBrowser()) {
  const RESOURCE = "influencer";
  const THEME_URL = "https://cdn.atmus.dev.br/theme.json";
  const BACKGROUND_URL = "https://cdn.atmus.dev.br/background-blur.jpg";
  const FAVICON_URL = "https://cdn.atmus.dev.br/favicon.png";

  const clone = (value) => JSON.parse(JSON.stringify(value));
  const send = (Action, Payload) => window.postMessage({ Action, Payload }, "*");
  const now = () => Math.floor(Date.now() / 1000);

  const PLATFORMS = ["Instagram", "Youtube", "Tiktok"];
  // Espelha a Hierarchy do grupo Influencer no vRP (índice 1 = topo).
  const TIER_NAMES = { 1: "Viral", 2: "Creator", 3: "Talento", 4: "Parceiro", 5: "Novato" };
  const TIER_SALARY = { 1: 12000, 2: 10000, 3: 8000, 4: 6000, 5: 4000 };
  const TIER_BACKPACK = { 1: 60, 2: 48, 3: 36, 4: 24, 5: 12 };

  const PROFILE_URL = {
    Instagram: (id) => `https://www.instagram.com/${id}/`,
    Youtube: (id) => (id.startsWith("@") ? `https://www.youtube.com/${id}` : `https://www.youtube.com/channel/${id}`),
    Tiktok: (id) => `https://www.tiktok.com/@${id}`,
  };

  // Espelha o ParseVideo de cada adaptador, inclusive as recusas — testar a mensagem de erro no
  // navegador é o único jeito de saber se ela explica o que fazer.
  const parseVideo = (url) => {
    const clean = String(url || "").trim().replace(/[?#].*$/, "").replace(/\/+$/, "");

    if (/instagram\.com/.test(clean)) {
      if (clean.includes("/stories/")) {
        return { error: "Story não entra no programa — some em 24 horas. Envie um Reel." };
      }
      const code = clean.match(/instagram\.com\/reels?\/([\w-]+)/)?.[1] ?? clean.match(/instagram\.com\/p\/([\w-]+)/)?.[1];
      if (!code) return { error: "Não achei o Reel nesse link. Ele precisa conter /reel/ ou /p/." };
      return { platform: "Instagram", ref: code, url: `https://www.instagram.com/reel/${code}/` };
    }

    if (/youtu/.test(clean)) {
      const id = clean.match(/youtube\.com\/shorts\/([\w-]+)/)?.[1];
      if (!id) {
        return {
          error:
            "Esse é o link de um vídeo comum. O programa aceita Shorts: abra o Short e copie o link, que começa com youtube.com/shorts/.",
        };
      }
      return { platform: "Youtube", ref: id, url: `https://www.youtube.com/shorts/${id}` };
    }

    if (/tiktok\.com/.test(clean)) {
      if (/v[mt]\.tiktok\.com|tiktok\.com\/t\//.test(clean)) {
        return {
          error:
            "Esse é um link encurtado. Abra o vídeo no app e use Compartilhar → Copiar link, que vem no formato tiktok.com/@perfil/video/…",
        };
      }
      const match = clean.match(/tiktok\.com\/@([\w.]+)\/video\/(\d+)/);
      if (!match) return { error: "Não achei o vídeo nesse link. Ele precisa ser tiktok.com/@perfil/video/…" };
      return {
        platform: "Tiktok",
        ref: match[2],
        url: `https://www.tiktok.com/@${match[1].toLowerCase()}/video/${match[2]}`,
        handle: match[1].toLowerCase(),
      };
    }

    return { error: "Não reconheci esse link. O programa aceita Instagram, YouTube Shorts e TikTok." };
  };

  let isAdmin = false;
  // false = ainda não está no programa (mostra o formulário); troque com nui.asInfluencer()
  let hasProfiles = true;
  let breakDelivery = false;

  const settings = {
    ViewWeight: 0.01,
    MaxScorePerVideo: 2000,
    MinViews: 500,
    RequiredKeyword: "atmus",
    MaxVideosPerDay: 3,
    MaxPending: 5,
    RemeasureHours: 48,
    ScoreWindowDays: 30,
    AutoPromote: true,
    AnnounceApproved: true,
    AnnounceMinViews: 1000,
    AnnounceCooldownMinutes: 30,
  };

  const tierList = () =>
    [1, 2, 3, 4, 5].map((tier) => ({
      Tier: tier,
      Score: { 1: 12000, 2: 6000, 3: 3000, 4: 1000, 5: 0 }[tier],
      Name: TIER_NAMES[tier],
      Salary: TIER_SALARY[tier],
      Backpack: TIER_BACKPACK[tier],
    }));

  const videoScore = (views) =>
    Math.floor(Math.min((Number(views) || 0) * settings.ViewWeight, settings.MaxScorePerVideo));

  let profiles = [
    { Id: 1, Platform: "Instagram", Identifier: "felipemedeiros", Enabled: true, CreatedAt: now() - 2592000 },
    { Id: 2, Platform: "Tiktok", Identifier: "felipemedeiros", Enabled: true, CreatedAt: now() - 2592000 },
    { Id: 3, Platform: "Youtube", Identifier: "@felipemedeiros", Enabled: true, CreatedAt: now() - 1296000 },
  ];

  const withUrl = (list) =>
    list.map((entry) => ({ ...entry, Url: PROFILE_URL[entry.Platform]?.(entry.Identifier) }));

  let application = null;

  // Um vídeo de cada estado, para as três variações da lista aparecerem sem precisar mexer em nada.
  let videos = [
    {
      Id: 1,
      Passport: 1,
      Platform: "Instagram",
      VideoRef: "C8QltIDSdSA",
      Url: "https://www.instagram.com/reel/C8QltIDSdSA/",
      Title: "Primeiro dia na cidade",
      Status: 1,
      Views: 42000,
      Score: 420,
      SubmittedAt: now() - 604800,
      ReviewedAt: now() - 600000,
      MeasuredAt: now() - 172800,
    },
    {
      Id: 2,
      Passport: 1,
      Platform: "Tiktok",
      VideoRef: "7412345678901234567",
      Url: "https://www.tiktok.com/@felipemedeiros/video/7412345678901234567",
      Title: "Assalto ao banco central",
      // Já bateu o teto: re-aferir este não credita nada, e é o caso que mais confunde quem opera.
      Status: 1,
      Views: 380000,
      Score: 2000,
      SubmittedAt: now() - 259200,
      ReviewedAt: now() - 255000,
      MeasuredAt: now() - 86400,
    },
    {
      Id: 3,
      Passport: 1,
      Platform: "Youtube",
      VideoRef: "dQw4w9WgXcQ",
      Url: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      Title: "Perseguição policial",
      Status: 0,
      Views: 0,
      Score: 0,
      SubmittedAt: now() - 7200,
    },
    {
      Id: 4,
      Passport: 1,
      Platform: "Instagram",
      VideoRef: "CxYzAbCdEfG",
      Url: "https://www.instagram.com/reel/CxYzAbCdEfG/",
      Title: "Teste",
      Status: 2,
      Views: 0,
      Score: 0,
      ReviewNote: "A descrição não cita a cidade, e o vídeo não é de gameplay.",
      SubmittedAt: now() - 432000,
      ReviewedAt: now() - 430000,
    },
  ];

  let measurements = [
    { Id: 1, VideoId: 1, Views: 12000, Score: 120, CreatedByName: "Administração", CreatedAt: now() - 600000 },
    { Id: 2, VideoId: 1, Views: 42000, Score: 300, CreatedByName: "Administração", CreatedAt: now() - 172800 },
    { Id: 3, VideoId: 2, Views: 150000, Score: 1500, CreatedByName: "Administração", CreatedAt: now() - 255000 },
    { Id: 4, VideoId: 2, Views: 380000, Score: 500, CreatedByName: "Administração", CreatedAt: now() - 86400 },
  ];

  // Um crédito e um débito: os dois lados aparecem no painel do influencer e no detalhe do admin.
  let adjustments = [
    {
      Id: 1,
      Passport: 1,
      Score: 300,
      Reason: "Vídeo perdido na fila durante a manutenção de sábado.",
      CreatedByName: "Administração",
      CreatedAt: now() - 90000,
    },
    {
      Id: 2,
      Passport: 1,
      Score: -150,
      Reason: "Visualizações aferidas a mais por erro de digitação.",
      CreatedByName: "Administração",
      CreatedAt: now() - 40000,
    },
  ];

  let applications = [
    {
      Id: 1,
      Passport: 42,
      Name: "Camila Santos",
      Profiles: [
        { Platform: "Instagram", Identifier: "camilasantos" },
        { Platform: "Tiktok", Identifier: "camila.rp" },
      ],
      Current: [],
      Message: "Publico cortes de RP toda semana, uns 3 reels por semana.",
      Kind: 0,
      Status: 0,
      CreatedAt: now() - 5400,
    },
    {
      Id: 2,
      Passport: 77,
      Name: "Pedro Oliveira",
      Profiles: [{ Platform: "Youtube", Identifier: "@pedrooliveira" }],
      Current: [{ Id: 9, Platform: "Youtube", Identifier: "@pedroantigo", Enabled: true }],
      Message: "Troquei de canal, o antigo foi derrubado.",
      Kind: 1,
      Status: 0,
      CreatedAt: now() - 86400,
    },
  ];

  // Fila de revisão do admin — outras pessoas, para não se confundir com os vídeos do jogador.
  let queue = [
    {
      Id: 10,
      Passport: 42,
      Name: "Camila Santos",
      Platform: "Tiktok",
      Url: "https://www.tiktok.com/@camila.rp/video/7498765432101234567",
      Title: "Fuga da prisão em 60 segundos",
      Status: 0,
      Views: 0,
      Score: 0,
      SubmittedAt: now() - 10800,
      Profiles: [{ Id: 20, Platform: "Tiktok", Identifier: "camila.rp", Enabled: true }],
    },
    {
      Id: 11,
      Passport: 77,
      Name: "Pedro Oliveira",
      Platform: "Youtube",
      Url: "https://www.youtube.com/shorts/AbCdEfGhIjK",
      Title: "Melhores momentos da semana",
      Status: 0,
      Views: 0,
      Score: 0,
      SubmittedAt: now() - 3600,
      Profiles: [{ Id: 21, Platform: "Youtube", Identifier: "@pedrooliveira", Enabled: true }],
    },
    {
      Id: 12,
      Passport: 1,
      Name: "Felipe Medeiros",
      Platform: "Youtube",
      Url: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      Title: "Perseguição policial",
      Status: 0,
      Views: 0,
      Score: 0,
      SubmittedAt: now() - 7200,
      Profiles: withUrl(profiles),
    },
  ];

  const label = (key) => theme.value.items?.[key]?.Name || key;

  // Alias do saldo do jogador do seed. Existe para os handlers da loja abaixo serem idênticos aos do
  // mock do streamer, linha por linha — a loja é o mesmo produto nos dois resources, e qualquer
  // divergência aqui vira divergência de comportamento que ninguém percebe até operar.
  const balance = () => balanceOf(1);

  let shopItems = [
    { Id: 1, Item: "vest", Category: "Equipamento", Cost: 800, Amount: 1, Stock: -1, PerPlayer: 0, Enabled: true, Taken: 0 },
    { Id: 2, Item: "bandage", Category: "Equipamento", Cost: 400, Amount: 5, Stock: 12, PerPlayer: 0, Enabled: true, Taken: 0 },
    { Id: 3, Item: "handcuff", Category: "Equipamento", Cost: 1200, Amount: 1, Stock: 3, PerPlayer: 1, Enabled: true, Taken: 0 },
    { Id: 4, Item: "radio", Category: "Equipamento", Cost: 2600, Amount: 1, Stock: -1, PerPlayer: 1, Enabled: true, Taken: 0 },
    { Id: 5, Item: "water", Category: "Consumível", Cost: 100, Amount: 10, Stock: -1, PerPlayer: 4, Enabled: true, Taken: 1 },
    { Id: 6, Item: "hamburger", Category: "Consumível", Cost: 250, Amount: 3, Stock: -1, PerPlayer: 0, Enabled: true, Taken: 0 },
    { Id: 7, Item: "purifiedwater", Category: "Consumível", Cost: 900, Amount: 1, Stock: 0, PerPlayer: 0, Enabled: true, Taken: 0 },
    { Id: 8, Item: "medkit", Category: "Exclusivo", Cost: 12000, Amount: 1, Stock: 5, PerPlayer: 1, Enabled: false, Taken: 0 },
  ];

  let shopOrders = [
    { Id: 1, Passport: 1, Name: "Felipe Medeiros", Item: "Garrafa de Água", Cost: 100, Quantity: 1, Type: "item", Delivered: true, CreatedAt: now() - 260000 },
    { Id: 2, Passport: 12, Name: "Marina Costa", Item: "Colete Balístico", Cost: 800, Quantity: 1, Type: "item", Delivered: false, CreatedAt: now() - 4000 },
  ];

  const adjustedOf = (passport) =>
    adjustments.filter((entry) => entry.Passport === passport).reduce((sum, entry) => sum + entry.Score, 0);

  const approvedOf = (passport) =>
    videos.filter((video) => video.Passport === passport && video.Status === 1);

  /** Espelha WindowScore: vídeos aprovados na janela + ajustes, nunca negativo. */
  const scoreOf = (passport) => {
    const since = now() - settings.ScoreWindowDays * 86400;
    const earned = approvedOf(passport)
      .filter((video) => video.SubmittedAt >= since)
      .reduce((sum, video) => sum + video.Score, 0);

    return Math.max(earned + adjustedOf(passport), 0);
  };

  /** Espelha ShopBalance: histórico inteiro (sem janela) + ajustes − resgatado. */
  const balanceOf = (passport) => {
    const earned = approvedOf(passport).reduce((sum, video) => sum + video.Score, 0);
    const spent = shopOrders
      .filter((order) => order.Passport === passport)
      .reduce((sum, order) => sum + order.Cost, 0);

    return Math.max(earned + adjustedOf(passport) - spent, 0);
  };

  const statsOf = (passport) => {
    const since = now() - settings.ScoreWindowDays * 86400;
    const list = approvedOf(passport).filter((video) => video.SubmittedAt >= since);
    const views = list.reduce((sum, video) => sum + video.Views, 0);

    return {
      Videos: list.length,
      Views: views,
      Best: list.reduce((max, video) => Math.max(max, video.Views), 0),
      Score: list.reduce((sum, video) => sum + video.Score, 0),
      Average: list.length > 0 ? Math.round(views / list.length) : 0,
      Pending: videos.filter((video) => video.Passport === passport && video.Status === 0).length,
    };
  };

  const quotaOf = (passport) => ({
    Used: videos.filter((video) => video.Passport === passport && video.SubmittedAt >= now() - 86400).length,
    Max: settings.MaxVideosPerDay,
    Pending: videos.filter((video) => video.Passport === passport && video.Status === 0).length,
    MaxPending: settings.MaxPending,
  });

  const tierOf = (score) => {
    const thresholds = { 1: 12000, 2: 6000, 3: 3000, 4: 1000, 5: 0 };
    for (const tier of [1, 2, 3, 4, 5]) if (score >= thresholds[tier]) return tier;
    return 5;
  };

  const payload = () => {
    const score = hasProfiles ? scoreOf(1) : 0;
    const tier = hasProfiles ? tierOf(score) : null;

    const data = {
      IsAdmin: isAdmin,
      Platforms: PLATFORMS,
      Application: application ? clone(application) : null,
      Profiles: hasProfiles ? withUrl(profiles) : [],
      Videos: hasProfiles ? videos.filter((video) => video.Passport === 1).map(clone) : [],
      Adjustments: hasProfiles ? adjustments.filter((entry) => entry.Passport === 1).map(clone) : [],
      Stats: hasProfiles ? statsOf(1) : null,
      Quota: hasProfiles ? quotaOf(1) : null,
      Score: score,
      Balance: hasProfiles ? balanceOf(1) : 0,
      Tier: tier,
      TierName: tier ? TIER_NAMES[tier] : null,
      ScoreWindowDays: settings.ScoreWindowDays,
      TierThresholds: tierList(),
      Rules: {
        ViewWeight: settings.ViewWeight,
        MaxScorePerVideo: settings.MaxScorePerVideo,
        MinViews: settings.MinViews,
        RequiredKeyword: settings.RequiredKeyword,
        MaxVideosPerDay: settings.MaxVideosPerDay,
        MaxPending: settings.MaxPending,
        RemeasureHours: settings.RemeasureHours,
        ScoreWindowDays: settings.ScoreWindowDays,
      },
      UpdatedAt: now(),
    };

    if (isAdmin) {
      data.Settings = { ...clone(settings), TierThresholds: tierList() };
      data.QueueSize = queue.length;
      data.ApplicationsSize = applications.filter((entry) => entry.Status === 0).length;
    }

    return data;
  };

  if (typeof window.GetParentResourceName !== "function") {
    window.GetParentResourceName = () => RESOURCE;
  }

  const realFetch = window.fetch.bind(window);
  let themeCache = null;

  const getTheme = async () => {
    if (!themeCache) {
      try {
        themeCache = await (await realFetch(THEME_URL)).json();
      } catch (error) {
        console.warn("[mock] Falha ao buscar o tema; usando defaults.", error);
        themeCache = { main: "#5865f2", mainText: "#ffffff" };
      }
    }
    return { ...themeCache };
  };

  const callbacks = {
    Theme: getTheme,
    Close: () => true,
    Refresh: () => payload(),

    Apply: (body) => {
      if (!body.Profiles || body.Profiles.length === 0) {
        return { Success: false, Message: "Informe pelo menos um perfil." };
      }

      const kind = Number(body.Kind) === 1 ? 1 : 0;
      application = { Id: 99, Profiles: body.Profiles, Message: body.Message, Kind: kind, Status: 0, CreatedAt: now() };

      return {
        Success: true,
        Message: kind === 1 ? "Pedido de troca enviado! Aguarde a análise." : "Candidatura enviada! Aguarde a análise.",
      };
    },

    Submit: (body) => {
      const quota = quotaOf(1);
      if (quota.Pending >= quota.MaxPending) {
        return { Success: false, Message: `Você já tem ${quota.MaxPending} vídeos aguardando revisão.` };
      }
      if (quota.Used >= quota.Max) {
        return { Success: false, Message: `Você já enviou ${quota.Max} vídeos nas últimas 24 horas.` };
      }

      const parsed = parseVideo(body.Url);
      if (parsed.error) return { Success: false, Message: parsed.error };

      const profile = profiles.find((entry) => entry.Platform === parsed.platform && entry.Enabled);
      if (!profile) {
        return { Success: false, Message: `Você não tem um perfil do ${parsed.platform} aprovado e ativo.` };
      }

      if (parsed.handle && parsed.handle !== profile.Identifier) {
        return {
          Success: false,
          Message: `Esse vídeo é do perfil @${parsed.handle}, e o seu cadastrado é @${profile.Identifier}.`,
        };
      }

      const owner = videos.find((video) => video.Platform === parsed.platform && video.VideoRef === parsed.ref);
      if (owner) {
        return {
          Success: false,
          Message: owner.Passport === 1 ? "Você já enviou esse vídeo." : "Esse vídeo já foi enviado por outra pessoa.",
        };
      }

      const entry = {
        Id: Math.max(0, ...videos.map((video) => video.Id)) + 1,
        Passport: 1,
        Platform: parsed.platform,
        VideoRef: parsed.ref,
        Url: parsed.url,
        Title: null,
        Status: 0,
        Views: 0,
        Score: 0,
        SubmittedAt: now(),
      };

      videos.unshift(entry);
      queue.push({ ...clone(entry), Name: "Felipe Medeiros", Profiles: withUrl(profiles) });

      return { Success: true, Message: "Vídeo enviado! Ele entra na fila de revisão." };
    },

    Videos: (body) => {
      const passport = Number(body?.Passport ?? 1);
      return videos.filter((video) => video.Passport === passport).map(clone);
    },

    Measurements: (body) => measurements.filter((entry) => entry.VideoId === Number(body?.Id)).map(clone),

    Ranking: () => ({
      ScoreWindowDays: settings.ScoreWindowDays,
      UpdatedAt: now(),
      Entries: [
        {
          Position: 1,
          Passport: 42,
          Name: "Camila Santos",
          Self: false,
          Score: 4800,
          Videos: 12,
          Views: 480000,
          Best: 190000,
          Profiles: withUrl([
            { Id: 20, Platform: "Tiktok", Identifier: "camila.rp", Enabled: true },
            { Id: 22, Platform: "Instagram", Identifier: "camilasantos", Enabled: true },
          ]),
          Tier: 3,
          TierName: TIER_NAMES[3],
        },
        {
          Position: 2,
          Passport: 1,
          Name: "Felipe Medeiros",
          Self: true,
          Score: scoreOf(1),
          Videos: statsOf(1).Videos,
          Views: statsOf(1).Views,
          Best: statsOf(1).Best,
          Profiles: withUrl(profiles),
          Tier: tierOf(scoreOf(1)),
          TierName: TIER_NAMES[tierOf(scoreOf(1))],
        },
        {
          Position: 3,
          Passport: 77,
          Name: "Pedro Oliveira",
          Self: false,
          Score: 900,
          Videos: 3,
          Views: 90000,
          Best: 51000,
          Profiles: withUrl([{ Id: 21, Platform: "Youtube", Identifier: "@pedrooliveira", Enabled: true }]),
          Tier: 5,
          TierName: TIER_NAMES[5],
        },
      ],
    }),

    Applications: () => applications.filter((entry) => entry.Status === 0).map(clone),

    Review: (body) => {
      const target = applications.find((entry) => entry.Id === body.Id);
      if (!target) return { Success: false, Message: "Esse pedido já foi analisado." };
      if (!body.Approve && !(body.Note || "").trim()) {
        return { Success: false, Message: "Informe o motivo da reprovação." };
      }

      target.Status = body.Approve ? 1 : 2;
      return { Success: true, Message: body.Approve ? "Pedido aprovado." : "Pedido reprovado." };
    },

    Queue: () => queue.map(clone),

    ReviewVideo: (body) => {
      const index = queue.findIndex((video) => video.Id === body.Id);
      const target = queue[index];
      if (!target) return { Success: false, Message: "Vídeo não encontrado." };

      const mine = videos.find((video) => video.Id === body.Id);

      if (!body.Approve) {
        if (!(body.Note || "").trim()) return { Success: false, Message: "Informe o motivo da reprovação." };
        queue.splice(index, 1);
        if (mine) {
          mine.Status = 2;
          mine.Score = 0;
          mine.ReviewNote = body.Note;
          mine.ReviewedAt = now();
        }
        return { Success: true, Message: "Vídeo reprovado." };
      }

      const views = Math.floor(Number(body.Views) || 0);
      if (views < settings.MinViews) {
        return { Success: false, Message: `O programa exige pelo menos ${settings.MinViews} visualizações.` };
      }

      const score = videoScore(views);
      queue.splice(index, 1);

      if (mine) {
        mine.Status = 1;
        mine.Views = views;
        mine.Score = score;
        mine.ReviewedAt = now();
        mine.MeasuredAt = now();
        measurements.push({
          Id: Math.max(0, ...measurements.map((entry) => entry.Id)) + 1,
          VideoId: mine.Id,
          Views: views,
          Score: score,
          CreatedByName: "Administração",
          CreatedAt: now(),
        });
      }

      return { Success: true, Message: `Vídeo aprovado. Rendeu ${score} pontos.` };
    },

    Remeasure: (body) => {
      const target = videos.find((video) => video.Id === body.Id);
      if (!target || target.Status !== 1) {
        return { Success: false, Message: "Só vídeos aprovados podem ser re-aferidos." };
      }

      const elapsed = now() - (target.MeasuredAt || 0);
      if (target.MeasuredAt && elapsed < settings.RemeasureHours * 3600) {
        const remaining = Math.ceil((settings.RemeasureHours * 3600 - elapsed) / 3600);
        return { Success: false, Message: `Esse vídeo foi aferido há pouco. Aguarde ${remaining} hora(s).` };
      }

      const views = Math.floor(Number(body.Views) || 0);
      const total = videoScore(views);
      const delta = total - target.Score;

      target.Views = views;
      target.Score = total;
      target.MeasuredAt = now();

      measurements.push({
        Id: Math.max(0, ...measurements.map((entry) => entry.Id)) + 1,
        VideoId: target.Id,
        Views: views,
        Score: delta,
        CreatedByName: "Administração",
        CreatedAt: now(),
      });

      if (delta === 0) {
        return { Success: true, Message: "Audiência atualizada. O vídeo já tinha rendido tudo que podia." };
      }

      return { Success: true, Message: `Audiência atualizada. ${delta > 0 ? "+" : ""}${delta} pontos.` };
    },

    Influencers: () => [
      {
        Passport: 1,
        Name: "Felipe Medeiros",
        Score: scoreOf(1),
        Videos: statsOf(1).Videos,
        Views: statsOf(1).Views,
        Profiles: withUrl(profiles),
        Tier: tierOf(scoreOf(1)),
        TierName: TIER_NAMES[tierOf(scoreOf(1))],
        Balance: balance(),
      },
      {
        Passport: 42,
        Name: "Camila Santos",
        Score: 4800,
        Videos: 12,
        Views: 480000,
        Profiles: withUrl([{ Id: 20, Platform: "Tiktok", Identifier: "camila.rp", Enabled: true }]),
        Tier: 3,
        TierName: TIER_NAMES[3],
        Balance: 3200,
      },
      {
        Passport: 77,
        Name: "Pedro Oliveira",
        Score: 900,
        Videos: 3,
        Views: 90000,
        // Perfil desativado: é o único jeito de ver o estilo riscado na lista.
        Profiles: withUrl([{ Id: 21, Platform: "Youtube", Identifier: "@pedrooliveira", Enabled: false }]),
        Tier: 5,
        TierName: TIER_NAMES[5],
        Balance: 0,
      },
    ],

    Adjust: (body) => {
      const score = Math.floor(Number(body.Score) || 0);
      if (score === 0) return { Success: false, Message: "Informe um valor diferente de zero." };
      if (!String(body.Reason || "").trim()) return { Success: false, Message: "Informe o motivo do ajuste." };

      adjustments.unshift({
        Id: Math.max(0, ...adjustments.map((entry) => entry.Id)) + 1,
        Passport: Number(body.Passport),
        Score: score,
        Reason: body.Reason,
        CreatedByName: "Administração",
        CreatedAt: now(),
      });

      return { Success: true, Message: `Pontuação ajustada em ${score > 0 ? "+" : ""}${score}.` };
    },

    Adjustments: (body) => {
      const passport = Number(body?.Passport ?? 1);
      return adjustments.filter((entry) => entry.Passport === passport).map(clone);
    },

    AddInfluencer: (body) => {
      if (!String(body.Passport || "").trim()) return { Success: false, Message: "Passaporte inválido." };
      if (!body.Profiles || body.Profiles.length === 0) {
        return { Success: false, Message: "Informe pelo menos um perfil." };
      }

      return { Success: true, Message: `Passaporte ${body.Passport} entrou no programa.` };
    },

    EditProfile: (body) => {
      const target = profiles.find((entry) => entry.Id === body.Id);
      if (!target) return { Success: false, Message: "Perfil não encontrado." };
      if (!String(body.Identifier || "").trim()) return { Success: false, Message: "Perfil inválido." };

      target.Identifier = String(body.Identifier).trim().replace(/^@/, target.Platform === "Youtube" ? "@" : "");
      return { Success: true, Message: "Perfil atualizado." };
    },

    ToggleProfile: (body) => {
      const target = profiles.find((entry) => entry.Id === Number(body?.Id ?? body));
      if (!target) return { Success: false, Message: "Perfil não encontrado." };

      target.Enabled = !target.Enabled;
      return { Success: true, Message: target.Enabled ? "Perfil ativado." : "Perfil desativado." };
    },

    RemoveProfile: (body) => {
      const id = Number(body?.Id ?? body);
      const index = profiles.findIndex((entry) => entry.Id === id);
      if (index === -1) return { Success: false, Message: "Perfil não encontrado." };

      profiles.splice(index, 1);
      const last = profiles.length === 0;
      if (last) hasProfiles = false;

      return { Success: true, Message: last ? "Perfil removido. O jogador saiu do programa." : "Perfil removido." };
    },

    SaveSettings: (body) => {
      if (!(Number(body.ViewWeight) > 0)) {
        return { Success: false, Message: "O peso por visualização precisa ser maior que zero." };
      }
      if (Number(body.MaxVideosPerDay) < 1 || Number(body.MaxPending) < 1) {
        return { Success: false, Message: "Os limites de envio precisam ser pelo menos 1." };
      }

      Object.assign(settings, {
        ViewWeight: Number(body.ViewWeight),
        MaxScorePerVideo: Number(body.MaxScorePerVideo),
        MinViews: Number(body.MinViews),
        RequiredKeyword: body.RequiredKeyword,
        MaxVideosPerDay: Number(body.MaxVideosPerDay),
        MaxPending: Number(body.MaxPending),
        RemeasureHours: Number(body.RemeasureHours),
        ScoreWindowDays: Number(body.ScoreWindowDays),
        AutoPromote: !!body.AutoPromote,
        AnnounceApproved: !!body.AnnounceApproved,
        AnnounceMinViews: Number(body.AnnounceMinViews),
        AnnounceCooldownMinutes: Number(body.AnnounceCooldownMinutes),
      });

      return {
        Success: true,
        Message: "Configurações salvas.",
        Settings: { ...clone(settings), TierThresholds: tierList() },
      };
    },

    Shop: () => ({
      Items: shopItems.filter((item) => isAdmin || item.Enabled).map(clone),
      Orders: shopOrders
        .filter((order) => order.Passport === 1)
        .map((order) => ({ ...order, Name: order.Item })),
      Balance: balance(),
      IsAdmin: isAdmin,
    }),

    Buy: (body) => {
      const item = shopItems.find((i) => i.Id === body.Id);
      if (!item) return { Success: false, Message: "Item não encontrado." };

      const quantity = Math.max(Number(body.Amount) || 1, 1);
      if (item.Stock >= 0 && item.Stock < quantity) {
        return {
          Success: false,
          Message: item.Stock === 0 ? "Este item está esgotado." : `Restam apenas ${item.Stock} unidade(s).`,
        };
      }

      if (item.PerPlayer > 0 && item.Taken + quantity > item.PerPlayer) {
        return {
          Success: false,
          Message: `Seu limite é de ${item.PerPlayer} unidade(s); você já resgatou ${item.Taken}.`,
        };
      }

      const cost = item.Cost * quantity;
      if (balance() < cost) {
        return { Success: false, Message: `Saldo insuficiente. Faltam ${cost - balance()} pontos.` };
      }

      const units = item.Amount * quantity;
      const name = label(item.Item);

      // No servidor a entrega falha quando a mochila está cheia, e o pedido fica pendente para o
      // admin resolver. `nui.breakDelivery()` reproduz esse caminho, que é o único jeito de ver a
      // fila de entregas com algo dentro.
      const delivered = !breakDelivery;

      shopOrders.unshift({
        Id: Math.max(0, ...shopOrders.map((o) => o.Id)) + 1,
        Passport: 1,
        Name: "Felipe Medeiros",
        Item: name,
        Cost: cost,
        Quantity: quantity,
        Type: "item",
        Delivered: delivered,
        CreatedAt: now(),
      });

      item.Taken += quantity;
      if (item.Stock > 0) item.Stock = Math.max(item.Stock - quantity, 0);

      return {
        Success: true,
        Message: delivered
          ? `${units}x ${name} resgatado!`
          : `${units}x ${name} resgatado. A entrega ficou pendente — procure um administrador.`,
        Balance: balance(),
      };
    },

    SaveShopItem: (body) => {
      if (!body.Item) return { Success: false, Message: "Escolha um item válido do inventário." };

      const next = {
        Item: body.Item,
        Category: body.Category || "Geral",
        Cost: Number(body.Cost) || 0,
        Amount: Number(body.Amount) || 1,
        Stock: body.Stock == null ? -1 : Number(body.Stock),
        PerPlayer: Number(body.PerPlayer) || 0,
        Enabled: !!body.Enabled,
      };

      const existing = shopItems.find((i) => i.Id === body.Id);
      if (existing) Object.assign(existing, next);
      else shopItems.push({ ...next, Id: Math.max(0, ...shopItems.map((i) => i.Id)) + 1, Taken: 0 });

      return { Success: true, Message: "Item salvo." };
    },

    RemoveShopItem: (body) => {
      shopItems = shopItems.filter((i) => i.Id !== body.Id);
      return { Success: true, Message: "Item removido." };
    },

    ShopOrders: () => shopOrders.map(clone),

    MarkDelivered: (body) => {
      const order = shopOrders.find((o) => o.Id === body.Id);
      if (!order || order.Delivered) {
        return { Success: false, Message: "Pedido não encontrado ou já entregue." };
      }
      order.Delivered = true;
      return { Success: true, Message: "Entrega marcada como concluída." };
    },
  };

  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : (input?.url ?? "");
    const match = /^https?:\/\/(?:influencer|vrp|nui-fallback)\/(.+)$/.exec(url);
    if (!match) return realFetch(input, init);

    let body = {};
    try {
      if (init?.body) body = JSON.parse(init.body);
    } catch {
      // Corpo não-JSON: mantém objeto vazio.
    }

    const handler = callbacks[match[1]];
    const data = handler ? await handler(body) : {};
    console.log(`[mock] ${match[1]}`, body, data);
    return new Response(JSON.stringify(data ?? {}), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const applyAssets = () => {
    let icon = document.querySelector("link[rel~='icon']");
    if (!icon) {
      icon = document.createElement("link");
      icon.rel = "icon";
      document.head.appendChild(icon);
    }
    icon.href = FAVICON_URL;

    const style = document.body.style;
    style.backgroundImage = `url("${BACKGROUND_URL}")`;
    style.backgroundSize = "cover";
    style.backgroundPosition = "center";
    style.backgroundRepeat = "no-repeat";
  };
  if (document.body) applyAssets();
  else document.addEventListener("DOMContentLoaded", applyAssets);

  const open = () => send("Open", payload());

  /** Volta para a primeira aba: trocar de persona sem isso deixaria a tela na aba anterior. */
  const openAs = (mutate) => {
    mutate();
    panel.influencerScreen = "videos";
    panel.screen = "queue";
    open();
  };

  window.nui = {
    send,
    open,
    close: () => send("Close"),
    /** Modo administrativo (fila, candidaturas, influencers, loja, meu painel) */
    asAdmin: () =>
      openAs(() => {
        isAdmin = true;
        hasProfiles = true;
        application = null;
      }),
    /** Influencer aprovado (vídeos, ranking, loja) */
    asInfluencer: () =>
      openAs(() => {
        isAdmin = false;
        hasProfiles = true;
        application = null;
      }),
    /** Jogador sem candidatura (formulário + guia do programa) */
    asCandidate: () =>
      openAs(() => {
        isAdmin = false;
        hasProfiles = false;
        application = null;
      }),
    /** Candidatura em análise (esconde o formulário) */
    asPending: () =>
      openAs(() => {
        isAdmin = false;
        hasProfiles = false;
        application = {
          Id: 99,
          Profiles: [
            { Platform: "Instagram", Identifier: "meuperfil" },
            { Platform: "Tiktok", Identifier: "meuperfil" },
          ],
          Message: "Publico cortes de RP três vezes por semana.",
          Kind: 0,
          Status: 0,
          CreatedAt: now() - 3600,
        };
      }),
    /** Candidatura reprovada (mostra o motivo acima do formulário) */
    asRejected: () =>
      openAs(() => {
        isAdmin = false;
        hasProfiles = false;
        application = {
          Id: 99,
          Profiles: [{ Platform: "Instagram", Identifier: "meuperfil" }],
          Kind: 0,
          Status: 2,
          ReviewNote: "O perfil informado não tem publicações sobre a cidade.",
          CreatedAt: now() - 86400,
          ReviewedAt: now() - 3600,
        };
      }),
    /** Estoura a cota de pendentes — é o único jeito de ver o campo de envio bloqueado. */
    fillQueue: () => {
      for (let index = 0; index < settings.MaxPending; index += 1) {
        videos.unshift({
          Id: 900 + index,
          Passport: 1,
          Platform: PLATFORMS[index % PLATFORMS.length],
          VideoRef: `mock${index}`,
          Url: `https://www.instagram.com/reel/mock${index}/`,
          Title: `Vídeo de teste ${index + 1}`,
          Status: 0,
          Views: 0,
          Score: 0,
          SubmittedAt: now() - index * 60,
        });
      }
      open();
    },
    /** Ajusta o saldo da loja — use 0 para ver os botões bloqueados por saldo insuficiente. */
    setBalance: (value) => {
      const target = Math.max(Number(value) || 0, 0);
      const spent = shopOrders.filter((order) => order.Passport === 1).reduce((sum, order) => sum + order.Cost, 0);
      adjustments = adjustments.filter((entry) => entry.Passport !== 1);
      const earned = approvedOf(1).reduce((sum, video) => sum + video.Score, 0);
      adjustments.unshift({
        Id: 999,
        Passport: 1,
        Score: target + spent - earned,
        Reason: "Ajuste do mock para testar o saldo.",
        CreatedByName: "Administração",
        CreatedAt: now(),
      });
      open();
    },
    /** Liga/desliga a falha de entrega (resgates ficam pendentes na fila do admin). */
    breakDelivery: (value = true) => {
      breakDelivery = !!value;
    },
    reset: () => window.location.reload(),
  };

  setTimeout(() => {
    open();
    console.log(
      [
        "%c[mock] influencer pronto. Helpers disponíveis em window.nui:",
        "  nui.asAdmin()        // painel administrativo (fila, candidaturas, influencers)",
        "  nui.asInfluencer()   // influencer aprovado (vídeos, ranking, loja)",
        "  nui.asCandidate()    // sem candidatura (formulário + guia)",
        "  nui.asPending()      // candidatura em análise",
        "  nui.asRejected()     // candidatura reprovada",
        "  nui.fillQueue()      // estoura a cota de pendentes (bloqueia o envio)",
        "  nui.setBalance(0)    // saldo da loja (0 = tudo bloqueado)",
        "  nui.breakDelivery()  // resgates ficam pendentes de entrega",
        "  nui.close()          // fecha o painel",
        "  nui.reset()          // restaura o seed",
      ].join("\n"),
      "font-weight:bold",
    );
  }, 50);
}

import "../css/main.css";

const HITOKOTO_ENDPOINT = "https://v1.hitokoto.cn/?encode=json&charset=utf-8&c=d&c=i&c=k";
const UPVOTE_ENDPOINT = "/apis/api.halo.run/v1alpha1/trackers/upvote";
const POSTS_ENDPOINT = "/apis/api.content.halo.run/v1alpha1/posts";

interface SearchPost {
  title: string;
  excerpt: string;
  url: string;
}

/* ---------- 深浅色切换 ---------- */
function initThemeToggle() {
  const STORAGE_KEY = "orin-theme";
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function getStoredTheme(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function applyTheme(theme: "light" | "dark") {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }

  // 初始化：先读 localStorage，再跟随系统
  const stored = getStoredTheme();
  const initial = (stored === "dark" || stored === "light")
    ? stored
    : (mediaQuery.matches ? "dark" : "light");
  applyTheme(initial);

  // 跟随系统变化（仅当用户没手动设置过时）
  mediaQuery.addEventListener?.("change", (e) => {
    if (getStoredTheme() === null) {
      applyTheme(e.matches ? "dark" : "light");
    }
  });

  // 点击切换
  document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const current = document.documentElement.dataset.theme || "light";
      const next: "light" | "dark" = current === "dark" ? "light" : "dark";
      applyTheme(next);
    });
  });
}

/* ---------- 一言 ---------- */

const FALLBACK_HITOKOTO = [
  { text: "人生如逆旅，我亦是行人。", from: "苏轼《临江仙·送钱穆父》" },
  { text: "此心安处是吾乡。", from: "苏轼《定风波》" },
  { text: "山中何事？松花酿酒，春水煎茶。", from: "张可久《人月圆·山中书事》" },
];

function initHitokoto() {
  const root = document.querySelector<HTMLElement>("[data-hitokoto]");
  if (!root || root.dataset.ready === "true") {
    return;
  }
  root.dataset.ready = "true";

  const textEl = root.querySelector<HTMLElement>("[data-hitokoto-text]");
  const fromEl = root.querySelector<HTMLElement>("[data-hitokoto-from]");
  const refreshBtn = root.querySelector<HTMLButtonElement>("[data-hitokoto-refresh]");
  if (!textEl || !fromEl) {
    return;
  }

  let fallbackIndex = 0;
  let loading = false;

  const render = (text: string, from: string) => {
    textEl.textContent = text;
    fromEl.textContent = from ? `—— ${from}` : "";
  };

  const renderFallback = () => {
    const item = FALLBACK_HITOKOTO[fallbackIndex % FALLBACK_HITOKOTO.length];
    fallbackIndex += 1;
    render(item.text, item.from);
  };

  const load = async () => {
    if (loading) {
      return;
    }
    loading = true;
    root.classList.add("is-loading");
    try {
      const res = await fetch(HITOKOTO_ENDPOINT, { headers: { Accept: "application/json" } });
      if (!res.ok) {
        throw new Error(`hitokoto ${res.status}`);
      }
      const data = await res.json();
      if (!data || typeof data.hitokoto !== "string" || !data.hitokoto) {
        throw new Error("hitokoto empty");
      }
      render(data.hitokoto, data.from_who || data.from || "一言");
    } catch {
      renderFallback();
    } finally {
      loading = false;
      root.classList.remove("is-loading");
    }
  };

  refreshBtn?.addEventListener("click", load);
  load();
}

function initMomentComments() {
  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const trigger = target?.closest<HTMLElement>("[data-comment-toggle]");
    if (!trigger) {
      return;
    }

    const card = trigger.closest<HTMLElement>(".moment-card");
    const widget = card?.querySelector<HTMLElement>(".moment-comment-widget");
    if (!card || !widget) {
      // 详情页没有内联评论组件，保留默认锚点跳转
      return;
    }

    event.preventDefault();
    const preview = card.querySelector<HTMLElement>(".moment-comment-preview");
    const more = card.querySelector<HTMLElement>(".moment-comment-more");
    const collapse = card.querySelector<HTMLElement>(".moment-comment-collapse");
    const opening = widget.hidden;

    widget.hidden = !opening;
    if (preview) {
      preview.hidden = opening;
    }
    if (more) {
      more.hidden = opening;
    }
    if (collapse) {
      collapse.hidden = !opening;
    }

    if (opening) {
      widget.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
}

function upvoteKey(button: HTMLElement) {
  const { group, plural, name } = button.dataset;
  return group && plural && name ? `halo-upvote:${group}:${name}` : "";
}

function initUpvote() {
  document.querySelectorAll<HTMLElement>("[data-upvote]").forEach((button) => {
    const key = upvoteKey(button);
    if (key && localStorage.getItem(key)) {
      button.classList.add("is-voted");
    }
  });

  document.addEventListener("click", async (event) => {
    const target = event.target as Element | null;
    const button = target?.closest<HTMLElement>("[data-upvote]");
    if (!button || button.dataset.busy === "true") {
      return;
    }

    event.preventDefault();
    const { group, plural, name } = button.dataset;
    const key = upvoteKey(button);
    if (!group || !plural || !name || !key) {
      return;
    }

    if (localStorage.getItem(key)) {
      button.classList.add("is-voted");
      return;
    }

    button.dataset.busy = "true";
    try {
      const res = await fetch(UPVOTE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ group, plural, name }),
      });
      if (!res.ok) {
        throw new Error(`upvote ${res.status}`);
      }
      localStorage.setItem(key, "1");
      button.classList.add("is-voted");
      const countEl = button.querySelector<HTMLElement>("[data-upvote-count]");
      if (countEl) {
        const count = Number.parseInt(countEl.textContent ?? "0", 10);
        countEl.textContent = String(Number.isNaN(count) ? 1 : count + 1);
      }
    } catch {
      // 点赞失败时保持原样，不做提示
    } finally {
      button.dataset.busy = "false";
    }
  });
}

function initPageJump() {
  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const trigger = target?.closest<HTMLElement>("[data-page-jump]");
    if (!trigger || trigger.classList.contains("is-disabled")) {
      return;
    }

    const total = Number.parseInt(trigger.dataset.totalPages ?? "0", 10);
    if (!Number.isFinite(total) || total <= 1) {
      return;
    }

    const input = window.prompt(`请输入要跳转的页码（1-${total}）`);
    if (!input) {
      return;
    }
    const page = Number.parseInt(input, 10);
    if (!Number.isFinite(page) || page < 1 || page > total) {
      return;
    }
    window.location.href = page === 1 ? "/" : `/page/${page}`;
  });
}

function initNavSubmenu() {
  const nav = document.querySelector<HTMLElement>(".site-nav");
  if (!nav) {
    return;
  }

  nav.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    const toggle = target?.closest<HTMLElement>(".nav-submenu-toggle");
    if (!toggle) {
      return;
    }
    event.preventDefault();
    toggle.closest("li.has-children")?.classList.toggle("is-open");
  });

  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;
    if (target?.closest(".site-nav")) {
      return;
    }
    nav
      .querySelectorAll("li.is-open")
      .forEach((item) => item.classList.remove("is-open"));
  });
}

function initHeaderSearch() {
  const overlay = document.querySelector<HTMLElement>("[data-search-overlay]");
  const openBtn = document.querySelector<HTMLElement>("[data-search-open]");
  const form = document.querySelector<HTMLFormElement>("[data-search-form]");
  const input = document.querySelector<HTMLInputElement>("[data-search-input]");
  const resultsEl = document.querySelector<HTMLElement>("[data-search-results]");
  const hintEl = document.querySelector<HTMLElement>("[data-search-hint]");
  if (!overlay || !form || !input || !resultsEl || !hintEl) {
    return;
  }

  const defaultHint = "输入关键词后按回车，在站点全部文章中搜索。";
  let posts: SearchPost[] | null = null;
  let loading: Promise<SearchPost[]> | null = null;

  const setHint = (text: string) => {
    hintEl.textContent = text;
    hintEl.hidden = !text;
  };

  const loadPosts = (): Promise<SearchPost[]> => {
    if (posts) {
      return Promise.resolve(posts);
    }
    if (loading) {
      return loading;
    }
    loading = (async () => {
      const all: SearchPost[] = [];
      let page = 0;
      for (;;) {
        const res = await fetch(`${POSTS_ENDPOINT}?page=${page}&size=100`, {
          headers: { Accept: "application/json" },
        });
        if (!res.ok) {
          throw new Error(`posts ${res.status}`);
        }
        const data = await res.json();
        const items: unknown[] = Array.isArray(data.items) ? data.items : [];
        for (const raw of items) {
          const item = raw as {
            spec?: { title?: string };
            status?: { excerpt?: string; permalink?: string };
          };
          all.push({
            title: item.spec?.title ?? "",
            excerpt: item.status?.excerpt ?? "",
            url: item.status?.permalink ?? "",
          });
        }
        if (!data.hasNext) {
          break;
        }
        page += 1;
      }
      posts = all;
      return all;
    })();
    return loading.finally(() => {
      loading = null;
    });
  };

  const renderResults = (list: SearchPost[]) => {
    resultsEl.replaceChildren();
    for (const post of list) {
      if (!post.url) {
        continue;
      }
      const link = document.createElement("a");
      link.className = "search-result";
      link.href = post.url;

      const title = document.createElement("span");
      title.className = "search-result-title";
      title.textContent = post.title || "未命名";
      link.append(title);

      if (post.excerpt) {
        const excerpt = document.createElement("span");
        excerpt.className = "search-result-excerpt";
        excerpt.textContent = post.excerpt;
        link.append(excerpt);
      }
      resultsEl.append(link);
    }
  };

  const runSearch = async () => {
    const keyword = input.value.trim().toLowerCase();
    if (!keyword) {
      resultsEl.replaceChildren();
      setHint(defaultHint);
      return;
    }

    setHint("正在搜索…");
    resultsEl.replaceChildren();
    try {
      const all = await loadPosts();
      const tokens = keyword.split(/\s+/).filter(Boolean);
      const matched = all
        .filter((post) => {
          const haystack = `${post.title} ${post.excerpt}`.toLowerCase();
          return tokens.every((token) => haystack.includes(token));
        })
        .slice(0, 30);
      renderResults(matched);
      setHint(matched.length > 0 ? `找到 ${matched.length} 篇文章` : "没有找到相关文章。");
    } catch {
      setHint("搜索暂时不可用，请稍后再试。");
    }
  };

  const open = () => {
    overlay.hidden = false;
    document.body.classList.add("search-open");
    window.setTimeout(() => input.focus(), 30);
  };

  const close = () => {
    overlay.hidden = true;
    document.body.classList.remove("search-open");
  };

  openBtn?.addEventListener("click", open);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      close();
    }
  });
  overlay
    .querySelector<HTMLElement>("[data-search-close]")
    ?.addEventListener("click", close);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !overlay.hidden) {
      close();
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void runSearch();
  });

  input.addEventListener("input", () => {
    if (!input.value.trim()) {
      resultsEl.replaceChildren();
      setHint(defaultHint);
    }
  });
}

initHitokoto();
initThemeToggle();
initMomentComments();
initUpvote();
initPageJump();
initNavSubmenu();
initHeaderSearch();

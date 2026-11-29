import "../css/main.css";
import { loadWeather, weatherIconHtml } from "./weather";
import type { WeatherBundle, WeatherConfig } from "./weather";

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
  const closeForms = (keep?: HTMLFormElement) => {
    document.querySelectorAll<HTMLFormElement>("[data-page-jump-form]").forEach((form) => {
      if (form === keep) return;
      form.hidden = true;
      const trigger = form.parentElement?.querySelector<HTMLElement>("[data-page-jump]");
      if (trigger) trigger.hidden = false;
    });
  };

  document.addEventListener("click", (event) => {
    const target = event.target as Element | null;

    const trigger = target?.closest<HTMLElement>("[data-page-jump]");
    if (trigger) {
      if (trigger.classList.contains("is-disabled")) return;
      const form = trigger.parentElement?.querySelector<HTMLFormElement>("[data-page-jump-form]");
      if (!form) return;
      closeForms(form);
      trigger.hidden = true;
      form.hidden = false;
      const input = form.querySelector<HTMLInputElement>("[data-page-jump-input]");
      input?.focus();
      input?.select();
      return;
    }

    if (!target?.closest("[data-page-jump-form]")) {
      closeForms();
    }
  });

  document.addEventListener("input", (event) => {
    const input = event.target as Element | null;
    input?.closest("[data-page-jump-input]")?.classList.remove("is-invalid");
  });

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches("[data-page-jump-form]")) {
      return;
    }
    event.preventDefault();

    const total = Number.parseInt(form.dataset.totalPages ?? "0", 10);
    const input = form.querySelector<HTMLInputElement>("[data-page-jump-input]");
    const page = Number.parseInt(input?.value ?? "", 10);
    if (!Number.isFinite(total) || total <= 1) return;
    if (!Number.isFinite(page) || page < 1 || page > total) {
      input?.classList.add("is-invalid");
      input?.focus();
      return;
    }
    window.location.href = page === 1 ? "/" : `/page/${page}`;
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeForms();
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

/* ---------- 全站控制台 ---------- */
function initSiteConsole() {
  const overlay = document.querySelector<HTMLElement>("[data-site-console]");
  const openButton = document.querySelector<HTMLButtonElement>("[data-console-open]");
  if (!overlay || !openButton) {
    return;
  }
  const closeButton = overlay.querySelector<HTMLButtonElement>("[data-console-close]");
  let lastFocused: HTMLElement | null = null;

  const open = () => {
    lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : openButton;
    overlay.hidden = false;
    document.body.classList.add("console-open");
    openButton.setAttribute("aria-expanded", "true");
    closeButton?.focus();
  };

  const close = () => {
    if (overlay.hidden) {
      return;
    }
    overlay.hidden = true;
    document.body.classList.remove("console-open");
    openButton.setAttribute("aria-expanded", "false");
    (lastFocused || openButton).focus();
  };

  openButton.addEventListener("click", open);
  closeButton?.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      close();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (overlay.hidden) {
      return;
    }
    if (event.key === "Escape") {
      close();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const focusable = Array.from(
      overlay.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"),
    ).filter((element) => element.offsetParent !== null);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) {
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });
}

/* ---------- 控制台页头天气：与悬浮工具共用天气服务 ---------- */
function initConsoleWeather() {
  const openButton = document.querySelector<HTMLButtonElement>("[data-console-open]");
  const root = document.querySelector<HTMLElement>(".site-console-weather");
  if (!openButton || !root) {
    return;
  }

  const config = (
    window as unknown as { __ORIN_CONSOLE_WEATHER__?: WeatherConfig }
  ).__ORIN_CONSOLE_WEATHER__;
  if (!config) {
    return;
  }

  const cityElement = root.querySelector<HTMLElement>("[data-console-weather-city]");
  const tempElement = root.querySelector<HTMLElement>("[data-console-weather-temp]");
  const descriptionElement = root.querySelector<HTMLElement>("[data-console-weather-description]");
  const rangeElement = root.querySelector<HTMLElement>("[data-console-weather-range]");
  const iconElement = root.querySelector<HTMLElement>(".console-weather-icon");
  if (!cityElement || !tempElement || !descriptionElement || !rangeElement) {
    return;
  }

  const isNumber = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value);

  let loaded = false;
  let loading = false;

  const getUnit = (): "c" | "f" => {
    try {
      return localStorage.getItem("orin-weather-unit") === "f" ? "f" : "c";
    } catch {
      return "c";
    }
  };

  const formatTemperature = (value: unknown): string => {
    if (!isNumber(value)) return "--";
    const unit = getUnit();
    const converted = unit === "f" ? value * 9 / 5 + 32 : value;
    return `${Math.round(converted)}°${unit.toUpperCase()}`;
  };

  const load = async () => {
    if (loaded || loading) {
      return;
    }
    loading = true;
    descriptionElement.textContent = "正在获取天气…";
    rangeElement.textContent = "";
    try {
      const bundle = await loadWeather(config);
      const current = bundle.current;
      if (!current || !isNumber(current.temperature)) {
        throw new Error("天气数据不完整");
      }
      cityElement.textContent = bundle.location;
      tempElement.textContent = formatTemperature(current.temperature);
      descriptionElement.textContent = current.weatherText || "天气未知";
      if (iconElement) {
        iconElement.innerHTML = weatherIconHtml(bundle, current.isDay !== false);
      }
      const minimum = bundle.daily[0]?.tempMin;
      const maximum = bundle.daily[0]?.tempMax;
      rangeElement.textContent = isNumber(minimum) && isNumber(maximum)
        ? `· ${formatTemperature(minimum)} / ${formatTemperature(maximum)}`
        : "";
      loaded = true;
    } catch (error) {
      tempElement.textContent = "--";
      descriptionElement.textContent = error instanceof Error && error.message
        ? error.message
        : "天气获取失败";
    } finally {
      loading = false;
    }
  };

  openButton.addEventListener("click", () => void load());
}

/**
 * 外链跳转拦截：点击站外链接时弹出提示模态框，支持倒计时自动跳转、复制、白名单绕过。
 * 配置由模板注入到 window.__ORIN_EXT_LINK__（见 partials/external-link-modal.html）。
 */
function initExternalLink() {
  interface ExtLinkCfg {
    enabled?: boolean;
    seconds?: number | string;
    whitelist?: string;
    newTab?: boolean;
  }
  const cfg: ExtLinkCfg | undefined = (
    window as unknown as { __ORIN_EXT_LINK__?: ExtLinkCfg }
  ).__ORIN_EXT_LINK__;

  if (!cfg || cfg.enabled === false) {
    return;
  }

  const secondsRaw = Number(cfg.seconds);
  const seconds =
    Number.isFinite(secondsRaw) && secondsRaw >= 0 ? Math.floor(secondsRaw) : 5;
  const newTab = cfg.newTab !== false;
  const whitelist = String(cfg.whitelist || "")
    .split(/\r?\n/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const overlay = document.querySelector<HTMLElement>("[data-elm]");
  if (!overlay) {
    return;
  }
  const hostEl = overlay.querySelector<HTMLElement>("[data-elm-host]");
  const urlInput = overlay.querySelector<HTMLInputElement>("[data-elm-url]");
  const copyBtn = overlay.querySelector<HTMLButtonElement>("[data-elm-copy]");
  const copyText = overlay.querySelector<HTMLElement>("[data-elm-copy-text]");
  const backBtn = overlay.querySelector<HTMLButtonElement>("[data-elm-back]");
  const continueBtn = overlay.querySelector<HTMLButtonElement>("[data-elm-continue]");
  const countdownEl = overlay.querySelector<HTMLElement>("[data-elm-countdown]");
  const progressEl = overlay.querySelector<HTMLElement>("[data-elm-progress]");
  if (!hostEl || !urlInput || !continueBtn || !countdownEl) {
    return;
  }

  let timer: number | null = null;
  let pendingUrl = "";

  const isWhitelisted = (host: string): boolean => {
    const h = host.toLowerCase();
    return whitelist.some((rule) => {
      if (rule.startsWith("*.")) {
        const base = rule.slice(2);
        return h === base || h.endsWith("." + base);
      }
      return h === rule || h.endsWith("." + rule);
    });
  };

  const clearTimer = (): void => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
  };

  const close = (): void => {
    clearTimer();
    overlay.hidden = true;
    document.body.classList.remove("elm-open");
  };

  const go = (): void => {
    clearTimer();
    if (!pendingUrl) {
      return;
    }
    if (newTab) {
      window.open(pendingUrl, "_blank", "noopener,noreferrer");
    } else {
      window.location.href = pendingUrl;
    }
    overlay.hidden = true;
    document.body.classList.remove("elm-open");
  };

  const open = (url: string): void => {
    pendingUrl = url;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      window.location.href = url;
      return;
    }
    hostEl.textContent = parsed.host;
    urlInput.value = url;
    if (copyText) {
      copyText.textContent = "复制";
    }
    overlay.hidden = false;
    document.body.classList.add("elm-open");

    clearTimer();
    let remaining = seconds;

    const updateProgress = (): void => {
      if (seconds <= 0) {
        countdownEl.textContent = "";
        if (progressEl) {
          progressEl.style.width = "0%";
        }
        return;
      }
      const pct = (remaining / seconds) * 100;
      if (progressEl) {
        progressEl.style.width = `${pct}%`;
      }
      countdownEl.textContent = `${remaining} 秒后自动跳转`;
    };

    updateProgress();
    if (seconds > 0) {
      timer = window.setInterval(() => {
        remaining -= 1;
        updateProgress();
        if (remaining <= 0) {
          go();
        }
      }, 1000);
    }
  };

  // 全局点击拦截：仅拦截站外 http(s) 链接
  document.addEventListener("click", (event: MouseEvent) => {
    if (!overlay.hidden) {
      // 弹窗已打开时交给按钮自身的监听器处理
      return;
    }
    const target = event.target as Element | null;
    const anchor = target?.closest<HTMLAnchorElement>("a[href]");
    if (!anchor) {
      return;
    }
    const href = anchor.getAttribute("href") || "";
    if (
      !href ||
      href.startsWith("#") ||
      href.startsWith("javascript:") ||
      href.startsWith("mailto:") ||
      href.startsWith("tel:")
    ) {
      return;
    }
    // 允许通过属性显式跳过拦截
    if (anchor.hasAttribute("data-no-external-redirect")) {
      return;
    }
    // 修饰键或非左键交给浏览器原生行为（新标签打开等）
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }

    let url: URL;
    try {
      url = new URL(anchor.href);
    } catch {
      return;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return;
    }
    if (url.host === window.location.host) {
      return;
    }
    if (isWhitelisted(url.hostname)) {
      return;
    }

    event.preventDefault();
    open(anchor.href);
  });

  continueBtn.addEventListener("click", go);
  backBtn?.addEventListener("click", close);
  overlay.addEventListener("click", (event: MouseEvent) => {
    if (event.target === overlay) {
      close();
    }
  });
  copyBtn?.addEventListener("click", async () => {
    if (!pendingUrl) {
      return;
    }
    try {
      await navigator.clipboard.writeText(pendingUrl);
      if (copyText) {
        copyText.textContent = "已复制";
        window.setTimeout(() => {
          if (copyText) {
            copyText.textContent = "复制";
          }
        }, 1500);
      }
    } catch {
      urlInput.select();
      try {
        document.execCommand("copy");
      } catch {
        /* ignore */
      }
    }
  });
  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Escape" && !overlay.hidden) {
      close();
    }
  });
}

/* ---------- 右下角悬浮工具：阅读进度、返回顶部与天气 ---------- */
function initFloatingTools() {
  const scrollButton = document.querySelector<HTMLButtonElement>("[data-fw-scroll]");
  if (scrollButton) {
    const progressNumber = scrollButton.querySelector<HTMLElement>("[data-fw-progress-number]");
    let scheduled = false;

    const updateScrollProgress = () => {
      scheduled = false;
      const root = document.documentElement;
      const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight);
      const scrollTop = Math.max(0, window.scrollY || root.scrollTop);
      const percent = maxScroll > 0 ? Math.min(100, Math.round((scrollTop / maxScroll) * 100)) : 0;
      scrollButton.hidden = maxScroll <= 0 || scrollTop < 120;
      if (progressNumber) {
        progressNumber.textContent = String(percent);
      }
      scrollButton.setAttribute("aria-label", `返回顶部，当前阅读进度 ${percent}%`);
    };

    const scheduleUpdate = () => {
      if (scheduled) {
        return;
      }
      scheduled = true;
      window.requestAnimationFrame(updateScrollProgress);
    };

    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    scrollButton.addEventListener("click", () => {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    });
    updateScrollProgress();
  }

  const card = document.querySelector<HTMLElement>("[data-fw-weather-card]");
  const toggle = document.querySelector<HTMLButtonElement>("[data-fw-weather-toggle]");
  if (!card || !toggle) {
    return;
  }

  const config = (
    window as unknown as { __ORIN_FLOATING_TOOLS__?: { weather?: WeatherConfig } }
  ).__ORIN_FLOATING_TOOLS__?.weather;
  if (!config) {
    return;
  }

  const forecastDaysRaw = Number(config.forecastDays);
  const forecastDays = Number.isFinite(forecastDaysRaw)
    ? Math.min(7, Math.max(1, Math.floor(forecastDaysRaw)))
    : 5;

  const content = card.querySelector<HTMLElement>("[data-fw-weather-content]");
  const state = card.querySelector<HTMLElement>("[data-fw-weather-state]");
  const stateText = card.querySelector<HTMLElement>("[data-fw-weather-state-text]");
  const retryButton = card.querySelector<HTMLButtonElement>("[data-fw-weather-retry]");
  const forecastList = card.querySelector<HTMLElement>("[data-fw-forecast]");
  const sourceLink = card.querySelector<HTMLAnchorElement>("[data-fw-weather-source]");
  if (!content || !state || !stateText || !retryButton || !forecastList) {
    return;
  }

  let unit: "c" | "f" = "c";
  try {
    unit = localStorage.getItem("orin-weather-unit") === "f" ? "f" : "c";
  } catch {
    // 使用默认摄氏单位
  }
  let latest: WeatherBundle | null = null;
  let loading = false;

  const isNumber = (value: unknown): value is number =>
    typeof value === "number" && Number.isFinite(value);

  const setText = (selector: string, value: string) => {
    const element = card.querySelector<HTMLElement>(selector);
    if (element) {
      element.textContent = value;
    }
  };

  const formatNumber = (value: unknown, digits = 0): string => {
    if (!isNumber(value)) {
      return "--";
    }
    return String(Number(value.toFixed(digits)));
  };

  const formatTemperature = (value: unknown): string => {
    if (!isNumber(value)) {
      return "--";
    }
    const converted = unit === "f" ? value * 9 / 5 + 32 : value;
    return `${Math.round(converted)}°${unit.toUpperCase()}`;
  };

  const updateUnitButtons = () => {
    card.querySelectorAll<HTMLButtonElement>("[data-fw-unit]").forEach((button) => {
      const active = button.dataset.fwUnit === unit;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  };

  const forecastIconHtml = (bundle: WeatherBundle, day: WeatherBundle["daily"][number]): string => {
    const fake: WeatherBundle = {
      ...bundle,
      current: {
        ...bundle.current,
        weatherText: day.weatherText,
        weatherCode: day.weatherCode,
      },
    };
    return weatherIconHtml(fake, true);
  };

  const render = (bundle: WeatherBundle) => {
    const current = bundle.current;
    const daily = bundle.daily;
    if (!current) {
      return;
    }
    const today = daily[0];

    setText("[data-fw-weather-city]", bundle.location);
    setText("[data-fw-current-temp]", formatTemperature(current.temperature));
    setText("[data-fw-current-text]", current.weatherText || "--");
    setText(
      "[data-fw-current-range]",
      `${formatTemperature(today?.tempMin)} / ${formatTemperature(today?.tempMax)}`,
    );
    const currentIcon = card.querySelector<HTMLElement>("[data-fw-current-icon]");
    if (currentIcon) {
      currentIcon.innerHTML = weatherIconHtml(bundle, current.isDay !== false);
    }
    setText(
      "[data-fw-humidity]",
      isNumber(current.humidity) ? `${formatNumber(current.humidity)}%` : "--",
    );
    setText("[data-fw-feels]", formatTemperature(current.feelsLike));
    if (isNumber(current.windSpeed)) {
      setText("[data-fw-wind]", `${formatNumber(current.windSpeed, 1)} km/h`);
    } else if (current.windText) {
      setText("[data-fw-wind]", current.windText);
    } else {
      setText("[data-fw-wind]", "--");
    }
    const pop = today?.precipitationProbability;
    setText(
      "[data-fw-precipitation-probability]",
      isNumber(pop) ? `${formatNumber(pop)}%` : "--",
    );
    const precipitation = today?.precipitation;
    setText(
      "[data-fw-precipitation]",
      isNumber(precipitation) ? `${formatNumber(precipitation, 1)} mm` : "--",
    );
    setText("[data-fw-uv]", formatNumber(today?.uvIndex, 1));
    setText(
      "[data-fw-visibility]",
      isNumber(bundle.visibility) ? `${formatNumber(bundle.visibility, 1)} km` : "--",
    );
    setText(
      "[data-fw-pressure]",
      isNumber(current.pressure) ? `${formatNumber(current.pressure)} hPa` : "--",
    );
    setText("[data-fw-forecast-count]", `${Math.min(forecastDays, daily.length)} 天`);
    setText("[data-fw-weather-updated]", bundle.updatedLabel || "-- 更新");
    if (sourceLink) {
      sourceLink.textContent = bundle.sourceLabel;
      sourceLink.href = bundle.provider === "open-meteo" ? "https://open-meteo.com/" : "https://lbs.qq.com/";
    }

    const columns = Math.min(forecastDays, daily.length || forecastDays);
    forecastList.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
    forecastList.replaceChildren();
    const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    daily.slice(0, forecastDays).forEach((day, index) => {
      const item = document.createElement("div");
      item.className = `fw-forecast-day${index === 0 ? " is-today" : ""}`;
      const label = document.createElement("span");
      if (day.date) {
        const parsed = new Date(`${day.date}T12:00:00`);
        label.textContent = index === 0 ? "今天" : weekdays[parsed.getDay()] || day.date.slice(5);
      } else {
        label.textContent = index === 0 ? "今天" : day.week || `第${index + 1}天`;
      }
      const icon = document.createElement("span");
      icon.className = "fw-forecast-icon";
      icon.innerHTML = forecastIconHtml(bundle, day);
      const temperatures = document.createElement("strong");
      temperatures.textContent = `${formatTemperature(day.tempMax)} / ${formatTemperature(day.tempMin)}`;
      item.append(label, icon, temperatures);
      forecastList.append(item);
    });

    updateUnitButtons();
    state.hidden = true;
    retryButton.hidden = true;
    content.hidden = false;
  };

  const showState = (message: string, isError: boolean) => {
    content.hidden = true;
    state.hidden = false;
    state.classList.toggle("is-error", isError);
    stateText.textContent = message;
    retryButton.hidden = !isError;
  };

  const loadWeatherCard = async (force = false) => {
    if (loading) {
      return;
    }
    loading = true;
    try {
      showState("正在获取天气…", false);
      const bundle = await loadWeather(config, { force });
      latest = bundle;
      render(bundle);
    } catch (error) {
      showState(
        error instanceof Error && error.message ? error.message : "天气获取失败，请稍后重试",
        true,
      );
    } finally {
      loading = false;
    }
  };

  const setCardOpen = (open: boolean, returnFocus = false) => {
    card.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.classList.toggle("is-active", open);
    if (open) {
      void loadWeatherCard();
    } else if (returnFocus) {
      toggle.focus();
    }
  };

  toggle.addEventListener("click", () => setCardOpen(Boolean(card.hidden)));
  card.querySelector<HTMLButtonElement>("[data-fw-weather-close]")?.addEventListener("click", () => {
    setCardOpen(false, true);
  });
  retryButton.addEventListener("click", () => void loadWeatherCard(true));
  card.querySelectorAll<HTMLButtonElement>("[data-fw-unit]").forEach((button) => {
    button.addEventListener("click", () => {
      const nextUnit = button.dataset.fwUnit;
      if (nextUnit !== "c" && nextUnit !== "f") return;
      unit = nextUnit;
      try {
        localStorage.setItem("orin-weather-unit", unit);
      } catch {
        // 忽略不可用的本地存储
      }
      updateUnitButtons();
      if (latest) render(latest);
    });
  });
  document.addEventListener("click", (event) => {
    if (card.hidden) return;
    const target = event.target;
    if (target instanceof Node && !card.contains(target) && !toggle.contains(target)) {
      setCardOpen(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !card.hidden) {
      setCardOpen(false, true);
    }
  });
  updateUnitButtons();
}

const UPTIME_ENDPOINT = "/apis/api.data.statistics.xhhao.com/v1alpha1/uptime/status";

interface UptimeStatusResponse {
  status?: number;
  statusPageUrl?: string;
}

const UPTIME_TEXTS: Record<number, string> = {
  0: "全部业务异常",
  1: "所有业务正常",
  2: "部分业务异常",
};

/**
 * 页脚服务状态：直接读取数据看板插件提供的同源接口（服务端代理，无 CORS），
 * 由主题自行渲染图标 + 文本，不使用插件 Shadow DOM 内的胶囊样式。
 */
function initFooterUptime() {
  const links = Array.from(
    document.querySelectorAll<HTMLAnchorElement>("[data-footer-uptime]"),
  );
  if (!links.length) return;

  const render = (text: string, url?: string) => {
    links.forEach((link) => {
      const label = link.querySelector<HTMLElement>(".footer-uptime-label");
      if (label) label.textContent = text;
      if (url) {
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
    });
  };

  fetch(UPTIME_ENDPOINT, { headers: { Accept: "application/json" } })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json() as Promise<UptimeStatusResponse>;
    })
    .then((data) => {
      render(
        UPTIME_TEXTS[Number(data.status)] || "状态未知",
        data.statusPageUrl || undefined,
      );
    })
    .catch(() => render("状态获取失败"));
}

initHitokoto();
initThemeToggle();
initMomentComments();
initUpvote();
initPageJump();
initNavSubmenu();
initHeaderSearch();
initSiteConsole();
initConsoleWeather();
initExternalLink();
initFloatingTools();
initFooterUptime();

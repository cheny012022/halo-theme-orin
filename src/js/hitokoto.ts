import "../css/main.css";

/**
 * 轻言（Hitokoto Hub）主题页面
 * 数据来源：插件公开 API
 *   GET  {API}/sentence/random?limit=N&categoryName=xxx
 *   GET  {API}/category/list
 *   GET  {API}/sentence/like?name=xxx&action=like|unlike
 */

const API = "/apis/public.api.hitokotohub.puresky.top/v1alpha1";
const PAGE_SIZE = 12;
const LIKED_KEY = "orin:hitokoto:liked";

interface SentenceVo {
  name?: string;
  content?: string;
  author?: string;
  source?: string;
  likeCount?: number;
  viewCount?: number;
  jumpUrl?: string;
}

interface CategoryVo {
  name: string;
  displayName?: string;
  sentenceCount?: number;
}

let currentCategory = "";
let loading = false;
const likedNames = new Set<string>(readLiked());

function readLiked(): string[] {
  try {
    const raw = localStorage.getItem(LIKED_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function persistLiked() {
  try {
    localStorage.setItem(LIKED_KEY, JSON.stringify([...likedNames]));
  } catch {
    /* 忽略隐私模式下的写入失败 */
  }
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* ==================== 分类栏 ==================== */

async function loadCategories() {
  const bar = document.querySelector<HTMLElement>("[data-hk-categories]");
  if (!bar) return;
  try {
    const res = await fetch(`${API}/category/list`);
    if (!res.ok) return;
    const list = (await res.json()) as CategoryVo[];
    bar.innerHTML = "";
    bar.appendChild(makeCategoryPill("全部", "", undefined));
    list?.forEach((item) => {
      bar.appendChild(
        makeCategoryPill(item.displayName || item.name, item.name, item.sentenceCount),
      );
    });
  } catch {
    /* 分类加载失败不阻塞句子展示 */
  }
}

function makeCategoryPill(label: string, value: string, count?: number) {
  const btn = make("button", "photo-group" + (value === currentCategory ? " active" : ""), label);
  btn.type = "button";
  btn.dataset.category = value;
  if (typeof count === "number" && count > 0) {
    btn.appendChild(make("span", "photo-group-count", String(count)));
  }
  return btn;
}

/* ==================== 句子列表 ==================== */

async function loadSentences() {
  const list = document.querySelector<HTMLElement>("[data-hk-list]");
  const empty = document.querySelector<HTMLElement>("[data-hk-empty]");
  if (!list || loading) return;

  loading = true;
  list.classList.add("is-loading");
  try {
    const url =
      `${API}/sentence/random?limit=${PAGE_SIZE}` +
      (currentCategory ? `&categoryName=${encodeURIComponent(currentCategory)}` : "");
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { sentences?: SentenceVo[] };
    const sentences = data?.sentences ?? [];

    list.innerHTML = "";
    sentences.forEach((item) => list.appendChild(renderCard(item)));

    if (empty) {
      empty.hidden = sentences.length > 0;
      empty.textContent = sentences.length ? "" : "这个分类下还没有句子。";
    }
  } catch {
    list.innerHTML = "";
    if (empty) {
      empty.hidden = false;
      empty.textContent = "句子加载失败，请稍后重试。";
    }
  } finally {
    loading = false;
    list.classList.remove("is-loading");
  }
}

function renderCard(item: SentenceVo): HTMLElement {
  const card = make("article", "hk-card");
  const content = (item.content ?? "").trim();

  card.appendChild(make("p", "hk-content", content));

  const meta = make("div", "hk-meta");
  const author = (item.author ?? "").trim();
  const source = (item.source ?? "").trim();
  if (author) meta.appendChild(make("span", "hk-author", author));
  if (author && source) meta.appendChild(make("span", "hk-dot", "·"));
  if (source) meta.appendChild(make("span", "hk-source", `《${source}》`));
  if (meta.childElementCount) card.appendChild(meta);

  const actions = make("div", "hk-actions");
  const liked = item.name ? likedNames.has(item.name) : false;
  const likeBtn = make(
    "button",
    "hk-btn" + (liked ? " is-liked" : ""),
    `${liked ? "♥" : "♡"} ${item.likeCount ?? 0}`,
  );
  likeBtn.type = "button";
  likeBtn.dataset.hkLike = item.name ?? "";
  actions.appendChild(likeBtn);

  const copyBtn = make("button", "hk-btn", "复制");
  copyBtn.type = "button";
  copyBtn.dataset.hkCopy = content;
  actions.appendChild(copyBtn);

  if (item.jumpUrl) {
    const link = make("a", "hk-btn hk-link", "原文 ›");
    link.href = item.jumpUrl;
    link.target = "_blank";
    link.rel = "noopener";
    actions.appendChild(link);
  }

  card.appendChild(actions);
  return card;
}

/* ==================== 交互 ==================== */

async function toggleLike(btn: HTMLButtonElement) {
  const name = btn.dataset.hkLike;
  if (!name || btn.disabled) return;

  const isLiked = likedNames.has(name);
  const action = isLiked ? "unlike" : "like";
  btn.disabled = true;
  try {
    const res = await fetch(
      `${API}/sentence/like?name=${encodeURIComponent(name)}&action=${action}`,
    );
    const data = (await res.json()) as {
      success?: boolean;
      message?: string;
      sentence?: { likeCount?: number };
    };
    if (!data.success) return;

    if (isLiked) likedNames.delete(name);
    else likedNames.add(name);
    persistLiked();

    const count = data.sentence?.likeCount;
    const nextLiked = !isLiked;
    btn.textContent = `${nextLiked ? "♥" : "♡"} ${
      typeof count === "number"
        ? count
        : Math.max(0, Number.parseInt(btn.textContent?.replace(/\D/g, "") ?? "0", 10) +
            (nextLiked ? 1 : -1))
    }`;
    btn.classList.toggle("is-liked", nextLiked);
  } catch {
    /* 网络异常静默处理 */
  } finally {
    btn.disabled = false;
  }
}

async function copyText(text: string, btn: HTMLButtonElement) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return;
  }
  const original = btn.textContent;
  btn.textContent = "已复制";
  window.setTimeout(() => {
    btn.textContent = original;
  }, 1400);
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;

    const likeBtn = target.closest<HTMLButtonElement>("[data-hk-like]");
    if (likeBtn) {
      void toggleLike(likeBtn);
      return;
    }

    const copyBtn = target.closest<HTMLButtonElement>("[data-hk-copy]");
    if (copyBtn) {
      void copyText(copyBtn.dataset.hkCopy ?? "", copyBtn);
      return;
    }

    const pill = target.closest<HTMLButtonElement>("[data-category]");
    if (pill && pill.closest("[data-hk-categories]")) {
      currentCategory = pill.dataset.category ?? "";
      pill
        .closest("[data-hk-categories]")
        ?.querySelectorAll(".photo-group")
        .forEach((node) => node.classList.toggle("active", node === pill));
      void loadSentences();
      return;
    }

    if (target.closest("[data-hk-refresh]")) void loadSentences();
  });
}

function init() {
  bindEvents();
  void loadCategories();
  void loadSentences();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

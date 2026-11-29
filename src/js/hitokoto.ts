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
  metaName?: string;
  content?: string;
  author?: string;
  source?: string;
  likeCount?: number;
  viewCount?: number;
  hasLiked?: boolean;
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

function sentenceName(item: SentenceVo): string {
  // 公开接口返回的资源名字段是 metaName，旧版字段为 name
  return item.metaName ?? item.name ?? "";
}

function cleanSource(source: string): string {
  // 接口返回的出处可能已带书名号，统一去掉再按需添加
  return source.replace(/^《+|》+$/g, "").trim();
}

function renderCard(item: SentenceVo): HTMLElement {
  const card = make("article", "hk-card");
  const content = (item.content ?? "").trim();
  const name = sentenceName(item);

  card.appendChild(make("p", "hk-content", content));

  const meta = make("div", "hk-meta");
  const author = (item.author ?? "").trim();
  const source = cleanSource((item.source ?? "").trim());
  if (author) meta.appendChild(make("span", "hk-author", author));
  if (author && source) meta.appendChild(make("span", "hk-dot", "·"));
  if (source) meta.appendChild(make("span", "hk-source", `《${source}》`));
  if (meta.childElementCount) card.appendChild(meta);

  const actions = make("div", "hk-actions");
  const liked = (name ? likedNames.has(name) : false) || item.hasLiked === true;
  const likeBtn = make(
    "button",
    "hk-btn" + (liked ? " is-liked" : ""),
    `${liked ? "♥" : "♡"} ${item.likeCount ?? 0}`,
  );
  likeBtn.type = "button";
  likeBtn.dataset.hkLike = name;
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

  const shareBtn = make("button", "hk-btn hk-share", "分享");
  shareBtn.type = "button";
  shareBtn.dataset.hkShare = "1";
  shareBtn.dataset.content = content;
  shareBtn.dataset.author = author;
  shareBtn.dataset.source = source;
  actions.appendChild(shareBtn);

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

/* ==================== 分享小票海报 ==================== */

const SERIF = '"Noto Serif SC","Source Han Serif SC","Songti SC","SimSun",serif';
const KAI = '"Kaiti SC","KaiTi","STKaiti",serif';

interface ShareData {
  content: string;
  author: string;
  source: string;
}

function siteTitle(): string {
  const parts = document.title.split(" - ");
  return (parts[parts.length - 1] || "轻言").trim();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of text) {
    if (ch === "\n") {
      lines.push(line);
      line = "";
      continue;
    }
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** 竖椭圆朱红印章：轻言 */
function drawSeal(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = "#bf3f2e";
  ctx.fillStyle = "#bf3f2e";
  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 20, 31, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 16, 26, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `19px ${KAI}`;
  ctx.fillText("轻", 0, -10);
  ctx.fillText("言", 0, 11);
  ctx.restore();
}

function createReceiptPoster(data: ShareData): HTMLCanvasElement {
  const scale = 2;
  const W = 620;
  const paper = "#f5f0e3";
  const ink = "#26211b";
  const soft = "#4c4335";
  const faint = "#7a6c56";
  const padX = 46;

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;

  // 正文用楷体大字居中排版，先按宽度折行以计算整体高度
  ctx.font = `40px ${KAI}`;
  const lines = wrapLines(ctx, `「${data.content}」`, W - padX * 2 - 40);

  const now = new Date();
  const weeks = ["日", "一", "二", "三", "四", "五", "六"];
  const dateText = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 · 周${weeks[now.getDay()]}`;
  const no = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  const site = siteTitle();

  const contentStart = 232;
  const contentEnd = contentStart + (lines.length - 1) * 68;
  const metaY = contentEnd + 78;
  const sourceY = data.source ? metaY + 32 : metaY;
  const H = Math.max(700, Math.round(sourceY + 92));

  canvas.width = W * scale;
  canvas.height = H * scale;
  ctx.scale(scale, scale);

  // 宣纸底 + 淡方格
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(110, 118, 100, 0.13)";
  ctx.lineWidth = 1;
  const grid = 26;
  ctx.beginPath();
  for (let x = grid; x < W; x += grid) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
  }
  for (let y = grid; y < H; y += grid) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
  }
  ctx.stroke();

  // 顶部日期 + 通栏细线
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = ink;
  ctx.font = `bold 21px ${SERIF}`;
  ctx.fillText(dateText, padX - 6, 66);
  ctx.strokeStyle = "#c0b49c";
  ctx.beginPath();
  ctx.moveTo(30, 86);
  ctx.lineTo(W - 30, 86);
  ctx.stroke();

  // 副标题
  ctx.textAlign = "center";
  ctx.fillStyle = soft;
  ctx.font = `18px ${KAI}`;
  ctx.fillText("今天也有一句话想说给你听呀", W / 2, 152);

  // 句子正文
  ctx.fillStyle = ink;
  ctx.font = `40px ${KAI}`;
  lines.forEach((line, i) => {
    ctx.fillText(line, W / 2, contentStart + i * 68);
  });

  // 左下：作者与出处
  ctx.textAlign = "left";
  ctx.fillStyle = soft;
  ctx.font = `20px ${KAI}`;
  const authorLine = data.source ? `${data.author || "匿名"} ·` : data.author || "匿名";
  ctx.fillText(authorLine, padX + 12, metaY);
  if (data.source) {
    ctx.fillText(`《${data.source}》`, padX + 12, sourceY);
  }

  // 右下：朱红印章
  drawSeal(ctx, W - padX - 34, metaY + 4);

  // 底部编号
  ctx.fillStyle = faint;
  ctx.font = `14px ${KAI}`;
  ctx.fillText(`NO.${no} · ${site}的轻言卡片`, padX + 12, H - 42);

  return canvas;
}

function buildModal(className: string): HTMLElement {
  const overlay = document.createElement("div");
  overlay.className = `ps-modal ${className}`;
  overlay.innerHTML = `
    <div class="ps-modal-card" role="dialog" aria-modal="true">
      <button type="button" class="ps-modal-close" aria-label="关闭">×</button>
      <div class="ps-modal-body"></div>
    </div>
  `;
  overlay.addEventListener("click", (event) => {
    const target = event.target as Element;
    if (target === overlay || target.closest(".ps-modal-close")) {
      overlay.remove();
      document.body.style.overflow = "";
    }
  });
  document.body.appendChild(overlay);
  document.body.style.overflow = "hidden";
  return overlay.querySelector<HTMLElement>(".ps-modal-body") as HTMLElement;
}

function openSharePoster(data: ShareData) {
  if (!data.content) return;
  const body = buildModal("ps-poster-modal");

  const header = document.createElement("p");
  header.className = "ps-poster-heading";
  header.textContent = "分享海报";
  const bar = document.createElement("span");
  bar.className = "ps-poster-heading-bar";

  const holder = document.createElement("div");
  holder.className = "ps-poster-holder";
  const actions = document.createElement("div");
  actions.className = "ps-modal-actions";
  body.append(header, bar, holder, actions);

  const canvas = createReceiptPoster(data);
  const src = canvas.toDataURL("image/png");
  const image = new Image();
  image.alt = "轻言分享海报";
  image.className = "ps-poster-img";
  image.src = src;
  holder.appendChild(image);

  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "ps-action-btn";
  copy.textContent = "复制句子";
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(data.content);
      copy.textContent = "已复制";
      window.setTimeout(() => (copy.textContent = "复制句子"), 1500);
    } catch {
      copy.textContent = "复制失败";
    }
  });

  const download = document.createElement("a");
  download.className = "ps-action-btn is-primary";
  download.download = `轻言卡片-${Date.now()}.png`;
  download.href = src;
  download.textContent = "保存图片";

  actions.append(copy, download);
}

function bindEvents() {
  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;

    const likeBtn = target.closest<HTMLButtonElement>("[data-hk-like]");
    if (likeBtn) {
      void toggleLike(likeBtn);
      return;
    }

    const shareBtn = target.closest<HTMLButtonElement>("[data-hk-share]");
    if (shareBtn) {
      openSharePoster({
        content: shareBtn.dataset.content ?? "",
        author: shareBtn.dataset.author ?? "",
        source: shareBtn.dataset.source ?? "",
      });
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

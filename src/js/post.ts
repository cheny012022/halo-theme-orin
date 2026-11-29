console.log("Hello, Halo Theme Post!");

function initArticleToc() {
  const content = document.querySelector<HTMLElement>(".article-content");
  const toc = document.querySelector<HTMLElement>("#article-toc");
  const list = toc?.querySelector<HTMLElement>(".article-toc-list");
  if (!content || !toc || !list) {
    return;
  }

  const headings = Array.from(
    content.querySelectorAll<HTMLElement>("h2, h3"),
  ).filter((heading) => (heading.textContent ?? "").trim().length > 0);
  if (headings.length < 2) {
    return;
  }

  headings.forEach((heading, index) => {
    if (!heading.id) {
      heading.id = `toc-heading-${index + 1}`;
    }
    const link = document.createElement("a");
    link.className = `article-toc-link level-${heading.tagName === "H3" ? 2 : 1}`;
    link.href = `#${heading.id}`;
    link.textContent = (heading.textContent ?? "").trim();
    link.addEventListener("click", (event) => {
      event.preventDefault();
      heading.scrollIntoView({ behavior: "smooth", block: "start" });
      window.history.replaceState(null, "", `#${heading.id}`);
    });
    list.appendChild(link);
  });

  toc.hidden = false;

  const links = Array.from(list.querySelectorAll<HTMLAnchorElement>("a"));
  const updateActive = () => {
    const threshold = window.scrollY + 140;
    let activeIndex = 0;
    headings.forEach((heading, index) => {
      if (heading.getBoundingClientRect().top + window.scrollY <= threshold) {
        activeIndex = index;
      }
    });
    links.forEach((link, index) => {
      link.classList.toggle("is-active", index === activeIndex);
    });
  };

  window.addEventListener("scroll", updateActive, { passive: true });
  updateActive();
}

initArticleToc();

/* ---------------- 分享海报 ---------------- */

interface PostMeta {
  title: string;
  url: string;
  date: string;
  site: string;
  excerpt: string;
  cover: string;
  author: string;
  avatar: string;
  siteAvatar: string;
}

function toAbsoluteUrl(path: string, base: string): string {
  if (!path) {
    return base || window.location.href;
  }
  try {
    const normalizedBase = base && !base.endsWith("/") ? `${base}/` : base;
    return new URL(path, normalizedBase || window.location.origin).href;
  } catch {
    return path;
  }
}

function readPostMeta(): PostMeta {
  const article = document.querySelector<HTMLElement>(".article");
  const data = article?.dataset ?? {};
  return {
    title: data.postTitle ?? document.title,
    url: toAbsoluteUrl(data.postUrl ?? "", data.siteUrl ?? ""),
    date: data.postDate ?? "",
    site: data.siteTitle ?? "",
    excerpt: data.postExcerpt ?? "",
    cover: data.postCover ?? "",
    author: data.postAuthor ?? siteFallback(data.siteTitle),
    avatar: data.postAvatar || data.siteAvatar || "",
    siteAvatar: data.siteAvatar ?? "",
  };
}

function siteFallback(site: string | undefined) {
  return site ?? "";
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    window.setTimeout(() => resolve(null), 8000);
    image.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  let current = "";
  for (const char of Array.from(text)) {
    const next = current + char;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = char;
      if (lines.length === maxLines) {
        break;
      }
    } else {
      current = next;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && lines.join("").length < text.length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }
  return lines;
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const imageRatio = image.naturalWidth / image.naturalHeight;
  const boxRatio = w / h;
  let sw: number;
  let sh: number;
  let sx: number;
  let sy: number;
  if (imageRatio > boxRatio) {
    sh = image.naturalHeight;
    sw = sh * boxRatio;
    sx = (image.naturalWidth - sw) / 2;
    sy = 0;
  } else {
    sw = image.naturalWidth;
    sh = sw / boxRatio;
    sx = 0;
    sy = (image.naturalHeight - sh) / 2;
  }
  ctx.drawImage(image, sx, sy, sw, sh, x, y, w, h);
}

const POSTER_FONT_SERIF = "'Songti SC', 'Noto Serif SC', 'SimSun', serif";
const POSTER_FONT_KAI = "'Kaiti SC', 'STKaiti', 'KaiTi', serif";

async function createPoster(meta: PostMeta): Promise<HTMLCanvasElement> {
  const scale = 2;
  const width = 640;
  const height = 1000;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return canvas;
  }
  ctx.scale(scale, scale);

  const [coverImage, qrImage, primaryAvatar] = await Promise.all([
    loadImage(meta.cover),
    loadImage(
      `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(meta.url)}`,
    ),
    loadImage(meta.avatar),
  ]);
  // 作者头像失效时回退到站点头像
  const avatarImage =
    primaryAvatar ??
    (meta.siteAvatar && meta.siteAvatar !== meta.avatar
      ? await loadImage(meta.siteAvatar)
      : null);

  // 纸底
  ctx.fillStyle = "#f7f1e2";
  ctx.fillRect(0, 0, width, height);

  const coverHeight = 390;
  if (coverImage) {
    drawCover(ctx, coverImage, 0, 0, width, coverHeight);
    const gradient = ctx.createLinearGradient(0, coverHeight - 190, 0, coverHeight);
    gradient.addColorStop(0, "rgba(20, 16, 10, 0)");
    gradient.addColorStop(1, "rgba(20, 16, 10, 0.82)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, coverHeight - 190, width, 190);
  } else {
    ctx.fillStyle = "#efe4cb";
    ctx.fillRect(0, 0, width, coverHeight);
  }

  // 站点徽标
  if (meta.site) {
    const label = meta.site;
    ctx.font = `500 14px ${POSTER_FONT_KAI}`;
    const labelWidth = ctx.measureText(label).width + 26;
    ctx.fillStyle = "rgba(255, 255, 255, 0.86)";
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(width - labelWidth - 24, 22, labelWidth, 30, 15);
      ctx.fill();
    } else {
      ctx.fillRect(width - labelWidth - 24, 22, labelWidth, 30);
    }
    ctx.fillStyle = "#6f6353";
    ctx.textAlign = "center";
    ctx.fillText(label, width - labelWidth / 2 - 24, 42);
  }

  // 标题
  ctx.textAlign = "left";
  ctx.font = `600 38px ${POSTER_FONT_SERIF}`;
  const titleLines = wrapText(ctx, meta.title, width - 72, 2);
  titleLines.forEach((line, index) => {
    const y = coverHeight - 38 - (titleLines.length - 1 - index) * 52;
    ctx.fillStyle = coverImage ? "rgba(0, 0, 0, 0.35)" : "transparent";
    if (coverImage) {
      ctx.fillText(line, 37, y + 1);
    }
    ctx.fillStyle = coverImage ? "#ffffff" : "#3a3126";
    ctx.fillText(line, 36, y);
  });

  // 摘要
  const excerpt = meta.excerpt || "愿你在字里行间，找到片刻的宁静与共鸣。";
  ctx.font = `400 19px ${POSTER_FONT_KAI}`;
  ctx.fillStyle = "#5f5343";
  const excerptLines = wrapText(ctx, excerpt, width - 72, 6);
  excerptLines.forEach((line, index) => {
    ctx.fillText(line, 36, coverHeight + 62 + index * 38);
  });

  // 底部信息
  const footerY = height - 160;
  const avatarSize = 58;
  const avatarX = 36;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarX + avatarSize / 2, footerY + avatarSize / 2, avatarSize / 2, 0, Math.PI * 2);
  ctx.clip();
  if (avatarImage) {
    drawCover(ctx, avatarImage, avatarX, footerY, avatarSize, avatarSize);
  } else {
    ctx.fillStyle = "rgba(162, 59, 42, 0.12)";
    ctx.fillRect(avatarX, footerY, avatarSize, avatarSize);
    ctx.fillStyle = "#a23b2a";
    ctx.font = `600 24px ${POSTER_FONT_SERIF}`;
    ctx.textAlign = "center";
    ctx.fillText((meta.author || meta.site || "O").slice(0, 1), avatarX + avatarSize / 2, footerY + 38);
  }
  ctx.restore();

  ctx.textAlign = "left";
  ctx.font = `600 22px ${POSTER_FONT_SERIF}`;
  ctx.fillStyle = "#3a3126";
  ctx.fillText(meta.author || meta.site, avatarX + avatarSize + 18, footerY + 27);
  ctx.font = `400 16px ${POSTER_FONT_KAI}`;
  ctx.fillStyle = "#9c8f79";
  ctx.fillText(meta.date, avatarX + avatarSize + 18, footerY + 54);

  if (qrImage) {
    const qrSize = 108;
    const qrX = width - 36 - qrSize;
    const qrY = footerY - 30;
    ctx.fillStyle = "#ffffff";
    if (typeof ctx.roundRect === "function") {
      ctx.beginPath();
      ctx.roundRect(qrX - 8, qrY - 8, qrSize + 16, qrSize + 16, 8);
      ctx.fill();
    } else {
      ctx.fillRect(qrX - 8, qrY - 8, qrSize + 16, qrSize + 16);
    }
    ctx.drawImage(qrImage, qrX, qrY, qrSize, qrSize);
  }

  // 站点签名
  ctx.textAlign = "center";
  ctx.font = `400 14px ${POSTER_FONT_KAI}`;
  ctx.fillStyle = "#b6a98f";
  ctx.fillText(`Made with ${meta.site}`, width / 2, height - 26);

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

function initSharePoster() {
  document.addEventListener("click", async (event) => {
    const button = (event.target as Element | null)?.closest("[data-post-share]");
    if (!button || (button as HTMLElement).dataset.busy === "true") {
      return;
    }
    (button as HTMLElement).dataset.busy = "true";
    const meta = readPostMeta();
    const body = buildModal("ps-poster-modal");

    const header = document.createElement("p");
    header.className = "ps-poster-heading";
    header.textContent = "分享海报";
    const bar = document.createElement("span");
    bar.className = "ps-poster-heading-bar";

    const holder = document.createElement("div");
    holder.className = "ps-poster-holder";
    const loading = document.createElement("p");
    loading.className = "ps-poster-loading";
    loading.textContent = "正在生成海报…";
    holder.appendChild(loading);

    const actions = document.createElement("div");
    actions.className = "ps-modal-actions";

    body.append(header, bar, holder, actions);

    const canvas = await createPoster(meta);
    const src = canvas.toDataURL("image/png");

    const image = new Image();
    image.alt = "分享海报";
    image.className = "ps-poster-img";
    image.src = src;
    holder.replaceChildren(image);

    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "ps-action-btn";
    copy.textContent = "复制链接";
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(meta.url);
        copy.textContent = "已复制";
        window.setTimeout(() => (copy.textContent = "复制链接"), 1500);
      } catch {
        copy.textContent = "复制失败";
      }
    });

    const download = document.createElement("a");
    download.className = "ps-action-btn is-primary";
    download.download = `${(meta.title || "poster").slice(0, 30)}.png`;
    download.href = src;
    download.textContent = "保存图片";

    actions.append(copy, download);
    (button as HTMLElement).dataset.busy = "false";
  });
}

/* ---------------- 打赏弹窗 ---------------- */

interface RewardConfig {
  wechatQr?: string | null;
  alipayQr?: string | null;
  paymentTip?: string | null;
}

let rewardConfig: RewardConfig | null = null;

async function loadRewardConfig(): Promise<RewardConfig | null> {
  if (rewardConfig) {
    return rewardConfig;
  }
  try {
    const res = await fetch("/apis/api.reward.nanzhiy.cn/v1alpha1/public/config", {
      cache: "no-store",
    });
    if (!res.ok) {
      return null;
    }
    rewardConfig = (await res.json()) as RewardConfig;
    return rewardConfig;
  } catch {
    return null;
  }
}

function openRewardModal(config: RewardConfig, showPageLink: boolean) {
  const body = buildModal("ps-reward-modal");

  const title = document.createElement("p");
  title.className = "ps-reward-title";
  title.textContent = "扫码打赏";
  body.appendChild(title);

  const pays = document.createElement("div");
  pays.className = "ps-reward-pays";
  const items: Array<[string, string | null | undefined]> = [
    ["微信", config.wechatQr],
    ["支付宝", config.alipayQr],
  ];
  items.forEach(([label, src]) => {
    if (!src) {
      return;
    }
    const figure = document.createElement("figure");
    figure.className = "ps-reward-pay";
    const img = document.createElement("img");
    img.src = src;
    img.alt = `${label}收款码`;
    const caption = document.createElement("figcaption");
    caption.textContent = label;
    figure.append(img, caption);
    pays.appendChild(figure);
  });
  body.appendChild(pays);

  if (config.paymentTip) {
    const tip = document.createElement("p");
    tip.className = "ps-reward-tip";
    tip.textContent = config.paymentTip;
    body.appendChild(tip);
  }

  if (showPageLink) {
    const link = document.createElement("a");
    link.className = "ps-action-btn is-primary ps-reward-link";
    link.href = "/reward";
    link.textContent = "前往打赏页面 ›";
    body.appendChild(link);
  }
}

async function initRewardButton() {
  const button = document.querySelector<HTMLButtonElement>("[data-post-reward]");
  if (!button) {
    return;
  }
  const config = await loadRewardConfig();
  if (!config || (!config.wechatQr && !config.alipayQr)) {
    button.remove();
    return;
  }
  button.hidden = false;
  const showPageLink = button.dataset.rewardPage !== "false";
  button.addEventListener("click", () => openRewardModal(config, showPageLink));
}

function initLicenseUrl() {
  const link = document.querySelector<HTMLAnchorElement>(".post-license-url");
  if (!link) {
    return;
  }
  const { url } = readPostMeta();
  if (!url) {
    return;
  }
  link.href = url;
  link.textContent = url;
}

initSharePoster();
initLicenseUrl();
void initRewardButton();

interface Member {
  name: string;
  avatarSrc: string | null;
  count: number;
  quote: string;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function initialOf(name: string): string {
  const trimmed = name.trim();
  return trimmed.charAt(0) || "访";
}

interface AvatarColor {
  bg: string;
  fg: string;
}

const PALETTE: AvatarColor[] = [
  { bg: "#e4d5be", fg: "#7a5a2e" },
  { bg: "#c6e3cd", fg: "#2f6b43" },
  { bg: "#cfe0f0", fg: "#2f5a7a" },
  { bg: "#f2d7c6", fg: "#8a4b2f" },
  { bg: "#ddd3ec", fg: "#5a4780" },
  { bg: "#f0e2b0", fg: "#7a6427" },
  { bg: "#f0d3d6", fg: "#8a3f47" },
  { bg: "#c8e4e0", fg: "#2f6b66" },
  { bg: "#e2e6c4", fg: "#5f662f" },
  { bg: "#e6d2c2", fg: "#7a4b38" },
];

const colorRegistry = new Map<string, AvatarColor>();

/** 按名称排序统一分配调色板，确保同页不同用户颜色可区分。 */
function registerColors(members: Member[]): void {
  const names = Array.from(new Set(members.map((member) => member.name))).sort((a, b) =>
    a.localeCompare(b)
  );
  names.forEach((name, index) => {
    colorRegistry.set(name, PALETTE[index % PALETTE.length]);
  });
}

function paintFallback(node: HTMLElement, name: string): void {
  const color = colorRegistry.get(name) ?? PALETTE[0];
  node.textContent = initialOf(name);
  node.style.background = color.bg;
  node.style.color = color.fg;
}

/** 从留言墙已渲染的卡片中聚合出每位留言者的条数与一句留影。 */
function readMembers(): Member[] {
  const cards = Array.from(document.querySelectorAll<HTMLElement>(".gb-wall .gb-card"));
  const map = new Map<string, Member>();

  for (const card of cards) {
    const name = collapse(card.querySelector(".gb-name")?.textContent || "匿名访客");
    if (!name) {
      continue;
    }
    const img = card.querySelector<HTMLImageElement>("img.gb-avatar");
    const quote = collapse(card.querySelector(".gb-content")?.textContent || "");

    const existing = map.get(name);
    if (existing) {
      existing.count += 1;
      if (!existing.quote && quote) {
        existing.quote = quote;
      }
    } else {
      map.set(name, {
        name,
        avatarSrc: img?.getAttribute("src") ?? null,
        count: 1,
        quote,
      });
    }
  }

  return Array.from(map.values());
}

/** 给留言墙里的头像补上加载失败回退：损坏或缺失时替换为字母头像。 */
function decorateWallAvatars(): void {
  const imgs = document.querySelectorAll<HTMLImageElement>(".gb-wall img.gb-avatar");
  imgs.forEach((img) => {
    const name = collapse(
      img.closest(".gb-card")?.querySelector(".gb-name")?.textContent || "访客"
    );
    const replace = () => {
      const span = document.createElement("span");
      span.className = "gb-avatar gb-avatar-fallback";
      paintFallback(span, name);
      img.replaceWith(span);
    };
    img.addEventListener("error", replace, { once: true });
    if (img.complete && img.naturalWidth === 0) {
      replace();
    }
  });
}

function el(tag: string, className?: string): HTMLElement {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  return node;
}

const CROWN_SVG =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
  '<path d="M3 8l4.2 3L12 4l4.8 7L21 8l-2 11H5L3 8z"></path></svg>';

function buildPodiumAvatar(member: Member): HTMLElement {
  const wrap = el("div", "gb-podium-avatar");

  const useFallback = () => {
    wrap.innerHTML = "";
    wrap.classList.add("is-fallback");
    paintFallback(wrap, member.name);
  };

  if (member.avatarSrc) {
    const img = document.createElement("img");
    img.src = member.avatarSrc;
    img.alt = member.name;
    img.loading = "lazy";
    img.addEventListener("error", useFallback, { once: true });
    wrap.appendChild(img);
    if (img.complete && img.naturalWidth === 0) {
      useFallback();
    }
  } else {
    useFallback();
  }

  return wrap;
}

function buildPodium(top: Member[]): void {
  const podium = document.getElementById("gb-podium");
  if (!podium) {
    return;
  }
  podium.innerHTML = "";
  if (top.length === 0) {
    podium.hidden = true;
    return;
  }

  const rankOf = new Map<Member, number>();
  top.forEach((member, index) => rankOf.set(member, index + 1));

  // 领奖台展示顺序：第 2、第 1、第 3
  const order = [top[1], top[0], top[2]].filter((m): m is Member => Boolean(m));

  for (const member of order) {
    const rank = rankOf.get(member) ?? 0;

    const card = el("article", "gb-podium-card");
    card.classList.add(rank === 1 ? "is-first" : rank === 2 ? "is-second" : "is-third");

    const badge = el("span", "gb-rank");
    badge.innerHTML = CROWN_SVG;
    const num = el("span", "gb-rank-num");
    num.textContent = String(rank);
    badge.appendChild(num);
    card.appendChild(badge);

    card.appendChild(buildPodiumAvatar(member));

    const name = el("span", "gb-podium-name");
    name.textContent = member.name;
    card.appendChild(name);

    const count = el("span", "gb-podium-count");
    count.textContent = `留言 ${member.count} 条`;
    card.appendChild(count);

    if (member.quote) {
      const quote = el("p", "gb-podium-quote");
      quote.textContent = member.quote;
      card.appendChild(quote);
    }

    podium.appendChild(card);
  }

  podium.hidden = false;
}

function init(): void {
  const members = readMembers();
  registerColors(members);

  const stats = document.getElementById("gb-stats");
  const totalEl = stats?.querySelector<HTMLElement>("[data-gb-total]");
  const usersEl = stats?.querySelector<HTMLElement>("[data-gb-users]");

  const serverTotal = Number(stats?.dataset.total ?? "0");
  const fallbackTotal = members.reduce((sum, member) => sum + member.count, 0);
  const total = Number.isFinite(serverTotal) && serverTotal > 0 ? serverTotal : fallbackTotal;

  if (totalEl) {
    totalEl.textContent = String(total);
  }
  if (usersEl) {
    usersEl.textContent = String(members.length);
  }

  const top = [...members]
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 3);
  buildPodium(top);

  decorateWallAvatars();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

console.log("Hello, Halo Theme Friends!");

export {};

type LinkFeedItem = {
  id?: string;
  url?: string;
  title?: string;
  summary?: string;
  author?: string;
  authorUrl?: string;
  authorLogo?: string;
  publishedAt?: string;
};

type LinkFeedPage = {
  items?: LinkFeedItem[];
  nextBeforePublishedAt?: string;
  nextBeforeId?: string;
  hasNext?: boolean;
};

const FEED_ENDPOINT = "/apis/api.link.halo.run/v1alpha1/linkfeeds";
const PAGE_SIZE = 20;

const pad = (value: number) => String(value).padStart(2, "0");

function toDate(value?: string) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDay(value?: string) {
  const date = toDate(value);
  if (!date) {
    return "";
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatTime(value?: string) {
  const date = toDate(value);
  return date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : "";
}

function createDay(day: string) {
  const wrap = document.createElement("div");
  wrap.className = "friends-day";
  const dot = document.createElement("span");
  dot.className = "friends-day-dot";
  dot.setAttribute("aria-hidden", "true");
  const label = document.createElement("time");
  label.className = "friends-day-label";
  label.textContent = day;
  wrap.append(dot, label);
  return wrap;
}

function createPost(item: LinkFeedItem) {
  const url = item.url ?? "";
  const article = document.createElement("article");
  article.className = "friend-post";

  const header = document.createElement("header");
  header.className = "friend-post-head";

  const avatar = document.createElement("span");
  avatar.className = "friend-avatar";
  if (item.authorLogo) {
    const img = document.createElement("img");
    img.src = item.authorLogo;
    img.alt = "";
    img.loading = "lazy";
    avatar.appendChild(img);
  } else {
    avatar.classList.add("is-fallback");
    avatar.textContent = (item.author || "友").slice(0, 1);
  }

  const meta = document.createElement("div");
  meta.className = "friend-post-meta";
  const author = document.createElement("a");
  author.className = "friend-author";
  author.href = item.authorUrl || url;
  author.target = "_blank";
  author.rel = "noopener noreferrer";
  author.textContent = item.author || "友链";
  const time = document.createElement("time");
  time.className = "friend-time";
  time.textContent = formatTime(item.publishedAt);
  meta.append(author, time);
  header.append(avatar, meta);

  const title = document.createElement("a");
  title.className = "friend-post-title";
  title.href = url;
  title.target = "_blank";
  title.rel = "noopener noreferrer";
  const titleText = document.createElement("span");
  titleText.textContent = item.title || url;
  title.appendChild(titleText);
  title.insertAdjacentHTML(
    "beforeend",
    '<svg class="friend-external" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6" /><path d="M20 4 11 13" /><path d="M18 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" /></svg>',
  );

  article.append(header, title);

  if (item.summary) {
    const summary = document.createElement("p");
    summary.className = "friend-post-summary";
    summary.textContent = item.summary;
    article.appendChild(summary);
  }

  return article;
}

function initLoadMore() {
  const button = document.querySelector<HTMLButtonElement>("#friends-more");
  const timeline = document.querySelector<HTMLElement>("#friends-timeline");
  if (!button || !timeline) {
    return;
  }

  button.addEventListener("click", async () => {
    if (button.disabled) {
      return;
    }
    const beforePublishedAt = button.dataset.nextPublished;
    const beforeId = button.dataset.nextId;
    if (!beforePublishedAt || !beforeId) {
      return;
    }

    const label = button.textContent ?? "加载更多";
    button.disabled = true;
    button.textContent = "加载中…";

    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        beforePublishedAt,
        beforeId,
      });
      const response = await fetch(`${FEED_ENDPOINT}?${params.toString()}`);
      if (!response.ok) {
        throw new Error(`feed ${response.status}`);
      }
      const page = (await response.json()) as LinkFeedPage;

      const dayLabels = timeline.querySelectorAll(".friends-day-label");
      let lastDay = dayLabels.length
        ? (dayLabels[dayLabels.length - 1].textContent ?? "")
        : "";

      const fragment = document.createDocumentFragment();
      (page.items ?? []).forEach((item) => {
        const day = formatDay(item.publishedAt);
        if (day && day !== lastDay) {
          fragment.appendChild(createDay(day));
          lastDay = day;
        }
        fragment.appendChild(createPost(item));
      });
      timeline.appendChild(fragment);

      if (
        page.hasNext &&
        page.nextBeforePublishedAt &&
        page.nextBeforeId
      ) {
        button.dataset.nextPublished = page.nextBeforePublishedAt;
        button.dataset.nextId = page.nextBeforeId;
        button.textContent = label;
        button.disabled = false;
      } else {
        button.parentElement?.remove();
      }
    } catch {
      button.textContent = label;
      button.disabled = false;
    }
  });
}

initLoadMore();

const modal = document.getElementById("link-apply-modal");
const modalClose = modal?.querySelector<HTMLElement>(".apply-modal-close");
const applyOpeners = document.querySelectorAll<HTMLElement>("[data-apply-open]");

function openApplyModal() {
  if (!modal) return;
  modal.hidden = false;
  document.body.style.overflow = "hidden";
  modal.querySelector<HTMLInputElement>("input[name='url']")?.focus({ preventScroll: true });
}

function closeApplyModal() {
  if (!modal) return;
  modal.hidden = true;
  document.body.style.overflow = "";
}

applyOpeners.forEach((trigger) => {
  trigger.addEventListener("click", openApplyModal);
});

if (modal) {
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeApplyModal();
  });
  modalClose?.addEventListener("click", closeApplyModal);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) closeApplyModal();
  });
  // 提交后回到本页时自动展开弹窗，展示成功 / 失败提示
  if (new URLSearchParams(window.location.search).has("applied")) {
    openApplyModal();
  }
}

const captcha = document.getElementById("link-application-captcha");

if (captcha instanceof HTMLImageElement) {
  captcha.addEventListener("click", () => {
    captcha.src = `/links/apply/captcha?t=${Date.now()}`;
  });
}

interface RandomLinkItem {
  spec?: { url?: string };
}

/**
 * 从所有友链中随机取一个地址。
 * 优先调用链接管理插件的公共随机接口（始终从全部链接中选取），
 * 失败时回退到当前页面已渲染的友链卡片。
 */
async function pickRandomLinkUrl(): Promise<string> {
  try {
    const response = await fetch(
      "/apis/api.link.halo.run/v1alpha1/links/-/random?maxSize=1"
    );
    if (response.ok) {
      const items = (await response.json()) as RandomLinkItem[];
      const first = Array.isArray(items) ? items[0] : undefined;
      const url = first?.spec?.url;
      if (typeof url === "string" && url.length > 0) {
        return url;
      }
    }
  } catch {
    // 接口不可用时走下面的页面兜底
  }

  const anchors = Array.from(
    document.querySelectorAll<HTMLAnchorElement>(".link-list a[href]")
  );
  const urls = anchors
    .map((anchor) => anchor.getAttribute("href") || "")
    .filter((href) => href.length > 0 && /^https?:\/\//i.test(href));
  if (urls.length > 0) {
    return urls[Math.floor(Math.random() * urls.length)];
  }
  return "";
}

const randomBtn = document.getElementById("link-random-btn");

if (randomBtn) {
  randomBtn.addEventListener("click", async () => {
    const target = await pickRandomLinkUrl();
    if (target.length === 0) {
      randomBtn.textContent = "暂无友链";
      return;
    }
    window.open(target, "_blank", "noopener,noreferrer");
  });
}

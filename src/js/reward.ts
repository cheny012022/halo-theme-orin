// 赞助者墙头像：图片加载失败时回退为昵称首字
function fallbackAvatar(item: Element) {
  const img = item.querySelector<HTMLImageElement>("img.reward-wall-avatar");
  if (!img) return;

  const swap = () => {
    if (!img.isConnected) return;
    const name = item.querySelector(".reward-wall-name")?.textContent?.trim() ?? "";
    const initial = name ? Array.from(name)[0] : "匿";
    const span = document.createElement("span");
    span.className = "reward-wall-avatar reward-wall-avatar-text";
    span.textContent = initial;
    img.replaceWith(span);
  };

  if (img.complete && img.naturalWidth === 0) {
    swap();
    return;
  }

  img.addEventListener("error", swap, { once: true });
}

function scanAvatars(root: ParentNode) {
  root.querySelectorAll(".reward-wall-item").forEach(fallbackAvatar);
}

const wallList = document.querySelector(".reward-wall-list");

if (wallList) {
  scanAvatars(wallList);
  // 插件「加载更多」会动态插入条目，这里持续监听
  new MutationObserver(() => scanAvatars(wallList)).observe(wallList, { childList: true });
}

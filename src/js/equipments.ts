import "../css/main.css";

/**
 * 装备分组过滤：
 * 1. 扫描插件输出的每个 .equipment-item，读取其标题 .equipment-item-title 作为分组名
 * 2. 渲染胶囊按钮（全部 + 各分组）
 * 3. 点击胶囊按钮 → 隐藏/显示对应分组
 */
function initEquipGroupFilter() {
  // 等待 DOM 就绪 + 插件模块渲染完毕
  const tryInit = () => {
    const items = document.querySelectorAll<HTMLElement>(".equipment-item");
    if (!items.length) return false;

    // 收集分组信息：{ 全部: null, "日用": equipmentItemEl, ... }
    type GroupMap = Record<string, HTMLElement | null>;
    const groupMap: GroupMap = { 全部: null };
    items.forEach((item) => {
      const titleEl = item.querySelector<HTMLElement>(".equipment-item-title");
      const name = (titleEl?.textContent ?? "").trim();
      if (name && !groupMap[name]) groupMap[name] = item;
    });

    // 如果只有 1 个分组，不显示过滤栏
    const groupNames = Object.keys(groupMap);
    if (groupNames.length <= 2) return true;

    // 已经渲染过就跳过
    if (document.querySelector(".eq-group-bar")) return true;

    // 渲染过滤栏
    const bar = document.createElement("nav");
    bar.className = "eq-group-bar";
    bar.setAttribute("aria-label", "装备分组筛选");

    const allPill = document.createElement("button");
    allPill.type = "button";
    allPill.className = "eq-group-pill active";
    allPill.textContent = "全部";
    allPill.dataset.group = "all";
    bar.appendChild(allPill);

    Object.keys(groupMap)
      .filter((g) => g !== "全部")
      .forEach((name) => {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "eq-group-pill";
        pill.textContent = name;
        pill.dataset.group = name;
        bar.appendChild(pill);
      });

    // 插入到 page-hero 和分组列表之间
    const pageHero = document.querySelector(".page-hero");
    const host = pageHero?.parentElement;
    if (host && pageHero?.nextElementSibling) {
      host.insertBefore(bar, pageHero.nextElementSibling);
    } else {
      document.querySelector(".eq-group")?.prepend(bar);
    }

    // 过滤逻辑
    function filter(group: string) {
      items.forEach((item) => {
        const titleEl = item.querySelector<HTMLElement>(".equipment-item-title");
        const name = (titleEl?.textContent ?? "").trim();
        const show = group === "all" || name === group;
        item.style.display = show ? "" : "none";
      });

      bar.querySelectorAll<HTMLButtonElement>(".eq-group-pill").forEach((p) => {
        p.classList.toggle("active", p.dataset.group === group);
      });
    }

    bar.addEventListener("click", (e) => {
      const target = (e.target as HTMLElement).closest<HTMLButtonElement>(".eq-group-pill");
      if (target) filter(target.dataset.group ?? "all");
    });

    return true;
  };

  // 立即尝试一次，没找到就每 200ms 再试，最多 30 次
  if (tryInit()) return;
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    if (tryInit() || tries >= 30) clearInterval(timer);
  }, 200);
}

initEquipGroupFilter();

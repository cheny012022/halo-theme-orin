type FootprintSpec = {  name?: string;
  description?: string;
  address?: string;
  city?: string;
  province?: string;
  createTime?: string;
  image?: string;
  article?: string;
  footprintType?: string;
};

type Footprint = {
  spec?: FootprintSpec;
};

const SOURCE_URL = "/footprints";
const pad = (value: number) => String(value).padStart(2, "0");

function toDate(value?: string) {
  if (!value) {
    return null;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value?: string) {
  const date = toDate(value);
  return date
    ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    : "";
}

function formatYear(value?: string) {
  const date = toDate(value);
  return date ? String(date.getFullYear()) : "未标注日期";
}

function normalizeArticle(value?: string) {
  const text = String(value ?? "").trim();
  if (!text) {
    return "";
  }
  return /^(https?:)?\/\//i.test(text) || text.startsWith("/")
    ? text
    : `https://${text}`;
}

function extractFootprints(html: string): Footprint[] {
  const configIndex = html.indexOf("FOOTPRINT_CONFIG");
  if (configIndex < 0) {
    return [];
  }
  const keyIndex = html.indexOf("footprints:", configIndex);
  if (keyIndex < 0) {
    return [];
  }
  const start = html.indexOf("[", keyIndex);
  if (start < 0) {
    return [];
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const char = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
    } else if (char === "[") {
      depth++;
    } else if (char === "]") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1)) as Footprint[];
        } catch {
          return [];
        }
      }
    }
  }
  return [];
}

function createSvg(className: string, path: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  path
    .split("|")
    .forEach((d) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", "path");
      node.setAttribute("d", d);
      svg.appendChild(node);
    });
  return svg;
}

function createYear(year: string) {
  const wrap = document.createElement("div");
  wrap.className = "fp-year";
  const dot = document.createElement("span");
  dot.className = "fp-year-dot";
  dot.setAttribute("aria-hidden", "true");
  const label = document.createElement("span");
  label.className = "fp-year-label";
  label.textContent = year;
  wrap.append(dot, label);
  return wrap;
}

function createItem(footprint: Footprint) {
  const spec = footprint.spec ?? {};
  const articleUrl = normalizeArticle(spec.article);
  const item = document.createElement("article");
  item.className = "fp-item";

  if (spec.image) {
    const cover = document.createElement(articleUrl ? "a" : "span");
    cover.className = "fp-cover";
    if (articleUrl) {
      (cover as HTMLAnchorElement).href = articleUrl;
    } else {
      cover.classList.add("is-static");
    }
    const img = document.createElement("img");
    img.src = spec.image;
    img.alt = "";
    img.loading = "lazy";
    cover.appendChild(img);
    item.appendChild(cover);
  }

  const body = document.createElement("div");
  body.className = "fp-body";

  const meta = document.createElement("div");
  meta.className = "fp-meta";

  const city = document.createElement("span");
  city.className = "fp-city";
  city.textContent = spec.city || spec.province || "未标注";
  meta.appendChild(city);

  if (spec.province && spec.province !== spec.city) {
    const province = document.createElement("span");
    province.className = "fp-province";
    province.textContent = spec.province;
    meta.appendChild(province);
  }

  if (spec.footprintType) {
    const type = document.createElement("span");
    type.className = "fp-type";
    type.textContent = spec.footprintType;
    meta.appendChild(type);
  }

  const dateText = formatDate(spec.createTime);
  if (dateText) {
    const date = document.createElement("time");
    date.className = "fp-date";
    date.textContent = dateText;
    meta.appendChild(date);
  }

  const title = document.createElement("h2");
  title.className = "fp-name";
  if (articleUrl) {
    const link = document.createElement("a");
    link.href = articleUrl;
    link.textContent = spec.name ?? "";
    title.appendChild(link);
  } else {
    const text = document.createElement("span");
    text.textContent = spec.name ?? "";
    title.appendChild(text);
  }

  body.append(meta, title);

  if (spec.description) {
    const desc = document.createElement("p");
    desc.className = "fp-desc";
    desc.textContent = spec.description;
    body.appendChild(desc);
  }

  if (spec.address) {
    const address = document.createElement("p");
    address.className = "fp-address";
    address.appendChild(
      createSvg("", "M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z|M14.6 10a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0Z"),
    );
    const text = document.createElement("span");
    text.textContent = spec.address;
    address.appendChild(text);
    body.appendChild(address);
  }

  item.appendChild(body);
  return item;
}

function render(footprints: Footprint[]) {
  const timeline = document.querySelector<HTMLElement>("#fp-timeline");
  const empty = document.querySelector<HTMLElement>("#fp-empty");
  const count = document.querySelector<HTMLElement>("#fp-count");
  if (!timeline || !empty) {
    return;
  }

  const sorted = [...footprints].sort((a, b) => {
    const left = toDate(a.spec?.createTime)?.getTime() ?? 0;
    const right = toDate(b.spec?.createTime)?.getTime() ?? 0;
    return right - left;
  });

  if (count) {
    count.textContent = String(sorted.length);
  }

  if (sorted.length === 0) {
    timeline.hidden = true;
    empty.hidden = false;
    return;
  }

  const fragment = document.createDocumentFragment();
  let lastYear = "";
  sorted.forEach((footprint) => {
    const year = formatYear(footprint.spec?.createTime);
    if (year !== lastYear) {
      fragment.appendChild(createYear(year));
      lastYear = year;
    }
    fragment.appendChild(createItem(footprint));
  });

  timeline.replaceChildren(fragment);
  timeline.hidden = false;
  empty.hidden = true;
}

async function initFootprints() {
  try {
    const response = await fetch(SOURCE_URL, {
      headers: { Accept: "text/html" },
    });
    if (!response.ok) {
      throw new Error(`footprints ${response.status}`);
    }
    const html = await response.text();
    render(extractFootprints(html));
  } catch {
    render([]);
  }
}

initFootprints();

export {};

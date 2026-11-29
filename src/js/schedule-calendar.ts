type ScheduleBlock = {
  title?: string;
  start?: string;
  end?: string;
  color?: string;
  durationLabel?: string;
  metaLines?: string[] | null;
  tooltipMeta?: string | null;
};

type ScheduleDay = {
  date: string;
  dayLabel?: string;
  occupied?: ScheduleBlock[];
};

type ScheduleSummary = {
  serverTime?: string;
  zoneId?: string;
  current?: { text?: string; busy?: boolean; titles?: string[] } | null;
  next?: { title?: string; startTime?: string } | null;
};

type SchedulePayload = {
  weekStart?: string;
  weekEnd?: string;
  currentWeekStart?: string;
  previousWeekStart?: string;
  nextWeekStart?: string;
  serverTime?: string;
  zoneId?: string;
  days?: ScheduleDay[];
  summary?: ScheduleSummary | null;
  nextOccurrenceTitle?: string | null;
  nextOccurrenceStart?: string | null;
};

type UpcomingOccurrence = {
  title?: string;
  startTime?: string;
  dayLabel?: string;
  durationLabel?: string;
  recurrenceDescription?: string;
  color?: string;
};

const payload: SchedulePayload =
  (window as Window & { SCHEDULE_CALENDAR?: SchedulePayload }).SCHEDULE_CALENDAR ?? {};

const SUMMARY_API = "/apis/api.schedule.calendar.sunny.dev/v1alpha1/summary";
const UPCOMING_API = "/apis/api.schedule.calendar.sunny.dev/v1alpha1/upcoming?limit=6";
const FALLBACK_COLOR = "#a23b2a";

const ICON_EMPTY = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M15.5 8.5 9 15"/><path d="M9 8.5 15.5 15"/></svg>`;
const ICON_DATE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>`;
const ICON_DURATION = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.4V12l3 1.8"/></svg>`;
const ICON_REPEAT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 9.5A7 7 0 0 1 17 6.3l2.5 2.7"/><path d="M19.5 4.8v4.2h-4.2"/><path d="M19.5 14.5A7 7 0 0 1 7 17.7l-2.5-2.7"/><path d="M4.5 19.2V15h4.2"/></svg>`;

const weekEl = document.querySelector<HTMLElement>("#sc-week");
const rangeEl = document.querySelector<HTMLElement>("#sc-range");
const prevWeekLink = document.querySelector<HTMLAnchorElement>("#sc-prev-week");
const nextWeekLink = document.querySelector<HTMLAnchorElement>("#sc-next-week");
const currentWeekLink = document.querySelector<HTMLAnchorElement>("#sc-current-week");
const currentCard = document.querySelector<HTMLElement>("#sc-current-card");
const currentValue = document.querySelector<HTMLElement>("#sc-current-status");
const currentDesc = document.querySelector<HTMLElement>("#sc-current-desc");
const nextTitleEl = document.querySelector<HTMLElement>("#sc-next-title");
const nextDescEl = document.querySelector<HTMLElement>("#sc-next-desc");
const nextDateEl = document.querySelector<HTMLElement>("#sc-next-date");
const upcomingGrid = document.querySelector<HTMLElement>("#sc-upcoming");

let liveSummary: ScheduleSummary | null = payload.summary ?? null;
let serverNowAnchor = payload.serverTime ? new Date(payload.serverTime) : new Date();
if (Number.isNaN(serverNowAnchor.getTime())) {
  serverNowAnchor = new Date();
}
let clientNowAnchor = Date.now();

const buildWeekUrl = (start?: string) =>
  start ? `/schedule-calendar?start=${encodeURIComponent(start)}` : "/schedule-calendar";

const toDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const zonedDateFormatter = payload.zoneId
  ? new Intl.DateTimeFormat("en-CA", {
      timeZone: payload.zoneId,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
  : null;

const partsToRecord = (parts: Intl.DateTimeFormatPart[]) =>
  parts.reduce<Record<string, string>>((record, part) => {
    if (part.type !== "literal") {
      record[part.type] = part.value;
    }
    return record;
  }, {});

const toDateKeyInZone = (date: Date) => {
  if (!zonedDateFormatter) {
    return toDateKey(date);
  }
  const parts = partsToRecord(zonedDateFormatter.formatToParts(date));
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const syncServerClock = (serverTime?: string) => {
  if (!serverTime) {
    return;
  }
  const parsed = new Date(serverTime);
  if (Number.isNaN(parsed.getTime())) {
    return;
  }
  serverNowAnchor = parsed;
  clientNowAnchor = Date.now();
};

const getServerNow = () => new Date(serverNowAnchor.getTime() + (Date.now() - clientNowAnchor));

const toMinutes = (value: string) => {
  const [hours, minutes] = value.split(":").map(Number);
  return (hours || 0) * 60 + (minutes || 0);
};

const parseScheduleTime = (value?: string | null) => {
  if (!value) {
    return null;
  }
  const normalized = value.includes("T") ? value : value.replace(" ", "T");
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const tint = (color: string | undefined, alpha: number) => {
  const value = (color ?? "").trim();
  const hex = value.startsWith("#") ? value.slice(1) : "";
  const normalized =
    hex.length === 3
      ? hex
          .split("")
          .map((char) => char + char)
          .join("")
      : hex;
  const parsed = Number.parseInt(normalized, 16);
  if (normalized.length !== 6 || Number.isNaN(parsed)) {
    return `rgba(162, 59, 42, ${alpha})`;
  }
  const red = (parsed >> 16) & 255;
  const green = (parsed >> 8) & 255;
  const blue = parsed & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
};

const formatCountdownDuration = (target: Date, reference: Date) => {
  const totalMinutes = Math.max(Math.ceil((target.getTime() - reference.getTime()) / 60000), 0);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  const parts: string[] = [];
  if (days) {
    parts.push(`${days}天`);
  }
  if (hours) {
    parts.push(`${hours}小时`);
  }
  if (minutes || !parts.length) {
    parts.push(`${minutes}分钟`);
  }
  return parts.join("");
};

const shortWeekday = (dayLabel?: string, date?: string) => {
  if (dayLabel) {
    return dayLabel.replace(/^星期/, "周");
  }
  if (!date) {
    return "";
  }
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return "";
  }
  return ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][parsed.getDay()] ?? "";
};

const blockEndLabel = (block: ScheduleBlock) => {
  const start = block.start ?? "";
  const end = block.end ?? "";
  if (!end) {
    return "";
  }
  return toMinutes(end) <= toMinutes(start) ? "24:00" : end;
};

const createChip = (block: ScheduleBlock) => {
  const accent = block.color || FALLBACK_COLOR;
  const chip = document.createElement("article");
  chip.className = "sc-chip";
  chip.style.setProperty("--sc-accent", accent);
  chip.style.background = tint(accent, 0.14);
  chip.title = [block.title, `${block.start ?? ""} - ${blockEndLabel(block)}`, block.tooltipMeta]
    .filter(Boolean)
    .join(" ");

  const title = document.createElement("span");
  title.className = "sc-chip-title";
  title.textContent = block.title ?? "";

  const time = document.createElement("span");
  time.className = "sc-chip-time";
  time.textContent = `${block.start ?? ""} - ${blockEndLabel(block)}`;

  chip.append(title, time);
  return chip;
};

const markToday = () => {
  if (!weekEl) {
    return;
  }
  const todayKey = toDateKeyInZone(getServerNow());
  weekEl.querySelectorAll<HTMLElement>(".sc-day").forEach((column) => {
    column.classList.toggle("is-today", column.dataset.date === todayKey);
  });
};

const updateRange = () => {
  if (!rangeEl) {
    return;
  }
  const start = payload.weekStart ?? "";
  const days = payload.days ?? [];
  const end = payload.weekEnd ?? days[days.length - 1]?.date ?? "";
  rangeEl.textContent = start && end ? `${start} ~ ${end}` : "本周";
};

const renderWeek = () => {
  if (!weekEl) {
    return;
  }
  weekEl.replaceChildren();
  (payload.days ?? []).forEach((day) => {
    const column = document.createElement("div");
    column.className = "sc-day";
    column.dataset.date = day.date;

    const head = document.createElement("div");
    head.className = "sc-day-head";
    const label = document.createElement("strong");
    label.textContent = shortWeekday(day.dayLabel, day.date);
    const date = document.createElement("span");
    date.textContent = day.date.slice(5);
    head.append(label, date);

    const list = document.createElement("div");
    list.className = "sc-day-list";
    const occupied = Array.isArray(day.occupied) ? day.occupied : [];
    if (occupied.length) {
      occupied.forEach((block) => list.appendChild(createChip(block)));
    } else {
      const empty = document.createElement("div");
      empty.className = "sc-day-empty";
      empty.setAttribute("role", "img");
      empty.setAttribute("aria-label", "当天无安排");
      empty.innerHTML = ICON_EMPTY;
      list.appendChild(empty);
    }

    column.append(head, list);
    weekEl.appendChild(column);
  });
  markToday();
  updateRange();
};

const renderStatus = (reference: Date) => {
  const current = liveSummary?.current;
  if (currentValue) {
    const busy = Boolean(current?.busy);
    currentValue.textContent = busy ? "忙碌中" : "空闲中";
    const dot = document.createElement("span");
    dot.className = "sc-status-dot";
    dot.setAttribute("aria-hidden", "true");
    currentValue.prepend(dot);
  }
  if (currentCard) {
    currentCard.classList.toggle("is-busy", Boolean(current?.busy));
  }
  if (currentDesc) {
    const titles = Array.isArray(current?.titles)
      ? current.titles.filter((title) => Boolean(title))
      : [];
    if (current?.busy) {
      currentDesc.textContent = titles.length
        ? `进行中：${titles.slice(0, 2).join("、")}`
        : "当前有安排在进行";
    } else {
      currentDesc.textContent = "当前空闲";
    }
  }

  const next = liveSummary?.next;
  const nextTitle = next?.title || payload.nextOccurrenceTitle || "";
  const nextStart = parseScheduleTime(next?.startTime || payload.nextOccurrenceStart);
  const hasNext = Boolean(nextTitle && nextStart && nextStart > reference);
  if (nextTitleEl) {
    nextTitleEl.textContent = hasNext ? nextTitle : "暂无安排";
  }
  if (nextDescEl) {
    nextDescEl.textContent =
      hasNext && nextStart
        ? `${formatCountdownDuration(nextStart, reference)}后开始：${nextTitle}`
        : "接下来暂无待办";
  }
  if (nextDateEl) {
    if (hasNext && nextStart) {
      const pad = (value: number) => String(value).padStart(2, "0");
      nextDateEl.hidden = false;
      nextDateEl.textContent = `${nextStart.getFullYear()}-${pad(nextStart.getMonth() + 1)}-${pad(
        nextStart.getDate(),
      )} ${pad(nextStart.getHours())}:${pad(nextStart.getMinutes())}`;
    } else {
      nextDateEl.hidden = true;
      nextDateEl.textContent = "";
    }
  }
};

const refreshSummary = async () => {
  try {
    const response = await fetch(SUMMARY_API, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      return;
    }
    const nextSummary = (await response.json()) as ScheduleSummary;
    liveSummary = nextSummary;
    syncServerClock(nextSummary.serverTime);
    renderStatus(getServerNow());
  } catch {
    // 忽略摘要刷新失败，保留上一次状态
  }
};

const createUpcomingRow = (icon: string, text: string) => {
  const row = document.createElement("p");
  row.className = "sc-upcoming-row";
  row.innerHTML = icon;
  const label = document.createElement("span");
  label.textContent = text;
  row.appendChild(label);
  return row;
};

const renderUpcoming = (items: UpcomingOccurrence[]) => {
  if (!upcomingGrid) {
    return;
  }
  upcomingGrid.replaceChildren();
  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "sc-upcoming-empty";
    empty.textContent = "接下来暂无即将开始的事项。";
    upcomingGrid.appendChild(empty);
    return;
  }
  items.forEach((item) => {
    const accent = item.color || FALLBACK_COLOR;
    const card = document.createElement("article");
    card.className = "sc-upcoming-card";
    card.style.setProperty("--sc-accent", accent);

    const name = document.createElement("h3");
    name.className = "sc-upcoming-name";
    name.textContent = item.title ?? "";
    card.appendChild(name);

    const dateText = [item.dayLabel, item.startTime].filter(Boolean).join(" ");
    if (dateText) {
      card.appendChild(createUpcomingRow(ICON_DATE, `日期：${dateText}`));
    }
    if (item.durationLabel) {
      card.appendChild(createUpcomingRow(ICON_DURATION, `时长：${item.durationLabel}`));
    }
    if (item.recurrenceDescription) {
      card.appendChild(createUpcomingRow(ICON_REPEAT, `重复：${item.recurrenceDescription}`));
    }
    upcomingGrid.appendChild(card);
  });
};

const loadUpcoming = async () => {
  try {
    const response = await fetch(UPCOMING_API, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      return;
    }
    const items = (await response.json()) as UpcomingOccurrence[];
    renderUpcoming(Array.isArray(items) ? items : []);
  } catch {
    // 忽略即将开始列表加载失败
  }
};

if (prevWeekLink) {
  prevWeekLink.href = buildWeekUrl(payload.previousWeekStart);
}
if (nextWeekLink) {
  nextWeekLink.href = buildWeekUrl(payload.nextWeekStart);
}
if (currentWeekLink) {
  currentWeekLink.href = buildWeekUrl(payload.currentWeekStart);
}

syncServerClock(liveSummary?.serverTime);
renderWeek();
renderStatus(getServerNow());
loadUpcoming();
refreshSummary();

window.setInterval(() => {
  renderStatus(getServerNow());
  markToday();
  refreshSummary();
}, 60000);

export {};

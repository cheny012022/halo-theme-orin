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
  current?: { text?: string; busy?: boolean } | null;
  next?: { title?: string; startTime?: string } | null;
};

type SchedulePayload = {
  weekStart?: string;
  previousWeekStart?: string;
  nextWeekStart?: string;
  currentWeekStart?: string;
  serverTime?: string;
  zoneId?: string;
  days?: ScheduleDay[];
  summary?: ScheduleSummary | null;
};

type PlacedBlock = ScheduleBlock & {
  startMinutes: number;
  endMinutes: number;
  endLabel: string;
  top: number;
  left: string;
  width: string;
  height: number;
  density: "minimal" | "compact" | "full";
  isSplit: boolean;
};

const payload: SchedulePayload =
  (window as Window & { SCHEDULE_CALENDAR?: SchedulePayload }).SCHEDULE_CALENDAR ?? {};

const HOUR_HEIGHT = 56;
const TOTAL_HEIGHT = HOUR_HEIGHT * 24;
const SUMMARY_API = "/apis/api.schedule.calendar.sunny.dev/v1alpha1/summary";
const FALLBACK_COLOR = "#a23b2a";

const calendarView = document.querySelector<HTMLElement>("#sc-calendar-view");
const agendaView = document.querySelector<HTMLElement>("#sc-agenda-view");
const grid = document.querySelector<HTMLElement>("#sc-calendar-grid");
const timeColumn = document.querySelector<HTMLElement>("#sc-time-column");
const weekPicker = document.querySelector<HTMLInputElement>("#sc-week-picker");
const prevWeekLink = document.querySelector<HTMLAnchorElement>("#sc-prev-week");
const nextWeekLink = document.querySelector<HTMLAnchorElement>("#sc-next-week");
const currentWeekLink = document.querySelector<HTMLAnchorElement>("#sc-current-week");
const currentStatus = document.querySelector<HTMLElement>("#sc-current-status");
const nextStatus = document.querySelector<HTMLElement>("#sc-next-status");
const viewButtons = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-view-mode]"));

const searchParams = new URLSearchParams(window.location.search);
const resolveResponsiveView = (): "calendar" | "agenda" =>
  window.innerWidth <= 768 ? "agenda" : "calendar";
let manualViewSelection = searchParams.has("view");
let currentView: "calendar" | "agenda" =
  searchParams.get("view") === "agenda"
    ? "agenda"
    : manualViewSelection
      ? "calendar"
      : resolveResponsiveView();
let liveSummary: ScheduleSummary | null = payload.summary ?? null;
let serverNowAnchor = payload.serverTime ? new Date(payload.serverTime) : new Date();
if (Number.isNaN(serverNowAnchor.getTime())) {
  serverNowAnchor = new Date();
}
let clientNowAnchor = Date.now();
let currentTimeLine: HTMLElement | null = null;

const buildWeekUrl = (start?: string) => {
  const params = new URLSearchParams(window.location.search);
  if (start) {
    params.set("start", start);
  }
  if (currentView === "agenda") {
    params.set("view", currentView);
  } else {
    params.delete("view");
  }
  const query = params.toString();
  return `/schedule-calendar${query ? `?${query}` : ""}`;
};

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
const zonedTimeFormatter = payload.zoneId
  ? new Intl.DateTimeFormat("en-GB", {
      timeZone: payload.zoneId,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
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

const getClockPartsInZone = (date: Date) => {
  if (!zonedTimeFormatter) {
    return { hours: date.getHours(), minutes: date.getMinutes() };
  }
  const parts = partsToRecord(zonedTimeFormatter.formatToParts(date));
  return { hours: Number(parts.hour ?? 0), minutes: Number(parts.minute ?? 0) };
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

const formatCountdownDuration = (target: Date, reference = new Date()) => {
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

const renderStatusSummary = (referenceNow = getServerNow()) => {
  if (currentStatus) {
    const current = liveSummary?.current;
    if (current?.text) {
      currentStatus.hidden = false;
      currentStatus.textContent = current.text;
      currentStatus.classList.toggle("is-busy", Boolean(current.busy));
    } else {
      currentStatus.hidden = true;
    }
  }
  if (nextStatus) {
    const next = liveSummary?.next;
    const nextStart = next?.startTime ? new Date(next.startTime) : null;
    if (nextStart && !Number.isNaN(nextStart.getTime()) && nextStart > referenceNow) {
      nextStatus.hidden = false;
      nextStatus.textContent = `${formatCountdownDuration(nextStart, referenceNow)}后开始：${next?.title ?? ""}`;
    } else {
      nextStatus.hidden = true;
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
    renderStatusSummary();
    updateNowIndicators();
  } catch {
    // 忽略摘要刷新失败，保留上一次状态
  }
};

const assignColumns = (blocks: ScheduleBlock[]): PlacedBlock[] => {
  const prepared = blocks.map((block) => {
    const startMinutes = toMinutes(block.start ?? "00:00");
    const rawEnd = block.end ?? "00:00";
    const rawEndMinutes = toMinutes(rawEnd);
    const endMinutes = rawEndMinutes <= startMinutes ? 24 * 60 : rawEndMinutes;
    return {
      ...block,
      startMinutes,
      endMinutes,
      endLabel: rawEndMinutes <= startMinutes && rawEnd === "00:00" ? "24:00" : rawEnd,
    };
  });

  const groups: typeof prepared[] = [];
  let currentGroup: typeof prepared = [];
  let currentGroupEnd = -1;
  prepared.forEach((block) => {
    if (!currentGroup.length || block.startMinutes < currentGroupEnd) {
      currentGroup.push(block);
      currentGroupEnd = Math.max(currentGroupEnd, block.endMinutes);
      return;
    }
    groups.push(currentGroup);
    currentGroup = [block];
    currentGroupEnd = block.endMinutes;
  });
  if (currentGroup.length) {
    groups.push(currentGroup);
  }

  return groups.flatMap((group) => {
    const columns: number[] = [];
    const placements = group.map((block) => {
      let columnIndex = 0;
      while (columnIndex < columns.length && columns[columnIndex] > block.startMinutes) {
        columnIndex += 1;
      }
      if (columnIndex === columns.length) {
        columns.push(block.endMinutes);
      } else {
        columns[columnIndex] = block.endMinutes;
      }
      return { block, columnIndex };
    });
    const columnCount = Math.max(columns.length, 1);
    const gap = 6;
    const width = `calc((100% - ${(columnCount + 1) * gap}px) / ${columnCount})`;
    return placements.map(({ block, columnIndex }) => {
      const duration = Math.max(block.endMinutes - block.startMinutes, 30);
      const height = Math.max((duration / 60) * HOUR_HEIGHT - 6, 26);
      return {
        ...block,
        left: `calc(${gap}px + (${width} + ${gap}px) * ${columnIndex})`,
        width,
        height,
        top: (block.startMinutes / 60) * HOUR_HEIGHT,
        density: (height < 42 ? "minimal" : height < 76 ? "compact" : "full") as
          | "minimal"
          | "compact"
          | "full",
        isSplit: columnCount > 1,
      };
    });
  });
};

const createBlock = (block: PlacedBlock) => {
  const element = document.createElement("article");
  element.className = block.isSplit ? "sc-block sc-block--split" : "sc-block";
  element.title = `${block.title ?? ""} ${block.start ?? ""} - ${block.endLabel}${
    block.tooltipMeta ? ` ${block.tooltipMeta}` : ""
  }`;
  element.style.top = `${block.top}px`;
  element.style.left = block.left;
  element.style.width = block.width;
  element.style.height = `${block.height}px`;
  element.style.background = block.color || FALLBACK_COLOR;

  const title = document.createElement("div");
  title.className = "sc-block-title";
  title.textContent = block.title ?? "";
  element.appendChild(title);

  if (block.density !== "minimal") {
    const time = document.createElement("div");
    time.className = "sc-block-time";
    time.textContent = `${block.start ?? ""} - ${block.endLabel}`;
    element.appendChild(time);
  }

  if (block.density === "full" && !block.isSplit) {
    if (block.durationLabel) {
      const duration = document.createElement("div");
      duration.className = "sc-block-meta";
      duration.textContent = block.durationLabel;
      element.appendChild(duration);
    }
    (Array.isArray(block.metaLines) ? block.metaLines : []).slice(0, 2).forEach((line) => {
      const meta = document.createElement("div");
      meta.className = "sc-block-meta";
      meta.textContent = line;
      element.appendChild(meta);
    });
  }

  return element;
};

const createAgendaDay = (day: ScheduleDay) => {
  const occupied = Array.isArray(day.occupied) ? day.occupied : [];

  const section = document.createElement("section");
  section.className = "sc-agenda-day";

  const header = document.createElement("header");
  header.className = "sc-agenda-day-head";
  const heading = document.createElement("div");
  heading.className = "sc-agenda-day-heading";
  const dayTitle = document.createElement("strong");
  dayTitle.textContent = day.dayLabel ?? "";
  const dayDate = document.createElement("span");
  dayDate.textContent = day.date;
  heading.append(dayTitle, dayDate);
  const dayCount = document.createElement("span");
  dayCount.className = "sc-agenda-day-count";
  dayCount.textContent = `${occupied.length} 项`;
  header.append(heading, dayCount);
  section.appendChild(header);

  if (!occupied.length) {
    const empty = document.createElement("div");
    empty.className = "sc-agenda-day-empty";
    empty.textContent = "当天暂无事项";
    section.appendChild(empty);
    return section;
  }

  const list = document.createElement("div");
  list.className = "sc-agenda-day-list";
  occupied.forEach((block) => {
    const item = document.createElement("article");
    item.className = "sc-agenda-card";

    const accent = document.createElement("span");
    accent.className = "sc-agenda-card-accent";
    accent.style.background = block.color || FALLBACK_COLOR;
    accent.setAttribute("aria-hidden", "true");

    const content = document.createElement("div");
    content.className = "sc-agenda-card-body";

    const title = document.createElement("div");
    title.className = "sc-agenda-card-title";
    title.textContent = block.title ?? "";
    content.appendChild(title);

    const time = document.createElement("div");
    time.className = "sc-agenda-card-meta";
    time.textContent = `${block.start ?? ""} - ${block.end ?? ""}${
      block.durationLabel ? ` · ${block.durationLabel}` : ""
    }`;
    content.appendChild(time);

    (Array.isArray(block.metaLines) ? block.metaLines : []).forEach((line) => {
      const meta = document.createElement("div");
      meta.className = "sc-agenda-card-meta";
      meta.textContent = line;
      content.appendChild(meta);
    });

    item.append(accent, content);
    list.appendChild(item);
  });
  section.appendChild(list);
  return section;
};

const syncViewMode = () => {
  if (calendarView) {
    calendarView.hidden = currentView !== "calendar";
  }
  if (agendaView) {
    agendaView.hidden = currentView !== "agenda";
  }
  viewButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.viewMode === currentView);
  });
  if (prevWeekLink) {
    prevWeekLink.href = buildWeekUrl(payload.previousWeekStart);
  }
  if (nextWeekLink) {
    nextWeekLink.href = buildWeekUrl(payload.nextWeekStart);
  }
  if (currentWeekLink) {
    currentWeekLink.href = buildWeekUrl(payload.currentWeekStart);
  }
  const params = new URLSearchParams(window.location.search);
  if (currentView === "agenda") {
    params.set("view", currentView);
  } else {
    params.delete("view");
  }
  const query = params.toString();
  window.history.replaceState(
    null,
    "",
    query ? `${window.location.pathname}?${query}` : window.location.pathname,
  );
};

const updateNowIndicators = () => {
  const now = getServerNow();
  const todayKey = toDateKeyInZone(now);
  const today = (payload.days ?? []).find((day) => day.date === todayKey);
  const clock = getClockPartsInZone(now);
  const currentMinutes = clock.hours * 60 + clock.minutes;

  renderStatusSummary(now);

  if (!today || !grid) {
    if (currentTimeLine) {
      currentTimeLine.hidden = true;
    }
    return;
  }

  const todayBody = grid.querySelector<HTMLElement>(
    `.sc-day-body[data-date="${todayKey}"]`,
  );
  if (!todayBody) {
    if (currentTimeLine) {
      currentTimeLine.hidden = true;
    }
    return;
  }

  if (!currentTimeLine || currentTimeLine.parentElement !== todayBody) {
    currentTimeLine?.remove();
    currentTimeLine = document.createElement("div");
    currentTimeLine.className = "sc-now-line";
    const dot = document.createElement("span");
    dot.className = "sc-now-line-dot";
    currentTimeLine.appendChild(dot);
    todayBody.appendChild(currentTimeLine);
  }

  currentTimeLine.hidden = false;
  currentTimeLine.style.top = `${(currentMinutes / 60) * HOUR_HEIGHT}px`;
};

const render = () => {
  if (!grid || !agendaView || !timeColumn) {
    return;
  }

  Array.from({ length: 24 }, (_, hour) => {
    const slot = document.createElement("div");
    slot.className = "sc-time-slot";
    slot.textContent = `${String(hour).padStart(2, "0")}:00`;
    timeColumn.appendChild(slot);
  });

  const days: ScheduleDay[] = (payload.days ?? []).map((day) => ({
    ...day,
    occupied: day.occupied ?? [],
  }));

  days.forEach((day) => {
    const column = document.createElement("div");
    column.className = "sc-day";
    column.dataset.date = day.date;

    const header = document.createElement("header");
    header.className = "sc-day-head";
    const headerTitle = document.createElement("strong");
    headerTitle.textContent = day.dayLabel ?? "";
    const headerDate = document.createElement("span");
    headerDate.textContent = day.date;
    header.append(headerTitle, headerDate);

    const body = document.createElement("div");
    body.className = "sc-day-body";
    body.dataset.date = day.date;
    body.style.height = `${TOTAL_HEIGHT}px`;
    const lines = document.createElement("div");
    lines.className = "sc-day-lines";
    body.appendChild(lines);
    assignColumns(Array.isArray(day.occupied) ? day.occupied : []).forEach((block) => {
      body.appendChild(createBlock(block));
    });

    column.append(header, body);
    grid.appendChild(column);
    agendaView.appendChild(createAgendaDay(day));
  });

  if (weekPicker) {
    weekPicker.value = payload.weekStart ?? "";
    weekPicker.addEventListener("change", (event) => {
      const value = (event.target as HTMLInputElement).value;
      if (!value) {
        return;
      }
      window.location.href = buildWeekUrl(value);
    });
  }

  viewButtons.forEach((button) => {
    button.addEventListener("click", () => {
      manualViewSelection = true;
      currentView = button.dataset.viewMode === "agenda" ? "agenda" : "calendar";
      syncViewMode();
    });
  });

  window.addEventListener("resize", () => {
    if (!manualViewSelection) {
      const nextView = resolveResponsiveView();
      if (nextView !== currentView) {
        currentView = nextView;
        syncViewMode();
      }
    }
  });

  updateNowIndicators();
  syncViewMode();
  refreshSummary();
  window.setInterval(() => {
    updateNowIndicators();
    refreshSummary();
  }, 60000);
};

render();

export {};

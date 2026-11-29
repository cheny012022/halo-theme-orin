/**
 * 天气数据服务（共享）
 *
 * 支持两个数据源：
 *  - tencent   腾讯位置服务（https://lbs.qq.com/）：IP 定位 + 地理编码 + 天气查询。
 *              浏览器端通过 JSONP 调用（腾讯 WebService 不返回 CORS 头，无法直接 fetch）。
 *  - open-meteo Open-Meteo（兜底，无需 Key）：城市地理编码 + 经纬度天气查询。
 *
 * 悬浮天气卡片与控制台页头共用本模块，避免重复请求与重复解析。
 */

export type WeatherProvider = "tencent" | "open-meteo";

export interface WeatherConfig {
  provider?: WeatherProvider;
  tencentKey?: string;
  useIpLocation?: boolean;
  /** IP 定位失败时的回退城市行政区划编码（腾讯），如 110000 */
  defaultAdcode?: string;
  city?: string;
  latitude?: string | number;
  longitude?: string | number;
  forecastDays?: number | string;
  cacheMinutes?: number | string;
  /** open-meteo 专用 */
  apiUrl?: string;
  /** open-meteo 专用 */
  geocodingUrl?: string;
}

export interface WeatherCurrent {
  time?: string;
  temperature?: number; // 摄氏度
  weatherText?: string;
  humidity?: number; // 百分比
  feelsLike?: number; // 摄氏度
  pressure?: number; // 百帕
  windSpeed?: number; // km/h（open-meteo）
  windText?: string; // 如 "东北风 4-5级"（腾讯）
  isDay?: boolean;
  weatherCode?: number; // WMO code（open-meteo）
}

export interface WeatherDaily {
  date?: string;
  week?: string;
  weatherText?: string;
  tempMax?: number;
  tempMin?: number;
  weatherCode?: number;
  precipitationProbability?: number;
  precipitation?: number;
  uvIndex?: number;
}

export interface WeatherBundle {
  savedAt: number;
  location: string;
  provider: WeatherProvider;
  sourceLabel: string;
  current?: WeatherCurrent;
  daily: WeatherDaily[];
  visibility?: number; // km
  updatedLabel?: string;
}

/* ------------------------------ 工具函数 ------------------------------ */

const isNum = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const clampForecastDays = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(7, Math.max(1, Math.floor(n))) : 5;
};

const cacheMinutesOf = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 30;
};

/** 稳定的短哈希，用于生成缓存键。 */
const hashString = (input: string): string => {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash).toString(36);
};

const safeHttpUrl = (value: unknown, fallback: string): URL => {
  try {
    const url = new URL(String(value || "").trim() || fallback);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return new URL(fallback);
    }
    return url;
  } catch {
    return new URL(fallback);
  }
};

const requestJson = async <T>(url: URL): Promise<T> => {
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) {
    throw new Error("天气服务暂时不可用");
  }
  return (await response.json()) as T;
};

/**
 * 腾讯 WebService 不返回 CORS 头，浏览器端必须走 JSONP。
 */
function jsonp<T>(url: string, timeoutMs = 12000): Promise<T> {
  return new Promise((resolve, reject) => {
    const cbName = `__orin_wx_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`;
    const script = document.createElement("script");
    let timer: number | undefined;
    let settled = false;

    const cleanup = () => {
      settled = true;
      try {
        delete (window as unknown as Record<string, unknown>)[cbName];
      } catch {
        (window as unknown as Record<string, unknown>)[cbName] = undefined;
      }
      script.remove();
      if (timer) window.clearTimeout(timer);
    };

    (window as unknown as Record<string, (data: T) => void>)[cbName] = (data: T) => {
      if (settled) return;
      cleanup();
      resolve(data);
    };
    script.onerror = () => {
      if (settled) return;
      cleanup();
      reject(new Error("天气服务请求失败，请检查网络或后台 Key 配置"));
    };
    timer = window.setTimeout(() => {
      if (settled) return;
      cleanup();
      reject(new Error("天气服务请求超时，请稍后重试"));
    }, timeoutMs);

    const separator = url.includes("?") ? "&" : "?";
    script.src = `${url}${separator}output=jsonp&callback=${encodeURIComponent(cbName)}`;
    document.head.appendChild(script);
  });
}

/** 校验腾讯返回的业务状态码。 */
const assertTencentOk = (data: { status?: number; message?: string }): void => {
  if (data.status !== 0) {
    const msg = String(data.message || "").trim();
    throw new Error(msg ? `天气服务：${msg}` : "天气服务暂时不可用");
  }
};

/* --------------------------- 图标 / 文案映射 --------------------------- */

type IconCategory =
  | "clear"
  | "partly-cloudy"
  | "overcast"
  | "fog"
  | "rain"
  | "snow"
  | "thunder"
  | "haze";

const wmoLabel = (code: unknown): string => {
  if (!isNum(code)) return "未知";
  if (code === 0) return "晴";
  if (code === 1) return "大部晴朗";
  if (code === 2) return "局部多云";
  if (code === 3) return "阴";
  if (code === 45 || code === 48) return "雾";
  if ([51, 53, 55, 56, 57].includes(code)) return "毛毛雨";
  if ([61, 63, 65, 66, 67].includes(code)) return "雨";
  if ([71, 73, 75, 77].includes(code)) return "雪";
  if ([80, 81, 82].includes(code)) return "阵雨";
  if (code === 85 || code === 86) return "阵雪";
  if ([95, 96, 99].includes(code)) return "雷暴";
  return "多云";
};

const wmoToCategory = (code: unknown): IconCategory => {
  if (!isNum(code)) return "overcast";
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "partly-cloudy";
  if (code === 3) return "overcast";
  if (code === 45 || code === 48) return "fog";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return "rain";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([95, 96, 99].includes(code)) return "thunder";
  return "overcast";
};

const textToCategory = (text: unknown): IconCategory => {
  const t = String(text || "").trim();
  if (!t) return "overcast";
  if (t.includes("雷")) return "thunder";
  if (t.includes("雪")) return "snow";
  if (t.includes("雨")) return "rain";
  if (t.includes("雾") || t.includes("露")) return "fog";
  if (t.includes("霾") || t.includes("沙尘") || t.includes("浮尘") || t.includes("扬沙")) return "haze";
  if (t.includes("晴")) return "clear";
  if (t.includes("多云") || t.includes("云")) return t.includes("晴") ? "partly-cloudy" : "partly-cloudy";
  if (t.includes("阴")) return "overcast";
  return "overcast";
};

export const weatherIconHtml = (bundle: WeatherBundle, isDay = true): string => {
  const category = bundle.provider === "open-meteo"
    ? wmoToCategory(bundle.current?.weatherCode)
    : textToCategory(bundle.current?.weatherText);
  const svg = (body: string) =>
    `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const sun =
    '<circle cx="24" cy="24" r="8"/><path d="M24 5v5m0 28v5M5 24h5m28 0h5M10.5 10.5l3.5 3.5m20 20 3.5 3.5m0-27L34 14.5m-20 20-3.5 3.5"/>';
  const moon = '<path d="M36 29A15 15 0 0 1 19 12a15 15 0 1 0 17 17Z"/>';
  const cloud = '<path d="M14 36a9 9 0 0 1-1-18 12 12 0 0 1 23 4 7 7 0 0 1-1 14H14Z"/>';
  if (category === "clear") return svg(isDay ? sun : moon);
  if (category === "partly-cloudy") {
    const small = isDay
      ? '<circle cx="33" cy="14" r="6"/><path d="M33 3v3m11 8h-3M40 7l-2 2"/>'
      : '<path d="M38 17a8 8 0 0 1-9-9 8 8 0 1 0 9 9Z"/>';
    return svg(`${small}<path d="M12 38a8 8 0 0 1-1-16 11 11 0 0 1 21 3 6.5 6.5 0 0 1-1 13H12Z"/>`);
  }
  if (category === "overcast") return svg(cloud);
  if (category === "fog") return svg(`${cloud}<path d="M10 41h28M17 45h22"/>`);
  if (category === "rain") return svg(`${cloud}<path d="m16 40-1 4m10-4-1 4m10-4-1 4"/>`);
  if (category === "snow")
    return svg(`${cloud}<path d="M16 40v5m-2.5-2.5h5M27 40v5m-2.5-2.5h5M37 40v5m-2.5-2.5h5"/>`);
  if (category === "thunder") return svg(`${cloud}<path d="m25 37-4 7h6l-3 5"/>`);
  // haze / 沙尘
  return svg('<path d="M8 16h32M8 24h32M8 32h32"/>');
};

/* ------------------------------ 缓存层 ------------------------------ */

const STORAGE_PREFIX = "orin-weather-v2:";
const memoryCache = new Map<string, WeatherBundle>();
const inflight = new Map<string, Promise<WeatherBundle>>();

const locationCacheKey = (
  provider: WeatherProvider,
  location: { lat?: number; lng?: number; adcode?: string | number },
  days: number,
): string => {
  const place =
    location.adcode != null && String(location.adcode).trim() !== ""
      ? `adcode:${location.adcode}`
      : isNum(location.lat) && isNum(location.lng)
        ? `${location.lat.toFixed(2)},${location.lng.toFixed(2)}`
        : "unknown";
  return `${provider}:${place}:${days}`;
};

const readPersisted = (key: string, ttlMs: number): WeatherBundle | null => {
  if (ttlMs <= 0) return null;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const bundle = JSON.parse(raw) as WeatherBundle;
    if (!bundle || !isNum(bundle.savedAt) || !bundle.current || !bundle.daily?.length) {
      return null;
    }
    return Date.now() - bundle.savedAt < ttlMs ? bundle : null;
  } catch {
    return null;
  }
};

const writePersisted = (key: string, bundle: WeatherBundle): void => {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(bundle));
  } catch {
    // 存储不可用时仅使用内存缓存
  }
};

/* ------------------------------ 腾讯位置服务 ------------------------------ */

interface TencentIpResult {
  status?: number;
  message?: string;
  result?: {
    ip?: string;
    location?: { lat?: number; lng?: number };
    ad_info?: { nation?: string; province?: string; city?: string; district?: string; adcode?: number };
  };
}

interface TencentGeoResult {
  status?: number;
  message?: string;
  result?: {
    title?: string;
    location?: { lat?: number; lng?: number };
    ad_info?: { adcode?: number; province?: string; city?: string; district?: string };
    address_components?: { province?: string; city?: string; district?: string };
  };
}

interface TencentRealtimeInfo {
  weather?: string;
  temperature?: number;
  wind_direction?: string;
  wind_power?: string;
  wind_power_v2?: string;
  humidity?: number;
  air_pressure?: number;
}
interface TencentRealtimeItem {
  province?: string;
  city?: string;
  district?: string;
  adcode?: number;
  update_time?: string;
  infos?: TencentRealtimeInfo;
}
interface TencentForecastDayInfo {
  weather?: string;
  temperature?: number;
  wind_direction?: string;
  wind_power?: string;
  humidity?: number;
}
interface TencentForecastItem {
  date?: string;
  week?: string;
  day?: TencentForecastDayInfo;
  night?: TencentForecastDayInfo;
}
interface TencentForecastGroup {
  province?: string;
  city?: string;
  district?: string;
  update_time?: string;
  infos?: TencentForecastItem[];
}
interface TencentWeatherResult {
  status?: number;
  message?: string;
  result?: {
    realtime?: TencentRealtimeItem[];
    forecast?: TencentForecastGroup[];
  };
}

interface ResolvedLocation {
  lat?: number;
  lng?: number;
  adcode?: string | number;
  label: string;
}

const hasManualCoords = (config: WeatherConfig): ResolvedLocation | null => {
  const lat = Number(String(config.latitude ?? "").trim());
  const lng = Number(String(config.longitude ?? "").trim());
  const ok =
    String(config.latitude ?? "").trim() !== "" &&
    String(config.longitude ?? "").trim() !== "" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;
  return ok ? { lat, lng, label: String(config.city || "").trim() || "未知城市" } : null;
};

const resolveTencentLocation = async (config: WeatherConfig, key: string): Promise<ResolvedLocation> => {
  const manual = hasManualCoords(config);
  if (manual) return manual;

  const city = String(config.city || "").trim() || "北京";

  if (config.useIpLocation !== false) {
    try {
      const data = await jsonp<TencentIpResult>(
        `https://apis.map.qq.com/ws/location/v1/ip?key=${encodeURIComponent(key)}`,
      );
      assertTencentOk(data);
      const loc = data.result?.location;
      if (loc && isNum(loc.lat) && isNum(loc.lng)) {
        const label = data.result?.ad_info?.city || city;
        return { lat: loc.lat, lng: loc.lng, label };
      }
    } catch {
      // IP 定位失败时回退到默认城市编码或城市地理编码
    }
  }

  const defaultAdcode = String(config.defaultAdcode ?? "").trim();
  if (defaultAdcode) {
    return { adcode: defaultAdcode, label: city };
  }

  const geo = await jsonp<TencentGeoResult>(
    `https://apis.map.qq.com/ws/geocoder/v1/?address=${encodeURIComponent(city)}&key=${encodeURIComponent(key)}`,
  );
  assertTencentOk(geo);
  const loc = geo.result?.location;
  if (!loc || !isNum(loc.lat) || !isNum(loc.lng)) {
    throw new Error("未找到该城市，请检查后台城市名称或填写经纬度");
  }
  const label =
    geo.result?.address_components?.city ||
    geo.result?.ad_info?.city ||
    geo.result?.title ||
    city;
  return { lat: loc.lat, lng: loc.lng, label };
};

const fetchTencentWeather = async (
  config: WeatherConfig,
  key: string,
  location: ResolvedLocation,
): Promise<WeatherBundle> => {
  const days = clampForecastDays(config.forecastDays);
  const getMd = days <= 4 ? "0" : "1";
  const hasAdcode = location.adcode != null && String(location.adcode).trim() !== "";
  const queryLocation = hasAdcode
    ? `adcode=${encodeURIComponent(String(location.adcode))}`
    : isNum(location.lat) && isNum(location.lng)
      ? `location=${encodeURIComponent(`${location.lat},${location.lng}`)}`
      : null;
  if (!queryLocation) {
    throw new Error("缺少定位信息，请在后台填写默认城市编码或经纬度");
  }
  const base = `https://apis.map.qq.com/ws/weather/v1/?key=${encodeURIComponent(key)}&${queryLocation}`;

  const [nowRes, futureRes] = await Promise.all([
    jsonp<TencentWeatherResult>(`${base}&type=now`),
    jsonp<TencentWeatherResult>(`${base}&type=future&get_md=${getMd}`),
  ]);
  assertTencentOk(nowRes);
  assertTencentOk(futureRes);

  const realtime = nowRes.result?.realtime?.[0];
  const infos = realtime?.infos;
  const forecastGroup = futureRes.result?.forecast?.[0];
  const forecastInfos = forecastGroup?.infos ?? [];

  const cityLabel =
    realtime?.district || realtime?.city || forecastGroup?.city || location.label;

  const current: WeatherCurrent | undefined = infos
    ? {
        time: realtime?.update_time,
        temperature: isNum(infos.temperature) ? infos.temperature : undefined,
        weatherText: infos.weather,
        humidity: isNum(infos.humidity) ? infos.humidity : undefined,
        pressure: isNum(infos.air_pressure) ? infos.air_pressure : undefined,
        windText:
          [infos.wind_direction, infos.wind_power].filter(Boolean).join(" ") || undefined,
      }
    : undefined;

  const daily: WeatherDaily[] = forecastInfos.slice(0, days).map((item) => {
    const dayT = item.day?.temperature;
    const nightT = item.night?.temperature;
    const temps = [dayT, nightT].filter(isNum);
    return {
      date: item.date,
      week: item.week,
      weatherText: item.day?.weather || item.night?.weather,
      tempMax: temps.length ? Math.max(...temps) : undefined,
      tempMin: temps.length ? Math.min(...temps) : undefined,
    };
  });

  if (!current && daily.length === 0) {
    throw new Error("天气接口返回数据为空");
  }

  const updatedLabel = realtime?.update_time
    ? String(realtime.update_time).slice(11, 16)
    : forecastGroup?.update_time
      ? String(forecastGroup.update_time).slice(11, 16)
      : undefined;

  return {
    savedAt: Date.now(),
    location: cityLabel,
    provider: "tencent",
    sourceLabel: "腾讯位置服务",
    current,
    daily,
    updatedLabel: updatedLabel ? `${updatedLabel} 更新` : undefined,
  };
};

/* ------------------------------ Open-Meteo（兜底） ------------------------------ */

const OM_API = "https://api.open-meteo.com/v1/forecast";
const OM_GEO = "https://geocoding-api.open-meteo.com/v1/search";

interface OmGeo {
  results?: Array<{ name?: string; latitude?: number; longitude?: number }>;
}
interface OmCurrent {
  time?: string;
  temperature_2m?: number;
  relative_humidity_2m?: number;
  apparent_temperature?: number;
  weather_code?: number;
  pressure_msl?: number;
  wind_speed_10m?: number;
  is_day?: number;
}
interface OmDaily {
  time?: string[];
  weather_code?: number[];
  temperature_2m_max?: number[];
  temperature_2m_min?: number[];
  precipitation_probability_max?: Array<number | null>;
  precipitation_sum?: number[];
  uv_index_max?: number[];
}
interface OmHourly {
  time?: string[];
  visibility?: Array<number | null>;
}
interface OmResponse {
  current?: OmCurrent;
  daily?: OmDaily;
  hourly?: OmHourly;
}

const resolveOpenMeteoLocation = async (config: WeatherConfig): Promise<ResolvedLocation> => {
  const manual = hasManualCoords(config);
  if (manual) return manual;
  const city = String(config.city || "").trim() || "北京";
  const url = safeHttpUrl(config.geocodingUrl, OM_GEO);
  url.searchParams.set("name", city);
  url.searchParams.set("count", "1");
  url.searchParams.set("language", "zh");
  url.searchParams.set("format", "json");
  const data = await requestJson<OmGeo>(url);
  const place = data.results?.find((p) => isNum(p.latitude) && isNum(p.longitude));
  if (!place || !isNum(place.latitude) || !isNum(place.longitude)) {
    throw new Error("未找到该城市，请检查后台城市名称或填写经纬度");
  }
  return { lat: place.latitude, lng: place.longitude, label: place.name || city };
};

const fetchOpenMeteoWeather = async (
  config: WeatherConfig,
  location: ResolvedLocation,
): Promise<WeatherBundle> => {
  const days = clampForecastDays(config.forecastDays);
  const url = safeHttpUrl(config.apiUrl, OM_API);
  url.searchParams.set("latitude", String(location.lat));
  url.searchParams.set("longitude", String(location.lng));
  url.searchParams.set(
    "current",
    "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,pressure_msl,wind_speed_10m,is_day",
  );
  url.searchParams.set("hourly", "visibility");
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max",
  );
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", String(days));
  const data = await requestJson<OmResponse>(url);
  if (!data.current || !data.daily?.time?.length) {
    throw new Error("天气接口返回格式不完整");
  }
  const dailyData = data.daily;

  const current: WeatherCurrent = {
    time: data.current.time,
    temperature: data.current.temperature_2m,
    weatherText: wmoLabel(data.current.weather_code),
    humidity: data.current.relative_humidity_2m,
    feelsLike: data.current.apparent_temperature,
    pressure: data.current.pressure_msl,
    windSpeed: data.current.wind_speed_10m,
    isDay: data.current.is_day !== 0,
    weatherCode: data.current.weather_code,
  };

  const daily: WeatherDaily[] = (dailyData.time || []).slice(0, days).map((date, i) => {
    const code = dailyData.weather_code?.[i];
    const prob = dailyData.precipitation_probability_max?.[i];
    return {
      date,
      weatherText: wmoLabel(code),
      tempMax: dailyData.temperature_2m_max?.[i],
      tempMin: dailyData.temperature_2m_min?.[i],
      weatherCode: code,
      precipitationProbability: isNum(prob) ? prob : undefined,
      precipitation: dailyData.precipitation_sum?.[i],
      uvIndex: dailyData.uv_index_max?.[i],
    };
  });

  let visibility: number | undefined;
  const hTimes = data.hourly?.time;
  const hVals = data.hourly?.visibility;
  if (hTimes?.length && hVals?.length) {
    const hourKey = data.current.time?.slice(0, 13);
    let idx = hourKey ? hTimes.findIndex((t) => t.slice(0, 13) === hourKey) : 0;
    if (idx < 0) idx = 0;
    const v = hVals[idx];
    visibility = isNum(v) ? v / 1000 : undefined;
  }

  return {
    savedAt: Date.now(),
    location: location.label,
    provider: "open-meteo",
    sourceLabel: "Open-Meteo",
    current,
    daily,
    visibility,
    updatedLabel: data.current.time ? `${data.current.time.slice(11, 16)} 更新` : undefined,
  };
};

/* ------------------------------ 对外主入口 ------------------------------ */

export interface LoadOptions {
  force?: boolean;
}

/**
 * 获取天气数据（带内存 + localStorage 缓存与在途去重）。
 */
export const loadWeather = (
  config: WeatherConfig,
  options: LoadOptions = {},
): Promise<WeatherBundle> => {
  const provider: WeatherProvider = config.provider === "open-meteo" ? "open-meteo" : "tencent";
  const cfg: WeatherConfig = { ...config, provider };
  const ttlMs = cacheMinutesOf(cfg.cacheMinutes) * 60 * 1000;

  const sig = hashString(
    JSON.stringify([
      provider,
      cfg.tencentKey || "",
      cfg.useIpLocation,
      cfg.defaultAdcode || "",
      cfg.city || "",
      cfg.latitude ?? "",
      cfg.longitude ?? "",
      clampForecastDays(cfg.forecastDays),
    ]),
  );

  const existing = inflight.get(sig);
  if (existing) return existing;

  const task = (async (): Promise<WeatherBundle> => {
    try {
      const key = String(cfg.tencentKey || "").trim();
      if (provider === "tencent" && !key) {
        throw new Error("请先在后台「悬浮工具」中填写腾讯位置服务 Key");
      }

      const location =
        provider === "tencent"
          ? await resolveTencentLocation(cfg, key)
          : await resolveOpenMeteoLocation(cfg);

      const cacheKey = locationCacheKey(
        provider,
        location,
        clampForecastDays(cfg.forecastDays),
      );

      if (!options.force) {
        const mem = memoryCache.get(cacheKey);
        if (mem && (ttlMs <= 0 || Date.now() - mem.savedAt < ttlMs)) {
          return mem;
        }
        const persisted = readPersisted(cacheKey, ttlMs);
        if (persisted) {
          memoryCache.set(cacheKey, persisted);
          return persisted;
        }
      }

      const bundle =
        provider === "tencent"
          ? await fetchTencentWeather(cfg, key, location)
          : await fetchOpenMeteoWeather(cfg, location);

      memoryCache.set(cacheKey, bundle);
      if (ttlMs > 0) writePersisted(cacheKey, bundle);
      return bundle;
    } finally {
      inflight.delete(sig);
    }
  })();

  inflight.set(sig, task);
  return task;
};

const CORDOBA_LAT = -31.4135;
const CORDOBA_LON = -64.1811;
const WEATHER_URL = `https://api.open-meteo.com/v1/forecast?latitude=${CORDOBA_LAT}&longitude=${CORDOBA_LON}&current=temperature_2m,weather_code,wind_speed_10m&timezone=America%2FArgentina%2FCordoba`;

const WMO_DESCRIPTION: Record<number, string> = {
  0: "cielo despejado",
  1: "mayormente despejado",
  2: "algo nublado",
  3: "cubierto",
  45: "niebla",
  48: "niebla helada",
  51: "lluvia ligera",
  53: "lluvia moderada",
  55: "lluvia intensa",
  56: "llovizna helada ligera",
  57: "llovizna helada intensa",
  61: "lluvia ligera",
  63: "lluvia moderada",
  65: "lluvia fuerte",
  66: "lluvia helada ligera",
  67: "lluvia helada intensa",
  71: "nevada ligera",
  73: "nevada moderada",
  75: "nevada fuerte",
  77: "granizo",
  80: "chubascos livianos",
  81: "chubascos moderados",
  82: "chubascos intensos",
  85: "nevada en chubascos liviana",
  86: "nevada en chubascos intensa",
  95: "tormenta",
  96: "tormenta con granizo",
  99: "tormenta severa con granizo"
};

export type WeatherSummary = {
  temperatureC: number;
  description: string;
  summary: string;
};

export async function fetchWeatherSummary(signal?: AbortSignal): Promise<WeatherSummary> {
  const response = await fetch(WEATHER_URL, { signal: signal ?? AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Weather API respondió HTTP ${response.status}`);
  const payload = (await response.json()) as {
    current?: { temperature_2m?: number; weather_code?: number; wind_speed_10m?: number };
  };
  const temp = payload.current?.temperature_2m;
  if (typeof temp !== "number") throw new Error("Weather API no devolvió temperatura.");
  const code = payload.current?.weather_code ?? -1;
  const description = WMO_DESCRIPTION[code] ?? "clima sin clasificar";
  const rounded = Math.round(temp * 10) / 10;
  return {
    temperatureC: rounded,
    description,
    summary: `${rounded}°C y ${description} (Córdoba Capital)`
  };
}

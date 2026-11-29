import { Router } from "express";
import { fetchWeatherSummary } from "../adapters/weather.js";

export const weatherRouter = Router();

weatherRouter.get("/cordoba", async (_request, response) => {
  try {
    const summary = await fetchWeatherSummary();
    response.json({ ok: true, ...summary });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido del proveedor de clima";
    response.status(502).json({ ok: false, error: "weather_unavailable", message });
  }
});

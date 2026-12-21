import type { DirectionMode, GateType, VehicleType } from "../types/domain";
import type { Locale } from "./i18n";

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function formatLocalDateTime(isoUtc: string | null, locale: Locale = "en"): string {
  if (!isoUtc) {
    return "—";
  }
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return isoUtc;
  }
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatLocalHour(isoUtc: string): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) {
    return isoUtc;
  }
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatGateType(gateType: GateType, locale: Locale = "en"): string {
  if (locale === "id") {
    switch (gateType) {
      case "four_wheeler":
        return "Gerbang Roda 4";
      case "motorcycle":
        return "Gerbang Motor";
      case "mixed":
        return "Gerbang Campuran";
    }
  }
  switch (gateType) {
    case "four_wheeler":
      return "4-Wheeler Gate";
    case "motorcycle":
      return "Motorcycle Gate";
    case "mixed":
      return "Mixed Gate";
  }
}

export function formatDirectionMode(mode: DirectionMode, locale: Locale = "en"): string {
  if (locale === "id") {
    switch (mode) {
      case "in":
        return "Khusus Masuk";
      case "out":
        return "Khusus Keluar";
      case "both":
        return "Dua Arah";
    }
  }
  switch (mode) {
    case "in":
      return "Entry Only";
    case "out":
      return "Exit Only";
    case "both":
      return "Two-Way";
  }
}

export function formatVehicleType(vehicleType: VehicleType, locale: Locale = "en"): string {
  if (locale === "id") {
    return vehicleType === "four_wheeler" ? "Roda 4" : "Motor";
  }
  return vehicleType === "four_wheeler" ? "4-Wheeler" : "Motorcycle";
}

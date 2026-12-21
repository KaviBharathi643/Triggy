import type { Coordinates } from "./cities.js";

export interface EtaSimulatorConfig {
  avgSpeedKmh: number;
  handoffBufferMinutes: number;
}

export const DEFAULT_ETA_SIMULATOR_CONFIG: EtaSimulatorConfig = {
  avgSpeedKmh: 22,
  handoffBufferMinutes: 5,
};

export function resolveEtaConfig(
  overrides?: Partial<EtaSimulatorConfig>
): EtaSimulatorConfig {
  const avgSpeedKmh =
    overrides?.avgSpeedKmh !== undefined &&
    Number.isFinite(overrides.avgSpeedKmh) &&
    overrides.avgSpeedKmh > 0
      ? overrides.avgSpeedKmh
      : DEFAULT_ETA_SIMULATOR_CONFIG.avgSpeedKmh;

  const handoffBufferMinutes =
    overrides?.handoffBufferMinutes !== undefined &&
    Number.isFinite(overrides.handoffBufferMinutes) &&
    overrides.handoffBufferMinutes >= 0
      ? overrides.handoffBufferMinutes
      : DEFAULT_ETA_SIMULATOR_CONFIG.handoffBufferMinutes;

  return { avgSpeedKmh, handoffBufferMinutes };
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Great-circle distance in kilometers using the Haversine formula.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const earthRadiusKm = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function calculateTravelMinutes(
  restaurant: Coordinates,
  destination: Coordinates,
  configOverrides?: Partial<EtaSimulatorConfig>
): { distanceKm: number; travelMinutes: number } {
  const config = resolveEtaConfig(configOverrides);
  const distanceKm = haversineDistanceKm(restaurant, destination);
  const rawTravel =
    Math.round((distanceKm / config.avgSpeedKmh) * 60) +
    config.handoffBufferMinutes;

  return {
    distanceKm: Math.round(distanceKm * 100) / 100,
    travelMinutes: Math.max(config.handoffBufferMinutes, rawTravel),
  };
}

export function calculateOrderEtaMinutes(
  prepMinutesList: readonly number[],
  restaurant: Coordinates,
  destination: Coordinates,
  configOverrides?: Partial<EtaSimulatorConfig>
): {
  prepMinutes: number;
  travelMinutes: number;
  distanceKm: number;
  etaMinutes: number;
} {
  const prepMinutes =
    prepMinutesList.length > 0 ? Math.max(...prepMinutesList) : 0;
  const { distanceKm, travelMinutes } = calculateTravelMinutes(
    restaurant,
    destination,
    configOverrides
  );

  return {
    prepMinutes,
    travelMinutes,
    distanceKm,
    etaMinutes: prepMinutes + travelMinutes,
  };
}

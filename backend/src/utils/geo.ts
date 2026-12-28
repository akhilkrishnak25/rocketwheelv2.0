const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance between two lat/lng coordinates in kilometres.
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

/**
 * Estimate total delivery time in minutes based on vendor prep time and distance.
 */
export function estimateDeliveryMinutes(
  prepTimeMin: number,
  distanceKm: number,
  avgSpeedKmPerHour = 22
): number {
  const travelMin = (distanceKm / avgSpeedKmPerHour) * 60;
  return Math.max(15, Math.round(prepTimeMin + travelMin));
}

/**
 * Calculate shop delivery fee based on vendor base charge and per-km rate.
 */
export function calculateDeliveryCharge(
  distanceKm: number,
  baseCharge = 25,
  perKmRate = 8,
  freeKmThreshold = 2
): number {
  if (distanceKm <= freeKmThreshold) return roundMoney(baseCharge);
  return roundMoney(baseCharge + (distanceKm - freeKmThreshold) * perKmRate);
}

export function roundMoney(amount: number): number {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

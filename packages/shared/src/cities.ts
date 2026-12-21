export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * Mean lat/lng centroids derived directly from the 20 restaurants per city
 * in dataset/twiggy_genie_v1/restaurants.json.
 */
export const DATASET_CITY_CENTROIDS: Record<string, Coordinates> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Pune: { lat: 18.51159, lng: 73.87447 },
};

export function resolveCityCentroid(city: string): Coordinates {
  const normalized = city.trim().toLowerCase();
  for (const [key, coords] of Object.entries(DATASET_CITY_CENTROIDS)) {
    if (key.toLowerCase() === normalized) {
      return coords;
    }
  }
  return DATASET_CITY_CENTROIDS.Bengaluru;
}

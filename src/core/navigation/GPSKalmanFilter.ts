export interface RawGpsInput {
  lat: number;
  lon: number;
  speed?: number;
  heading?: number;
  accuracy: number;
  timestamp: number;
}

export interface FilteredGpsOutput {
  lat: number;
  lon: number;
  speed?: number;
  heading?: number;
}

export class GPSKalmanFilter {
  private lat = 0;
  private lon = 0;
  private variance = -1;
  private timestampMs = 0;
  private readonly minAccuracyM = 4;

  public reset(): void {
    this.variance = -1;
  }

  public process(input: RawGpsInput): FilteredGpsOutput {
    const accuracy = Math.max(input.accuracy || 10, this.minAccuracyM);

    if (this.variance < 0) {
      this.lat = input.lat;
      this.lon = input.lon;
      this.timestampMs = input.timestamp;
      this.variance = accuracy * accuracy;
      return {
        lat: this.lat,
        lon: this.lon,
        speed: input.speed,
        heading: input.heading,
      };
    }

    const dtSec = Math.max(0.1, (input.timestamp - this.timestampMs) / 1000);
    const speedMs = Math.max(1.5, input.speed ?? 12);
    // Ruído de processo adaptado à agilidade de motociclos
    const q = speedMs * 0.85;
    this.variance += dtSec * q * q;
    this.timestampMs = input.timestamp;

    const r = accuracy * accuracy;
    const k = this.variance / (this.variance + r);

    this.lat += k * (input.lat - this.lat);
    this.lon += k * (input.lon - this.lon);
    this.variance *= 1 - k;

    return {
      lat: this.lat,
      lon: this.lon,
      speed: input.speed,
      heading: input.heading,
    };
  }
}

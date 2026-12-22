/**
 * MotoAtlas - Utilitários Geodésicos, Projeção em Polilinhas e Álgebra Angular
 */
class MotoGeoUtils {
  static EARTH_RADIUS_M = 6371000;

  static toRad(deg) {
    return (deg * Math.PI) / 180;
  }

  static toDeg(rad) {
    return (rad * 180) / Math.PI;
  }

  /**
   * Distância Haversine em metros entre dois pontos { lat, lng }.
   */
  static haversineDistance(p1, p2) {
    const dLat = this.toRad(p2.lat - p1.lat);
    const dLng = this.toRad(p2.lng - p1.lng);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(p1.lat)) *
        Math.cos(this.toRad(p2.lat)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    return this.EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /**
   * Azimute inicial (0° a 360°) de p1 para p2.
   */
  static computeBearing(p1, p2) {
    const lat1 = this.toRad(p1.lat);
    const lat2 = this.toRad(p2.lat);
    const dLng = this.toRad(p2.lng - p1.lng);
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x =
      Math.cos(lat1) * Math.sin(lat2) -
      Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    return (this.toDeg(Math.atan2(y, x)) + 360) % 360;
  }

  /**
   * Diferença angular mínima absoluta (0° a 180°) entre dois azimutes.
   */
  static angularDifference(angleA, angleB) {
    const diff = Math.abs(((angleA - angleB + 540) % 360) - 180);
    return diff;
  }

  /**
   * Projeta um ponto P sobre o segmento AB usando projeção plana local (equiretangular).
   * Retorna: { projectedPoint, perpendicularDistM, fractionAlongSegment }
   */
  static projectPointOnSegment(p, a, b) {
    const cosLat = Math.cos(this.toRad((a.lat + b.lat) * 0.5));
    const ax = a.lng * cosLat;
    const ay = a.lat;
    const bx = b.lng * cosLat;
    const by = b.lat;
    const px = p.lng * cosLat;
    const py = p.lat;

    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;

    let t = 0;
    if (abLenSq > 0) {
      t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
      t = Math.max(0, Math.min(1, t));
    }

    const projLng = (ax + t * abx) / cosLat;
    const projLat = ay + t * aby;
    const projectedPoint = { lat: projLat, lng: projLng };
    const perpendicularDistM = this.haversineDistance(p, projectedPoint);

    return {
      projectedPoint,
      perpendicularDistM,
      fractionAlongSegment: t
    };
  }

  /**
   * Projeta um ponto sobre uma polilinha pré-indexada (com distâncias acumuladas).
   * @param {Object} point - { lat, lng }
   * @param {Array} indexedPolyline - Array de { lat, lng, cumDistM, bearing, segmentLengthM, roadMeta }
   */
  static snapToPolyline(point, indexedPolyline) {
    if (!indexedPolyline || indexedPolyline.length < 2) return null;

    let bestMatch = null;
    let minPerpDist = Infinity;

    for (let i = 0; i < indexedPolyline.length - 1; i++) {
      const a = indexedPolyline[i];
      const b = indexedPolyline[i + 1];
      const proj = this.projectPointOnSegment(point, a, b);

      if (proj.perpendicularDistM < minPerpDist) {
        minPerpDist = proj.perpendicularDistM;
        const distAlongRouteM =
          a.cumDistM + proj.fractionAlongSegment * a.segmentLengthM;

        bestMatch = {
          segmentIndex: i,
          snappedPoint: proj.projectedPoint,
          perpendicularDistM: proj.perpendicularDistM,
          distAlongRouteM,
          routeBearing: a.bearing,
          roadMeta: a.roadMeta || {}
        };
      }
    }

    return bestMatch;
  }
}

if (typeof window !== 'undefined') window.MotoGeoUtils = MotoGeoUtils;
if (typeof module !== 'undefined' && module.exports) module.exports = MotoGeoUtils;

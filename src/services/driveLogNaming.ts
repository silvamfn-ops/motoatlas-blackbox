export function getDriveDeviceTag(): string {
  try {
    const custom = localStorage.getItem('motoatlas_device_label')?.trim();
    if (custom) {
      return custom.replace(/[^a-zA-Z0-9-_]/g, '-');
    }
  } catch {
    // ignore storage errors
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/iPhone/i.test(ua)) {
    const w = Math.min(window.screen?.width || 0, window.screen?.height || 0);
    const h = Math.max(window.screen?.width || 0, window.screen?.height || 0);
    if (w === 320 && h === 568) return 'iPhone-5s';
    if (w === 414 && h === 736) return 'iPhone-7Plus';
    return 'iPhone';
  }
  if (/iPad/i.test(ua)) return 'iPad';
  if (/Android/i.test(ua)) {
    const match = ua.match(/Android\s[\d.]+;\s([^;)]+)/i);
    const model = match?.[1]?.trim().replace(/\s+/g, '-');
    return model ? `Android-${model.replace(/[^a-zA-Z0-9-_]/g, '')}` : 'Android';
  }
  return 'Desktop';
}

export function formatDriveDateStamp(isoOrDate?: string | Date): string {
  const d =
    typeof isoOrDate === 'string'
      ? new Date(isoOrDate)
      : isoOrDate instanceof Date
      ? isoOrDate
      : new Date();
  const valid = Number.isFinite(d.getTime()) ? d : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${valid.getFullYear()}-${pad(valid.getMonth() + 1)}-${pad(valid.getDate())}_${pad(
    valid.getHours()
  )}-${pad(valid.getMinutes())}-${pad(valid.getSeconds())}`;
}

export function buildDriveLogTitle(opts: {
  rideId?: string;
  startTime?: string;
  routeMode?: string;
  ext?: 'json' | 'gpx';
}): string {
  const stamp = formatDriveDateStamp(opts.startTime);
  const device = getDriveDeviceTag();
  const modeRaw = (opts.routeMode || 'BlackBox').replace(/[^a-zA-Z0-9-_]/g, '-');
  const ext = opts.ext || 'json';
  const ridePart = opts.rideId ? `_${opts.rideId.replace(/[^a-zA-Z0-9-_]/g, '-')}` : '';
  return `MotoAtlas_${stamp}_${device}_${modeRaw}${ridePart}.${ext}`;
}

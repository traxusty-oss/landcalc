import * as G from './geometry.js';
import { feetPerPx } from './calibration.js';
/** Real-world results. Lengths are null without calibration; area and angles need a closed, valid boundary. */
export function measureParcel(parcel, scale, calibration) {
  const pts = parcel.points, k = feetPerPx(calibration, scale);
  const check = parcel.closed ? G.validatePolygon(pts) : { valid: false, code: 'OPEN' };
  const sidesPx = pts.length > 1 ? G.sideLengths(pts, parcel.closed) : [];
  const sides = k === null ? null : sidesPx.map(v => v * k);
  return {
    check,
    verified: !!calibration?.verified,
    sidesFt: sides,
    perimeterFt: sides && sides.reduce((s, v) => s + v, 0),
    areaSqft: check.valid && k !== null ? Math.abs(G.signedArea(pts)) * k * k : null,
    angles: check.valid ? G.internalAngles(pts) : null
  };
}

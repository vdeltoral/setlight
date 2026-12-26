// The sun and sky outside the windows, in lux and candela per square metre.
import { MathUtils } from "three";
import { rad, deg, temperature, V, Y } from "./setup.js";
const { lerp } = MathUtils;
// Mid-northern latitude on an equinox: sunrise at 6, sunset at 18, noon at 50°.
const LATITUDE = rad(40);
const GROUND = 0.15;
export const SUN_RADIUS = rad(0.2665);

export function sunDirection({ time, facing }) {
  const hour = rad((time / 60 - 12) * 15),
    turn = rad(facing);
  const east = -Math.sin(hour),
    north = -Math.sin(LATITUDE) * Math.cos(hour);
  // The back wall lies toward -z, and x runs clockwise from it.
  return V(
    east * Math.cos(turn) - north * Math.sin(turn),
    Math.cos(LATITUDE) * Math.cos(hour),
    -(north * Math.cos(turn) + east * Math.sin(turn)),
  );
}
export function weather(room) {
  const direction = sunDirection(room),
    up = direction.y,
    altitude = deg(Math.asin(up)),
    cover = room.clouds / 100,
    haze = cover ** 2;
  // Kasten and Czeplak (1980): irradiance by solar height and cloud cover,
  // and the share of it that arrives from the sky instead of the sun.
  const through = 1 - 0.75 * cover ** 3.4,
    global = Math.max(0, 910 * up - 30) * through,
    diffuse = 0.3 + 0.7 * haze;
  const dusk = 400 * Math.exp(0.795 * Math.min(0, altitude)) * through;
  const sky = 120 * global * diffuse + dusk,
    beam = global > 0 ? (105 * global * (1 - diffuse)) / up : 0;
  // Air scatters blue out of a low sun. Kasten and Young (1989) air mass.
  const mass = altitude > 0 ? 1 / (up + 0.50572 * (altitude + 6.07995) ** -1.6364) : 38;
  const kelvin = Math.max(2000, 1e6 / (159 + 17.3 * mass)),
    sun = temperature(kelvin).multiplyScalar(beam),
    tint = temperature(1e6 / lerp(1e6 / 10000, 1e6 / 6700, haze));
  // An overcast sky is three times as bright overhead as at the horizon
  // (CIE). A clear one is darker overhead, and brighter around the sun.
  const gradient = lerp(-0.5, 2, haze),
    horizon = tint.clone().multiplyScalar(sky / (Math.PI * (1 + (2 * gradient) / 3)));
  const ground = tint
    .clone()
    .multiplyScalar(sky)
    .addScaledVector(sun, Math.max(0, up))
    .multiplyScalar(GROUND / Math.PI);
  return {
    direction,
    altitude,
    kelvin,
    sky,
    beam,
    sun,
    tint,
    horizon,
    ground,
    gradient,
    aureole: 0.5 * (1 - haze),
  };
}
// The bays where the line toward the sun leaves the room. A room is convex, so
// it leaves through the ceiling or through one of at most two walls.
export const sunlit = (panels, direction) => panels.filter((w) => w.forward.dot(direction) < -1e-4);
export const sunAxes = (direction) => {
  const forward = direction.clone().negate(),
    right = Y.clone().cross(forward).normalize();
  return { forward, right, up: forward.clone().cross(right) };
};
export const roomSphere = ({ width, length, height }, back) => ({
  center: V(0, height / 2, back + length / 2),
  radius: Math.hypot(width, length, height) / 2,
});
export function clock(minutes) {
  const h = Math.floor(minutes / 60);
  return (h % 12 || 12) + ":" + String(minutes % 60).padStart(2, "0") + (h < 12 ? " AM" : " PM");
}
// Accepts 2:30 pm, 2pm, 14:30 and 14.
export function parseClock(text) {
  const [, h, m = "0", half] = /^\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:([ap])\.?m?\.?)?\s*$/i.exec(text) || [];
  if (h === undefined || +m > 59 || +h > (half ? 12 : 23) || (half && +h === 0)) return NaN;
  return (half ? (+h % 12) + (half.toLowerCase() === "p" ? 12 : 0) : +h) * 60 + +m;
}

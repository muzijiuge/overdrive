// Routes here are steering hints for synthetic clients only. Registration,
// route selection, collisions and arrival are handled by the ordinary server.
import { places, dist } from "../packages/map-data/index.ts";
import { wrap, speed } from "../packages/physics/index.ts";

export const waveTicks = 90 * 60;
export const startFor = (i) => (i < 8 ? 7 : 3);
const bends = {
  "3-5": [
    [-419, 12],
    [-419, -222],
  ],
  "3-7": [
    [486, 12],
    [486, -406],
  ],
  "3-6": [[170, 12]],
  "7-11": [
    [970, -406],
    [970, -851],
  ],
  "7-6": [
    [310, -406],
    [310, -620],
  ],
  "7-3": [
    [486, -406],
    [486, 12],
  ],
};
function aim(c, x, y, limit) {
  const error = wrap(Math.atan2(y - c.y, x - c.x) - c.a - c.steer * 0.16);
  const turn = error < -0.07 ? 4 : error > 0.07 ? 8 : 0;
  const v = speed(c);
  const target = Math.min(
    limit,
    Math.abs(error) > 0.48 ? 7 : Math.abs(error) > 0.22 ? 15 : 55,
  );
  return turn | (v < target ? 1 : v > target + 1 ? 2 : 0);
}

export function drive(peer, state, tick) {
  const { i, send } = peer;
  const { me: c, race, law } = state;
  const t = tick % waveTicks;
  if (i < 16) {
    const start = startFor(i),
      dir = start === 7 ? -1 : 1;
    const line = places[start];
    if (t >= waveTicks - 180) {
      if (race && !peer.leaving) {
        send({ kind: "leave" });
        peer.leaving = true;
      }
      return 0;
    }
    if (!race) {
      if (peer.started || law) return 0;
      if (dist(c, line) < 10.8 && tick - peer.joined > 15) {
        send({ kind: "join" });
        peer.joined = tick;
      }
    } else if (race.phase === "竞速" || race.phase === "发车") {
      peer.started = true;
      const goal = places[race.end];
      const turns = bends[race.start + "-" + race.end] ?? [];
      const turn = turns[peer.bend];
      if (turn) {
        const [x, y] = turn;
        const d = Math.hypot(c.x - x, c.y - y);
        if (d < 6) peer.bend++;
        else return aim(c, x, y, Math.min(37, Math.sqrt(55 + 15 * (d - 6))));
      }
      return aim(c, goal.x, goal.y, 48);
    }
    // Two files of four stop within the gathering zone, without using reset.
    const stop = line.x + dir * (7 - Math.floor((i % 8) / 2) * 5.6);
    const gap = (stop - c.x) * dir;
    if (gap < 1) return speed(c) > 1.2 ? 2 : 0;
    return aim(
      c,
      stop,
      line.y + (i % 2 ? 2 : -2),
      Math.min(10, Math.sqrt(15 * gap)),
    );
  }
  if (i < 20) {
    if (!law) return 0;
    const pace = [8, 23, 39, 13][i - 16];
    const y = [12, -406, -620, -1010][i - 16];
    return aim(c, c.x + Math.max(8, Math.abs(c.vx) * 0.6), y + 1.9, pace);
  }
  // Low-speed crossing traffic, braking, turning and headlights.
  const phase = (Math.floor(tick / 4) + i * 7) % 64;
  return (
    (phase < 15 ? 1 : phase < 28 ? 2 : phase < 44 ? 16 : 0) |
    (phase < 28 ? (i % 2 ? 4 : 8) : 0) |
    (phase % 22 < 3 ? 64 : 0)
  );
}

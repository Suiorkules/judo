// Every timed effect and sound comes from this one list, derived from the
// animation itself (blade contacts, foot plants, blade speed).
import { CLASHES, FIGHTERS } from './choreography.js';
import { contacts, fightAtFrame, timing, FRAMES } from './fight.js';
import { V } from './math.js';

export function buildEvents() {
  const hits = contacts().map((c) => ({ ...c, point: c.point }));

  const steps = [];
  for (const who of ['A', 'B'])
    for (const side of ['L', 'R']) {
      FIGHTERS[who].feet[side].forEach((p, i) => {
        if (i === 0 || p.from < -6 || p.from > FRAMES - 1) return;
        const prev = FIGHTERS[who].feet[side][i - 1];
        const travel = Math.hypot(p.x - prev.x, p.z - prev.z);
        const air = p.from - prev.to;
        const strength = Math.min(1.2, 0.25 + (travel / Math.max(1.5, air)) * 2.2);
        steps.push({ frame: p.from, who, side, point: V(p.x, 0, p.z), strength, running: p.from <= 16 });
      });
    }
  steps.sort((a, b) => a.frame - b.frame);

  // blade tip speed -> whooshes
  const swings = [];
  for (const who of ['A', 'B']) {
    const speed = [];
    for (let f = 0; f < FRAMES; f++) {
      const a = fightAtFrame(f - 0.5)[who].sword.tip;
      const b = fightAtFrame(f + 0.5)[who].sword.tip;
      speed.push(a.distanceTo(b) * 30);
    }
    let last = -9;
    for (let f = 1; f < FRAMES - 1; f++) {
      if (speed[f] > 5.5 && speed[f] >= speed[f - 1] && speed[f] >= speed[f + 1] && f - last > 4) {
        swings.push({ frame: f, who, speed: speed[f], point: fightAtFrame(f)[who].sword.tip.clone() });
        last = f;
      }
    }
  }

  const impacts = [
    { frame: 146, point: V(3.05, 0, 0.2), strength: 1 }, // knee hits the ground
  ];
  return { hits, steps, swings, impacts, clashes: CLASHES, timing };
}

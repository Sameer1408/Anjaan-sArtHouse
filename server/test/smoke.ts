// Talks to a running server (npm run dev) like real browsers would. Usage: npm test  [URL defaults to http://localhost:2567]
import { Client, Room } from "colyseus.js";

const URL = process.env.URL || "http://localhost:2567";
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (ok: boolean, what: string) => { console.log((ok ? "  ok   " : "  FAIL ") + what); if (!ok) failed++ };

type Got = { hello?: any; joins: any[]; leaves: string[]; snaps: any[][]; left?: number };
async function visitor(opts: any): Promise<{ room: Room; got: Got }> {
  const room = await new Client(URL).joinOrCreate("gallery", opts);
  const got: Got = { joins: [], leaves: [], snaps: [] };
  room.onMessage("hello", m => got.hello = m);
  room.onMessage("join", m => got.joins.push(m));
  room.onMessage("leave", m => got.leaves.push(m));
  room.onMessage("s", m => got.snaps.push(m));
  room.onLeave(code => got.left = code);
  return { room, got };
}

(async () => {
  console.log("Two visitors");
  const A = await visitor({ name: "  Asha  ", x: 1, z: 2, yaw: .5 }); await sleep(200);
  const B = await visitor({ name: "f*ck", x: 3, z: 4, yaw: 0 }); await sleep(300);
  check(A.got.hello?.all?.length === 0, "first visitor arrives to an empty gallery");
  const seenA = B.got.hello?.all?.[0];
  check(seenA?.[0] === A.room.sessionId && seenA[1] === 100 && seenA[2] === 200 && seenA[3] === 500 && seenA[4] === 0 && seenA[5] === "Asha", "second visitor sees the first one where she stands (on the ground floor), named Asha (spaces trimmed)");
  check(A.got.joins[0]?.[0] === B.room.sessionId && A.got.joins[0]?.[5] === "", "the first sees the second arrive; a rude name becomes anonymous");

  console.log("Moving");
  A.room.send("p", [5.25, -7.5, 1.234]); await sleep(300);
  const mine = B.got.snaps.flat().find((e: any) => e[0] === A.room.sessionId);
  check(!!mine && mine[1] === 525 && mine[2] === -750 && mine[3] === 1234 && mine[4] === 0, "a move reaches the other visitor within one batch (an older page that sends no height stays on the ground floor)");
  A.room.send("p", [5.25, -7.5, 1.234, 6]); await sleep(300);
  const up = B.got.snaps.flat().reverse().find((e: any) => e[0] === A.room.sessionId);
  check(up?.[4] === 600, "going upstairs: the floor height (6 m) reaches the others");
  const before = B.got.snaps.length;
  A.room.send("p", ["x", NaN, 1]); A.room.send("p", "garbage"); A.room.send("chat", "hello"); await sleep(300);
  check(B.got.snaps.length === before, "nonsense messages are ignored");
  A.room.send("p", [1e9, -1e9, 0]); await sleep(300);
  const far = B.got.snaps.flat().reverse().find((e: any) => e[0] === A.room.sessionId);
  check(far?.[1] === 30000 && far?.[2] === -30000, "positions far outside the world are pulled back to its edge");

  console.log("Leaving");
  await B.room.leave(); await sleep(300);
  check(A.got.leaves.includes(B.room.sessionId), "the others see a visitor leave");

  console.log("Flood protection");
  const C = await visitor({ name: "Flood" }); await sleep(200);
  for (let i = 0; i < 80; i++) C.room.send("p", [i / 10, 0, 0]);
  await sleep(600);
  check(C.got.left === 4001, "a client sending far too fast is disconnected");

  console.log("A full gallery opens a second copy");
  const crowd = [];
  for (let i = 0; i < 31; i++) crowd.push(await visitor({ name: "V" }));
  const ids = new Set(crowd.map(v => v.room.roomId).concat(A.room.roomId));
  check(ids.size === 2, `31 more visitors are split across ${ids.size} copies (30 per copy)`);
  await Promise.all(crowd.map(v => v.room.leave())); await A.room.leave(); await sleep(300);

  console.log("Load: 100 visitors walking for 5 seconds");
  const many = await Promise.all(Array.from({ length: 100 }, (_, i) => visitor({ name: "Walker", x: i % 20, z: 0 })));
  const t0 = Date.now();
  const walk = setInterval(() => many.forEach((v, i) => v.room.send("p", [i % 20 + Math.sin((Date.now() - t0) / 500), (Date.now() - t0) / 1000, 0])), 100);
  await sleep(5000); clearInterval(walk); await sleep(300);
  const rooms = new Set(many.map(v => v.room.roomId)).size;
  const perSec = many.map(v => v.got.snaps.length / 5);
  const stillIn = many.filter(v => v.got.left === undefined).length;
  check(rooms === 4, `100 visitors share ${rooms} gallery copies`);
  check(stillIn === 100, `${stillIn}/100 stayed connected`);
  check(Math.min(...perSec) >= 8, `every visitor got ${Math.min(...perSec).toFixed(1)}–${Math.max(...perSec).toFixed(1)} position batches a second (target 10)`);
  await Promise.all(many.map(v => v.room.leave()));

  console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });

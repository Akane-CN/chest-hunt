// Collectors (96x96) and Wardens (128x128). Same language as the Lighthouse
// Deacon in assets.ts: near-black silhouettes with a soot-grey outline, a rim
// of coloured light from one source, and a few coloured details.
import { prng } from "./assets.ts";
import { type C, Img, glow, sprite } from "./raster.ts";

/**
 * Lights the edge of a silhouette that faces a light source: every body pixel
 * whose neighbour towards the light is empty gets the rim colour.
 */
function rimLight(img: Img, body: Img, lx: number, ly: number, near: C, far: C, reach: number, only?: (x: number, y: number) => boolean) {
  for (let y = 0; y < body.h; y++)
    for (let x = 0; x < body.w; x++) {
      if (!body.get(x, y)) continue;
      if (only && !only(x, y)) continue;
      const dx = lx - x;
      const dy = ly - y;
      const d = Math.hypot(dx, dy);
      if (d > reach) continue;
      const sx = Math.abs(dx) > d * 0.38 ? Math.sign(dx) : 0;
      const sy = Math.abs(dy) > d * 0.38 ? Math.sign(dy) : 0;
      if (!body.get(x + sx, y + sy)) img.set(x, y, d < reach * 0.55 ? near : far);
    }
}

/** Blits a black body with a grey outline (the Deacon's treatment). */
function silhouette(img: Img, body: Img) {
  const rim = body.clone();
  rim.outline("g");
  img.blit(rim, 0, 0);
  img.blit(body, 0, 0);
}

function sootSpecks(img: Img, body: Img, seed: number, n: number, c: C = "g") {
  const r = prng(seed);
  for (let k = 0; k < n; k++) {
    const x = Math.floor(r() * body.w);
    const y = Math.floor(r() * body.h);
    if (body.get(x, y) && img.get(x, y) === "k") img.set(x, y, c);
  }
}

// ------------------------------------------------------- Minor Collector

/** A gaunt bailiff in a stovepipe hat, reading your name from his ledger. */
export function minorCollector(): Img {
  const W = 96;
  const img = new Img(W, W);
  // the ledger's own faint glow
  glow(img, 27, 52, 16, ["w", "p"], 3, 2);
  const body = new Img(W, W);
  // stovepipe hat
  body.poly([[41, 3], [55, 2], [56, 19], [42, 20]], "k");
  body.rect(35, 19, 27, 3, "k");
  // head and high collar
  body.ellipse(48, 27, 7, 7, "k");
  body.poly([[40, 30], [56, 30], [58, 37], [38, 37]], "k");
  // frock coat with tails
  body.poly([[37, 35], [59, 35], [63, 48], [64, 70], [68, 90], [58, 88], [48, 92], [38, 88], [28, 90], [32, 70], [33, 48]], "k");
  // legs and boots
  body.rect(41, 86, 4, 8, "k");
  body.rect(51, 86, 4, 8, "k");
  body.rect(38, 92, 8, 3, "k");
  body.rect(51, 92, 9, 3, "k");
  // left arm (viewer's left) bent up to hold the ledger
  body.poly([[37, 37], [33, 40], [28, 54], [34, 57], [38, 46]], "k");
  // right arm down, a quill in hand
  body.poly([[58, 37], [63, 42], [66, 60], [62, 62], [59, 46]], "k");
  silhouette(img, body);
  // cold moonlight from the upper right
  rimLight(img, body, 92, 6, "s", "m", 90);
  // hat band and the glint of eyes under the brim
  img.rect(42, 16, 14, 2, "w");
  img.rect(44, 25, 2, 1, "s");
  img.rect(50, 25, 2, 1, "s");
  img.set(44, 25, "h");
  // watch chain and buttons
  for (let k = 0; k < 5; k++) img.set(46 + k * 2, 52 + (k % 2), "b");
  for (let y = 42; y < 82; y += 7) img.set(48, y, "w");
  // papers sticking out of a pocket
  img.poly([[53, 64], [59, 61], [60, 66], [55, 68]], "p");
  img.poly([[55, 66], [61, 64], [61, 68], [56, 70]], "h");
  img.line(55, 66, 59, 64, "w");
  // the open ledger
  const book = new Img(W, W);
  book.poly([[16, 46], [27, 48], [27, 58], [16, 56]], "p");
  book.poly([[27, 48], [37, 45], [37, 55], [27, 58]], "h");
  book.line(27, 48, 27, 58, "w");
  book.poly([[15, 56], [27, 59], [38, 55], [38, 57], [27, 60], [15, 58]], "r");
  book.outline("k");
  img.blit(book, 0, 0);
  for (let k = 0; k < 3; k++) {
    img.line(18, 49 + k * 2, 25, 51 + k * 2, "w");
    img.line(29, 50 + k * 2, 35, 48 + k * 2, "w");
  }
  img.line(29, 54, 33, 53, "r");
  // hand on the ledger and the quill
  img.rect(31, 54, 3, 3, "w");
  img.line(64, 62, 72, 48, "h");
  img.line(65, 62, 73, 49, "s");
  img.line(70, 50, 74, 46, "h");
  img.set(63, 63, "k");
  return img;
}

// ------------------------------------------------------- Major Collector

/** A hulking, soot-caked enforcer with a chain and padlock and a pipe that never goes out. */
export function majorCollector(): Img {
  const W = 96;
  const img = new Img(W, W);
  const body = new Img(W, W);
  // bowler hat, small on the great body
  body.ellipse(48, 10, 9, 7, "k");
  body.rect(36, 13, 25, 3, "k");
  // head on a bull neck
  body.ellipse(48, 22, 9, 8, "k");
  body.rect(40, 24, 17, 8, "k");
  // torso
  body.poly([[30, 29], [66, 29], [76, 38], [74, 62], [70, 90], [26, 90], [22, 62], [20, 38]], "k");
  // boots apart
  body.rect(29, 86, 15, 9, "k");
  body.rect(52, 86, 15, 9, "k");
  silhouette(img, body);
  rimLight(img, body, 4, -6, "s", "m", 64);
  sootSpecks(img, body, 9, 90, "g");
  // the gap between the legs
  img.rect(45, 82, 6, 8, "g");
  img.dither(45, 82, 6, 8, null, "k", 8);
  img.rect(44, 82, 1, 9, "g");
  img.rect(51, 82, 1, 9, "g");
  // leather apron with straps and brass buckles
  img.poly([[34, 46], [62, 46], [64, 84], [32, 84]], "w");
  img.dither(32, 46, 33, 39, null, "k", 7, (x, y) => img.get(x, y) === "w");
  img.line(36, 30, 36, 46, "w");
  img.line(60, 30, 60, 46, "w");
  for (const x of [35, 59]) {
    img.rect(x, 44, 3, 3, "b");
    img.set(x, 44, "p");
  }
  img.rect(40, 60, 16, 1, "k");
  img.rect(40, 66, 10, 1, "k");
  // arms as a separate layer so the outline parts them from the body
  const arms = new Img(W, W);
  arms.poly([[24, 32], [12, 42], [6, 64], [17, 67], [22, 48], [28, 40]], "k");
  arms.poly([[72, 32], [84, 42], [90, 64], [79, 67], [74, 48], [68, 40]], "k");
  arms.ellipse(12, 70, 7.5, 6.5, "k");
  arms.ellipse(84, 70, 7.5, 6.5, "k");
  const armRim = arms.clone();
  armRim.outline("g");
  img.blit(armRim, 0, 0);
  img.blit(arms, 0, 0);
  rimLight(img, arms, 4, -6, "s", "m", 70);
  sootSpecks(img, arms, 12, 30, "g");
  // knuckles
  for (const x of [8, 11, 14]) img.set(x, 66, "g");
  for (const x of [81, 84, 87]) img.set(x, 66, "g");
  // face in soot: two coal-red eyes and a short pipe with a live ember
  img.dither(40, 16, 17, 12, null, "g", 4, (x, y) => body.get(x, y) === "k" && Math.hypot(x - 48, y - 22) < 8);
  img.rect(43, 19, 3, 2, "r");
  img.rect(51, 19, 3, 2, "r");
  img.set(44, 19, "o");
  img.set(52, 19, "o");
  img.rect(38, 12, 21, 1, "w");
  img.line(50, 26, 57, 28, "w");
  img.rect(57, 25, 3, 4, "w");
  img.rect(57, 25, 3, 1, "o");
  img.set(58, 24, "p");
  for (const [x, y] of [[59, 21], [61, 18], [60, 15], [62, 12]]) img.set(x, y, "s");
  // the chain from the right fist to a padlock on the ground
  for (let k = 0; k < 11; k++) {
    const x = 86 + Math.round(Math.sin(k / 2) * 1.5);
    const y = 76 + k * 1.5;
    if (k % 2) img.rect(x, y, 2, 1, "s");
    else img.rect(x, y, 1, 2, "s");
  }
  const lock = sprite([
    "..kkkk..",
    ".ksggsk.",
    ".kk..kk.",
    "kbbbbbbk",
    "kbppbbwk",
    "kbbkkbwk",
    "kbbkbbwk",
    "kwwwwwwk",
    ".kkkkkk.",
  ]);
  img.blit(lock, 82, 87);
  // smoke curling off the shoulders
  for (const [x, y, rad] of [[24, 24, 4], [19, 17, 3.5], [23, 9, 3], [72, 24, 4], [77, 16, 3.5]] as const)
    img.dither(x - 5, y - 5, 11, 11, null, "g", 9, (X, Y) => Math.hypot(X + 0.5 - x, Y + 0.5 - y) < rad && !img.get(X, Y));
  return img;
}

// ------------------------------------------------------ Brass Councillor

function gearRing(img: Img, cx: number, cy: number, r0: number, r1: number, teeth: number, c: C, level: number) {
  img.dither(cx - r1 - 4, cy - r1 - 4, (r1 + 4) * 2, (r1 + 4) * 2, null, c, level, (x, y) => {
    const dx = x + 0.5 - cx;
    const dy = y + 0.5 - cy;
    const d = Math.hypot(dx, dy);
    if (d >= r0 && d <= r1) return true;
    if (d > r1 && d <= r1 + 4) {
      const a = Math.atan2(dy, dx);
      const t = ((a / (Math.PI * 2)) * teeth + teeth) % 1;
      return t < 0.42;
    }
    return false;
  });
}

/** A portly orator of the City Council whose arms were long ago replaced with brass. */
export function brassCouncillor(): Img {
  const W = 128;
  const img = new Img(W, W);
  // the great cog of office turning behind him
  gearRing(img, 64, 50, 34, 40, 16, "w", 9);
  gearRing(img, 64, 50, 36, 38, 16, "b", 5);
  glow(img, 64, 46, 30, ["w", "w", "b"], 3, 2);
  const body = new Img(W, W);
  // top hat
  body.poly([[53, 6], [75, 6], [74, 26], [54, 26]], "k");
  body.rect(48, 25, 32, 4, "k");
  // head with muttonchops
  body.ellipse(64, 36, 11, 10, "k");
  // portly body in a frock coat
  body.poly([[46, 46], [82, 46], [92, 60], [96, 84], [92, 106], [100, 124], [28, 124], [36, 106], [32, 84], [36, 60]], "k");
  body.ellipse(64, 86, 30, 26, "k");
  silhouette(img, body);
  rimLight(img, body, 64, 0, "b", "w", 70, (x, y) => y < 70);
  // hat band with a small cog badge
  img.rect(54, 22, 20, 3, "w");
  img.ellipse(64, 23.5, 2.6, 2.6, "b");
  img.set(64, 23, "k");
  // face: whiskers in shadow, a monocle catching the light
  img.dither(53, 30, 22, 16, null, "g", 3, (x, y) => body.get(x, y) === "k" && Math.hypot(x - 64, y - 36) < 10);
  img.ring(69.5, 34.5, 2.2, 3.3, "b");
  img.set(69, 34, "h");
  img.rect(57, 34, 3, 1, "s");
  img.line(72, 37, 76, 50, "b");
  // grey muttonchops and moustache
  img.rect(59, 40, 11, 1, "s");
  img.rect(58, 41, 4, 1, "s");
  img.rect(67, 41, 4, 1, "s");
  img.rect(54, 36, 2, 6, "g");
  img.rect(73, 36, 2, 6, "g");
  // waistcoat, red sash of office and medals
  img.poly([[58, 46], [70, 46], [74, 104], [54, 104]], "g");
  img.dither(54, 46, 21, 58, null, "k", 6, (x, y) => img.get(x, y) === "g");
  for (let k = 0; k < 5; k++) img.line(47 + k, 50, 79 + k, 98, "r");
  img.line(46, 50, 78, 98, "w");
  for (const [x, y] of [[52, 62], [56, 66]]) {
    img.rect(x, y, 3, 4, "b");
    img.set(x + 1, y - 1, "r");
    img.set(x, y, "p");
  }
  for (let y = 70; y < 100; y += 8) img.set(64, y, "b");
  // brass arms: segmented, riveted, with gear joints
  const arms = new Img(W, W);
  const seg = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
    const ox = Math.cos(a) * w;
    const oy = Math.sin(a) * w;
    arms.poly([[x0 + ox, y0 + oy], [x1 + ox, y1 + oy], [x1 - ox, y1 - oy], [x0 - ox, y0 - oy]], "b");
  };
  // raised right arm (viewer's left), mid-speech
  seg(42, 52, 26, 70, 4);
  seg(26, 70, 18, 46, 3.5);
  // left arm resting on the belly, holding a rolled bill
  seg(86, 52, 96, 76, 4);
  seg(96, 76, 80, 88, 3.5);
  for (const [x, y] of [[42, 52], [26, 70], [86, 52], [96, 76]]) arms.ellipse(x, y, 5, 5, "b");
  arms.dither(0, 0, W, W, null, "w", 8, (x, y) => arms.get(x, y) === "b" && (x + y) % 9 > 4);
  arms.outline("k");
  img.blit(arms, 0, 0);
  for (const [x, y] of [[42, 52], [26, 70], [86, 52], [96, 76]]) {
    img.ring(x, y, 2, 3.4, "w");
    img.set(x - 1, y - 1, "p");
    img.set(x, y, "k");
  }
  // brass hands: an open palm raised, and the bill
  const palm = sprite([
    "..k.k.k...",
    ".kbkbkbk..",
    ".kbkbkbk.k",
    ".kbkbkbkkb",
    ".kbbbbbbbk",
    ".kpbbbbbk.",
    ".kbbbbbbk.",
    "..kbbbbk..",
    "...kbbk...",
    "....kk....",
  ]);
  img.blit(palm, 12, 34);
  img.rect(70, 84, 12, 6, "p");
  img.frame(70, 84, 12, 6, "k");
  img.rect(71, 85, 10, 1, "h");
  img.rect(80, 85, 1, 4, "r");
  // steam from the joints
  for (const [x, y, rad] of [[30, 64, 3], [33, 59, 2.5], [100, 70, 3], [103, 64, 2.5]] as const)
    img.dither(x - 4, y - 4, 9, 9, null, "s", 7, (X, Y) => Math.hypot(X + 0.5 - x, Y + 0.5 - y) < rad && !img.get(X, Y));
  return img;
}

// ----------------------------------------------------- Midnight Inspector

/** A very tall officer whose right eye is a burning lantern; he holds out a watch at midnight. */
export function midnightInspector(): Img {
  const W = 128;
  const img = new Img(W, W);
  // the lantern-eye's glare and the watch's cold glow
  glow(img, 71, 23, 20, ["w", "w", "o", "p"], 4, 2);
  glow(img, 108, 70, 14, ["m", "m", "s"], 3, 2);
  const body = new Img(W, W);
  // peaked cap
  body.poly([[52, 8], [78, 6], [80, 14], [50, 15]], "k");
  body.poly([[56, 14], [84, 14], [86, 18], [58, 18]], "k");
  // long narrow head
  body.ellipse(66, 24, 8, 9, "k");
  // high collar and greatcoat, nipped at the belt, flaring to the ground
  body.poly([[56, 30], [76, 30], [80, 38], [52, 38]], "k");
  body.poly([[50, 36], [82, 36], [84, 52], [80, 86], [94, 126], [38, 126], [52, 86], [48, 52]], "k");
  // cape over the shoulders
  body.poly([[48, 36], [84, 36], [90, 56], [66, 60], [42, 56]], "k");
  // the other arm behind the back, only the elbow shows
  body.poly([[46, 44], [40, 60], [46, 74], [50, 60]], "k");
  silhouette(img, body);
  rimLight(img, body, 70, 22, "o", "w", 40);
  rimLight(img, body, 116, 64, "s", "m", 40, (x, y) => y > 30);
  // coat skirt split below the belt
  img.line(66, 88, 66, 126, "g");
  img.line(67, 100, 70, 126, "g");
  // the arm held out with the watch, its own layer so it reads against the coat
  const arm = new Img(W, W);
  arm.poly([[78, 40], [86, 40], [100, 50], [108, 52], [108, 57], [98, 56], [82, 50]], "k");
  arm.rect(106, 51, 4, 6, "k");
  const armRim = arm.clone();
  armRim.outline("g");
  img.blit(armRim, 0, 0);
  img.blit(arm, 0, 0);
  rimLight(img, arm, 110, 80, "s", "m", 40);
  img.rect(104, 51, 1, 6, "b");
  // cap badge and peak
  img.rect(63, 9, 5, 4, "b");
  img.set(65, 10, "p");
  img.rect(56, 15, 28, 1, "g");
  // the lantern-eye: a brass-caged lens burning in the socket
  img.rect(68, 20, 7, 7, "b");
  img.rect(69, 21, 5, 5, "o");
  img.rect(70, 22, 3, 3, "p");
  img.set(71, 23, "h");
  img.frame(68, 20, 7, 7, "k");
  img.set(71, 20, "b");
  img.set(71, 26, "b");
  // the other eye: a pale slit
  img.rect(60, 23, 3, 1, "s");
  // a beam from the lantern-eye, falling forward
  for (let k = 0; k < 4; k++) img.dither(76, 16 + k, 30, 1, null, "o", 5 - k, (x) => x > 76 + k * 2);
  // double row of brass buttons and a belt
  for (let y = 66; y < 110; y += 8) {
    img.set(60, y, "b");
    img.set(72, y + 1, "b");
  }
  img.rect(50, 84, 36, 2, "g");
  img.rect(64, 84, 4, 2, "b");
  // epaulettes
  img.rect(46, 38, 8, 2, "b");
  img.rect(78, 38, 8, 2, "b");
  for (let x = 46; x < 54; x += 2) img.set(x, 40, "b");
  for (let x = 78; x < 86; x += 2) img.set(x, 40, "b");
  // the pocket watch on its chain, hands at midnight
  for (let k = 0; k < 6; k++) img.set(108 + (k % 2), 57 + k, "b");
  const watch = sprite([
    "...kbk...",
    "..kkkkk..",
    ".khhhhhk.",
    "khhhkhhhk",
    "khhhkhhsk",
    "khhhkhhsk",
    "khhhhhssk",
    ".khhsssk.",
    "..kkkkk..",
  ]);
  img.blit(watch, 104, 63);
  // long shadow of the coat on the ground
  img.dither(30, 124, 74, 4, null, "k", 8, (x, y) => !img.get(x, y));
  return img;
}

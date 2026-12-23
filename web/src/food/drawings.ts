/* FORAGE food drawings. Original SVG, one set of rules:
   - 96 x 96 grid, everything stands on y = 90 (the shelf)
   - flat shapes, no outlines, light from the top left: a darker right side and one pale highlight
   - `top` is where the food starts, so a level is measured on the food, not on the empty box above it */
type Point = [number, number];
type Curve = [Point, Point, Point, Point];
type Spot = [x: number, y: number, colour: string];
const p = (d: string, c: string, o?: number) =>`<path d="${d}" fill="${c}"${o ? ` opacity="${o}"` : ""}/>`;
const line = (d: string, c: string, w = 2) =>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const r = (x: number, y: number, w: number, h: number, rx: number, c: string, o?: number) =>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${c}"${o ? ` opacity="${o}"` : ""}/>`;
const e = (cx: number, cy: number, rx: number, ry: number, c: string, rot?: number, o?: number) =>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${c}"${rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ""}${o ? ` opacity="${o}"` : ""}/>`;
const c = (cx: number, cy: number, rad: number, col: string, o?: number) =>e(cx, cy, rad, rad, col, 0, o);
const at = (x: number, y: number, rot: number, s: number, body: string) =>`<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${body}</g>`;
const SH = "#12241A";                                                  // the shade colour, always at low opacity
const shine = (x: number, y: number, rx: number, ry: number, rot: number) =>e(x, y, rx, ry, "#fff", rot, 0.45);
/** a ball: base, the shaded right side, a highlight */
const ball = (x: number, y: number, rad: number, col: string) =>c(x, y, rad, col)
  + p(`M${x + rad * .28} ${y - rad * .96}A${rad} ${rad} 0 0 1 ${x - rad * .1} ${y + rad * .995}A${rad * 1.18} ${rad * 1.18} 0 0 0 ${x + rad * .28} ${y - rad * .96}Z`, SH, 0.13)
  + shine(x - rad * .42, y - rad * .42, rad * .2, rad * .3, 38);
/** the part of a curve between t0 and t1, so a shaded side follows the food's own edge exactly */
function seg(whole: Curve, t0: number, t1: number): { from: string; curve: string } {
  const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const cut = ([a, b, c1, d]: Curve, t: number): [Curve, Curve] => {
    const ab = mix(a, b, t), bc = mix(b, c1, t), cd = mix(c1, d, t), x = mix(ab, bc, t), y = mix(bc, cd, t), m = mix(x, y, t);
    return [[a, ab, x, m], [m, y, cd, d]];
  };
  const [, right] = cut(whole, t0), [q] = cut(right, t1 >= 1 ? 1 : (t1 - t0) / (1 - t0));
  const n = (point: Point) => point.map((v) => v.toFixed(2)).join(" ");
  return { from: n(q[0]), curve: `C${n(q[1])} ${n(q[2])} ${n(q[3])}` };
}
const side = (whole: Curve, t: number, rest: string) => { const q = seg(whole, t, 1); return p(`M${q.from}${q.curve}${rest}`, SH, 0.12); };
/** a leaf growing up from (0,0) */
const leaf = (len: number, w: number, col: string, vein: string) =>p(`M0 0C${w} ${-len * .2} ${w * 1.05} ${-len * .72} 0 ${-len}C${-w * 1.05} ${-len * .72} ${-w} ${-len * .2} 0 0Z`, col)
  + p(`M0 0C${w} ${-len * .2} ${w * 1.05} ${-len * .72} 0 ${-len}Z`, SH, 0.1) + line(`M0 0V${-len * .78}`, vein, 1.8);
const egg = (x: number, y: number, w: number, h: number, col: string) =>p(`M${x} ${y - h}C${x + w * .36} ${y - h} ${x + w / 2} ${y - h * .56} ${x + w / 2} ${y - h * .36}A${w / 2} ${h * .36} 0 0 1 ${x - w / 2} ${y - h * .36}C${x - w / 2} ${y - h * .56} ${x - w * .36} ${y - h} ${x} ${y - h}Z`, col)
  + shine(x - w * .17, y - h * .62, w * .09, h * .13, 24);
const ear = (x: number, y: number, col: string) =>line(`M${x} ${y}V${y - 26}`, col, 2) + [0, 7, 14].map((i) => e(x - 5, y - 10 - i, 2.7, 5, col, -32) + e(x + 5, y - 10 - i, 2.7, 5, col, 32)).join("") + e(x, y - 32, 2.7, 5, col);
/** a glass jar with something in it */
const jar = (lid: string, lidDark: string, fill: string, inside: string) =>r(20, 28, 56, 62, 11, "#CFE3E4") + p("M25 40H71V79Q71 85 65 85H31Q25 85 25 79Z", fill) + inside
  + p("M62 28H65Q76 28 76 39V79Q76 90 65 90H58Q67 84 66 72V40Q66 32 62 28Z", SH, 0.1) + r(28, 36, 4.5, 38, 2.2, "#fff", 0.6)
  + r(22, 16, 52, 14, 4, lid) + p("M62 16H70Q74 16 74 20V26Q74 30 70 30H62Z", lidDark);
const dots = (list: number[][], col: string, rx = 2.4, ry = 1.7) =>list.map(([x, y, rot = 0]) => e(x, y, rx, ry, col, rot)).join("");

const G = "#3E9B47", GD = "#2C7A38", GL = "#7DBF5A", STEM = "#A9CF7C";

/** Each drawing: [where the food starts, its shapes]. */
export const DRAW: Record<string, [number, string]> = {
  // ---- dairy -------------------------------------------------------------------------------------------------
  milk: [12, p("M27 16H69L68 23Q74 54 69 83L70 90H26L27 83Q22 54 28 23Z", "#DCEBF7") + p("M25.500 38Q36 30 48 38T70.500 38Q72.500 62 69 83L70 90H26L27 83Q23.500 62 25.500 38Z", "#3F8FD2")
    + p("M48 47C54.500 56 58 60 58 65A10 10 0 0 1 38 65C38 60 41.500 56 48 47Z", "#F7FBFE") + p("M61 23H68Q74 54 69 83H61Q67 54 61 23Z", SH, 0.13)
    + r(25, 12, 46, 6, 1.500, "#2F75B2") + r(25, 85, 46, 5, 1.500, "#2F75B2") + shine(32, 48, 2.400, 9, 4)],
  curd: [25, p("M24 40Q30 25 48 25T72 40Z", "#F4F0DF") + p("M36 32Q44 27 54 31Q46 32 42 36Z", "#fff") + p("M20 44H76Q86 56 81 71Q74 90 48 90T15 71Q10 56 20 44Z", "#CF774B")
    + p("M64 44H76Q86 56 81 71Q74 90 48 90Q74 82 64 44Z", SH, 0.13) + r(17, 37, 62, 10, 5, "#B9623A") + dots([[24, 62], [32, 65], [40, 66.500], [48, 67], [56, 66.500], [64, 65], [72, 62]], "#F2B48D", 2.2, 2.2) + shine(25, 55, 2.4, 5, 14)],
  paneer: [24, p("M12 58H64V90H12Z", "#F6E9C5") + p("M12 58L27 46H79L64 58Z", "#FFF7E0") + p("M64 58L79 46V78L64 90Z", "#DFCB96") + line("M38 58V90", "#E6D4A4", 2) + line("M38 58L53 46", "#EFE0B6", 2)
    + p("M33 31H54V52H33Z", "#F6E9C5") + p("M33 31L41 24H62L54 31Z", "#FFF7E0") + p("M54 31L62 24V45L54 52Z", "#DFCB96")],
  butter: [48, p("M10 61H64V90H10Z", "#FFD452") + p("M10 61L25 48H79L64 61Z", "#FFE68C") + p("M34 61H64V90H34L39 83L34 76L39 68Z", "#E9F0F3") + p("M34 61L49 48H79L64 61Z", "#F8FBFC")
    + p("M64 61L79 48V77L64 90Z", "#C5D3DA") + line("M46 72H57M46 79H57", "#5B9BD0", 2.500) + line("M21 61V90", "#F0BD2E", 2)],
  cheese: [40, p("M9 65L64 40Q84 46 87 65Z", "#FFE08A") + p("M9 65H87V90H9Z", "#F9C043") + e(28, 78, 7, 6, "#DD9F22") + e(53, 73, 4.500, 4, "#DD9F22") + e(71, 81, 6, 5, "#DD9F22") + e(56, 54, 5, 2.600, "#EFC25C") + p("M80 65H87V90H80Z", SH, 0.12)],
  ghee: [16, jar("#D59A24", "#B67F14", "#FFCB4D", p("M25 40H71V48Q60 53 48 47T25 49Z", "#FFE08E") + r(33, 57, 30, 18, 3, "#FFF7E0") + p("M48 59C51.500 64 53 66 53 68.500A5 5 0 0 1 43 68.500C43 66 44.500 64 48 59Z", "#D59A24"))],
  // ---- eggs, meat, fish --------------------------------------------------------------------------------------
  eggs: [36, egg(25, 86, 27, 44, "#EDC39B") + egg(48, 86, 28, 50, "#F8DFC4") + egg(71, 86, 27, 44, "#E3B084") + p("M8 72Q14 70 16 75Q25 83 34 75Q36 72 40 74.500Q48 83 56 74.500Q60 72 62 75Q71 83 80 75Q82 70 88 72L83 87Q82 90 77 90H19Q14 90 13 87Z", "#7E9FB0")
    + p("M72 80Q77 79 80 75Q82 70 88 72L83 87Q82 90 77 90H67Z", SH, 0.13)],
  chicken: [16, at(48, 52, 32, 1, p("M0 -36C22 -36 27 -14 19 3C14 13 8 17 4 19H-4C-8 17 -14 13 -19 3C-27 -14 -22 -36 0 -36Z", "#E8956A") + p("M6 -35.500C24 -32 27 -14 19 3C14 13 8 17 4 19H0C16 2 16 -18 6 -35.500Z", SH, 0.13) + shine(-10, -20, 3.500, 8, 14) + r(-4.500, 18, 9, 16, 3, "#F1E3CB") + c(-5, 35, 6, "#F1E3CB") + c(5, 35, 6, "#E2D0B2")) + r(20, 86, 1, 4, 0, "none")],
  fish: [44, p("M6 68C20 46 50 42 70 62L89 48Q84 66 89 86L70 73C50 94 20 90 6 68Z", "#6FAECB") + p("M6 68C22 74 48 78 70 62L70 73C50 94 20 90 6 68Z", "#A9D3E3") + p("M36 50Q48 38 60 54Z", "#4C8AA8") + p("M40 74Q48 74 52 84Q42 84 40 74Z", "#4C8AA8")
    + line("M27 56Q33 67 27 79", "#4C8AA8", 2.400) + c(18, 64, 3, "#1D3440") + dots([[44, 62], [53, 63], [49, 69]], "#4C8AA8", 2.400, 1.500)],
  // ---- bakery, grains, pulses --------------------------------------------------------------------------------
  bread: [26, p("M32 42Q32 26 48 26H72Q88 26 88 42Q88 49 84 51V86Q84 90 80 90H36V51Q32 49 32 42Z", "#C98843") + p("M74 26Q88 27 88 42Q88 49 84 51V86Q84 90 80 90H72Z", SH, 0.12) + p("M8 48Q8 33 23 33H43Q58 33 58 48Q58 54 54 56V86Q54 90 50 90H16Q12 90 12 86V56Q8 54 8 48Z", "#AE6E30")
    + p("M13 48Q13 38 23 38H43Q53 38 53 48Q53 51 49 53V85H17V53Q13 51 13 48Z", "#FAE1B2") + dots([[25, 52], [38, 47], [33, 63], [42, 72], [25, 76]], "#EBC88C", 2, 1.500)],
  rice: [22, p("M22 42Q32 22 48 22T74 42Z", "#FAF5E6") + dots([[36, 33, 40], [44, 28, -20], [53, 31, 30], [46, 36, 70], [60, 36, -35], [30, 38, -10]], "#D9CDA8", 3, 1.300) + p("M20 42Q11 64 15 82Q17 90 25 90H71Q79 90 81 82Q85 64 76 42Z", "#DDBB82")
    + p("M64 42H76Q85 64 81 82Q79 90 71 90H60Q74 74 64 42Z", SH, 0.12) + r(15, 36, 66, 12, 6, "#C79E60") + e(46, 68, 16, 12, "#F8EFD9") + dots([[40, 68, -60], [46, 65, -60], [52, 68, -60]], "#B98D49", 4.500, 1.900)],
  atta: [14, p("M22 24H74V86Q74 90 70 90H26Q22 90 22 86Z", "#EBCB90") + p("M62 24H74V86Q74 90 70 90H62Z", SH, 0.12) + p("M22 14H74V27Q61 31 48 27T22 27Z", "#D2AB69") + r(29, 40, 32, 42, 4, "#FBF1DA") + ear(45, 79, "#B57F2C")],
  oats: [16, r(22, 22, 52, 68, 7, "#4FA39A") + p("M62 22H67Q74 22 74 29V83Q74 90 67 90H62Z", SH, 0.13) + r(20, 16, 56, 11, 4, "#F2E6CB") + p("M64 16H72Q76 16 76 20V23Q76 27 72 27H64Z", SH, 0.1) + r(22, 42, 40, 32, 0, "#FBF3E0") + p("M28 57H56Q55 69 42 69T28 57Z", "#4FA39A") + p("M30 57Q34 49 42 49T54 57Z", "#DDB673") + dots([[38, 54, 20], [44, 52, -20], [49, 55, 10]], "#FAE8C6", 2.300, 1.400)],
  dal: [16, jar("#B9C5CA", "#9CABB1", "#F4B52F", dots([[31, 47], [39, 45, 20], [47, 48], [55, 45], [63, 47, 30], [35, 55], [44, 56, 15], [53, 54], [61, 57], [31, 64, 40], [40, 65], [49, 63], [58, 66, 20], [66, 63], [35, 74], [45, 73, 30], [54, 75], [63, 74], [40, 81], [50, 81], [59, 81]], "#D7901A", 3, 2))],
  // ---- essentials --------------------------------------------------------------------------------------------
  sugar: [16, jar("#E88BA6", "#CF6F8C", "#FDFEFF", dots([[33, 50, 20], [43, 47], [54, 50, 30], [62, 47], [36, 60], [47, 58, 40], [58, 61], [32, 70, 10], [42, 72], [53, 70], [62, 73, 30], [38, 80], [50, 80]], "#BFD6E2", 2.200, 2.200))],
  salt: [12, p("M29 36Q29 12 48 12T67 36Z", "#AEBBC1") + p("M54 13Q67 17 67 36H57Q59 22 54 13Z", SH, 0.13) + dots([[41, 22], [48, 19], [55, 22], [44, 28], [52, 28]], "#5D6E76", 1.800, 1.800) + p("M27 36H69L75 83Q75 90 68 90H28Q21 90 21 83Z", "#CFE3E4") + p("M28 52H68L71.500 81Q71.500 86 67 86H29Q24.500 86 24.500 81Z", "#FDFEFF") + p("M58 36H69L75 83Q75 90 68 90H60Q66 64 58 36Z", SH, 0.1) + r(33, 42, 4, 36, 2, "#fff", 0.6)],
  oil: [6, r(39, 6, 18, 11, 3, "#2F8A4C") + r(42, 16, 12, 12, 0, "#FAD268") + p("M42 26H54Q56 35 66 39Q74 43 74 52V83Q74 90 67 90H29Q22 90 22 83V52Q22 43 30 39Q40 35 42 26Z", "#F6B92C") + p("M54 26Q56 35 66 39Q74 43 74 52V83Q74 90 67 90H60Q68 60 54 26Z", SH, 0.12)
    + r(22, 55, 44, 23, 0, "#FFF6DD") + p("M44 57C48.500 64 50 66 50 69A6 6 0 0 1 38 69C38 66 39.500 64 44 57Z", "#F6B92C") + shine(30, 47, 2.200, 5, 14)],
  tea: [18, r(22, 26, 52, 64, 6, "#3C8A63") + p("M62 26H68Q74 26 74 32V84Q74 90 68 90H62Z", SH, 0.15) + r(20, 18, 56, 13, 4, "#5BA880") + r(29, 42, 34, 34, 17, "#FBF1DA") + at(46, 72, 0, 1, leaf(23, 6, "#3C8A63", "#BFE0C8")) + at(45, 71, -52, 0.8, leaf(20, 6, "#5BA880", "#BFE0C8")) + at(47, 71, 52, 0.8, leaf(20, 6, "#5BA880", "#BFE0C8"))],
  // ---- vegetables --------------------------------------------------------------------------------------------
  onion: [18, line("M48 32Q45 24 41 18M48 32Q51 24 54 19", "#C6A15F", 3) + p("M48 28C52 40 86 42 86 66C86 82 68 90 48 90S10 82 10 66C10 42 44 40 48 28Z", "#B9557F") + p("M48 28C52 40 86 42 86 66C86 82 68 90 48 90Q78 66 48 28Z", SH, 0.12) + line("M47 36C32 46 24 58 32 84M49 36C60 48 66 62 60 86M48 36C45 52 44 70 46 88", "#DF93B0", 2) + shine(23, 60, 3, 7, 18)],
  potato: [38, p("M42 58C44 44 62 36 76 42C92 48 92 72 80 82C66 92 40 84 42 58Z", "#B5854A") + p("M8 70C8 54 24 46 40 48C58 50 68 60 64 74C60 90 40 92 26 90C14 88 8 80 8 70Z", "#D3A364") + p("M50 50C64 54 67 64 64 74C60 88 44 91 32 90.500C56 84 60 66 50 50Z", SH, 0.1) + dots([[22, 66, 10], [36, 60, -20], [32, 78], [48, 70, 30], [74, 54], [78, 68, 40]], "#9A6E36", 2.600, 1.500) + shine(20, 58, 5, 2.200, -28)],
  tomato: [24, p("M48 40C70 30 90 42 88 64C86 82 68 90 48 90S10 82 8 64C6 42 26 30 48 40Z", "#F4694A") + side([[48, 40], [70, 30], [90, 42], [88, 64]], .32, "C86 82 68 90 48 90Q84 74 64 35.600Z") + p("M48 41L31 46L39 37L27 31L42 33L46 24L52 33L68 30L57 38L66 47Z", GD) + shine(21, 56, 3.500, 8, 24)],
  spinach: [12, at(40, 74, -58, 1, leaf(36, 14, GD, STEM)) + at(56, 74, 58, 1, leaf(36, 14, GD, STEM)) + at(44, 74, -33, 1, leaf(50, 16, "#37904A", STEM)) + at(52, 74, 33, 1, leaf(50, 16, "#338844", STEM)) + at(46, 74, -13, 1, leaf(60, 16, G, STEM)) + at(50, 74, 13, 1, leaf(60, 16, "#379346", STEM)) + at(48, 76, 0, 1, leaf(50, 15, "#5BB150", "#CFE7A8"))
    + p("M42 72H54L62 90H55L51 81L50 90H45L44 81L40 90H33Z", STEM) + p("M33 90L35 85.500H42L40 90ZM45 90L45.500 85.500H50.500L50 90ZM55 90L53.500 85.500H60L62 90Z", "#E58FA0") + r(38, 70, 20, 7, 3.500, "#F0B740")],
  coriander: [12, (<Spot[]>[[18, 54, GD], [78, 54, GD], [28, 34, GD], [68, 34, "#37904A"], [48, 24, G], [32, 58, G], [64, 58, G], [38, 44, "#6BBB57"], [59, 44, "#6BBB57"], [48, 42, "#6BBB57"], [48, 60, GL]]).map(([x, y, col]) => c(x - 7, y + 2, 7.500, col) + c(x + 7, y + 2, 7.500, col) + c(x, y - 5, 7.500, col) + c(x, y + 4, 6, col)).join("")
    + p("M43 68H53L62 90H34Z", "#8CC06A") + line("M46 76L41 90M50 76L55 90", "#6AA44E", 2) + r(38, 69, 20, 7, 3.500, "#F0B740")],
  carrot: [10, at(38, 40, -16, 1, leaf(27, 6, G, STEM)) + at(48, 40, 0, 1, leaf(30, 6, "#58AE4E", STEM)) + at(58, 40, 16, 1, leaf(27, 6, GD, STEM)) + p("M28 45Q30 36 48 36T68 45Q66 68 48 90Q30 68 28 45Z", "#F58A2C") + p("M58 37Q68 39 68 45Q66 68 48 90Q64 62 58 37Z", SH, 0.12) + line("M32 52H42M54 58H62M37 66H46M49 74H54", "#D26A14", 2.400) + shine(36, 46, 2, 5, 12)],
  brinjal: [12, p("M52 32C72 34 88 54 82 72C76 90 50 94 34 87C16 79 14 60 26 46C33 38 42 31 52 32Z", "#7446A8") + side([[52, 32], [72, 34], [88, 54], [82, 72]], .2, "C76 90 50 94 34 87C70 82 74 54 63 35Z") + shine(29, 58, 3.500, 9, 30) + p("M50 12L58 14L57 27Q68 30 70 42Q62 38 57 46Q52 38 43 45Q42 36 34 37Q39 28 50 27Z", G)],
  okra: [14, at(30, 88, -10, 1, p("M-1 0C-10 -20 -11 -48 -8 -62H8C11 -48 8 -20 1 0Z", "#5DAA4B") + line("M0 -8V-60", "#8FCB74", 2) + p("M-9 -60H9L6 -67H3V-74H-3V-67H-6Z", GD)) + at(66, 88, 10, 1, p("M-1 0C-10 -20 -11 -48 -8 -62H8C11 -48 8 -20 1 0Z", "#4A9A45") + line("M0 -8V-60", "#8FCB74", 2) + p("M-9 -60H9L6 -67H3V-74H-3V-67H-6Z", GD)) + at(48, 90, 0, 1.02, p("M-1 0C-10 -20 -11 -46 -8 -58H8C11 -46 8 -20 1 0Z", "#74BD5B") + line("M0 -8V-56", "#B5E09A", 2) + p("M-9 -56H9L6 -63H3V-70H-3V-63H-6Z", G))],
  cabbage: [26, ball(48, 58, 32, "#9CCB77") + p("M16 58C16 40 30 28 46 27C34 40 30 62 44 90C26 88 16 76 16 58Z", "#7FB95E") + p("M80 58C80 42 68 30 54 27C66 44 66 66 54 90C70 86 80 74 80 58Z", "#6FAA52") + line("M46 86C42 66 44 48 52 34M46 70L36 58M46 60L58 50M45 78L57 68", "#D8EDBE", 2.200)],
  cauliflower: [26, [[30, 44, 12], [48, 38, 13], [66, 44, 12], [38, 54, 13], [58, 54, 13], [24, 56, 9], [72, 56, 9]].map(([x, y, q], i) => c(x, y, q, i % 2 ? "#F8F1DC" : "#ECE1C2")).join("") + dots([[34, 42], [48, 34], [62, 44], [42, 52], [56, 56], [28, 55]], "#D9CBA3", 2.500, 2) + p("M10 54Q26 54 34 72Q42 62 48 66T62 72Q70 54 86 54Q88 76 70 86Q62 90 48 90T26 86Q8 76 10 54Z", "#5FAE55") + p("M62 72Q70 54 86 54Q88 76 70 86Q62 90 48 90Q58 84 62 72Z", GD) + line("M18 62Q26 72 34 84M78 62Q70 72 62 84M48 72V86", "#CBE6AE", 2)],
  peas: [36, at(48, 64, -20, 1, p("M-42 0Q-20 -24 6 -22T42 0Q20 24 -6 22T-42 0Z", GD) + p("M-36 0Q-18 -14 4 -13T36 0Q18 14 -4 13T-36 0Z", "#BFE39A") + [-23, -8, 8, 23].map((x, i) => ball(x, 0, i % 3 ? 9 : 7.500, "#5DB04E")).join("") + line("M42 0Q47 -1 49 -6", GD, 3.500)) + e(48, 89, 1, 1, "none")],
  capsicum: [14, p("M46 34C40 26 14 28 13 52C12 76 24 90 34 90C40 90 42 88 48 88S56 90 62 90C72 90 84 76 83 52C82 28 56 26 50 34Z", "#4FA84B") + p("M34 34C24 50 26 76 38 89.500C42 89 44 88 48 88S54 89 58 89.500C70 76 72 50 62 34C54 32 52 34 48 34S42 32 34 34Z", "#6BBE5B") + side([[50, 34], [56, 26], [82, 28], [83, 52]], .42, "C84 76 72 90 62 90C76 72 76 46 66 31Z") + p("M44 14H51Q50 24 53 30Q60 32 62 37Q48 42 34 37Q37 32 43 30Q46 24 44 14Z", GD) + shine(26, 50, 3, 9, 10)],
  cucumber: [16, at(38, 90, -8, 1, r(-13, -72, 26, 72, 13, "#4A9A45") + p("M4 -71Q13 -68 13 -59V-13Q13 -4 4 -1Z", SH, 0.13) + line("M-6 -58V-44M-5 -34V-20M2 -52V-40M2 -28V-14", "#A6D889", 2.200)) + c(68, 72, 18, "#3F8F42") + c(68, 72, 14.500, "#DDF1BE") + dots([[68, 64, 90], [75, 69, 20], [73, 77, -40], [63, 77, 40], [61, 69, -20]], "#9CCB77", 3, 1.500)],
  garlic: [14, p("M44 14H53Q51 32 62 42C78 50 84 60 82 70C80 84 64 90 48 90S16 84 14 70C12 60 20 50 35 42Q45 32 44 14Z", "#F3EBDD") + p("M50 30Q54 38 62 42C78 50 84 60 82 70C80 84 64 90 48 90Q72 66 50 30Z", SH, 0.1) + line("M46 36C32 50 28 68 36 86M50 36C64 50 68 68 60 86", "#CBB7C4", 2.200) + p("M42 88H54L52 90H44Z", "#B9A27E")],
  ginger: [38, p("M10 72C8 60 20 54 28 60C28 46 40 36 48 42C54 46 52 54 50 58C58 52 68 54 70 60C78 54 90 60 88 70C86 80 76 80 72 78C70 90 54 92 46 86C38 94 24 90 24 82C16 84 11 80 10 72Z", "#D8AC6C") + p("M70 60C78 54 90 60 88 70C86 80 76 80 72 78C70 90 54 92 46 86C62 86 70 76 70 60Z", SH, 0.12) + line("M22 66Q26 70 24 76M38 52Q44 54 48 50M58 62Q60 70 56 78M36 74Q42 72 44 66", "#B0803F", 2) + e(44, 45, 4, 3, "#F0D6A4", -30)],
  chilli: [16, p("M26 30C18 54 24 78 46 90C50 91 51 88 48 86C36 76 36 52 41 32Z", "#4FA84B") + p("M52 32C46 54 52 76 74 88C78 89 79 86 76 84C64 74 62 54 67 34Z", "#6BBE5B") + p("M24 32Q32 22 43 33Q42 28 37 26Q35 21 38 16L33 16Q30 21 31 25Q25 27 24 32Z", GD) + p("M50 34Q58 24 69 35Q68 30 63 28Q61 23 64 18L59 18Q56 23 57 27Q51 29 50 34Z", GD) + shine(30, 50, 1.600, 8, 2) + shine(56, 52, 1.600, 8, -2)],
  // ---- fruit -------------------------------------------------------------------------------------------------
  banana: [10, p("M30 20C18 46 26 80 56 90C63 91 66 84 60 80C44 70 38 46 42 20Z", "#F4BE2B") + p("M34 20C30 46 44 72 74 78C81 78 83 71 77 68C58 60 48 42 46 20Z", "#FFD84D") + p("M38 20C42 40 56 56 80 57C87 56 87 49 81 47C64 43 54 34 50 20Z", "#FFE47A") + p("M30 22Q30 14 35 10H44Q47 14 51 21Q40 27 30 22Z", "#9C7A2C") + e(59, 86, 4, 3, "#8A6B26", 20) + e(77.500, 73, 4, 3, "#8A6B26", 10) + e(83.500, 52, 3.500, 3, "#8A6B26", 10)],
  apple: [14, line("M48 38Q47 26 53 17", "#7C5530", 4) + at(52, 28, 62, 1, leaf(22, 8, G, STEM)) + p("M48 38C60 26 88 30 86 58C85 76 70 90 60 90C54 90 52 88 48 88S42 90 36 90C26 90 11 76 10 58C8 30 36 26 48 38Z", "#E4566A") + side([[48, 38], [60, 26], [88, 30], [86, 58]], .4, "C85 76 70 90 60 90C78 72 78 48 65 32Z") + shine(23, 52, 3.500, 9, 18)],
  orange: [16, at(50, 32, 48, 1, leaf(22, 8, G, STEM)) + ball(48, 60, 30, "#F99B2E") + c(48, 34, 3, "#C06A10") + dots([[40, 66], [52, 74], [58, 60], [44, 78], [34, 74]], "#DE7E14", 1.500, 1.500)],
  lemon: [36, `<g transform="translate(0 3.500)">` + p("M8 62Q12 58 18 52C30 34 62 32 78 52Q84 58 89 60Q90 66 80 70C64 92 32 92 18 72Q10 68 8 62Z", "#FFD93B") + side([[18, 52], [30, 34], [62, 32], [78, 52]], .68, `Q84 58 89 60Q90 66 80 70${seg([[80, 70], [64, 92], [32, 92], [18, 72]], 0, .5).curve}C70 80 74 56 62 42Z`) + shine(30, 52, 8, 3, -30) + "</g>"],
  mango: [22, line("M58 30Q59 25 62 22", "#7C5530", 4) + at(60, 30, 64, 1, leaf(26, 7, G, STEM)) + p("M58 28C80 32 90 52 82 70C74 88 50 94 32 86C14 78 10 60 22 50C36 40 42 26 58 28Z", "#FBB03B") + p(`M22 50C36 40 42 26 58 28C52 46 40 62 ${seg([[32, 86], [14, 78], [10, 60], [22, 50]], .5, 1).from}${seg([[32, 86], [14, 78], [10, 60], [22, 50]], .5, 1).curve}Z`, "#9CC04B", .75) + side([[58, 28], [80, 32], [90, 52], [82, 70]], .3, `${seg([[82, 70], [74, 88], [50, 94], [32, 86]], 0, .8).curve}C70 80 80 58 71 36Z`) + shine(34, 58, 3, 8, 40)],
  grapes: [12, line("M48 30V13", "#7C5530", 4) + at(49, 25, 66, 1, leaf(28, 11, G, STEM)) + [[32, 40], [48, 38], [64, 40], [24, 52], [40, 53], [56, 53], [71, 52], [33, 66], [48, 67], [63, 66], [41, 79], [55, 79]].map(([x, y]) => ball(x, y, 10, "#8E5BB5")).join("") + e(48, 86, 4, 4, "#8E5BB5")],
  coconut: [32, ball(36, 62, 28, "#8E603A") + line("M22 46Q18 58 22 72M34 38Q28 56 32 80", "#B48456", 2) + p("M40 72A25 19 0 0 1 90 68Q88 90 66 90T40 72Z", "#7A4F2C") + e(65, 70, 25, 15, "#8E603A") + e(65, 70, 21, 11.500, "#FBFAF2") + e(65, 72.500, 14, 7, "#DDE6DF")],
  // ---- snacks ------------------------------------------------------------------------------------------------
  biscuit: [30, (<Spot[]>[[62, 60, "#C58A44"], [36, 62, "#E2AE68"]]).map(([x, y, col]) => c(x, y, 28, col) + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => c(x + 28 * Math.cos(i * Math.PI / 6), y + 28 * Math.sin(i * Math.PI / 6), 3.200, col)).join("")).join("") + c(36, 62, 21, "#EDC384") + dots([[28, 54], [44, 54], [36, 62], [28, 70], [44, 70]], "#B47834", 2.200, 2.200)],
  // ---- one per category, for any food without its own drawing: the container it would sit in ------------------
  cat_dairy: [12, r(36, 12, 24, 9, 4, "#8FA1A9") + r(33, 20, 30, 10, 3, "#B9C6CC") + p("M36 30H60Q62 38 72 44Q76 47 76 54V84Q76 90 70 90H26Q20 90 20 84V54Q20 47 24 44Q34 38 36 30Z", "#CBD6DB") + p("M56 30H60Q62 38 72 44Q76 47 76 54V84Q76 90 70 90H60Q70 60 56 30Z", SH, 0.15) + r(20, 74, 56, 5, 0, "#9FB0B8") + line("M22 50Q10 52 12 64", "#8FA1A9", 4) + p("M44 50C49 58 51 61 51 64.500A7 7 0 0 1 37 64.500C37 61 39 58 44 50Z", "#fff")],
  cat_vegetables: [18, at(24, 56, -18, 1, leaf(36, 11, GD, STEM)) + at(38, 56, 4, 1, leaf(38, 12, "#58AE4E", STEM)) + ball(58, 46, 14, "#F4694A") + at(78, 58, 8, 1, p("M-9 0C-9 -24 -4 -30 0 -36C4 -30 9 -24 9 0Z", "#F58A2C")) + p("M8 54H88L84 86Q83.500 90 80 90H16Q12.500 90 12 86Z", "#D9AE6C") + p("M8 54H88L87 63H9ZM10.200 72H85.800L85 80H11Z", "#C2924C") + p("M76 54H88L84 86Q83.500 90 80 90H72Z", SH, 0.12)],
  cat_fruits: [20, ball(30, 48, 17, "#F99B2E") + ball(64, 48, 18, "#E4566A") + ball(46, 40, 16, "#FFD93B") + at(48, 26, 40, 1, leaf(14, 5, G, STEM)) + p("M8 54H88Q86 84 60 86V90H36V86Q10 84 8 54Z", "#4C97C9") + p("M72 54H88Q86 84 60 86V90H50Q72 80 72 54Z", SH, 0.13) + line("M18 64Q22 75 32 80", "#A9D3EC", 3)],
  cat_grains: [16, p("M36 30Q24 24 28 16Q38 20 48 16T68 16Q72 24 60 30Z", "#C79E60") + p("M36 32H60Q86 48 82 78Q80 90 68 90H28Q16 90 14 78Q10 48 36 32Z", "#DDBB82") + p("M56 32H60Q86 48 82 78Q80 90 68 90H56Q78 66 56 32Z", SH, 0.12) + r(33, 27, 30, 7, 3.500, "#8E6A34") + ear(46, 82, "#9A7030")],
  cat_pulses: [34, p("M18 58Q28 34 48 34T78 58Z", "#7FA64A") + dots([[34, 50], [42, 44, 30], [50, 41], [58, 46, -20], [46, 52], [56, 54], [66, 53], [28, 55]], "#5E8232", 3, 2.200) + dots([[38, 48], [62, 50], [52, 47]], "#F4B52F", 3, 2.200) + p("M8 56H88Q86 78 66 86V90H30V86Q10 78 8 56Z", "#B9C6CC") + p("M70 56H88Q86 78 66 86V90H54Q72 78 70 56Z", SH, 0.15) + r(6, 53, 84, 6, 3, "#D5DEE2") + line("M18 66Q22 74 30 78", "#EEF3F5", 3)],
  cat_bakery: [40, p("M34 74Q34 44 62 44T90 74Q90 80 84 80H40Q34 80 34 74Z", "#C57F39") + p("M6 78Q6 48 34 48T62 78Q62 90 54 90H14Q6 90 6 78Z", "#DE9B50") + p("M44 50Q62 56 62 78Q62 90 54 90H42Q58 74 44 50Z", SH, 0.11) + p("M62 78Q62 90 54 90H80Q90 90 90 78V74H62Z", "#EBC48D") + p("M8 82H60Q60 90 54 90H14Q8 90 8 82Z", "#F3D5A4") + dots([[24, 60, 20], [34, 55], [44, 62, -20], [30, 68], [40, 70]], "#FCEBC8", 2.400, 1.500)],
  cat_protein: [10, line("M34 24V16Q34 12 38 12H58Q62 12 62 16V24", "#8FA1A9", 4) + r(20, 22, 56, 10, 4, "#D5DEE2") + r(18, 32, 60, 27, 5, "#C3CFD4") + r(18, 61, 60, 29, 5, "#B3C1C7") + r(18, 56, 60, 5, 2, "#93A5AD") + p("M66 22H72Q78 24 78 34V84Q78 90 72 90H66Z", SH, 0.14) + r(11, 40, 7, 34, 3, "#8FA1A9") + r(78, 40, 7, 34, 3, "#7D9099") + r(25, 38, 4.500, 15, 2.200, "#fff", 0.6) + r(25, 67, 4.500, 16, 2.200, "#fff", 0.5)],
  cat_snacks: [12, p("M22 14L27 18L32 14L37 18L42 14L48 18L54 14L59 18L64 14L69 18L74 14V24Q80 52 74 80V90L69 86L64 90L59 86L54 90L48 86L42 90L37 86L32 90L27 86L22 90V80Q16 52 22 24Z", "#F29A38") + p("M62 16L64 14L69 18L74 14V24Q80 52 74 80V90L69 86L64 90L62 88Q70 52 62 16Z", SH, 0.13) + e(46, 54, 19, 17, "#FFF3D6") + p("M33 58Q36 44 50 46Q62 48 58 58Q48 52 33 58Z", "#F4C24A") + p("M36 64Q46 56 58 62Q52 70 44 69Q38 68 36 64Z", "#E3A62C")],
  cat_essentials: [14, r(42, 12, 12, 7, 3, "#8FA1A9") + r(16, 18, 64, 14, 5, "#DCE4E7") + r(19, 32, 58, 58, 6, "#BDCAD0") + r(19, 32, 58, 5, 0, "#93A5AD") + p("M64 18H75Q80 18 80 23V27Q80 32 77 32V84Q77 90 71 90H63Z", SH, 0.14) + r(27, 43, 5, 38, 2.500, "#fff", 0.6) + r(38, 52, 24, 16, 3, "#FBF1DA") + line("M43 60H57", "#8FA1A9", 2.500)],
  cat_spices: [18, c(48, 54, 36, "#A9B8BF") + c(48, 54, 31, "#D5DEE2") + p("M60 20A36 36 0 0 1 48 90Q80 66 60 20Z", SH, 0.12) + (<Spot[]>[[48, 54, "#F2B632"], [48, 34, "#D9512F"], [65.500, 44, "#8A5A2E"], [65.500, 64, "#6E8F3A"], [48, 74, "#E98B2A"], [30.500, 64, "#F1E3CB"], [30.500, 44, "#5C4330"]]).map(([x, y, col]) => c(x, y, 9.300, "#93A5AD") + c(x, y, 7.800, col)).join("")],
  cat_meat: [34, p("M8 52Q8 46 14 46H82Q88 46 88 52V84Q88 90 82 90H14Q8 90 8 84Z", "#EBD3AE") + p("M8 52L30 34H66L88 52L70 60H26Z", "#F7E6CA") + p("M74 46H82Q88 46 88 52V84Q88 90 82 90H70Z", SH, 0.1) + line("M30 46V90M8 72H88", "#C98F6B", 2.500) + r(42, 56, 34, 24, 3, "#fff") + p("M51 62Q60 56 66 63Q72 60 71 68Q70 76 60 75Q48 73 51 62Z", "#EC8F86") + c(59, 67, 3.500, "#FBE7DF")],
  cat_other: [12, line("M34 40Q32 14 48 14T62 40", "#A8773A", 5) + p("M16 36H80L84 84Q84 90 78 90H18Q12 90 12 84Z", "#EFC98A") + p("M66 36H80L84 84Q84 90 78 90H66Q74 62 66 36Z", SH, 0.12) + p("M15 44H81L82 52H14ZM13 74H83.200L83.800 82H12.300Z", "#4C97C9") + line("M34 44Q34 40 34 37M62 44Q62 40 62 37", "#A8773A", 5)],
};
DRAW.cat_eggs = DRAW.eggs; DRAW.cat_oil = DRAW.oil;

/** Not foods: the two other drawings the screens need, by the same rules. */
export const EXTRA: Record<"bill" | "bin", [number, string]> = {
  bill: [8, p("M20 8L26 12L32 8L38 12L44 8L50 12L56 8L62 12L68 8V90L62 86L56 90L50 86L44 90L38 86L32 90L26 86L20 90Z", "#F4F7F2") + line("M29 26H46M29 38H42M29 50H48M29 62H40", "#8FA394", 3.500) + line("M55 26H60M55 38H60M55 50H60M55 62H60", "#8FA394", 3.500) + line("M29 74H60", "#2F8A4C", 4) + p("M58 10L62 12L68 8V90L62 86L58 89Z", SH, 0.08)],
  bin: [16, r(40, 14, 16, 8, 4, "#7F9488") + r(16, 21, 64, 10, 5, "#9DB0A5") + p("M20 34H76L71 84Q70 90 64 90H32Q26 90 25 84Z", "#B9C9BF") + p("M64 34H76L71 84Q70 90 64 90H56Q66 64 64 34Z", SH, 0.13) + line("M36 44L38 80M48 44V80M60 44L58 80", "#8FA398", 3.500)],
};

/* The name a person types -> a drawing. Whole words, last word first ("Mustard oil" is oil, "Toor dal" is dal), the
   way src/kitchen.py food_category reads a name; then the food's category; then the cloth bag. */
const ALIAS: Record<string, string> = { egg: "eggs", dahi: "curd", yogurt: "curd", doodh: "milk", chawal: "rice", basmati: "rice", flour: "atta", wheat: "atta", maida: "atta", palak: "spinach", pyaz: "onion", aloo: "potato", tamatar: "tomato",
  dhania: "coriander", gajar: "carrot", bhindi: "okra", baingan: "brinjal", eggplant: "brinjal", gobi: "cauliflower", matar: "peas", pea: "peas", adrak: "ginger", lehsun: "garlic", mirchi: "chilli", chili: "chilli", chillies: "chilli",
  kela: "banana", seb: "apple", aam: "mango", nimbu: "lemon", grape: "grapes", nariyal: "coconut", toor: "dal", moong: "dal", masoor: "dal", chana: "dal", urad: "dal", chini: "sugar", namak: "salt", chai: "tea", murgh: "chicken", machli: "fish",
  cookie: "biscuit", biscuits: "biscuit", oat: "oats", roti: "atta",
  "பால்": "milk", "தயிர்": "curd", "அரிசி": "rice", "தக்காளி": "tomato", "வெங்காயம்": "onion", "கீரை": "spinach", "दूध": "milk", "दही": "curd", "चावल": "rice", "पालक": "spinach", "प्याज": "onion", "टमाटर": "tomato", "आलू": "potato" };
const MADE_FROM = /^(chips|pickles?|achar|chutney|ketchup|sauce|jam|juice)$/; // "Mango pickle" is not a mango: its type draws it
export function drawingFor(food: string, category?: string | null): string {
  const name = food.toLowerCase().split(/ (?:with|in) /)[0];
  for (const word of name.split(/[\s,()/-]+/).filter(Boolean).reverse()) {
    if (MADE_FROM.test(word)) break;
    for (const form of [word, word.replace(/es$/, ""), word.replace(/s$/, "")]) {
      const key = Object.hasOwn(ALIAS, form) ? ALIAS[form] : form; // hasOwn: "constructor" is a word people can type
      if (Object.hasOwn(DRAW, key) && !key.startsWith("cat_")) return key;
    }
  }
  const key = `cat_${category?.trim().toLowerCase()}`;
  return Object.hasOwn(DRAW, key) ? key : "cat_other";
}

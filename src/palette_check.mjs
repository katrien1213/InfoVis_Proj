// Checks the book palette (Shared_Vis/palette.js) with the vendored dataviz validator.
// Run: node src/palette_check.mjs   (exit 1 if any check FAILs; WARNs are reported, see palette.js header)
import { validate } from "./tools/validate_palette.js";
import { role, player } from "../Shared_Vis/palette.js";

const SURFACE = "#fdfdfb"; // --surface in style.css
const checks = [
  ["role + player hues (all pairs)", [role.server, role.returner, role.pressure, player["Jannik Sinner"], player["Carlos Alcaraz"]], "all"],
  ["returner vs pressure", [role.returner, role.pressure], "adjacent"],
  ["server vs returner", [role.server, role.returner], "adjacent"],
  ["Sinner vs Alcaraz", [player["Jannik Sinner"], player["Carlos Alcaraz"]], "adjacent"]
];
let ok = true;
console.log("=== Palette check (Shared_Vis/palette.js) ===");
for (const [name, colours, pairs] of checks) {
  const r = validate(colours, { mode: "light", surface: SURFACE, pairs });
  ok &&= r.ok;
  console.log(`\n${name}: ${colours.join(", ")} -> ${r.ok ? "PASS" : "FAIL"}`);
  for (const [check, state, detail] of r.report) console.log(`  [${state === true ? "PASS" : state === false ? "FAIL" : state}] ${check}: ${detail}`);
}
process.exit(ok ? 0 : 1);

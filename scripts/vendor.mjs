import { mkdir, copyFile, cp } from "node:fs/promises";
const dest = "src/main/resources/static/assets/vendor";
await mkdir(dest, { recursive: true });
for (const [from, to] of [
  ["@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2", "dm-sans-latin.woff2"],
  ["@fontsource-variable/dm-sans/LICENSE", "dm-sans-LICENSE"],
  ["bootstrap/dist/css/bootstrap.min.css", "bootstrap.min.css"],
  ["bootstrap/LICENSE", "bootstrap-LICENSE"],
  ["leaflet/dist/leaflet.js", "leaflet.js"],
  ["leaflet/dist/leaflet.css", "leaflet.css"],
  ["leaflet/LICENSE", "leaflet-LICENSE"],
])
  await copyFile(`node_modules/${from}`, `${dest}/${to}`);
await cp("node_modules/leaflet/dist/images", `${dest}/images`, {
  recursive: true,
});
console.log("Pinned font, Bootstrap and Leaflet assets copied.");

import assert from "node:assert/strict";

export async function checkMapVisibility(page) {
  assert(await page.isVisible("#atlas .legend"));
  const layout = await page.locator("#atlas").evaluate((atlas) => {
    const stage = atlas.parentElement.getBoundingClientRect();
    const map = atlas.getBoundingClientRect();
    const legend = atlas.querySelector(".legend").getBoundingClientRect();
    const heroX = stage.left + stage.width / 2;
    const heroTop = stage.top + stage.height * 0.38;
    return {
      opacity: Number(getComputedStyle(atlas.querySelector("canvas")).opacity),
      shadow: getComputedStyle(atlas).boxShadow,
      clear: [map, legend].every((r) => r.left > heroX + stage.height * 0.06 || r.bottom < heroTop),
    };
  });
  assert(layout.opacity > 0 && layout.opacity < 0.8);
  assert.equal(layout.shadow, "none");
  assert(layout.clear, "Expanded map covers the player");
}

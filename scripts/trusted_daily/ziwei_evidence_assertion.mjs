// A rendered quote must preserve its exact projected strings and remain visible.
const visualText = value => value.replace(/\s+/gu, " ").trim();
export async function matchesZiweiEvidence(block, row) {
 const title = (row.classic_title || row.title || row.source_title) + " · C";
 const quote = row.original_text || row.quote;
 const strong = block.locator(":scope > strong"), paragraph = block.locator(":scope > p");
 return await block.isVisible() && await strong.count() === 1 && await paragraph.count() === 1 &&
   await strong.isVisible() && await paragraph.isVisible() &&
   await strong.textContent() === title && await paragraph.textContent() === quote &&
   visualText(await strong.innerText()) === visualText(title) &&
   visualText(await paragraph.innerText()) === visualText(quote);
}

// A rendered projected citation must preserve exact strings, truncation flags and visibility.
export async function matchesProfessionalEvidence(block, row) {
 const title = (row.classic_title || row.title || row.source_title) + " · C"
   + (row.classic_title_excerpt === true ? " · 书名截取" : "")
   + (row.original_text_excerpt === true ? " · 原文截取" : "");
 const quote = row.original_text || row.quote;
 const strong = block.locator(":scope > strong"), paragraph = block.locator(":scope > p");
 return await block.isVisible() && await strong.count() === 1 && await paragraph.count() === 1 &&
   await strong.isVisible() && await paragraph.isVisible() &&
   await strong.textContent() === title && await paragraph.textContent() === quote &&
   await strong.innerText() === title && await paragraph.innerText() === quote &&
   await strong.evaluate(el=>getComputedStyle(el).whiteSpace) === "pre-wrap" &&
   await paragraph.evaluate(el=>getComputedStyle(el).whiteSpace) === "pre-wrap";
}
export const matchesZiweiEvidence = matchesProfessionalEvidence;

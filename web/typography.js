// Track Hangul runs separately so Latin letters, units and numbers keep their spacing.
const HANGUL = /\p{Script=Hangul}/u;
const HANGUL_RUN = /\p{Script=Hangul}+/gu;
const EXCLUDED =
  "script, style, noscript, textarea, input, select, option, optgroup, svg, math, canvas, pre, code, kbd, samp, .c-ko-text, [contenteditable]:not([contenteditable=false])";

function trackText(node) {
  const parent = node.parentElement;
  // A caller may update a text node in place instead of replacing its parent content.
  if (parent?.classList.contains("c-ko-text")) {
    if (/^\p{Script=Hangul}+$/u.test(parent.textContent)) return;
    const replacement = node.ownerDocument.createTextNode(parent.textContent);
    parent.replaceWith(replacement);
    trackText(replacement);
    return;
  }
  if (
    !parent ||
    parent.namespaceURI !== "http://www.w3.org/1999/xhtml" ||
    parent.closest(EXCLUDED) ||
    !HANGUL.test(node.data)
  )
    return;

  const doc = node.ownerDocument;
  const fragment = doc.createDocumentFragment();
  let offset = 0;
  for (const match of node.data.matchAll(HANGUL_RUN)) {
    if (match.index > offset)
      fragment.append(doc.createTextNode(node.data.slice(offset, match.index)));
    const run = doc.createElement("span");
    run.className = "c-ko-text";
    run.textContent = match[0];
    fragment.append(run);
    offset = match.index + match[0].length;
  }
  if (offset < node.data.length)
    fragment.append(doc.createTextNode(node.data.slice(offset)));
  // Keep one inline item in flex buttons; separate runs would discard spaces.
  const textRun = doc.createElement("span");
  textRun.className = "text-run";
  textRun.append(fragment);
  node.replaceWith(textRun);
}

function trackTree(root) {
  if (root.nodeType === Node.TEXT_NODE) {
    trackText(root);
    return;
  }
  const walker = root.ownerDocument.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
  );
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  nodes.forEach(trackText);
}

export function observeKoreanTypography(root) {
  trackTree(root);
  const options = { subtree: true, childList: true, characterData: true };
  const observer = new MutationObserver((records) => {
    const added = new Set();
    for (const record of records) {
      if (record.type === "characterData") added.add(record.target);
      else for (const node of record.addedNodes) added.add(node);
    }
    // Do not observe our own wrappers. Only newly inserted or changed text is processed.
    observer.disconnect();
    try {
      for (const node of added) {
        if (node.isConnected) trackTree(node);
      }
    } finally {
      observer.observe(root, options);
    }
  });
  observer.observe(root, options);
  return () => observer.disconnect();
}

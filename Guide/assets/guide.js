"use strict";
const $ = id => document.getElementById(id);
const {base, href} = document.body.dataset;
const rail = $("rail"), search = $("search"), nav = $("nav");
const mobile = matchMedia("(max-width: 850px)");
const groups = [...new Set(CHAPTERS.map(doc => doc[2]))];
const current = CHAPTERS.find(doc => doc[1] === href);
const normalize = s => s.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim();
const records = CHAPTERS.map(([title, url, group, source, sections]) => ({
  title, url, group, source, sections, heading: normalize([title, group, source].join(" ")),
  labels: sections.map(normalize)
}));

function node(tag, label, cls) {
  const element = document.createElement(tag);
  if (label !== null) element.textContent = label;
  if (cls) element.className = cls;
  return element;
}

function chapterLink(doc, section = -1) {
  const link = node("a", section < 0 ? doc.title : doc.sections[section]);
  link.href = base + doc.url + (section < 0 ? "" : "#s" + (section + 1));
  if (doc.url === href && section < 0) link.setAttribute("aria-current", "page");
  if (section >= 0) link.append(node("small", doc.title));
  return link;
}

function browse() {
  $("summary").textContent = "按主题查阅";
  const list = document.createDocumentFragment();
  for (const [n, group] of groups.entries()) {
    const area = node("details", null, "folder");
    const summary = node("summary", group);
    const docs = records.filter(doc => doc.group === group);
    summary.append(node("small", String(docs.length)));
    area.append(summary);
    area.open = current ? group === current[2] : n === 0;
    for (const doc of docs) area.append(chapterLink(doc));
    list.append(area);
  }
  nav.replaceChildren(list);
  const active = nav.querySelector("[aria-current]");
  if (active && active.offsetTop > nav.clientHeight) nav.scrollTop = active.offsetTop - nav.clientHeight / 3;
}

function results(text, max = 60) {
  const words = normalize(text).split(" ").filter(Boolean);
  if (!words.length) return browse();
  const hits = [];
  for (const doc of records) {
    const titleMatch = words.every(word => doc.heading.includes(word));
    if (titleMatch) hits.push([doc, -1, normalize(doc.title).includes(words.join(" ")) ? 0 : 2]);
    doc.labels.forEach((section, index) => {
      if (words.some(w => section.includes(w)) &&
          words.every(w => section.includes(w) || doc.heading.includes(w))) {
        hits.push([doc, index, words.every(w => section.includes(w)) ? 1 : 3]);
      }
    });
  }
  hits.sort((a, b) => a[2] - b[2]);
  $("summary").textContent = "找到 " + hits.length + " 个标题或小节";
  const group = node("div", null, "hits");
  for (const [doc, i] of hits.slice(0, max)) group.append(chapterLink(doc, i));
  if (!hits.length) group.append(node("p", "试试“眨眼”“绑定”或“分场”。"));
  if (hits.length > max) {
    const more = node("button", "再显示 " + Math.min(60, hits.length - max) + " 项");
    more.type = "button";
    more.onclick = () => {
      const previous = nav.scrollTop;
      results(text, max + 60);
      nav.scrollTop = previous;
    };
    group.append(more);
  }
  nav.replaceChildren(group);
  nav.scrollTop = 0;
}

function drawer(show, find = false) {
  const open = mobile.matches && show;
  rail.classList.toggle("open", open);
  document.body.classList.toggle("drawer", open);
  $("shade").hidden = !open;
  $("menu").setAttribute("aria-expanded", String(open));
  rail.inert = mobile.matches && !open;
  document.querySelector(".pane").inert = open;
  if (find) { search.focus(); search.select(); }
  else if (open) $("close").focus();
}

$("menu").onclick = () => drawer(true);
$("find").onclick = () => drawer(true, true);
$("shade").onclick = $("close").onclick = () => { drawer(false); $("menu").focus(); };
mobile.addEventListener("change", () => drawer(false));
nav.addEventListener("click", e => { if (e.target.closest("a")) drawer(false); });
search.oninput = () => results(search.value);
search.onkeydown = e => {
  if (e.key === "Enter" && !e.isComposing) nav.querySelector("a")?.click();
};
document.addEventListener("keydown", e => {
  if (e.isComposing) return;
  if ((e.key === "/" && e.target !== search) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
    e.preventDefault();
    drawer(true, true);
  }
  if (e.key === "Escape") {
    if (document.activeElement === search && search.value) {
      e.preventDefault();
      search.value = "";
      browse();
    } else { drawer(false); search.blur(); }
  }
});

async function copyBlock(button) {
  const block = button.closest(".code").querySelector("code");
  let ok = false;
  try { await navigator.clipboard.writeText(block.textContent); ok = true; }
  catch {
    const selection = getSelection();
    const range = document.createRange();
    range.selectNodeContents(block);
    selection.removeAllRanges(); selection.addRange(range);
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    if (ok) selection.removeAllRanges();
  }
  button.textContent = ok ? "已复制" : "已选中，请手动复制";
  $("copy-status").textContent = button.textContent;
  setTimeout(() => { button.textContent = "复制代码"; $("copy-status").textContent = ""; }, 2100);
}
document.addEventListener("click", e => {
  const button = e.target.closest("button.copy");
  if (button) copyBlock(button);
});
const sectionLinks = [...document.querySelectorAll(".toc a[href^='#s']")];
const headings = sectionLinks.map(a => $(a.hash.slice(1)));
let active;
function markSection() {
  let i = 0;
  for (let j = 0; j < headings.length && headings[j].getBoundingClientRect().top < 130; j++) i = j;
  if (active === i || !sectionLinks[i]) return;
  sectionLinks[active]?.removeAttribute("aria-current");
  const item = sectionLinks[i];
  item.setAttribute("aria-current", "location");
  active = i;
  const panel = item.parentElement;
  if (item.offsetTop < panel.scrollTop || item.offsetTop + item.clientHeight > panel.scrollTop + panel.clientHeight) {
    panel.scrollTop = item.offsetTop - panel.clientHeight / 3;
  }
}
drawer(false);
browse();
if (headings.length) {
  window.addEventListener("scroll", markSection, {passive: true});
  markSection();
}

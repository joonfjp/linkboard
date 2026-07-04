import {
  createLink,
  deleteLink,
  fetchConfig,
  fetchLinkMetadata,
  fetchLinks,
} from "./api.js";

const form = document.getElementById("form");
const input = document.getElementById("input");
const addBtn = document.getElementById("add");
const grid = document.getElementById("grid");
const empty = document.getElementById("empty");
const toast = document.getElementById("toast");
const head = document.querySelector(".head");
const search = document.getElementById("search");
const searchToggle = document.getElementById("searchToggle");
const searchInput = document.getElementById("searchInput");

let config = { showImages: false };

/** @type {{id:string,url:string,title:string,description?:string,image?:string,siteName?:string,favicon?:string,addedAt?:number}[]} */
let items = [];
const itemsById = new Map();
const pendingUrls = new Set();
let activeAdds = 0;

function replaceItems(nextItems) {
  items = nextItems;
  itemsById.clear();
  for (const item of items) itemsById.set(item.id, item);
}

function setAdding(active) {
  activeAdds += active ? 1 : -1;
  addBtn.disabled = activeAdds > 0;
  addBtn.classList.toggle("busy", activeAdds > 0);
}

// ---------------------------------------------------------------- helpers
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove("show"), 1800);
}

function normalizeUrl(raw) {
  let s = (raw || "").trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) {
    // only prepend if it looks like a domain
    if (/^[\w-]+(\.[\w-]+)+/.test(s)) s = "https://" + s;
    else return null;
  }
  try {
    return new URL(s).href;
  } catch {
    return null;
  }
}

function refreshEmpty() {
  applyFilter();
}

// Human-readable "time ago" from a timestamp (ms).
function timeAgo(ts) {
  if (!ts) return "";
  const diff = Date.now() - ts;
  const sec = Math.round(diff / 1000);
  if (sec < 45) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} min${min === 1 ? "" : "s"} ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} hour${hr === 1 ? "" : "s"} ago`;
  const day = Math.round(hr / 24);
  if (day < 7) return `${day} day${day === 1 ? "" : "s"} ago`;
  const wk = Math.round(day / 7);
  if (day < 30) return `${wk} week${wk === 1 ? "" : "s"} ago`;
  const mo = Math.round(day / 30);
  if (day < 365) return `${mo} month${mo === 1 ? "" : "s"} ago`;
  const yr = Math.round(day / 365);
  return `${yr} year${yr === 1 ? "" : "s"} ago`;
}

function copyWithTextarea(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.readOnly = true;
  ta.style.position = "fixed";
  ta.style.top = "-1000px";
  ta.style.left = "0";
  ta.style.width = "100vw";
  ta.style.height = "44px";
  ta.style.fontSize = "16px";
  ta.style.opacity = "0.01";
  ta.style.pointerEvents = "none";
  document.body.appendChild(ta);

  ta.focus({ preventScroll: true });
  ta.select();
  ta.setSelectionRange(0, text.length);

  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    // Use the asynchronous clipboard fallback below.
  }
  document.body.removeChild(ta);
  return ok;
}

async function copy(text) {
  // Async Clipboard API requires HTTPS/localhost and a fresh user gesture.
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* report failure below */
    }
  }

  return copyWithTextarea(text);
}

let selectedUrlEl = null;

function clearUrlSelection({ clearBrowserSelection = false } = {}) {
  if (!selectedUrlEl) return;

  selectedUrlEl.classList.remove("is-selected");
  if (document.activeElement === selectedUrlEl) selectedUrlEl.blur();
  selectedUrlEl = null;
  if (clearBrowserSelection) {
    window.getSelection?.().removeAllRanges();
  }
}

function selectUrlText(urlEl) {
  clearUrlSelection();
  selectedUrlEl = urlEl;
  urlEl.classList.add("is-selected");

  urlEl.focus({ preventScroll: true });
  urlEl.select();
  urlEl.setSelectionRange(0, urlEl.value.length);
  requestAnimationFrame(() => {
    urlEl.select();
    urlEl.setSelectionRange(0, urlEl.value.length);
  });
}

function openUrl(url) {
  if (window.matchMedia("(max-width: 540px)").matches) {
    window.location.href = url;
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

// ---------------------------------------------------------------- rendering
function cardMarkup(item) {
  const host = (() => {
    try {
      return new URL(item.url).hostname.replace(/^www\./, "");
    } catch {
      return item.siteName || "link";
    }
  })();

  const site = item.siteName || host;
  const thumb =
    config.showImages && item.image
      ? `<img class="card-thumb" src="${escapeAttr(item.image)}" alt="" loading="lazy" />`
      : "";
  const fav = item.favicon
    ? `<img src="${escapeAttr(item.favicon)}" alt="" />`
    : "";
  const desc = item.description
    ? `<div class="card-desc">${escapeHtml(item.description)}</div>`
    : "";
  const added = item.addedAt
    ? `<span class="card-time" title="${escapeAttr(
        new Date(item.addedAt).toLocaleString(),
      )}">${escapeHtml(timeAgo(item.addedAt))}</span>`
    : "";

  return `
    ${thumb}
    <div class="card-body">
      <div class="card-site">${fav}<span>${escapeHtml(site)}</span></div>
      <div class="card-title">${escapeHtml(item.title || item.url)}</div>
      ${desc}
      <div class="card-bottom">
        <input class="card-url" type="text" value="${escapeAttr(
          item.url,
        )}" readonly aria-label="Full URL" />
        <div class="card-actions">
          <button class="card-action card-select" type="button">Select</button>
          <button class="card-action card-open" type="button">Open</button>
        </div>
        <div class="card-meta">${added}</div>
      </div>
    </div>
    <button class="card-del" title="Remove" aria-label="Remove">×</button>
    <div class="copied">
      <span>✓ Copied</span>
    </div>`;
}

function loadingCardMarkup(url) {
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    // Keep the original URL as the loading label.
  }
  const thumb = config.showImages
    ? `<div class="card-thumb shimmer"></div>`
    : "";
  return `
    ${thumb}
    <div class="card-body">
      <div class="card-site"><span>${escapeHtml(host)}</span></div>
      <div class="card-title">Fetching preview…</div>
    </div>`;
}

function makeCardEl(item) {
  const el = document.createElement("article");
  el.className = "card";
  el.dataset.id = item.id;
  el.tabIndex = 0;
  el.setAttribute("role", "button");
  el.setAttribute("aria-label", `Copy ${item.title || item.url}`);
  el.innerHTML = cardMarkup(item);
  for (const image of el.querySelectorAll("img")) {
    image.addEventListener("error", () => image.remove(), { once: true });
  }
  wireCard(el, item);
  return el;
}

function wireCard(el, item) {
  function eventElement(e) {
    return e.target instanceof Element ? e.target : e.target?.parentElement;
  }

  function isCardControlTarget(e) {
    const target = eventElement(e);
    return !target || target.closest(".card-del, .card-url, .card-actions");
  }

  async function copyCard() {
    const ok = await copy(item.url);
    if (ok === true) {
      el.classList.add("flash");
      showToast("Link copied to clipboard");
      setTimeout(() => el.classList.remove("flash"), 650);
    } else {
      showToast("Couldn't copy");
    }
  }

  el.addEventListener("click", (e) => {
    if (e.button !== 0) return;
    if (isCardControlTarget(e)) return;
    copyCard();
  });

  el.addEventListener("keydown", (e) => {
    if (e.target !== el) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    copyCard();
  });

  const urlEl = el.querySelector(".card-url");
  if (urlEl) {
    const ignoreUrlTap = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    urlEl.addEventListener("pointerdown", ignoreUrlTap);
    urlEl.addEventListener("click", ignoreUrlTap);
  }

  const select = el.querySelector(".card-select");
  if (select && urlEl) {
    select.addEventListener("click", (e) => {
      e.stopPropagation();
      selectUrlText(urlEl);
    });
  }

  const open = el.querySelector(".card-open");
  if (open) {
    open.addEventListener("click", (e) => {
      e.stopPropagation();
      openUrl(item.url);
    });
  }

  const del = el.querySelector(".card-del");
  if (del) {
    del.addEventListener("click", async (e) => {
      e.stopPropagation();
      await removeItem(item.id, el);
    });
  }
}

async function removeItem(id, el) {
  const button = el.querySelector(".card-del");
  if (button) button.disabled = true;
  try {
    await deleteLink(id);
  } catch {
    if (button) button.disabled = false;
    showToast("Couldn't remove link");
    return;
  }

  items = items.filter((item) => item.id !== id);
  itemsById.delete(id);
  el.style.transition = "opacity .18s, transform .18s";
  el.style.opacity = "0";
  el.style.transform = "scale(.92)";
  setTimeout(() => {
    el.remove();
    refreshEmpty();
  }, 180);
}

function renderAll() {
  grid.innerHTML = "";
  for (const item of items) grid.appendChild(makeCardEl(item));
  refreshEmpty();
}

// ---------------------------------------------------------------- add flow
async function addLink(rawUrl) {
  const url = normalizeUrl(rawUrl);
  if (!url) {
    showToast("That doesn't look like a link");
    return;
  }
  if (items.some((it) => it.url === url)) {
    showToast("Already saved");
    return;
  }
  if (pendingUrls.has(url)) {
    showToast("Already being saved");
    return;
  }

  // optimistic placeholder card
  const placeholder = document.createElement("button");
  placeholder.className = "card loading";
  placeholder.type = "button";
  placeholder.dataset.pending = "true";
  placeholder.innerHTML = loadingCardMarkup(url);
  grid.prepend(placeholder);
  refreshEmpty();

  pendingUrls.add(url);
  setAdding(true);
  try {
    let metadata = {};
    try {
      metadata = await fetchLinkMetadata(url);
    } catch {
      showToast("Preview unavailable; saving link");
    }

    const candidate = {
      url,
      title: metadata.title || url,
      description: metadata.description || "",
      image: metadata.image || "",
      siteName: metadata.siteName || "",
      favicon: metadata.favicon || "",
      addedAt: Date.now(),
    };
    const { item, created } = await createLink(candidate);
    if (!created) {
      placeholder.remove();
      showToast("Already saved");
      return;
    }
    items.unshift(item);
    itemsById.set(item.id, item);
    const real = makeCardEl(item);
    placeholder.replaceWith(real);
  } catch {
    placeholder.remove();
    refreshEmpty();
    showToast("Couldn't save link");
  } finally {
    pendingUrls.delete(url);
    setAdding(false);
  }
}

// ---------------------------------------------------------------- escaping
function escapeHtml(s = "") {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escapeAttr(s = "") {
  return escapeHtml(s).replace(/"/g, "&quot;");
}

// ---------------------------------------------------------------- search
let query = "";

function matchesQuery(item, q) {
  if (!q) return true;
  const hay = [item.title, item.description, item.siteName, item.url]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => hay.includes(term));
}

function applyFilter() {
  let visible = grid.querySelectorAll(".card[data-pending]").length;
  grid.querySelectorAll(".card[data-id]").forEach((el) => {
    const item = itemsById.get(el.dataset.id);
    const show = item ? matchesQuery(item, query) : true;
    el.style.display = show ? "" : "none";
    if (show) visible++;
  });

  // Empty-state messaging differs for "no links" vs "no matches".
  if (items.length === 0 && visible === 0) {
    empty.classList.remove("hidden");
    empty.querySelector("p").textContent = "No links yet. Paste one to begin.";
    empty.querySelector(".empty-glyph").textContent = "⌘V";
  } else if (visible === 0) {
    empty.classList.remove("hidden");
    empty.querySelector("p").textContent = `No links match “${query}”.`;
    empty.querySelector(".empty-glyph").textContent = "🔍";
  } else {
    empty.classList.add("hidden");
  }
}

function openSearch() {
  head.classList.add("search-active");
  search.classList.add("open");
  searchToggle.setAttribute("aria-expanded", "true");
  searchInput.tabIndex = 0;
  searchInput.focus();
}

function closeSearch() {
  head.classList.remove("search-active");
  search.classList.remove("open");
  searchToggle.setAttribute("aria-expanded", "false");
  searchInput.tabIndex = -1;
  searchInput.value = "";
  query = "";
  applyFilter();
}

searchToggle.addEventListener("click", (e) => {
  e.stopPropagation();
  if (search.classList.contains("open")) {
    // If there's a query, keep it open; otherwise collapse.
    if (query) {
      searchInput.focus();
    } else {
      closeSearch();
    }
  } else {
    openSearch();
  }
});

searchInput.addEventListener("input", () => {
  query = searchInput.value.trim();
  applyFilter();
});

searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeSearch();
});

// Collapse on outside click when empty.
document.addEventListener("click", (e) => {
  if (!search.classList.contains("open")) return;
  if (search.contains(e.target)) return;
  if (!query) closeSearch();
});

// Dismiss URL selection on outside click.
document.addEventListener("click", (e) => {
  if (e.target.closest("#input")) return;
  if (!e.target.closest(".card-url, .card-select")) {
    clearUrlSelection({ clearBrowserSelection: true });
  }
});

// ---------------------------------------------------------------- events
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = input.value;
  if (!v.trim()) return;
  input.value = "";
  addLink(v);
});

// Global paste: if focus isn't in the input and nothing is selected,
// treat the pasted text as a submission.
window.addEventListener("paste", (e) => {
  const inField =
    document.activeElement === input ||
    document.activeElement?.tagName === "INPUT" ||
    document.activeElement?.tagName === "TEXTAREA";
  if (inField) return;

  const selection = window.getSelection?.().toString();
  if (selection) return;

  const text = e.clipboardData?.getData("text");
  if (text && text.trim()) {
    e.preventDefault();
    addLink(text);
  }
});

// ---------------------------------------------------------------- init
async function init() {
  try {
    config = { ...config, ...(await fetchConfig()) };
  } catch {
    // Use the privacy-preserving default when config cannot be loaded.
  }

  try {
    replaceItems(await fetchLinks());
  } catch {
    replaceItems([]);
    showToast("Couldn't reach server");
  }
  renderAll();
}

init();

// Keep relative timestamps fresh (e.g. "just now" -> "2 mins ago").
setInterval(() => {
  document.querySelectorAll(".card[data-id]").forEach((el) => {
    const item = itemsById.get(el.dataset.id);
    const timeEl = el.querySelector(".card-time");
    if (item && item.addedAt && timeEl) {
      timeEl.textContent = timeAgo(item.addedAt);
    }
  });
}, 60_000);

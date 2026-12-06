const $ = id => document.getElementById(id);
const selectedIds = new Set();
let data;
let lastCopy;
let downloading = false;
let downloadModule, downloadTools;
let zipUrl;
try { lastCopy = sessionStorage.getItem("hotpot-last-copy"); } catch {}

function getDownloadModule() {
  downloadModule ??= import("./download-images.js?v=10").then(module => {
    downloadTools = module;
    return module;
  }).catch(error => {
    downloadModule = undefined;
    throw error;
  });
  return downloadModule;
}

function refreshDownloadLinks() {
  if (zipUrl) {
    URL.revokeObjectURL(zipUrl);
    zipUrl = undefined;
    $("zip-link").hidden = true;
    $("zip-link").removeAttribute("href");
  }
  const picked = data.images.filter(photo => selectedIds.has(String(photo.id)));
  const single = $("single-download");
  single.hidden = picked.length !== 1;
  $("download-picks").hidden = picked.length === 1;
  if (picked.length === 1) single.href = picked[0].src;
  else single.removeAttribute("href");

  $("original-links").hidden = picked.length === 0;
  $("originals").replaceChildren(...picked.map(photo => {
    const link = document.createElement("a");
    link.href = photo.src;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = photo.alt || `图片 ${data.images.indexOf(photo) + 1}`;
    return link;
  }));
}

function drawCopy() {
  const options = data.copy.filter(line => line !== lastCopy);
  lastCopy = options[Math.floor(Math.random() * options.length)] ?? data.copy[0] ?? "";
  try { sessionStorage.setItem("hotpot-last-copy", lastCopy); } catch {}
  $("review").textContent = lastCopy;
  $("copy").textContent = "复制文案";
}

function updatePicker(message) {
  $("selection-status").textContent = message ?? (
    selectedIds.size ? `已选择 ${selectedIds.size} 张` : "还未选择图片"
  );
  $("download-picks").disabled = downloading || selectedIds.size === 0;
  $("save-images").disabled = downloading || selectedIds.size === 0;
  $("clear-picks").disabled = downloading || selectedIds.size === 0;
  for (const tile of $("choices").children) {
    tile.disabled = downloading;
    tile.setAttribute("aria-pressed", String(selectedIds.has(tile.dataset.photoId)));
  }
}

function preparePicker() {
  $("count").textContent = data.images.length ? data.images.length + " 张" : "暂无图片";
  $("picker").hidden = data.images.length === 0;
  const previewStatus = $("preview-status");
  const pending = new Map();
  const missed = new Map();
  const visible = new Set();
  const slow = new Set();
  let slowTimer;

  function updatePreviewStatus() {
    if (!previewStatus) return;
    const notice = missed.size || slow.size;
    previewStatus.hidden = !notice;
    $("preview-message").textContent = missed.size ? "部分缩略图没有加载出来。" : "图片加载较慢，可以稍等或重试。";
    $("retry-previews").hidden = !missed.size && !pending.size;
  }

  function watchVisiblePreviews() {
    if (slowTimer || ![...visible].some(img => pending.has(img) && !slow.has(img))) return;
    slowTimer = setTimeout(() => {
      slowTimer = undefined;
      for (const img of visible) {
        if (pending.has(img)) slow.add(img);
      }
      updatePreviewStatus();
    }, 8000);
  }
  const observer = previewStatus && typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) visible.add(target);
      else {
        visible.delete(target);
        slow.delete(target);
      }
    }
    watchVisiblePreviews();
    updatePreviewStatus();
  }) : null;

  function loadPreview(img, source, retry = false) {
    img.closest("button").classList.remove("preview-missing");
    missed.delete(img);
    pending.set(img, source);
    img.onload = () => {
      pending.delete(img);
      slow.delete(img);
      updatePreviewStatus();
    };
    img.onerror = () => {
      pending.delete(img);
      slow.delete(img);
      missed.set(img, source);
      img.closest("button").classList.add("preview-missing");
      updatePreviewStatus();
    };
    img.src = retry && !source.startsWith("data:") ? source + (source.includes("?") ? "&" : "?") + "retry=" + Date.now() : source;
  }

  if (previewStatus && data.images.length) {
    $("retry-previews").onclick = () => {
      const retries = new Map(missed);
      for (const img of slow) retries.set(img, pending.get(img));
      slow.clear();
      for (const [img, source] of retries) {
        if (source) loadPreview(img, source, true);
      }
      watchVisiblePreviews();
      updatePreviewStatus();
    };
  }

  const tiles = data.images.map((photo, index) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.dataset.photoId = String(photo.id);
    tile.setAttribute("aria-label", photo.alt || `图片 ${index + 1}`);
    const thumb = document.createElement("img");
    thumb.alt = "";
    thumb.loading = index < 3 ? "eager" : "lazy";
    thumb.decoding = "async";
    const check = document.createElement("span");
    check.textContent = "✓";
    check.setAttribute("aria-hidden", "true");
    tile.append(thumb, check);
    loadPreview(thumb, photo.preview || photo.src);
    tile.onclick = () => {
      const id = tile.dataset.photoId;
      if (!selectedIds.delete(id)) {
        selectedIds.add(id);
        getDownloadModule().then(({ preloadImage }) => preloadImage(photo.src)).catch(() => {});
      }
      refreshDownloadLinks();
      updatePicker();
    };
    return tile;
  });
  $("choices").replaceChildren(...tiles);
  for (const tile of tiles) observer?.observe(tile.querySelector("img"));
  updatePicker();
}

$("clear-picks").onclick = () => {
  selectedIds.clear();
  refreshDownloadLinks();
  updatePicker();
};
$("save-images").hidden = typeof navigator.share !== "function" || typeof navigator.canShare !== "function";
function selectedSources() {
  return data.images.filter(photo => selectedIds.has(String(photo.id))).map(photo => photo.src);
}
$("save-images").onclick = async () => {
  const sources = selectedSources();
  if (!sources.length || downloading) return;
  downloading = true;
  let message;
  try {
    const action = downloadTools?.openImageSaveMenu(sources);
    if (action) {
      updatePicker("请在系统菜单里选择保存图片或存到文件。");
      await action;
      return;
    }
    updatePicker("正在准备清晰图片…");
    const module = await getDownloadModule();
    message = await module.prepareImages(sources)
      ? "图片已就绪，再点一次「保存到手机」。"
      : "部分图片未能加载，已保留选择，请重试。";
  } catch (error) {
    if (error.name !== "AbortError") message = "这个浏览器没有提供直接保存。可以打开原图后长按保存。";
  } finally {
    downloading = false;
    updatePicker(message);
  }
};
$("download-picks").onclick = async () => {
  const sources = selectedSources();
  if (!sources.length || downloading) return;
  downloading = true;
  updatePicker("正在准备下载…");
  let message;
  try {
    const { downloadImages, zipFilename } = await getDownloadModule();
    const url = await downloadImages(sources, complete => updatePicker(`清晰图片已就绪 ${complete} / ${sources.length} 张`));
    if (zipUrl) URL.revokeObjectURL(zipUrl);
    zipUrl = url;
    const link = $("zip-link");
    link.href = url;
    link.download = zipFilename;
    link.hidden = false;
    message = "ZIP 已就绪，未开始下载时可点下方链接。";
  } catch {
    message = "部分清晰图片未能下载。已保留选择，请重试。";
  } finally {
    downloading = false;
    updatePicker(message);
  }
};

$("draw").onclick = drawCopy;
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("review").textContent); $("copy").textContent = "已复制"; }
  catch { $("copy").textContent = "请长按文案复制"; }
};

window.addEventListener("hashchange", () => location.reload());
async function readGallery() {
  const published = JSON.parse($("gallery-data").textContent);
  if (typeof published === "object") return published;

  const secret = location.hash.slice(1);
  if (!/^[\w-]{43}$/.test(secret)) throw Error("请使用完整测试链接打开，包括 # 后面的部分。");
  const raw = Uint8Array.from(atob(secret.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const bytes = Uint8Array.from(atob(published), c => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({name:"AES-GCM", iv:bytes.slice(0, 12)}, key, bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(plain));
}

readGallery().then(gallery => {
  data = gallery;
  $("title").textContent = data.name;
  preparePicker();
  drawCopy();
  $("content").hidden = $("draw").hidden = false;
  $("info").textContent = "";
  if ($("startup")) $("startup").hidden = true;
}).catch(error => {
  $("info").textContent = error.name === "OperationError" ? "链接不匹配，请检查完整测试链接。" : error.message;
});

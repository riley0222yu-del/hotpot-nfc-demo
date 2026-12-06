const $ = id => document.getElementById(id);
const selectedIds = new Set();
let data;
let lastCopy;
let downloading = false;
let downloadModule, downloadTools;
try { lastCopy = sessionStorage.getItem("hotpot-last-copy"); } catch {}

function getDownloadModule() {
  downloadModule ??= import("./download-images.js?v=9").then(module => {
    downloadTools = module;
    return module;
  }).catch(error => {
    downloadModule = undefined;
    throw error;
  });
  return downloadModule;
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
    if (error.name !== "AbortError") message = "这个浏览器暂时无法直接保存，请用 ZIP 下载。";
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
    const { downloadImages } = await getDownloadModule();
    await downloadImages(sources, complete => updatePicker(`清晰图片已就绪 ${complete} / ${sources.length} 张`));
    message = "已生成 ZIP，请查看浏览器下载记录。";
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

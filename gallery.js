import { downloadImages, preloadImage } from "./download-images.js?v=7";

const $ = id => document.getElementById(id);
const selectedIds = new Set();
let data;
let lastCopy;
let downloading = false;
try { lastCopy = sessionStorage.getItem("hotpot-last-copy"); } catch {}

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
  $("clear-picks").disabled = downloading || selectedIds.size === 0;
  for (const tile of $("choices").children) {
    tile.disabled = downloading;
    tile.setAttribute("aria-pressed", String(selectedIds.has(tile.dataset.photoId)));
  }
}

function preparePicker() {
  $("count").textContent = data.images.length ? data.images.length + " 张" : "暂无图片";
  $("picker").hidden = data.images.length === 0;
  const tiles = data.images.map((photo, index) => {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.dataset.photoId = String(photo.id);
    tile.setAttribute("aria-label", photo.alt || `图片 ${index + 1}`);
    const thumb = document.createElement("img");
    thumb.alt = "";
    thumb.loading = "lazy";
    thumb.src = photo.preview || photo.src;
    const check = document.createElement("span");
    check.textContent = "✓";
    check.setAttribute("aria-hidden", "true");
    tile.append(thumb, check);
    tile.onclick = () => {
      const id = tile.dataset.photoId;
      if (!selectedIds.delete(id)) {
        selectedIds.add(id);
        preloadImage(photo.src);
      }
      updatePicker();
    };
    return tile;
  });
  $("choices").replaceChildren(...tiles);
  updatePicker();
}

$("clear-picks").onclick = () => {
  selectedIds.clear();
  updatePicker();
};
$("download-picks").onclick = async () => {
  const sources = data.images.filter(photo => selectedIds.has(String(photo.id))).map(photo => photo.src);
  if (!sources.length || downloading) return;
  downloading = true;
  updatePicker("正在准备下载…");
  let message;
  try {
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
}).catch(error => {
  $("info").textContent = error.name === "OperationError" ? "链接不匹配，请检查完整测试链接。" : error.message;
});

const $ = id => document.getElementById(id);
let data;
const selectedIds = new Set();
const memory = "hotpot-draw";
let last;
try { last = JSON.parse(sessionStorage.getItem(memory)); } catch {}
function draw() {
  const random = n => Math.floor(Math.random() * n);
  const pick = array => array[random(array.length)];
  const counts = [2,3,4].filter(n => n <= data.images.length);
  const n = pick(counts.filter(n => n !== last?.ids.length)) ?? counts[0] ?? 0;
  const fresh = data.images.filter(p => !last?.ids.includes(p.id));
  const pool = fresh.length >= n ? fresh : [...data.images];
  const photos = Array.from({length:n}, () => pool.splice(random(pool.length),1)[0]);
  const slot = pick(data.copy.map((_,i)=>i).filter(i=>i !== last?.slot));
  last = {slot,ids:photos.map(p=>p.id)};
  try { sessionStorage.setItem(memory,JSON.stringify(last)); } catch {}
  $("title").textContent = data.name;
  $("review").textContent = data.copy[slot];
  $("copy").textContent = "复制文案";
  showPhotos(photos);
  $("info").textContent = "";
}

function showPhotos(photos) {
  $("count").textContent = photos.length ? photos.length + " 张" : "暂无图片";
  $("pictures").replaceChildren(...photos.map((p,i)=>{
    const figure = document.createElement("figure");
    const img = new Image();
    img.src=p.src;
    img.alt=p.alt || "店铺配图 " + (i+1);
    const a=document.createElement("a");
    const extension=(p.src.startsWith("data:image/webp;") || p.src.endsWith(".webp"))?"webp":"jpg";
    a.textContent="保存图片"; a.href=p.src; a.download="shop-"+p.id+"."+extension;
    const caption=document.createElement("figcaption");
    caption.append(a); figure.append(img,caption); return figure;
  }));
}

function updatePicker() {
  const status = $("selection-status");
  status.textContent = selectedIds.size ? `已选择 ${selectedIds.size} 张` : "还未选择图片";
  $("apply-picks").disabled = selectedIds.size === 0;
  $("clear-picks").disabled = selectedIds.size === 0;
  for (const tile of $("choices").children) {
    tile.setAttribute("aria-pressed", String(selectedIds.has(tile.dataset.photoId)));
  }
}

function preparePicker() {
  $("picker").hidden = data.images.length < 2;
  $("picker").addEventListener("toggle", () => {
    if (!$("picker").open || $("choices").children.length) return;
    const tiles = data.images.map((photo, index) => {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.dataset.photoId = String(photo.id);
      tile.setAttribute("aria-label", photo.alt || `图片 ${index + 1}`);
      const thumb = document.createElement("img");
      thumb.alt = "";
      thumb.loading = "lazy";
      thumb.src = /^\.\/d\/\d+\.jpg$/.test(photo.src) ? photo.src.replace(".jpg", "-small.jpg") : photo.src;
      const check = document.createElement("span");
      check.textContent = "✓";
      check.setAttribute("aria-hidden", "true");
      tile.append(thumb, check);
      tile.onclick = () => {
        const id = tile.dataset.photoId;
        if (!selectedIds.delete(id)) selectedIds.add(id);
        updatePicker();
      };
      return tile;
    });
    $("choices").replaceChildren(...tiles);
    updatePicker();
  });
  $("clear-picks").onclick = () => {
    selectedIds.clear();
    updatePicker();
  };
  $("apply-picks").onclick = () => {
    const picked = data.images.filter(photo => selectedIds.has(String(photo.id)));
    if (!picked.length) return;
    showPhotos(picked);
    $("picker").open = false;
    $("pictures").scrollIntoView({block:"nearest"});
  };
}

$("draw").onclick = () => {
  selectedIds.clear();
  updatePicker();
  draw();
};
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("review").textContent); $("copy").textContent="已复制"; }
  catch { $("copy").textContent="请长按文案复制"; }
};
window.addEventListener("hashchange",()=>location.reload());
async function start(){
  const publishedGallery=JSON.parse($("gallery-data").textContent);
  if(typeof publishedGallery==="object"){
    data=publishedGallery;
    $("content").hidden=$("draw").hidden=false;
    preparePicker();
    draw();
    return;
  }
  const secret=location.hash.slice(1);
  if(!/^[\w-]{43}$/.test(secret))throw Error("请使用完整测试链接打开，包括 # 后面的部分。");
  const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
  const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
  const bytes=Uint8Array.from(atob(publishedGallery),c=>c.charCodeAt(0));
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12)},key,bytes.slice(12));
  data=JSON.parse(new TextDecoder().decode(plain));
  $("content").hidden=$("draw").hidden=false;
  preparePicker();
  draw();
}
start().catch(e=>{ $("info").textContent=e.name==="OperationError"?"链接不匹配，请检查完整测试链接。":e.message; });

const $ = id => document.getElementById(id);
let data;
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
  $("count").textContent = n ? n + " 张" : "请上传至少 2 张";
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
  $("info").textContent = "";
}
$("draw").onclick = draw;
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
  draw();
}
start().catch(e=>{ $("info").textContent=e.name==="OperationError"?"链接不匹配，请检查完整测试链接。":e.message; });

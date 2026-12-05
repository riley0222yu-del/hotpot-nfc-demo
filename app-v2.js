const $ = id => document.getElementById(id);
const encoder = new TextEncoder();
const api = "https://api.github.com/repos/riley0222yu-del/hotpot-nfc-demo/contents/index.html";
const inlineGallery = /(<script id="gallery-data" type="application\/json">)"[A-Za-z0-9+/=]*"(<\/script>)/;
let data, key, publishedGallery, dirty = false;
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
    img.alt="店铺配图 " + (i+1);
    const a=document.createElement("a");
    const extension=p.src.startsWith("data:image/webp;")?"webp":"jpg";
    a.textContent="保存图片"; a.href=p.src; a.download="shop-"+p.id+"."+extension;
    const caption=document.createElement("figcaption");
    caption.append(a); figure.append(img,caption); return figure;
  }));
  $("info").textContent = dirty ? "正在预览未发布的修改。" : "";
}
$("draw").onclick = draw;
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("review").textContent); $("copy").textContent="已复制"; }
  catch { $("copy").textContent="请长按文案复制"; }
};
function changed(){
  dirty=true;
  $("message").textContent="有未发布的修改。";
}
function gallery(){
  $("total").textContent=data.images.length+" / 20 张";
  $("append").disabled=data.images.length>=20;
  $("gallery").replaceChildren(...data.images.map((p,i)=>{
    const li=document.createElement("li");
    const img=new Image(); img.src=p.src; img.alt="图片 "+(i+1);
    const edit=document.createElement("button"); edit.textContent="更换";edit.className="secondary";edit.onclick=()=>selectImages(i);
    const remove=document.createElement("button");remove.textContent="移除";remove.className="secondary";
    remove.onclick=()=>{data.images.splice(i,1);changed();gallery()};
    li.append(img,edit,remove);return li;
  }));
}
function panel(open){
  $("visitor").hidden=open; $("panel").hidden=!open;
  window.scrollTo(0,0);
}
$("entry").onclick=e=>{e.preventDefault();panel(true)};
$("shop").oninput=$("lines").oninput=changed;
function validate(){
  const copy=$("lines").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(! $("shop").value.trim() || copy.length!==30 || copy.some(s=>s.length>300)){
    alert("请填写店名及 30 条文案，每条最多 300 字。"); return false;
  }
  data.name=$("shop").value.trim();data.copy=copy;return true;
}
$("preview").onclick=()=>{if(validate()){panel(false);draw()}};
async function busy(task){
  $("editor").disabled=$("preview").disabled=true;
  try { await task(); } catch(e){alert(e.message)}
  finally { $("editor").disabled=$("preview").disabled=false; }
}
async function photo(file){
  if(file.size>4194304 || !["image/jpeg","image/png","image/webp"].includes(file.type))throw Error("请选 4 MB 内的 JPG、PNG 或 WebP。");
  const img = await createImageBitmap(file);
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,600/Math.max(img.width,img.height));
  canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close();
  let src=canvas.toDataURL("image/webp",.72);
  if(src.length>45000)src=canvas.toDataURL("image/webp",.52);
  if(!src.startsWith("data:image/webp;"))src=canvas.toDataURL("image/jpeg",.65);
  return {id:crypto.randomUUID(),src};
}
function selectImages(mode){
  const input=$("files");
  input.value="";input.multiple=typeof mode==="string";
  input.onchange=()=>busy(async()=>{
    const files=[...input.files];
    if(!files.length)return;
    if(files.length+(mode==="append"?data.images.length:0)>20)throw Error("图库最多 20 张。");
    const items=[];
    for(const file of files)items.push(await photo(file));
    if(mode==="replace")data.images=items;
    else if(mode==="append")data.images.push(...items);
    else data.images[mode]=items[0];
    changed();gallery();
  });
  input.click();
}
$("replace").onclick=()=>selectImages("replace");
$("append").onclick=()=>selectImages("append");
async function pack(){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,encoder.encode(JSON.stringify(data)));
  return new Blob([iv,encrypted]);
}
async function base64(blob) {
  return await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(",")[1]);
    reader.onerror=reject;
    reader.readAsDataURL(blob);
  });
}
async function updatedPage() {
  const response=await fetch("./index.html",{cache:"no-cache",signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error("无法读取线上页面，请稍后再试。");
  const bytes=await response.arrayBuffer();
  const page=new TextDecoder().decode(bytes);
  const match=page.match(inlineGallery);
  if(!match || match[0]!==match[1]+JSON.stringify(publishedGallery)+match[2]){
    throw Error("线上素材已更新，请刷新后再编辑。");
  }
  const gallery=await base64(await pack());
  const html=page.replace(inlineGallery, (_,start,end)=>start+JSON.stringify(gallery)+end);
  const gitBlob=new Blob(["blob "+bytes.byteLength+"\0",bytes]);
  const hash=await crypto.subtle.digest("SHA-1",await gitBlob.arrayBuffer());
  const sha=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  return {html,sha,gallery};
}
$("export").onclick=()=>busy(async()=>{
  if(!validate())return;
  const {html}=await updatedPage();
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));a.download="index.html";a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  $("message").textContent="请确认文件名为 index.html，上传到 GitHub 后提交更改。";
});
$("publish").onclick=()=>busy(async()=>{
  if(!validate())return;
  const token=$("token").value.trim();$("token").value="";
  if(!token.startsWith("github_pat_"))throw Error("请输入此仓库的细粒度令牌。");
  const {html,sha,gallery}=await updatedPage();
  const content=await base64(new Blob([html]));
  const res=await fetch(api,{method:"PUT",redirect:"error",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:JSON.stringify({branch:"main",message:"Update encrypted shop library",sha,content})});
  if(!res.ok)throw Error(res.status===409?"线上已有更新，请先备份本次编辑，再刷新页面。":"发布失败，请检查网络、令牌及仓库写入权限。");
  publishedGallery=gallery;dirty=false;
  $("message").textContent="已提交。GitHub 完成部署后，刷新访客页查看。";
});
window.addEventListener("beforeunload",e=>{if(dirty){e.preventDefault();e.returnValue=true}});
window.addEventListener("pageshow",e=>{if(e.persisted && data && !dirty)location.reload()});
window.addEventListener("hashchange",()=>location.reload());
async function start(){
  const secret=location.hash.slice(1);
  if(!/^[\w-]{43}$/.test(secret))throw Error("请使用完整测试链接打开，包括 # 后面的部分。");
  const raw=Uint8Array.from(atob(secret.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
  key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt","encrypt"]);
  publishedGallery=JSON.parse($("gallery-data").textContent);
  const bytes=Uint8Array.from(atob(publishedGallery),c=>c.charCodeAt(0));
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12)},key,bytes.slice(12));
  data=JSON.parse(new TextDecoder().decode(plain));
  $("shop").value=data.name;$("lines").value=data.copy.join("\n");
  $("content").hidden=$("draw").hidden=false;
  draw();gallery();
}
start().catch(e=>{ $("info").textContent=e.name==="OperationError"?"链接不匹配，请检查完整测试链接。":e.message; });


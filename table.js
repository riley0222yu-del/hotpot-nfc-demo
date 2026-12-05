'use strict';
const $=id=>document.getElementById(id), read=id=>JSON.parse($(id).textContent);
const data=read('public'), dishes=data.menu, photo=i=>'./d/'+i+'.webp';
const groups=['锅底','肉类','丸滑海鲜','蔬菜豆品','小吃'], start=[0,4,8,11,17,20];
const params=new URLSearchParams(location.search);
const table=/^[A-Za-z0-9-]{1,8}$/.test(params.get('table')||'')?params.get('table')+' 桌':'';
const key='menu5:'+table+JSON.stringify(dishes);
function load(k,f){try{return JSON.parse(sessionStorage.getItem(k))??f}catch{return f}}
function save(k,v){try{sessionStorage.setItem(k,JSON.stringify(v))}catch{}}
let empty=()=>dishes.map(()=>0),state=load(key,{cart:empty(),note:'',last:null}),group=0,finished=false;
const price=x=>'¥'+Number(x.toFixed(2));
const total=cart=>cart.reduce((sum,n,i)=>sum+Math.round(dishes[i][1]*100)*n,0)/100;
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
$('brand').textContent=data.name;
if(table)$('table').textContent=table+' · 演示';
$('star').textContent=dishes[0][0];
$('starprice').textContent=price(dishes[0][1])+' / 锅';
$('memo').value=state.note;
$('memo').oninput=()=>{state.note=$('memo').value;save(key,state)};
function step(i){
 const q=state.cart[i],name=esc(dishes[i][0]);
 return '<div class="step">'+(q?'<button data-sub="'+i+'" aria-label="减少'+name+'"><i>−</i></button><span>'+q+'</span>':'')+'<button data-add="'+i+'" aria-label="添加'+name+'" '+(q>=99?'disabled':'')+'><i>+</i></button></div>';
}
function render(){
 const n=state.cart.reduce((a,b)=>a+b,0);
 $('sum').textContent=price(total(state.cart));$('qty').textContent=n?'已选 '+n+' 份':'还没选菜';
 $('check').disabled=!n;$('past').hidden=!state.last;$('pick').textContent=state.cart[0]?'再加一锅':'选这锅';
 $('pick').disabled=state.cart[0]>=99;
 $('cats').innerHTML=groups.map((name,i)=>'<button data-group="'+i+'" aria-pressed="'+(i===group)+'">'+name+'</button>').join('');
 $('group').textContent=groups[group];
 $('list').innerHTML=dishes.map(([name,p,desc],i)=>i<start[group]||i>=start[group+1]?'':'<article class="dish"><img loading="lazy" alt="'+esc(name)+'" src="'+photo(i)+'"><div class="desc"><h3>'+esc(name)+'</h3><small>'+esc(desc)+'</small><div class="row"><b>'+price(p)+'</b>'+step(i)+'</div></div></article>').join('');
}
function sheet(receipt){
 finished=receipt;
 const order=receipt?state.last:state;
 $('heading').textContent=receipt?'点餐清单':'核对已选菜品';
 $('items').innerHTML=order.cart.map((n,i)=>n?'<div class="row"><div><strong>'+esc(dishes[i][0])+'</strong><small>'+price(dishes[i][1])+' × '+n+' = '+price(n*dishes[i][1])+'</small></div>'+(receipt?'':step(i))+'</div>':'').join('');
 $('cost').textContent=price(total(order.cart));$('label').hidden=receipt;
 $('savedNote').hidden=!receipt||!order.note;$('savedNote').textContent='备注　'+order.note;
 $('notice').textContent=(table?table+' · ':'')+(receipt?'演示清单已生成，未发送给店员。':'仅生成本页清单，不向店员下单或付款。');
 $('done').textContent=receipt?'返回菜单':'生成点餐清单';
 if(!$('sheet').open){$('sheet').showModal();$('sheet').scrollTop=0}
}
$('check').onclick=()=>sheet(false);$('past').onclick=()=>sheet(true);
$('close').onclick=()=>$('sheet').close();
$('done').onclick=()=>{
 if(finished){$('sheet').close();tab(false);return}
 if(!state.cart.some(Boolean))return;
 state={last:{cart:state.cart,note:state.note.trim()},cart:empty(),note:''};
 $('memo').value='';save(key,state);render();sheet(true);$('sheet').scrollTop=0;
};
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 const {group:g,add,sub}=b.dataset;
 if(g!==undefined){const stuck=$('cats').getBoundingClientRect().top<=1;group=+g;render();if(stuck)window.scrollTo(0,window.scrollY+document.querySelector('.hero').getBoundingClientRect().bottom);return}
 if(add===undefined&&sub===undefined)return;
 const i=Number(add??sub);
 state.cart[i]=Math.max(0,Math.min(99,state.cart[i]+(add===undefined?-1:1)));
 save(key,state);render();
 if($('sheet').open){if(state.cart.some(Boolean))sheet(false);else $('sheet').close()}
});
let gallery,last=load('draw5',null);
async function reviewData(){
 const encoded=read('gallery-data');
 if(!encoded)return {copy:data.copy,images:dishes.map((d,i)=>({id:i,src:photo(i),alt:d[0]}))};
 const secret=location.hash.slice(1);
 if(!/^[\w-]{43}$/.test(secret))throw Error();
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const k=await crypto.subtle.importKey('raw',bytes(secret.replace(/-/g,'+').replace(/_/g,'/')),'AES-GCM',false,['decrypt']);
 const raw=bytes(encoded);
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:raw.slice(0,12)},k,raw.slice(12))));
}
function draw(){
 const pick=a=>a[Math.floor(Math.random()*a.length)];
 const {images,copy}=gallery;
 const counts=[2,3,4].filter(n=>n<=images.length);
 const n=pick(counts.filter(x=>x!==last?.ids.length))??counts[0]??images.length;
 let pool=images.filter(x=>!last?.ids.includes(x.id));if(pool.length<n)pool=[...images];
 const list=Array.from({length:n},()=>pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
 const words=pick(copy.filter(x=>x!==last?.words))??copy[0];
 last={ids:list.map(x=>x.id),words};save('draw5',last);
 $('words').textContent=words;$('copy').textContent='复制文案';
 $('pics').replaceChildren(...list.map(p=>{const img=new Image();img.alt=p.alt||'店铺示例配图';img.loading="lazy";img.src=p.src;return img}));
}
$('draw').onclick=draw;
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('words').textContent);$('copy').textContent='已复制'}catch{$('copy').textContent='请长按文案复制'}};
function tab(r){
 $('review').hidden=!r;$('menu').hidden=$('bar').hidden=r;
 $('sample').setAttribute('aria-pressed',String(r));$('food').setAttribute('aria-pressed',String(!r));window.scrollTo(0,0);
}
$('sample').onclick=()=>tab(true);$('food').onclick=()=>tab(false);
render();
$('draw').disabled=$('copy').disabled=true;
reviewData().then(g=>{gallery=g;draw();$('draw').disabled=$('copy').disabled=false}).catch(()=>{$('words').textContent='请从贴纸打开完整链接以查看评价素材。'});
window.addEventListener('hashchange',()=>location.reload());

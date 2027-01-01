(function(root){
'use strict';
const isRecord=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const bounded=(n,lo,hi)=>Math.min(hi,Math.max(lo,Math.round(n)));
function sanitizeOffers(raw,products,collections=[]){
 if(!Array.isArray(raw))return [];
 const seen=new Set(), valid=[];
 const retail=products.find(p=>!p.gift);
 for(const o of raw.slice(0,5)){
  if(!isRecord(o)||!Number.isSafeInteger(o.id)||o.id<1||seen.has(o.id))continue;
  if(!['product','collection','fixed','percent','gift'].includes(o.kind)||typeof o.enabled!=='boolean'||!Number.isFinite(o.threshold))continue;
  if(o.kind!=='gift'&&!Number.isFinite(o.value))continue;
  const target=o.kind==='collection'?collections.find(c=>c.id===o.target):(o.kind==='gift'||o.kind==='product')
   ? products.find(p=>p.id===o.target&&(o.kind==='gift'?!!p.gift:!p.gift))
   : retail;
  if(!target)continue;
  seen.add(o.id);
  valid.push({id:o.id,kind:o.kind,target:target.id,enabled:o.enabled,threshold:bounded(o.threshold,1,500000),value:o.kind==='gift'?0:bounded(o.value,1,o.kind==='fixed'?500000:100)});
 }
 return valid;
}
root.CartState={sanitizeOffers};
})(globalThis);

(function(root){
'use strict';
const state=root.CartState;
function priceCart(products, quantities, offers, collections=[]) {
 const lines=[];
 for(const p of products){
   if(p.gift||!quantities||!Object.hasOwn(quantities,p.id))continue;
   const raw=quantities[p.id];
   if(!Number.isFinite(raw))continue;
   const quantity=Math.min(99,Math.max(0,Math.floor(raw)));
   if(quantity)lines.push({...p,quantity,gross:p.price*quantity,discount:0,collectionDiscounts:[]});
 }
 const subtotal=lines.reduce((a,b)=>a+b.gross,0);
 let remaining=subtotal;
 const rewards=[],gifts=new Map(),collectionProgress=[];
 const sorted=state.sanitizeOffers(offers,products,collections).sort((a,b)=>a.threshold-b.threshold);
 for(const o of sorted.filter(o=>o.enabled&&(o.kind==='product'||o.kind==='collection'))){
  const coll=o.kind==='collection'?collections.find(c=>c.id===o.target):null;
  const eligible=coll?lines.filter(l=>coll.productIds.includes(l.id)):lines.filter(l=>l.id===o.target);
  const qualifiedSubtotal=coll?eligible.reduce((sum,l)=>sum+l.gross,0):subtotal;
  let total=0;
  if(qualifiedSubtotal>=o.threshold)for(const line of eligible){
   const amount=Math.min(line.gross-line.discount,Math.round(line.gross*o.value/100));
   if(amount<=0)continue;
   line.discount+=amount;remaining-=amount;total+=amount;
   if(coll)line.collectionDiscounts.push({name:coll.name,rate:o.value,amount});
  }
  if(coll)collectionProgress.push({id:o.id,name:coll.name,rate:o.value,threshold:o.threshold,subtotal:qualifiedSubtotal,amount:total});
  if(total)rewards.push({id:o.id,amount:total,kind:o.kind});
 }
 for(const o of sorted.filter(o=>o.enabled&&o.kind!=='product'&&o.kind!=='collection')){
  if(!subtotal||subtotal<o.threshold)continue;
  if(o.kind==='gift'){
   const p=products.find(p=>p.id===o.target);if(!p||gifts.has(p.id))continue;
   gifts.set(p.id,p);rewards.push({id:o.id,amount:p.price,kind:o.kind});
  }else{
   const amount=Math.min(remaining,o.kind==='fixed'?o.value:Math.round(remaining*o.value/100));
   if(amount<=0)continue;
   remaining-=amount;rewards.push({id:o.id,amount,kind:o.kind});
  }
 }
 return {lines,collectionProgress,subtotal,remaining,rewards,gifts:[...gifts.values()],discount:subtotal-remaining,giftValue:[...gifts.values()].reduce((n,p)=>n+p.price,0)};
}
 root.CartPricing={priceCart};
})(globalThis);

(function(root){
'use strict';
const pricing=root.CartPricing;
const catalog={EXTRA10:{percent:10,combines:true},BEST15:{percent:15,combines:false}};
function quote(products,cart,offers,collections,{code='',giftStock=true}={}){
 const enabled=giftStock?offers:offers.filter(o=>o.kind!=='gift');
 const base=pricing.priceCart(products,cart,enabled,collections);
 const normalized=typeof code==='string'?code.trim().toUpperCase():'';
 const coupon=Object.hasOwn(catalog,normalized)?catalog[normalized]:null;
 if(!normalized||!base.lines.length)return {...base,coupon:{state:'none',amount:0}};
 if(!coupon)return {...base,coupon:{state:'invalid',amount:0}};
 const candidateBase=coupon.combines?base:pricing.priceCart(products,cart,[],collections);
 const amount=Math.min(candidateBase.remaining,Math.round(candidateBase.remaining*coupon.percent/100));
 if(coupon.combines){
   if(!amount)return {...base,coupon:{state:'covered',amount:0}};
   return {...base,discount:base.discount+amount,remaining:base.remaining-amount,coupon:{state:'applied',amount}};
 }
 if(candidateBase.remaining-amount>=base.remaining||base.giftValue>0)return {...base,coupon:{state:'better',amount:0}};
 return {...candidateBase,discount:amount,remaining:candidateBase.remaining-amount,coupon:{state:'exclusive',amount}};
}
const api={quote};
root.CartCheckout=api;
})(globalThis);

'use strict';
const $=s=>document.querySelector(s);
const money=n=>'₹'+Number(n).toLocaleString('en-IN');
const products=[
 {id:'tee',name:'Studio Tee',variant:'Stone / M',price:899,tone:'#e5eddd',shape:'M5 6l4-3h6l4 3 3 5-4 2-2-2v9H8v-9l-2 2-4-2 3-5Z'},
 {id:'cap',name:'Field Cap',variant:'Forest / One size',price:549,tone:'#d7ecdf',shape:'M4 15v-3a8 8 0 0 1 16 0v3H4Zm0 0c-1 1-2 3 0 4 4 1 10 0 16-4'},
 {id:'pouch',name:'Carry Pouch',variant:'Clay / Small',price:699,tone:'#f2e0d3',shape:'M5 6h14l2 13H3L5 6Zm3 4h8m2-4v5'},
 {id:'socks',name:'Ridge Socks',variant:'Oat / One size',price:349,tone:'#ede6d7',shape:'M7 3h7v10l4 3q2 2 0 4h-7l-4-4V3Zm0 3h7m-7 3h7'},
 {id:'tote',name:'Gift Tote',variant:'Natural canvas',price:199,tone:'#f6ecd2',shape:'M6 8h12l2 12H4L6 8Zm3 2V7a3 3 0 0 1 6 0v3',gift:true},
 {id:'patch',name:'Logo Patch',variant:'Woven cotton',price:99,tone:'#e4e0f4',shape:'M12 3l8 4v9l-8 5-8-5V7l8-4Zm-3 9 2 2 4-4',gift:true}
];
const collections=[
 {id:'essentials',name:'Everyday Essentials',productIds:['tee','socks']},
 {id:'carry',name:'Carry & Go',productIds:['cap','pouch']}
];
const defaultRelated={enabled:true,heading:'You may also like',layout:'list',map:{tee:['cap','socks'],cap:['tee','pouch'],pouch:['cap','socks'],socks:['tee','pouch']}};
const availableProducts=products.filter(p=>!p.gift);
const defaultOffers=[
 {id:1,threshold:1200,kind:'product',value:15,target:'tee',enabled:true},
 {id:2,threshold:1800,kind:'fixed',value:150,target:'tee',enabled:true},
 {id:3,threshold:2200,kind:'gift',value:0,target:'tote',enabled:true}
];
const defaultBrand={name:'Your cart',layout:'standard',font:'modern',radius:'10',accent:'#184836',surface:'#ffffff',ink:'#1a2920',checkoutLabel:'Preview checkout'};
const fonts={modern:'Arial, Helvetica, sans-serif',editorial:'Georgia, serif',system:'system-ui, sans-serif',mono:'ui-monospace, monospace'};
const getProd=id=>products.find(p=>p.id===id);
const posInt=(x,lo,hi,fallback=lo)=>{
 const n=typeof x==='string'&&x.trim()!==''?Number(x):x;
 return Number.isFinite(n)?Math.min(hi,Math.max(lo,Math.round(n))):fallback;
};
const brand={...defaultBrand}, offers=defaultOffers.map(o=>({...o})), related=defaultRelated, celebrate=true;
const shopperOptions={giftStock:true};
const cart=Object.create(null);let prior=new Set(), couponCode='';
function deal(o){
 if(o.kind==='gift')return getProd(o.target).name+' free';
 if(o.kind==='fixed')return money(o.value)+' off cart';
 if(o.kind==='percent')return o.value+'% off cart';
 if(o.kind==='collection')return o.value+'% off '+collections.find(c=>c.id===o.target).name;
 return o.value+'% off '+getProd(o.target).name;
}
function thumb(p){return '<span class="art" style="--thumb:'+p.tone+'"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round"><path d="'+p.shape+'"/></svg></span>'}
function lineArt(p){
 if(p.gift)return thumb(p);
 return '<span class="art line-art" style="--thumb:'+p.tone+'"><img src="'+p.id+'.svg" alt="" width="88" height="88" decoding="async"></span>';
}
function contrast(hex){
 const a=hex.slice(1).match(/../g).map(n=>parseInt(n,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
 return .2126*a[0]+.7152*a[1]+.0722*a[2]>.179?'#000':'#fff';
}
function renderBrand(){
 const style=$('#drawer').style;
 for(const k of ['accent','surface','ink'])style.setProperty('--'+k,brand[k]);
 style.setProperty('--cta',contrast(brand.accent));style.setProperty('--radius',brand.radius+'px');style.setProperty('--brandfont',fonts[brand.font]);
 $('#drawer').dataset.layout=brand.layout;
 $('#drawer-title').textContent=brand.name||'Your cart';
 $('#checkout').textContent=brand.checkoutLabel||'Checkout';
}
let confettiTimer;
function burst(){
 if(!celebrate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const box=$('#confetti');box.replaceChildren();
 for(let i=0;i<26;i++){
  const p=document.createElement('i');const a=i/26*Math.PI*2,d=60+Math.random()*135;
  p.style.setProperty('--x',Math.cos(a)*d+'px');p.style.setProperty('--y',Math.sin(a)*d+70+'px');p.style.setProperty('--r',i*67+'deg');p.style.setProperty('--c',[brand.accent,'#f7bd4b','#d6677c','#75be9a'][i%4]);
  box.append(p);
 }
 clearTimeout(confettiTimer);
 confettiTimer=setTimeout(()=>box.replaceChildren(),900);
}
function relatedIds(){
 const inCart=new Set(live.lines.map(p=>p.id));
 const suggestions=new Set();
 for(const product of live.lines)for(const id of related.map[product.id]||[]){
   if(!inCart.has(id))suggestions.add(id);
 }
 return [...suggestions];
}
function renderRelated(){
 const ids=related.enabled?relatedIds():[];
 const box=$('#recommendations');
 box.hidden=!ids.length;
 box.dataset.layout=related.layout;
 $('#recommend-title').textContent=related.heading.trim()||'You may also like';
 $('#recommend-items').innerHTML=ids.map(id=>{
   const p=getProd(id);
   return '<article class="recommend-item">'+thumb(p)+'<div><strong>'+p.name+'</strong><small>'+money(p.price)+'</small></div><button type="button" data-recommend="'+id+'" aria-label="Add recommended '+p.name+'">Add</button></article>';
 }).join('');
 syncRecommendNav();
}
const recommendTrack=$('#recommend-items');
const recommendPrev=$('#recommend-prev'),recommendNext=$('#recommend-next');
function syncRecommendNav(){
 const end=recommendTrack.scrollWidth-recommendTrack.clientWidth;
 recommendPrev.parentElement.hidden=end<2;
 recommendPrev.disabled=recommendTrack.scrollLeft<=4;
 recommendNext.disabled=recommendTrack.scrollLeft>=end-4;
}
function slideRecommendations(dir){
 const card=recommendTrack.firstElementChild;
 if(!card)return;
 recommendTrack.scrollBy({left:dir*(card.getBoundingClientRect().width+8),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
recommendPrev.onclick=()=>slideRecommendations(-1);
recommendNext.onclick=()=>slideRecommendations(1);
recommendTrack.addEventListener('scroll',syncRecommendNav,{passive:true});
if(typeof ResizeObserver==='function')new ResizeObserver(syncRecommendNav).observe(recommendTrack);
else window.addEventListener('resize',syncRecommendNav);
const skippedGifts=new Set();
const removeButton=p=>'<button type="button" class="remove-line" data-remove-line="'+p.id+'" aria-label="Remove '+p.name+'"><span aria-hidden="true">×</span></button>';
let live;
function renderCart(check=true, focus){
 const withStock=offers.filter(o=>shopperOptions.giftStock||o.kind!=='gift');
 const stockQuote=CartPricing.priceCart(products,cart,withStock,collections);
 if(shopperOptions.giftStock)for(const id of skippedGifts)if(!stockQuote.gifts.some(p=>p.id===id))skippedGifts.delete(id);
 const shopperOffers=withStock.filter(o=>o.kind!=='gift'||!skippedGifts.has(o.target));
 live=CartCheckout.quote(products,cart,shopperOffers,collections,{code:couponCode});
 const empty=!live.lines.length;
 $('#drawer').classList.toggle('is-empty',empty);
 $('.cart-scroll').hidden=empty;
 $('.drawer-end').hidden=empty;
 $('#cart-empty').hidden=!empty;
 if(empty){
  $('#status').textContent='';clearTimeout(confettiTimer);$('#confetti').replaceChildren();
  couponCode='';$('#coupon-code').value='';$('.coupon-box').open=false;
 }
 const warning=$('#gift-warning');
 warning.hidden=empty||shopperOptions.giftStock||!offers.some(o=>o.enabled&&o.kind==='gift'&&live.subtotal>=o.threshold);
 warning.textContent=warning.hidden?'':'The free gift is out of stock. Any other eligible discounts still apply.';
 const couponMessages={invalid:'Code not recognized. Existing offers still apply.',covered:'There is no remaining subtotal to discount.',better:'Your current cart offers were kept. This code does not combine with them.',applied:'Code applied · '+money(live.coupon.amount)+' saved',exclusive:'Code applied · '+money(live.coupon.amount)+' saved instead of other discounts'};
 $('#coupon-status').textContent=couponMessages[live.coupon.state]||'';

 const applied=new Set(live.rewards.map(r=>r.id));
 const fresh=offers.filter(o=>applied.has(o.id)&&!prior.has(o.id));
 const active=withStock.filter(o=>o.enabled&&o.kind!=='collection').sort((a,b)=>a.threshold-b.threshold);
 const next=active.find(o=>o.threshold>live.subtotal);
 const marker=i=>(i+.5)*100/active.length;
 let fill=100;
 const index=active.findIndex(o=>o.threshold>live.subtotal);
 if(index>=0){
   const lo=index===0?0:active[index-1].threshold;
   const left=index===0?0:marker(index-1);
   fill=left+(marker(index)-left)*Math.max(0,live.subtotal-lo)/(active[index].threshold-lo);
 }
 const msg=next?'Add '+money(next.threshold-live.subtotal)+' to reach '+deal(next):'All spend milestones reached';
 $('#progress').innerHTML=active.length?'<div class="progress"><p>'+msg+'</p><div class="track" aria-hidden="true"><span style="width:'+fill+'%"></span>'+active.map((o,i)=>'<i style="left:'+marker(i)+'%" class="'+(applied.has(o.id)?'unlocked':'')+'"></i>').join('')+'</div><div class="milestones">'+active.map(o=>'<div class="'+(applied.has(o.id)?'unlocked':'')+'"><b>'+money(o.threshold)+'</b><span>'+deal(o)+'</span></div>').join('')+'</div></div>':'';
 const scope=$('#collection-offers');
 scope.hidden=empty||!live.collectionProgress.length;
 scope.innerHTML=live.collectionProgress.map(o=>{
   const need=Math.max(0,o.threshold-o.subtotal);
   const caption=o.amount?'Applied · '+money(o.amount)+' saved':need?'Add '+money(need)+' from this collection':'No extra savings with current offers';
   return '<div class="collection-offer"><strong>'+o.name+' · '+o.rate+'% off</strong><span>'+caption+'</span><progress aria-label="'+o.name+' eligible spend" value="'+Math.min(o.subtotal,o.threshold)+'" max="'+o.threshold+'"></progress></div>';
 }).join('');
 if(check&&fresh.length){$('#status').textContent='Unlocked: '+fresh.map(deal).join(' · ');burst()}else if(check){$('#status').textContent=''}
 prior=applied;
 $('#lines').innerHTML=live.lines.map(p=>'<div class="line">'+lineArt(p)+'<div class="line-info"><b>'+p.name+'</b><small>'+p.variant+'</small>'+p.collectionDiscounts.map(d=>'<small class="collection-badge">'+d.name+' · '+money(d.amount)+' off</small>').join('')+'<div class="qty"><button data-item="'+p.id+'" data-delta="-1" aria-label="Decrease '+p.name+'"><span aria-hidden="true">−</span></button><span aria-label="Quantity">'+p.quantity+'</span><button data-item="'+p.id+'" data-delta="1" aria-label="Increase '+p.name+'"><span aria-hidden="true">+</span></button></div></div><div class="line-price">'+(p.discount?'<del>'+money(p.gross)+'</del>':'')+'<strong>'+money(p.gross-p.discount)+'</strong></div>'+removeButton(p)+'</div>').join('')+live.gifts.map(p=>'<div class="line">'+lineArt(p)+'<div class="line-info"><b>'+p.name+'</b><small>Milestone reward · 1</small></div><div class="line-price"><del>'+money(p.price)+'</del><strong>Free</strong></div>'+removeButton(p)+'</div>').join('');
 renderRelated();
 $('#total').textContent=money(live.remaining);
 $('#savings').innerHTML='<div class="savings"><div><span>'+ (live.giftValue?'Total reward value':'Discount received') +'</span><strong>'+money(live.discount+live.giftValue)+'</strong></div>'+(live.giftValue?'<small><span>Discount: '+money(live.discount)+'</span><span>Free gift value: '+money(live.giftValue)+'</span></small>':'')+'</div>';
 $('#header-count').textContent=Object.values(cart).reduce((sum,n)=>sum+n,0);
 $('#checkout').disabled=!live.lines.length;
 if(focus){
   const target=empty?$('#shop-now'):$('#lines').querySelector('[data-item="'+focus.id+'"][data-delta="'+focus.delta+'"]')||$('#lines').querySelectorAll('.remove-line')[focus.index||0]||$('#lines .remove-line');
   target?.focus({preventScroll:true});
 }
}
const shell=$('#cart-shell');
function openCart(open){
 if(open&&!shell.open){$('#drawer').hidden=false;shell.showModal();document.body.classList.add('cart-open');$('#close-drawer').focus({preventScroll:true});}
 if(!open&&shell.open)shell.close();
 $('#open-drawer').setAttribute('aria-expanded',String(open));
}
$('#open-drawer').setAttribute('aria-controls','cart-shell');openCart(false);
$('#open-drawer').onclick=()=>openCart(true);
$('#close-drawer').onclick=()=>openCart(false);
shell.addEventListener('close',()=>{document.body.classList.remove('cart-open');$('#open-drawer').setAttribute('aria-expanded','false')});
shell.addEventListener('click',e=>{if(e.target===shell)openCart(false)});
$('#catalog').onclick=e=>{const id=e.target.closest('[data-add]')?.dataset.add;if(!availableProducts.some(p=>p.id===id))return;cart[id]=Math.min(99,(cart[id]||0)+1);openCart(true);renderCart()};
$('#recommend-items').onclick=e=>{
 const id=e.target.closest('[data-recommend]')?.dataset.recommend;
 if(!related.enabled||!relatedIds().includes(id))return;
 cart[id]=posInt((cart[id]||0)+1,0,99);
 renderCart();
 $('#lines').querySelector('[data-item="'+id+'"][data-delta="1"]')?.focus({preventScroll:true});
};
$('#lines').onclick=e=>{
 const remove=e.target.closest('[data-remove-line]');
 if(remove){
   const id=remove.dataset.removeLine,product=getProd(id);
   if(!product)return;
   const index=[...$('#lines').querySelectorAll('.remove-line')].indexOf(remove);
   if(product.gift)skippedGifts.add(id);else delete cart[id];
   renderCart(true,{id,index});return;
 }
 const b=e.target.closest('[data-item]');
 if(!b)return;
 const id=b.dataset.item,delta=Number(b.dataset.delta);
 if(!Object.hasOwn(cart,id)||![-1,1].includes(delta))return;
 const next=posInt(cart[id]+delta,0,99);
 if(next)cart[id]=next;else delete cart[id];
 renderCart(true,{id,delta});
};
$('#shop-now').onclick=()=>{
 openCart(false);
 const target=$('#product-title');
 requestAnimationFrame(()=>{
   target?.focus({preventScroll:true});
   target?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
 });
};
$('#coupon-form').onsubmit=e=>{
 e.preventDefault();couponCode=$('#coupon-code').value.trim().slice(0,20);renderCart(false);
};
$('#coupon-clear').onclick=()=>{couponCode='';$('#coupon-code').value='';renderCart(false);$('#coupon-code').focus()};
function checkoutReceipt(quote,prefix=''){
 if($('#checkout-preview').open||!quote.lines.length)return;
 $('#receipt').textContent=prefix+'Estimated total: '+money(quote.remaining)+' · '+money(quote.discount)+' in order discounts.';
 $('#checkout-preview').showModal();
}
$('#checkout').onclick=()=>checkoutReceipt(live);
$('#buy-now').onclick=()=>{
 cart.tee=Math.min(99,(cart.tee||0)+1);openCart(true);renderCart();
};
renderBrand();renderCart(false);

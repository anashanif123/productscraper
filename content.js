// content.js - SPA-friendly, duplicate-free, promo/CTA filter

const PRICE_RE = /((?:PKR|Rs\.?|₨|\$)?\s?)(\d{1,5}(?:[,\s]\d{3})*(?:\.\d+)?)/i;

// Helpers
function txt(el){ return el ? (el.innerText || el.textContent || "").trim() : ""; }
function attr(el,a){ return el && el.getAttribute ? el.getAttribute(a) : null; }
function normalizePrice(raw){ if(!raw) return null; const m=raw.match(PRICE_RE); return m ? m[2].replace(/[,\s]/g,'') : null; }
function cleanName(s){ if(!s) return s; return s.trim().replace(/^(Rs\.?|PKR|₨|Rs|RM)\s*[-|:]*\s*/i,""); }
function parsePipe(raw){ 
  if(!raw || !raw.includes('|')) return null; 
  const parts=raw.split('|').map(p=>p.trim()).filter(Boolean); 
  let pricePart=parts.find(p=>PRICE_RE.test(p)); 
  let namePart=parts.find(p=>!PRICE_RE.test(p)); 
  if(!pricePart && parts.length>1) pricePart=parts[1]; 
  if(!namePart) namePart=parts[0]; 
  return { name: cleanName(namePart), price: normalizePrice(pricePart) }; 
}

// Extract single dish
function extractDish(node){
  try{
    let name=txt(node.querySelector('.dish-name, .menu-item-name, .product-title, .title, strong, b'));
    let price=txt(node.querySelector('.price, .dish-price, .menu-price, .product-price'));
    let description=txt(node.querySelector('.desc, .description, .menu-item-desc, p, small'));
    const fullText=txt(node);
    const pipe=parsePipe(fullText);
    if(pipe){ if(!name) name=pipe.name; if(!price) price=pipe.price; }

    const imgEl=node.querySelector('img'); 
    const image=imgEl ? (imgEl.src || attr(imgEl,'data-src') || attr(imgEl,'data-original') || null) : null;

    name=cleanName(name);
    price=normalizePrice(price);
    if(!description || description.length<2) description=null;

    // Skip promo/CTA
    const skipTexts=["add to bucket","order now","select","customize","choose","promotion","combo"];
    if(name && skipTexts.some(s=>name.toLowerCase().includes(s))) return null;
    if(description && skipTexts.some(s=>description.toLowerCase().includes(s))) return null;

    if(!name && !price && !description && !image) return null;

    return { name:name||null, price:price||null, description:description||null, image:image||null };
  }catch(e){ return null; }
}

// Parse container with merge + dedupe
function parseContainer(container){
  const items=[];
  const candidates=Array.from(container.querySelectorAll('li, div, article, .menu-item, .menu-card'));
  for(const n of candidates){ const d=extractDish(n); if(d) items.push(d); }

  // Merge duplicates using partial match
  const merged=[];
  for(const it of items){
    let found=false;
    for(const m of merged){
      if((it.description && m.description && it.description===m.description) || 
         (it.image && m.image && it.image===m.image)){
        m.name = m.name || it.name;
        m.price = m.price || it.price;
        m.description = m.description || it.description;
        m.image = m.image || it.image;
        found=true; break;
      }
    }
    if(!found) merged.push(it);
  }

  return merged;
}

// Detect menu containers
function detectContainers(){
  const candidates=new Set();
  const hints=['[class*="menu"]','[id*="menu"]','[class*="dish"]','[class*="item"]','.menu-section','.menuItem','[class*="product"]'];
  for(const sel of hints) document.querySelectorAll(sel).forEach(el=>{if(el && txt(el).length>30)candidates.add(el);});
  document.querySelectorAll('ul,ol,div').forEach(el=>{ if(el.children && el.children.length>=3 && txt(el).length>80) candidates.add(el); });
  const arr=Array.from(candidates); arr.sort((a,b)=>(b.children?.length||0)-(a.children?.length||0)); return arr.slice(0,12);
}

// Auto-scroll SPA
function autoScroll(){ return new Promise(res=>{ let total=0,dist=300; const interval=setInterval(()=>{ window.scrollBy(0,dist); total+=dist; if(total>document.body.scrollHeight+2000){ clearInterval(interval); res(); } },200); setTimeout(()=>{clearInterval(interval); res();},5000); }); }

// Detect best container
function detectBest(){
  const containers=detectContainers();
  let best={container:null, items:[], score:0};
  for(const c of containers){ const items=parseContainer(c); if(items.length>best.score) best={container:c,items,score:items.length}; }
  const sections=[];
  if(best.container) sections.push({ title:'Menu', items:best.items });
  return { sections, score: best.score };
}

// Main flow
async function autoDetectFlow(){ 
  await autoScroll(); 
  await new Promise(r=>setTimeout(r,800)); 
  const best=detectBest(); 
  const out={ url:location.href, scrapedAt:new Date().toISOString(), sections:best.sections }; 
  chrome.storage.local.set({ detectedStructure: out }); 
  return out; 
}

async function scrapeNow(){
  let stored=await new Promise(res=>chrome.storage.local.get('detectedStructure',r=>res(r.detectedStructure)));
  if(!stored || !stored.sections || stored.sections.length===0) stored=await autoDetectFlow();
  const restaurantName=txt(document.querySelector('h1'))||document.title||'';
  const dishes=[];
  (stored.sections||[]).forEach(sec=>{(sec.items||[]).forEach(it=>dishes.push({ section: sec.title||'Menu', ...it }));});
  const result={ restaurant:{ name:restaurantName,url:location.href,scrapedAt:new Date().toISOString() }, sections:stored.sections||[], dishes };
  chrome.storage.local.set({ scrapedData: result });
  return result;
}

// Listener
chrome.runtime.onMessage.addListener((msg,sender,sendResponse)=>{
  if(msg && msg.type==='AUTO_DETECT'){ autoDetectFlow().then(res=>sendResponse({ok:true,meta:res})).catch(err=>sendResponse({ok:false,error:String(err)})); return true; }
  if(msg && msg.type==='SCRAPE_NOW'){ scrapeNow().then(res=>sendResponse({ok:true,result:res})).catch(err=>sendResponse({ok:false,error:String(err)})); return true; }
});

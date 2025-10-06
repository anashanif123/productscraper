const logEl = document.getElementById("log");
function log(msg){ logEl.textContent = `Status: ${msg}`; }

async function send(action){
  const [tab] = await chrome.tabs.query({ active:true, currentWindow:true });
  if(!tab) return log("No active tab");

  try {
    // Try sending message first
    return await chrome.tabs.sendMessage(tab.id, action);
  } catch(e){
    log("Content script not loaded. Injecting...");
    console.warn(e);

    // Inject content script dynamically
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
    log("Content script injected. Retrying...");
    try {
      return await chrome.tabs.sendMessage(tab.id, action);
    } catch(err){
      log("Failed to communicate with content script");
      console.error(err);
    }
  }
}

// Auto-detect button
document.getElementById("detect").addEventListener("click", async()=>{
  log("Running auto-detect...");
  await send({ type:"AUTO_DETECT" });
  setTimeout(async ()=>{
    const s = await chrome.storage.local.get(["detectedStructure"]);
    if(s.detectedStructure) {
      const count = s.detectedStructure.sections?.reduce((a,b)=>a+(b.items?.length||0),0) || 0;
      log(`Detected ${s.detectedStructure.sections?.length || 0} sections, ${count} dishes`);
      console.log("Detected structure:", s.detectedStructure);
    } else log("No structure detected");
  }, 600);
});

// Scrape button
document.getElementById("scrape").addEventListener("click", async()=>{
  log("Scraping with detected structure...");
  await send({ type:"SCRAPE_NOW" });
  setTimeout(async ()=>{
    const d = await chrome.storage.local.get(["scrapedData"]);
    if(d.scrapedData) {
      const total = d.scrapedData.dishes?.length || 0;
      log(`Scraped ${total} dishes`);
      console.log("Scraped data:", d.scrapedData);
    } else log("No scraped data");
  }, 700);
});

// Export button
document.getElementById("export").addEventListener("click", async()=>{
  const d = await chrome.storage.local.get(["scrapedData"]);
  if(!d.scrapedData) return log("No data to export");
  const blob = new Blob([JSON.stringify(d.scrapedData, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(blob);
  chrome.downloads.download({ url, filename: "menu_data.json" }, ()=> log("Download started"));
});

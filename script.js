/* Retail Market Basket & Customer Segmentation — browser-only implementation */
const $ = (id) => document.getElementById(id);
const palette = ["#3867d6", "#1aa69a", "#8064d8", "#e99a3c", "#d85e78", "#5d8dba"];
let rows = [], productChart = null, clusterChart = null, lastCustomers = [], currentRules = [];

function mulberry32(a){return function(){let t=a+=0x6D2B79F5;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
function generateSampleData(nOrders=400, seed=42){
  const rng=mulberry32(seed), products={"Notebook":60,"Gel Pen Pack":40,"Highlighter Set":80,"Gift Wrap Paper":30,"Greeting Card":50,"Ribbon Roll":25,"Keychain":70,"Water Bottle":250,"Lunch Box":300,"Desk Organizer":350,"Sticky Notes":45,"Gift Bag":40};
  const bundles=[["Notebook","Gel Pen Pack","Highlighter Set"],["Gift Wrap Paper","Greeting Card","Ribbon Roll","Gift Bag"],["Water Bottle","Lunch Box"],["Desk Organizer","Sticky Notes","Gel Pen Pack"]];
  const ids=Array.from({length:80},(_,i)=>`CUST-${String(i+1).padStart(3,"0")}`);
  const weights=ids.map((_,i)=>0.5+(2.5*i/79)), total=weights.reduce((a,b)=>a+b,0), cumulative=[];let c=0;weights.forEach(w=>{c+=w/total;cumulative.push(c);});
  const pickCustomer=()=>{const r=rng();return ids[cumulative.findIndex(v=>r<=v)]||ids.at(-1);};
  const keys=Object.keys(products), out=[];
  for(let i=1;i<=nOrders;i++){
    const invoice=`INV-${String(i).padStart(4,"0")}`, cust=pickCustomer(), bundle=bundles[Math.floor(rng()*bundles.length)], chosen=new Set(bundle);
    if(rng()<0.6){const count=1+Math.floor(rng()*2), pool=[...keys];for(let j=0;j<count;j++){const ix=Math.floor(rng()*pool.length);chosen.add(pool.splice(ix,1)[0]);}}
    for(const item of chosen){out.push({InvoiceNo:invoice,CustomerID:cust,Item:item,Quantity:1+Math.floor(rng()*3),UnitPrice:products[item]});}
  }
  return out;
}
function validateAndNormalize(data){
  const required=["InvoiceNo","CustomerID","Item","Quantity","UnitPrice"];
  if(!data.length)throw new Error("The CSV contains no data rows.");
  const headers=Object.keys(data[0]||{});
  const missing=required.filter(k=>!headers.includes(k));
  if(missing.length)throw new Error(`Missing required columns: ${missing.join(", ")}. Column names must match exactly.`);
  const clean=data.map((r,i)=>{
    const quantity=Number(r.Quantity),price=Number(r.UnitPrice);
    if(!String(r.InvoiceNo??"").trim()||!String(r.CustomerID??"").trim()||!String(r.Item??"").trim())throw new Error(`Missing invoice, customer or item value near CSV row ${i+2}.`);
    if(!Number.isFinite(quantity)||!Number.isFinite(price)||quantity<0||price<0)throw new Error(`Quantity and UnitPrice must be valid non-negative numbers near CSV row ${i+2}.`);
    return {InvoiceNo:String(r.InvoiceNo).trim(),CustomerID:String(r.CustomerID).trim(),Item:String(r.Item).trim(),Quantity:quantity,UnitPrice:price,TotalPrice:quantity*price};
  });
  return clean;
}
function money(v){return "₹"+Number(v).toLocaleString("en-IN",{maximumFractionDigits:0});}
function esc(s){return String(s).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));}
function unique(a){return [...new Set(a)];}
function groupBy(a,key){const m=new Map();for(const x of a){const k=x[key];if(!m.has(k))m.set(k,[]);m.get(k).push(x);}return m;}
function setNotice(msg,error=false){$("notice").textContent=msg;$("notice").classList.toggle("error",error);}
function metrics(){
  const invoices=unique(rows.map(r=>r.InvoiceNo)),customers=unique(rows.map(r=>r.CustomerID)),products=unique(rows.map(r=>r.Item)),revenue=rows.reduce((s,r)=>s+r.TotalPrice,0);
  $("kpi-orders").textContent=invoices.length.toLocaleString("en-IN");$("kpi-customers").textContent=customers.length.toLocaleString("en-IN");$("kpi-products").textContent=products.length.toLocaleString("en-IN");$("kpi-revenue").textContent=money(revenue);
  $("row-count-pill").textContent=`${rows.length.toLocaleString("en-IN")} ROWS`;
  const top=[...groupBy(rows,"Item")].map(([item,rs])=>({item,qty:rs.reduce((s,r)=>s+r.Quantity,0)})).sort((a,b)=>b.qty-a.qty).slice(0,10);
  if(productChart)productChart.destroy();
  productChart=new Chart($("overview-products-chart"),{type:"bar",data:{labels:top.map(x=>x.item),datasets:[{data:top.map(x=>x.qty),backgroundColor:"#6e8fe1",borderRadius:5,barThickness:14}]},options:{indexAxis:"y",responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{displayColors:false}},scales:{x:{grid:{color:"#edf0f5"},ticks:{color:"#8792a5",font:{size:10}}},y:{grid:{display:false},ticks:{color:"#65728a",font:{size:10}}}}}});
  const items=groupBy(rows,"Item"),avgOrder=revenue/(invoices.length||1);
  $("overview-insights").innerHTML=[
    ["Average order value",money(avgOrder)],["Transaction line items",rows.length.toLocaleString("en-IN")],["Unique product categories",products.length],["Highest-volume product",top[0]?.item||"—"]
  ].map(([a,b])=>`<div class="insight-row"><span>${a}</span><strong>${esc(b)}</strong></div>`).join("");
}
function transactions(){const m=groupBy(rows,"InvoiceNo");return [...m.values()].map(rs=>new Set(rs.map(r=>r.Item)));}
function apriori(minSupport,minLift){
  const baskets=transactions(),n=baskets.length,allItems=unique(rows.map(r=>r.Item)).sort();
  const support=new Map(),frequent=[];
  let level=allItems.map(x=>[x]);
  for(let size=1;level.length&&size<=allItems.length;size++){
    const candidates=level.map(items=>({items,sup:baskets.reduce((s,b)=>s+(items.every(x=>b.has(x))?1:0),0)/n})).filter(x=>x.sup+1e-12>=minSupport);
    candidates.forEach(x=>{support.set(x.items.join("\u001f"),x.sup);frequent.push(x);});
    const prev=candidates.map(x=>x.items),next=[],seen=new Set();
    for(let i=0;i<prev.length;i++)for(let j=i+1;j<prev.length;j++){
      const merged=unique([...prev[i],...prev[j]]).sort();
      if(merged.length!==size+1)continue;
      const key=merged.join("\u001f");if(seen.has(key))continue;
      let allSubsetsFrequent=true;
      for(let drop=0;drop<merged.length;drop++){const subset=merged.filter((_,ix)=>ix!==drop).join("\u001f");if(!support.has(subset)){allSubsetsFrequent=false;break;}}
      if(allSubsetsFrequent){seen.add(key);next.push(merged);}
    }
    level=next;
  }
  const rules=[];
  for(const itemset of frequent.filter(x=>x.items.length>=2)){
    const items=itemset.items,fullSup=itemset.sup;
    for(let mask=1;mask<(1<<items.length)-1;mask++){
      const left=items.filter((_,i)=>mask&(1<<i)),right=items.filter((_,i)=>!(mask&(1<<i)));
      const leftSup=support.get(left.join("\u001f")),rightSup=support.get(right.join("\u001f"));
      if(!leftSup||!rightSup)continue;
      const confidence=fullSup/leftSup,lift=confidence/rightSup;
      if(lift+1e-12>=minLift)rules.push({left,right,support:fullSup,confidence,lift});
    }
  }
  rules.sort((a,b)=>b.lift-a.lift||b.confidence-a.confidence);
  return {frequent,rules};
}
function renderApriori(){
  const result=apriori(Number($("support").value),Number($("lift").value));currentRules=result.rules;
  $("itemset-count").textContent=result.frequent.length;$("rule-count").textContent=result.rules.length;$("highest-lift").textContent=result.rules.length?result.rules[0].lift.toFixed(2):"—";
  $("rules-body").innerHTML=result.rules.slice(0,100).map(r=>`<tr><td class="rule-item">${esc(r.left.join(", "))}</td><td class="rule-item">${esc(r.right.join(", "))}</td><td class="number-cell">${(r.support*100).toFixed(1)}%</td><td class="number-cell">${(r.confidence*100).toFixed(1)}%</td><td><span class="lift-badge">${r.lift.toFixed(2)}</span></td></tr>`).join("");
  $("rules-empty").classList.toggle("hidden",result.rules.length>0);
}
function customerFeatures(){
  const byCustomer=groupBy(rows,"CustomerID");
  return [...byCustomer].map(([id,rs])=>({id,frequency:unique(rs.map(r=>r.InvoiceNo)).length,spend:rs.reduce((s,r)=>s+r.TotalPrice,0),items:rs.reduce((s,r)=>s+r.Quantity,0)}));
}
function distance(a,b){return Math.sqrt(a.reduce((s,v,i)=>s+(v-b[i])**2,0));}
function kmeans(data,k){
  const means=[0,1].map(j=>data.reduce((s,x)=>s+x[j],0)/data.length),stds=[0,1].map(j=>Math.sqrt(data.reduce((s,x)=>s+(x[j]-means[j])**2,0)/data.length)||1);
  const z=data.map(x=>x.map((v,j)=>(v-means[j])/stds[j]));
  const rng=mulberry32(42),centroids=[z[Math.floor(rng()*z.length)].slice()];
  while(centroids.length<k){
    const ds=z.map(p=>Math.min(...centroids.map(c=>distance(p,c)))**2),sum=ds.reduce((a,b)=>a+b,0);let r=rng()*sum,ix=ds.findIndex(d=>{r-=d;return r<=0;});centroids.push(z[Math.max(0,ix)].slice());
  }
  let labels=new Array(z.length).fill(-1);
  for(let iter=0;iter<100;iter++){
    let changed=false;
    z.forEach((p,i)=>{let best=0,bd=Infinity;centroids.forEach((c,j)=>{const d=distance(p,c);if(d<bd){bd=d;best=j;}});if(labels[i]!==best){labels[i]=best;changed=true;}});
    const sums=centroids.map(()=>[0,0]),counts=new Array(k).fill(0);
    z.forEach((p,i)=>{counts[labels[i]]++;p.forEach((v,j)=>sums[labels[i]][j]+=v);});
    for(let j=0;j<k;j++)if(counts[j])centroids[j]=sums[j].map(v=>v/counts[j]);else centroids[j]=z[Math.floor(rng()*z.length)].slice();
    if(!changed&&iter>0)break;
  }
  return {labels,z};
}
function silhouette(z,labels,k){
  const groups=Array.from({length:k},()=>[]);labels.forEach((l,i)=>groups[l].push(i));
  if(groups.some(g=>!g.length)||z.length<k+1)return 0;
  let total=0;
  for(let i=0;i<z.length;i++){
    const own=groups[labels[i]].filter(j=>j!==i);
    if(!own.length)continue;
    const a=own.reduce((s,j)=>s+distance(z[i],z[j]),0)/own.length;
    let b=Infinity;
    for(let c=0;c<k;c++)if(c!==labels[i]){const g=groups[c];const avg=g.reduce((s,j)=>s+distance(z[i],z[j]),0)/g.length;b=Math.min(b,avg);}
    total+=(b-a)/Math.max(a,b,1e-12);
  }
  return total/z.length;
}
function renderKmeans(){
  const customers=customerFeatures(),k=Number($("cluster-count").value);
  if(customers.length<=k){setNotice(`At least ${k+1} customers are required for K-Means with K=${k}.`,true);return;}
  const result=kmeans(customers.map(c=>[c.frequency,c.spend]),k);
  customers.forEach((c,i)=>c.cluster=result.labels[i]);lastCustomers=customers;
  $("silhouette").textContent=silhouette(result.z,result.labels,k).toFixed(3);$("clustered-customers").textContent=customers.length;$("cluster-total").textContent=k;
  const groups=Array.from({length:k},(_,i)=>customers.filter(c=>c.cluster===i));
  $("segments-body").innerHTML=groups.map((g,i)=>`<tr><td><span class="legend-dot" style="display:inline-block;background:${palette[i]}"></span> Cluster ${i+1}</td><td>${g.length}</td><td>${(g.reduce((s,c)=>s+c.frequency,0)/g.length).toFixed(1)}</td><td>${money(g.reduce((s,c)=>s+c.spend,0)/g.length)}</td></tr>`).join("");
  $("segment-legend").innerHTML=groups.map((g,i)=>`<span class="legend-item"><i class="legend-dot" style="background:${palette[i]}"></i>Cluster ${i+1} (${g.length})</span>`).join("");
  if(clusterChart)clusterChart.destroy();
  clusterChart=new Chart($("cluster-chart"),{type:"scatter",data:{datasets:groups.map((g,i)=>({label:`Cluster ${i+1}`,data:g.map(c=>({x:c.frequency,y:c.spend})),backgroundColor:palette[i],pointRadius:5,pointHoverRadius:7}))},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:"bottom",labels:{usePointStyle:true,boxWidth:7,color:"#718097",font:{size:10}}}},scales:{x:{title:{display:true,text:"Order frequency",color:"#78849a",font:{size:10}},grid:{color:"#edf0f5"},ticks:{color:"#8792a5"}},y:{title:{display:true,text:"Total spend (₹)",color:"#78849a",font:{size:10}},grid:{color:"#edf0f5"},ticks:{color:"#8792a5",callback:v=>"₹"+Number(v).toLocaleString("en-IN")}}}}});
}
function renderData(){
  const q=$("table-search").value.trim().toLowerCase(),filtered=rows.filter(r=>[r.InvoiceNo,r.CustomerID,r.Item].some(v=>String(v).toLowerCase().includes(q))).slice(0,100);
  $("data-body").innerHTML=filtered.map(r=>`<tr><td>${esc(r.InvoiceNo)}</td><td>${esc(r.CustomerID)}</td><td>${esc(r.Item)}</td><td>${r.Quantity}</td><td>${money(r.UnitPrice)}</td><td>${money(r.TotalPrice)}</td></tr>`).join("");
  $("table-footer").textContent=`Showing ${filtered.length} of ${rows.length} records${q?" matching your search":""}.`;
}
function refreshAll(){metrics();renderApriori();renderKmeans();renderData();}
function switchTab(name){
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));
  document.querySelectorAll(".tab-panel").forEach(p=>p.classList.toggle("active",p.id===`${name}-panel`));
  $("page-title").textContent=({overview:"Business overview",basket:"Market basket analysis",segments:"Customer segmentation",data:"Data explorer"})[name];
  if(name==="basket"&&!currentRules.length)renderApriori();
}
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>switchTab(b.dataset.tab)));
$("support").addEventListener("input",()=>{$("support-value").textContent=Math.round(Number($("support").value)*100)+"%";});
$("lift").addEventListener("input",()=>{$("lift-value").textContent=Number($("lift").value).toFixed(1);});
$("run-apriori").addEventListener("click",renderApriori);
$("run-kmeans").addEventListener("click",renderKmeans);
$("cluster-count").addEventListener("change",renderKmeans);
$("table-search").addEventListener("input",renderData);
$("csv-file").addEventListener("change",e=>{
  const file=e.target.files[0];if(!file)return;
  Papa.parse(file,{header:true,skipEmptyLines:true,dynamicTyping:false,complete:result=>{
    try{rows=validateAndNormalize(result.data);setNotice(`Loaded ${rows.length.toLocaleString("en-IN")} transaction rows from ${file.name}. Data is processed locally in your browser.`);refreshAll();}
    catch(err){setNotice(err.message,true);}
  },error:err=>setNotice(`Could not read CSV: ${err.message}`,true)});
});
$("reset-data").addEventListener("click",()=>{rows=validateAndNormalize(generateSampleData());$("csv-file").value="";$("table-search").value="";setNotice("Restored generated sample transactions. Upload your own CSV to analyse your data.");refreshAll();});
rows=validateAndNormalize(generateSampleData());refreshAll();

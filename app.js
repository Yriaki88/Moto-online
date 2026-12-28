(()=>{'use strict';const $=id=>document.getElementById(id);const defaults={name:'Yamaha XJ6',fuel:5,tank:17.3,reserve:3,alerts:'all'};let cfg={...defaults};try{const s=JSON.parse(localStorage.getItem('xj6-pwa-config')||'null');if(s&&typeof s==='object')cfg={...cfg,...s}}catch(e){}let open=true,timer=null,map=null,last=null,marker=null,pinEl=null;const status=s=>$('status').textContent=s;function bar(v){open=v;$('weather').hidden=!v;$('top').classList.toggle('expanded',v);$('toggle').textContent=v?'⌃':'⌄';$('bike').style.opacity=v?'1':'.2';clearTimeout(timer);if(v)timer=setTimeout(()=>bar(false),5000)}$('toggle').addEventListener('click',()=>bar(!open));$('bike').addEventListener('click',()=>{$('settings').hidden=false;$('name').value=cfg.name;$('fuel').value=cfg.fuel;$('tank').value=cfg.tank;$('reserve').value=cfg.reserve;$('alerts').value=cfg.alerts;calc()});$('close').addEventListener('click',()=>{$('settings').hidden=true});function calc(){const f=Number($('fuel').value),t=Number($('tank').value),r=Number($('reserve').value);$('range').textContent=Number.isFinite(f)&&f>0&&Number.isFinite(t)&&Number.isFinite(r)&&r<t?'Bezpieczny zasięg: '+Math.round((t-r)/f*100)+' km':'Sprawdź wartości paliwa'}['fuel','tank','reserve'].forEach(k=>$(k).addEventListener('input',calc));$('save').addEventListener('click',()=>{const n=$('name').value.trim(),f=Number($('fuel').value),t=Number($('tank').value),r=Number($('reserve').value);if(!n||!Number.isFinite(f)||f<.5||f>30||!Number.isFinite(t)||t<1||t>80||!Number.isFinite(r)||r<0||r>=t){alert('Sprawdź nazwę i dane paliwa.');return}cfg={name:n,fuel:f,tank:t,reserve:r,alerts:$('alerts').value};try{localStorage.setItem('xj6-pwa-config',JSON.stringify(cfg))}catch(e){alert('Przeglądarka zablokowała zapis ustawień.')}$('bike').textContent=cfg.name;$('settings').hidden=true});$('bike').textContent=cfg.name;bar(true);

// ---- 3D terrain settings (V0.2) ----
const DEM_URL='https://tiles.mapterhorn.com/tilejson.json';
const PITCH_3D=60,ZOOM_FOLLOW=14,EXAGGERATION=1.3;
let mode3d=true,follow=true,terrainReady=false,terrainFailed=false;
try{mode3d=localStorage.getItem('xj6-pwa-3d')!=='0'}catch(e){}

// Button shows the mode you switch TO
function updateModeButton(){$('btn3d').textContent=mode3d?'2D':'3D'}
updateModeButton();

// First symbol layer = where labels start; overlays go below it
function firstLabelLayer(){const layers=map.getStyle().layers||[];const l=layers.find(x=>x.type==='symbol');return l?l.id:undefined}

// Adds DEM sources, hillshade layer and terrain once the style is loaded
function addTerrain(){if(!map||terrainReady)return;try{
  map.addSource('xj6-dem',{type:'raster-dem',url:DEM_URL});
  map.addSource('xj6-hill',{type:'raster-dem',url:DEM_URL});
  // Put hillshade below roads and labels so the map stays readable
  const layers=map.getStyle().layers||[];const firstLine=layers.find(l=>l.type==='line'||l.type==='symbol');
  map.addLayer({id:'xj6-hillshade',type:'hillshade',source:'xj6-hill',paint:{'hillshade-shadow-color':'#3d3a2c','hillshade-exaggeration':0.45}},firstLine?firstLine.id:undefined);
  terrainReady=true;applyMode(false);
}catch(e){terrainFailed=true;status('Teren 3D niedostępny: '+e.message)}}

// Switches between 3D (terrain + pitch) and flat 2D view
function applyMode(animate){if(!map)return;
  if(terrainReady&&!terrainFailed)map.setTerrain(mode3d?{source:'xj6-dem',exaggeration:EXAGGERATION}:null);
  map.easeTo({pitch:mode3d?PITCH_3D:0,duration:animate?600:0});
}
$('btn3d').addEventListener('click',()=>{mode3d=!mode3d;try{localStorage.setItem('xj6-pwa-3d',mode3d?'1':'0')}catch(e){}updateModeButton();applyMode(true)});

// Follow mode: dragging the map stops following, the ◎ button resumes it
function setFollow(v){follow=v;$('btnFollow').hidden=v;if(v&&map&&last)map.easeTo({center:[last.longitude,last.latitude],zoom:Math.max(map.getZoom(),mode3d?ZOOM_FOLLOW:12),pitch:mode3d?PITCH_3D:0,duration:600})}
$('btnFollow').addEventListener('click',()=>setFollow(true));

// ---- Terrain altitude fallback (V0.3) ----
// Reads elevation directly from a Mapterhorn terrarium tile, independent of 2D/3D mode
const DEM_TILE='https://tiles.mapterhorn.com/{z}/{x}/{y}.webp',DEM_Z=12,DEM_SIZE=512;
const demCache=new Map();let demBusy=false,demLast=null;
function demTileFor(lat,lon){const n=2**DEM_Z,latR=lat*Math.PI/180;const xf=(lon+180)/360*n;const yf=(1-Math.log(Math.tan(latR)+1/Math.cos(latR))/Math.PI)/2*n;const x=Math.floor(xf),y=Math.floor(yf);return{x,y,px:Math.min(DEM_SIZE-1,Math.floor((xf-x)*DEM_SIZE)),py:Math.min(DEM_SIZE-1,Math.floor((yf-y)*DEM_SIZE))}}
function terrariumToMeters(r,g,b){return r*256+g+b/256-32768}
async function loadDemTile(x,y){const key=x+'/'+y;if(demCache.has(key))return demCache.get(key);
  const url=DEM_TILE.replace('{z}',DEM_Z).replace('{x}',x).replace('{y}',y);
  const resp=await fetch(url,{mode:'cors'});if(!resp.ok)throw new Error('DEM '+resp.status);
  const bmp=await createImageBitmap(await resp.blob());const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0);
  if(demCache.size>8)demCache.delete(demCache.keys().next().value);demCache.set(key,ctx);return ctx}
async function terrainAltitude(lat,lon){const t=demTileFor(lat,lon);const ctx=await loadDemTile(t.x,t.y);const p=ctx.getImageData(t.px,t.py,1,1).data;return terrariumToMeters(p[0],p[1],p[2])}
// Called when GPS gives no usable altitude; throttled to one lookup per 5 s
function showTerrainAltitude(c){const now=Date.now();if(demBusy||(demLast&&now-demLast.t<5000))return;demBusy=true;
  terrainAltitude(c.latitude,c.longitude).then(m=>{demLast={t:now};if(Number.isFinite(m)&&last===c)$('alt').textContent=Math.round(m)+' m (teren)'})
  .catch(()=>{demLast={t:now};$('alt').textContent='Brak danych'}).finally(()=>{demBusy=false})}

// Position marker: blue dot, arrow shown only when GPS provides a heading
function ensureMarker(){if(marker||!map||typeof maplibregl==='undefined')return;pinEl=document.createElement('div');pinEl.className='gps-pin no-heading';pinEl.setAttribute('aria-label','Aktualna pozycja');pinEl.innerHTML='<div class="arrow"></div><div class="core"></div>';marker=new maplibregl.Marker({element:pinEl,anchor:'center',rotationAlignment:'map',pitchAlignment:'map'}).setLngLat(last?[last.longitude,last.latitude]:[0,0]);if(last)marker.addTo(map)}

function setFix(p){last=p.coords;const a=p.coords.altitude,aAcc=p.coords.altitudeAccuracy;
  const gpsAltOk=Number.isFinite(a)&&!(Number.isFinite(aAcc)&&aAcc>50);
  if(gpsAltOk)$('alt').textContent=Math.round(a)+' m (GPS)';else showTerrainAltitude(p.coords);
  status('GPS: '+p.coords.latitude.toFixed(5)+', '+p.coords.longitude.toFixed(5)+' • ±'+Math.round(p.coords.accuracy)+' m');
  if(!map)return;ensureMarker();const point=[p.coords.longitude,p.coords.latitude];
  const hasHeading=Number.isFinite(p.coords.heading)&&Number.isFinite(p.coords.speed)&&p.coords.speed>1;
  if(marker){marker.setLngLat(point);if(!marker._map)marker.addTo(map);pinEl.classList.toggle('no-heading',!hasHeading);if(hasHeading)marker.setRotation(p.coords.heading)}
  if(!follow)return;
  // Keep the last bearing when stationary instead of snapping back to north
  const bearing=hasHeading?p.coords.heading:map.getBearing();
  map.easeTo({center:point,bearing:bearing,zoom:Math.max(map.getZoom(),mode3d?ZOOM_FOLLOW:12),pitch:mode3d?PITCH_3D:0,duration:750})}

// ---- Precipitation radar (V0.3.1: recolored to the app legend) ----
// RainViewer public API: free for personal use, no key, max zoom 7, new frame every 10 min on their side
const RADAR_API='https://api.rainviewer.com/public/weather-maps.json',RADAR_REFRESH_MS=60000,RADAR_OPACITY=0.95;
let radarOn=true,radarPath=null,radarTimer=null;
try{radarOn=localStorage.getItem('xj6-pwa-radar')!=='0'}catch(e){}
function updateRadarButton(){$('btnRadar').classList.toggle('off',!radarOn)}
updateRadarButton();

// Universal Blue color table (rainviewer.com/api/color-schemes.html), dBZ -10..95, RGB only
const UB_RAIN='636159 66635a 69665c 6c685d 6f6b5f 726e61 757062 787364 7c7565 7f7867 827b69 857d6a 88806c 8b826d 8e856f 928871 9e9375 aa9e79 b6a97e c2b482 cec087 d2c48b d6c88f dacc93 ded097 88ddee 6cd1eb 51c5e8 36bae5 1baee2 00a3e0 009ad5 0091ca 0088bf 007fb4 0077aa 0070a3 00699c 006295 005b8e 005588 005180 004e78 004a70 004768 ffee00 ffe000 ffd200 ffc500 ffb700 ffaa00 ff9f00 ff9500 ff8b00 ff8100 ff4400 f23600 e62800 d91b00 cd0d00 c10000 a80000 8f0000 760000 5d0000 ffaaff ff9fff ff95ff ff8bff ff81ff ff77ff ff6cff ff62ff ff58ff ff4eff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff ffffff 00ff00'.split(' ');
const UB_SNOW='cfffff ceffff cdffff ccffff cbffff cbffff caffff c9ffff c8ffff c7ffff c7ffff c6ffff c5ffff c4ffff c3ffff c3ffff c2ffff c1ffff c0ffff bfffff bfffff b8f8ff b2f2ff abebff a5e5ff 9fdfff 98d8ff 92d2ff 8bcbff 85c5ff 7fbfff 78b8ff 72b2ff 6babff 65a5ff 5f9fff 5b9bff 5898ff 5595ff 5292ff 4f8fff 4b8bff 4888ff 4585ff 4282ff 3f7fff 3b7bff 3878ff 3575ff 3272ff 2f6fff 2b6bff 2868ff 2565ff 2262ff 1f5fff 1b5bff 1858ff 1555ff 1252ff 0f4fff 0c4bff 0948ff 0645ff 0242ff 003fff 003bff 0038ff 0035ff 0032ff 002fff 002bff 0028ff 0025ff 0022ff 001fff 001bff 0018ff 0015ff 0012ff 000fff 000cff 0009ff 0006ff 0002ff 0000ff'.split(' ');
const UB_REF=[];
UB_RAIN.forEach((h,i)=>UB_REF.push({r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16),dbz:-10+i,snow:false}));
UB_SNOW.forEach((h,i)=>UB_REF.push({r:parseInt(h.slice(0,2),16),g:parseInt(h.slice(2,4),16),b:parseInt(h.slice(4,6),16),dbz:-10+i,snow:true}));
// App legend classes: 0 drizzle, 1 light, 2 heavy, 3 intense, 4 snow, 5 heavy snow
const LEGEND_HEX=['#248aff','#32bf5c','#ffd83d','#e84141','#9b4de2','#ffffff'];
const MIN_DBZ=5; // below this: noise / no real precipitation
function dbzToClass(dbz,snow){if(dbz<MIN_DBZ)return -1;if(snow)return dbz<25?4:5;if(dbz<20)return 0;if(dbz<35)return 1;if(dbz<45)return 2;return 3}
const classCache=new Map();
// Nearest reference color decides dBZ and rain/snow; result cached per RGB
function classifyRGB(r,g,b){const key=(r<<16)|(g<<8)|b;let c=classCache.get(key);if(c!==undefined)return c;
  let best=null,bd=Infinity;for(const ref of UB_REF){const d=(ref.r-r)**2+(ref.g-g)**2+(ref.b-b)**2;if(d<bd){bd=d;best=ref}}
  c=bd>2500?-1:dbzToClass(best.dbz,best.snow);classCache.set(key,c);return c}
// Strength order used to pick the strongest precipitation inside a cell
const CLASS_RANK=[1,2,3,4,1.5,3.5];
function classAt(px,w,x,y){x=Math.max(0,Math.min(w-1,x|0));y=Math.max(0,Math.min(w-1,y|0));const i=(y*w+x)*4;if(px[i+3]<8)return -1;return classifyRGB(px[i],px[i+1],px[i+2])}

// ---- Symbol rendering: drops for rain, snowflakes for snow (V0.3.2) ----
const CELL=32,TILE=256; // one symbol per 32 px cell -> constant density on screen
// Returns [{x,y,c}] symbol positions for an output tile cut out of a parent tile
function buildSymbols(px,pw,scale,subX,subY){const out=[];
  for(let row=0;row<TILE/CELL;row++){for(let col=0;col<TILE/CELL;col++){
    const ox=col*CELL+(row%2?CELL/2:0)+CELL/4, oy=row*CELL+CELL/2; // staggered rows look more natural
    if(ox>=TILE)continue;
    let best=-1;
    for(const [dx,dy] of [[0,0],[-8,-8],[8,-8],[-8,8],[8,8]]){ // sample 5 points, keep the strongest
      const c=classAt(px,pw,(subX*TILE+ox+dx)/scale,(subY*TILE+oy+dy)/scale);
      if(c>=0&&(best<0||CLASS_RANK[c]>CLASS_RANK[best]))best=c}
    if(best>=0)out.push({x:ox,y:oy,c:best})}}
  return out}
function drawDrop(ctx,x,y,s,color){ctx.beginPath();ctx.moveTo(x,y-s);ctx.bezierCurveTo(x+s*0.15,y-s*0.55,x+s*0.7,y-s*0.05,x+s*0.7,y+s*0.3);
  ctx.arc(x,y+s*0.3,s*0.7,0,Math.PI,false);ctx.bezierCurveTo(x-s*0.7,y-s*0.05,x-s*0.15,y-s*0.55,x,y-s);ctx.closePath();
  ctx.fillStyle=color;ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='rgba(10,20,30,0.75)';ctx.stroke()}
function drawFlake(ctx,x,y,s,color){const arms=()=>{ctx.beginPath();for(let k=0;k<3;k++){const a=k*Math.PI/3;ctx.moveTo(x-Math.cos(a)*s,y-Math.sin(a)*s);ctx.lineTo(x+Math.cos(a)*s,y+Math.sin(a)*s)}ctx.stroke()};
  ctx.lineCap='round';ctx.strokeStyle='rgba(10,20,30,0.8)';ctx.lineWidth=4.5;arms();ctx.strokeStyle=color;ctx.lineWidth=2.2;arms()}
const SYMBOL_SIZE=[6,7.5,9,10.5,7.5,9.5]; // stronger precipitation -> slightly bigger symbol
function drawSymbols(ctx,symbols){for(const s of symbols){const size=SYMBOL_SIZE[s.c],col=LEGEND_HEX[s.c];if(s.c>=4)drawFlake(ctx,s.x,s.y,size,col);else drawDrop(ctx,s.x,s.y,size,col)}}
window.XJ6_buildSymbols=buildSymbols;window.XJ6_classifyRGB=classifyRGB; // exposed for testing

// Custom tile protocol: cuts the matching piece of the RainViewer tile (max z7) and draws symbols at a fixed screen size
const RADAR_NATIVE_Z=7,parentCache=new Map();
async function loadParent(url,signal){if(parentCache.has(url))return parentCache.get(url);
  const p=(async()=>{const resp=await fetch(url,{signal});if(!resp.ok)throw new Error('radar tile '+resp.status);
    const bmp=await createImageBitmap(await resp.blob());const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0);return{px:ctx.getImageData(0,0,c.width,c.height).data,w:c.width}})();
  parentCache.set(url,p);if(parentCache.size>40)parentCache.delete(parentCache.keys().next().value);
  p.catch(()=>parentCache.delete(url));return p}
let protocolReady=false;
function registerRadarProtocol(){if(protocolReady||typeof maplibregl==='undefined'||!maplibregl.addProtocol)return;
  maplibregl.addProtocol('xj6radar',async(params,abort)=>{
    const m=params.url.match(/^xj6radar:\/\/(.+?\/256)\/(\d+)\/(\d+)\/(\d+)\/(.+)$/);if(!m)throw new Error('bad radar url');
    const z=+m[2],x=+m[3],y=+m[4],pz=Math.min(z,RADAR_NATIVE_Z),scale=2**(z-pz);
    const parentUrl='https://'+m[1]+'/'+pz+'/'+Math.floor(x/scale)+'/'+Math.floor(y/scale)+'/'+m[5];
    const parent=await loadParent(parentUrl,undefined);
    const symbols=buildSymbols(parent.px,parent.w,scale,x%scale,y%scale);
    const c=document.createElement('canvas');c.width=TILE;c.height=TILE;
    if(symbols.length)drawSymbols(c.getContext('2d'),symbols);
    const blob=await new Promise(res=>c.toBlob(res,'image/png'));return{data:await blob.arrayBuffer()}});
  protocolReady=true}
// smooth=0 keeps exact table colors so classification stays reliable; snow=1 separates snow
function radarTileUrl(host,path){const base=protocolReady?host.replace('https://','xj6radar://'):host;return base+path+'/256/{z}/{x}/{y}/2/0_1.png'}
function fmtTime(unix){const d=new Date(unix*1000);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
async function refreshRadar(){if(!map||!radarOn)return;try{
  const r=await fetch(RADAR_API,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);
  const data=await r.json();const frames=(data.radar&&data.radar.past)||[];if(!frames.length)throw new Error('brak klatek');
  const f=frames[frames.length-1];$('radarTime').textContent='Radar: '+fmtTime(f.time);
  if(f.path===radarPath)return;radarPath=f.path;const url=radarTileUrl(data.host,f.path);
  const src=map.getSource('xj6-radar');
  if(src&&src.setTiles){src.setTiles([url])}else{
    if(map.getLayer('xj6-radar'))map.removeLayer('xj6-radar');if(src)map.removeSource('xj6-radar');
    map.addSource('xj6-radar',{type:'raster',tiles:[url],tileSize:256,maxzoom:protocolReady?15:7,attribution:'Radar © <a href="https://www.rainviewer.com/" target="_blank">RainViewer</a>'});
    map.addLayer({id:'xj6-radar',type:'raster',source:'xj6-radar',paint:{'raster-opacity':RADAR_OPACITY,'raster-fade-duration':300}},firstLabelLayer())}
}catch(e){$('radarTime').textContent='Radar: niedostępny'}}
function startRadar(){registerRadarProtocol();clearInterval(radarTimer);if(!radarOn)return;refreshRadar();radarTimer=setInterval(()=>{if(!document.hidden)refreshRadar()},RADAR_REFRESH_MS)}
function setRadar(v){radarOn=v;try{localStorage.setItem('xj6-pwa-radar',v?'1':'0')}catch(e){}updateRadarButton();
  if(map&&map.getLayer('xj6-radar'))map.setLayoutProperty('xj6-radar','visibility',v?'visible':'none');
  if(v){startRadar()}else{clearInterval(radarTimer);$('radarTime').textContent='Radar: wyłączony'}}
$('btnRadar').addEventListener('click',()=>setRadar(!radarOn));
document.addEventListener&&document.addEventListener('visibilitychange',()=>{if(!document.hidden&&radarOn)refreshRadar()});
if(!radarOn)$('radarTime').textContent='Radar: wyłączony';

if(navigator.geolocation)navigator.geolocation.watchPosition(setFix,e=>status('GPS: '+e.message),{enableHighAccuracy:true,maximumAge:3000,timeout:15000});else status('GPS niedostępny');

function loadMap(){const script=document.createElement('script');script.src='https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.js';script.onload=()=>{const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.css';document.head.append(css);try{
  map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:last?[last.longitude,last.latitude]:[5.304,51.698],zoom:10,maxPitch:75,attributionControl:{customAttribution:'Teren © Mapterhorn'}});
  ensureMarker();
  map.on('load',()=>{$('fallback').style.display='none';addTerrain();startRadar()});
  map.on('error',e=>{
    if(e&&(e.sourceId==='xj6-dem'||e.sourceId==='xj6-hill')){if(!terrainFailed){terrainFailed=true;try{map.setTerrain(null)}catch(_){}status('Teren 3D chwilowo niedostępny – mapa działa w 2D')}return}
    if(e&&e.sourceId==='xj6-radar')return; // a missing radar tile must not hide the map
    if(!map.loaded())$('fallback').style.display='grid'});
  map.on('dragstart',()=>{if(follow)setFollow(false)});
  map.addControl(new maplibregl.NavigationControl({showCompass:false}),'bottom-left')
}catch(e){status('Mapa online niedostępna: '+e.message)}};script.onerror=()=>status('Mapa online zablokowana przez sieć. GPS pozostaje aktywny.');document.head.append(script)}
loadMap();if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});})();

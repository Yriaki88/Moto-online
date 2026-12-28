(()=>{'use strict';const $=id=>document.getElementById(id);const defaults={name:'Yamaha XJ6',fuel:5,tank:17.3,reserve:3,alerts:'all'};let cfg={...defaults};try{const s=JSON.parse(localStorage.getItem('xj6-pwa-config')||'null');if(s&&typeof s==='object')cfg={...cfg,...s}}catch(e){}let open=true,timer=null,map=null,last=null,marker=null,pinEl=null;const status=s=>$('status').textContent=s;function bar(v){open=v;$('weather').hidden=!v;$('top').classList.toggle('expanded',v);$('toggle').textContent=v?'⌃':'⌄';$('bike').style.opacity=v?'1':'.2';clearTimeout(timer);if(v)timer=setTimeout(()=>bar(false),5000)}$('toggle').addEventListener('click',()=>bar(!open));$('bike').addEventListener('click',()=>{$('settings').hidden=false;$('name').value=cfg.name;$('fuel').value=cfg.fuel;$('tank').value=cfg.tank;$('reserve').value=cfg.reserve;$('alerts').value=cfg.alerts;calc()});$('close').addEventListener('click',()=>{$('settings').hidden=true});function calc(){const f=Number($('fuel').value),t=Number($('tank').value),r=Number($('reserve').value);$('range').textContent=Number.isFinite(f)&&f>0&&Number.isFinite(t)&&Number.isFinite(r)&&r<t?'Bezpieczny zasięg: '+Math.round((t-r)/f*100)+' km':'Sprawdź wartości paliwa'}['fuel','tank','reserve'].forEach(k=>$(k).addEventListener('input',calc));$('save').addEventListener('click',()=>{const n=$('name').value.trim(),f=Number($('fuel').value),t=Number($('tank').value),r=Number($('reserve').value);if(!n||!Number.isFinite(f)||f<.5||f>30||!Number.isFinite(t)||t<1||t>80||!Number.isFinite(r)||r<0||r>=t){alert('Sprawdź nazwę i dane paliwa.');return}cfg={name:n,fuel:f,tank:t,reserve:r,alerts:$('alerts').value};try{localStorage.setItem('xj6-pwa-config',JSON.stringify(cfg))}catch(e){alert('Przeglądarka zablokowała zapis ustawień.')}$('bike').textContent=cfg.name;$('settings').hidden=true});$('bike').textContent=cfg.name;bar(true);

// ---- 3D terrain settings (V0.2) ----
const DEM_URL='https://tiles.mapterhorn.com/tilejson.json';
const PITCH_3D=60,ZOOM_FOLLOW=14,EXAGGERATION=1.3;
let mode3d=true,follow=true,terrainReady=false,terrainFailed=false;
try{mode3d=localStorage.getItem('xj6-pwa-3d')!=='0'}catch(e){}

// Button shows the mode you switch TO
function updateModeButton(){$('btn3d').textContent=mode3d?'2D':'3D'}
updateModeButton();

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

// Position marker: blue dot, arrow shown only when GPS provides a heading
function ensureMarker(){if(marker||!map||typeof maplibregl==='undefined')return;pinEl=document.createElement('div');pinEl.className='gps-pin no-heading';pinEl.setAttribute('aria-label','Aktualna pozycja');pinEl.innerHTML='<div class="arrow"></div><div class="core"></div>';marker=new maplibregl.Marker({element:pinEl,anchor:'center',rotationAlignment:'map',pitchAlignment:'map'}).setLngLat(last?[last.longitude,last.latitude]:[0,0]);if(last)marker.addTo(map)}

function setFix(p){last=p.coords;const a=p.coords.altitude;$('alt').textContent=Number.isFinite(a)?Math.round(a)+' m (GPS)':'Brak danych';status('GPS: '+p.coords.latitude.toFixed(5)+', '+p.coords.longitude.toFixed(5)+' • ±'+Math.round(p.coords.accuracy)+' m');
  if(!map)return;ensureMarker();const point=[p.coords.longitude,p.coords.latitude];
  const hasHeading=Number.isFinite(p.coords.heading)&&Number.isFinite(p.coords.speed)&&p.coords.speed>1;
  if(marker){marker.setLngLat(point);if(!marker._map)marker.addTo(map);pinEl.classList.toggle('no-heading',!hasHeading);if(hasHeading)marker.setRotation(p.coords.heading)}
  if(!follow)return;
  // Keep the last bearing when stationary instead of snapping back to north
  const bearing=hasHeading?p.coords.heading:map.getBearing();
  map.easeTo({center:point,bearing:bearing,zoom:Math.max(map.getZoom(),mode3d?ZOOM_FOLLOW:12),pitch:mode3d?PITCH_3D:0,duration:750})}

if(navigator.geolocation)navigator.geolocation.watchPosition(setFix,e=>status('GPS: '+e.message),{enableHighAccuracy:true,maximumAge:3000,timeout:15000});else status('GPS niedostępny');

function loadMap(){const script=document.createElement('script');script.src='https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.js';script.onload=()=>{const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.css';document.head.append(css);try{
  map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:last?[last.longitude,last.latitude]:[5.304,51.698],zoom:10,maxPitch:75,attributionControl:{customAttribution:'Teren © Mapterhorn'}});
  ensureMarker();
  map.on('load',()=>{$('fallback').style.display='none';addTerrain()});
  map.on('error',e=>{
    if(e&&(e.sourceId==='xj6-dem'||e.sourceId==='xj6-hill')){if(!terrainFailed){terrainFailed=true;try{map.setTerrain(null)}catch(_){}status('Teren 3D chwilowo niedostępny – mapa działa w 2D')}return}
    if(!map.loaded())$('fallback').style.display='grid'});
  map.on('dragstart',()=>{if(follow)setFollow(false)});
  map.addControl(new maplibregl.NavigationControl({showCompass:false}),'bottom-left')
}catch(e){status('Mapa online niedostępna: '+e.message)}};script.onerror=()=>status('Mapa online zablokowana przez sieć. GPS pozostaje aktywny.');document.head.append(script)}
loadMap();if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});})();

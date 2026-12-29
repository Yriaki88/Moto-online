(()=>{'use strict';const $=id=>document.getElementById(id);const defaults={name:'Yamaha XJ6',fuel:5,tank:17.3,reserve:3,alerts:'all'};let cfg={...defaults};try{const s=JSON.parse(localStorage.getItem('xj6-pwa-config')||'null');if(s&&typeof s==='object')cfg={...cfg,...s}}catch(e){}let open=true,timer=null,map=null,last=null,marker=null,pinEl=null;const status=s=>$('status').textContent=s;function bar(v){open=v;$('weather').hidden=!v;$('top').classList.toggle('expanded',v);$('toggle').textContent=v?'⌃':'⌄';$('bike').style.opacity=v?'1':'.6'; /* V0.5.9: collapsed bike name 40% more visible (was .2) */clearTimeout(timer);if(v)timer=setTimeout(()=>bar(false),5000)}$('toggle').addEventListener('click',()=>bar(!open));$('bike').addEventListener('click',()=>{$('settings').hidden=false;$('name').value=cfg.name;$('fuel').value=cfg.fuel;$('tank').value=cfg.tank;$('reserve').value=cfg.reserve;$('alerts').value=cfg.alerts;calc()});$('close').addEventListener('click',()=>{$('settings').hidden=true});function calc(){const f=Number($('fuel').value),t=Number($('tank').value),r=Number($('reserve').value);$('range').textContent=Number.isFinite(f)&&f>0&&Number.isFinite(t)&&Number.isFinite(r)&&r<t?'Bezpieczny zasięg: '+Math.round((t-r)/f*100)+' km':'Sprawdź wartości paliwa'}['fuel','tank','reserve'].forEach(k=>$(k).addEventListener('input',calc));$('save').addEventListener('click',()=>{const n=$('name').value.trim(),f=Number($('fuel').value),t=Number($('tank').value),r=Number($('reserve').value);if(!n||!Number.isFinite(f)||f<.5||f>30||!Number.isFinite(t)||t<1||t>80||!Number.isFinite(r)||r<0||r>=t){alert('Sprawdź nazwę i dane paliwa.');return}cfg={name:n,fuel:f,tank:t,reserve:r,alerts:$('alerts').value};try{localStorage.setItem('xj6-pwa-config',JSON.stringify(cfg))}catch(e){alert('Przeglądarka zablokowała zapis ustawień.')}$('bike').textContent=cfg.name;$('settings').hidden=true});$('bike').textContent=cfg.name;bar(true);
  // V0.5.10: GPS coordinates in an own box fixed at the top, right of the centre toggle (the page box could not be moved by style);
  // the original status box is hidden and its text is copied into the new box
  (function moveStatus(){try{const st=$('status');if(!st)return;
    const box=document.createElement('div');box.id='xj6-gps';
    box.style.cssText='position:fixed;top:6px;left:calc(50% + 44px);z-index:40;max-width:calc(50% - 240px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:600 12px system-ui,sans-serif;color:#fff;background:rgba(16,41,34,.72);border-radius:8px;padding:4px 8px;pointer-events:none';
    document.body.append(box);
    const copy=()=>{box.textContent=st.textContent;box.hidden=!st.textContent};copy();
    if(typeof MutationObserver!=='undefined')new MutationObserver(copy).observe(st,{childList:true,characterData:true,subtree:true});
    st.style.display='none';const p=st.parentElement;if(p&&p!==document.body&&p.children&&p.children.length===1)p.style.display='none';
    // V0.6.3: while the weather bar is expanded the box moves just below it, so the texts do not overlap
    const top=$('top'),place=()=>{const ex=top&&top.classList.contains('expanded');let y=6;
      if(ex){const r=top.getBoundingClientRect();const w=$('weather');const r2=w&&!w.hidden&&w.getBoundingClientRect?w.getBoundingClientRect():null;y=Math.round(Math.max(r.bottom,r2?r2.bottom:0))+6}
      box.style.top=y+'px'};
    place();if(top&&typeof MutationObserver!=='undefined')new MutationObserver(()=>{place();setTimeout(place,350)}).observe(top,{attributes:true,attributeFilter:['class']});
    window.addEventListener&&window.addEventListener('resize',place)}catch(e){}})();
  // V0.6.3: arrow cursor on the map (also when picking a destination), instead of the grab hand
  (function arrowCursor(){try{const st=document.createElement('style');st.id='xj6-cursor';
    st.textContent='.maplibregl-canvas-container.maplibregl-interactive,.maplibregl-canvas-container.maplibregl-interactive:active,.maplibregl-canvas-container.maplibregl-touch-drag-pan,.maplibregl-canvas-container.maplibregl-touch-zoom-rotate,.maplibregl-marker,.xj6-poi,#xj6-profile{cursor:default!important}';
    document.head.append(st)}catch(e){}})();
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
  // First road / building / label layer: the radar goes below it, so roads, buildings and names stay on top (V0.3.5)
  function radarBeforeLayer(){const layers=map.getStyle().layers||[];
    const l=layers.find(x=>['transportation','building','aeroway'].includes(x['source-layer'])||x.type==='fill-extrusion'||x.type==='symbol');
    return l?l.id:firstLabelLayer()}
  // Map style tidy-up for 3D (V0.3.7 / V0.3.8)
  // - road numbers: one per road section, in its middle, instead of repeating along the road
  // - street names: along the road, twice as far apart as in the base style
  // - road names and numbers stand upright facing the camera, so in 3D they do not sink behind the road
  // - 3D buildings fully opaque with fixed height: semi-transparent extrusions and height growing with zoom flicker on 3D terrain
  const STREET_NAME_SPACING=500; // px between repeated street names (base style: 250)
  function tidyStyle(){const layers=map.getStyle().layers||[];
    for(const l of layers){try{
      if(l.type==='symbol'&&l['source-layer']==='transportation_name'){
        const isShield=!!(l.layout&&l.layout['icon-image']!==undefined);
        if(isShield){map.setLayoutProperty(l.id,'symbol-placement','line-center');map.setLayoutProperty(l.id,'icon-pitch-alignment','viewport')}
        else{map.setLayoutProperty(l.id,'symbol-placement','line');map.setLayoutProperty(l.id,'symbol-spacing',STREET_NAME_SPACING)}
        if(l.layout&&l.layout['text-field']!==undefined)map.setLayoutProperty(l.id,'text-pitch-alignment','viewport')}
      if(l.type==='fill-extrusion'){
        map.setPaintProperty(l.id,'fill-extrusion-opacity',1);
        map.setPaintProperty(l.id,'fill-extrusion-height',['coalesce',['get','render_height'],0]);
        map.setPaintProperty(l.id,'fill-extrusion-base',['coalesce',['get','render_min_height'],0])}
    }catch(e){}}}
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
  function setFollow(v){follow=v;$('btnFollow').hidden=v;try{dimUpdate()}catch(e){}if(v&&map&&last)map.easeTo({center:[last.longitude,last.latitude],zoom:Math.max(map.getZoom(),mode3d?ZOOM_FOLLOW:12),pitch:mode3d?PITCH_3D:0,duration:600})}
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
    terrainAltitude(c.latitude,c.longitude).then(m=>{demLast={t:now};if(Number.isFinite(m)&&last===c)setAlt(m,'teren')})
    .catch(()=>{demLast={t:now};$('alt').textContent='Brak danych'}).finally(()=>{demBusy=false})}
  // Position marker: blue dot, arrow shown only when GPS provides a heading
  function ensureMarker(){if(marker||!map||typeof maplibregl==='undefined')return;pinEl=document.createElement('div');pinEl.className='gps-pin no-heading';pinEl.setAttribute('aria-label','Aktualna pozycja');pinEl.innerHTML='<div class="arrow"></div><div class="core"></div>';marker=new maplibregl.Marker({element:pinEl,anchor:'center',rotationAlignment:'map',pitchAlignment:'map'}).setLngLat(last?[last.longitude,last.latitude]:[0,0]);if(last)marker.addTo(map)}
  function setFix(p){last=p.coords;const a=p.coords.altitude,aAcc=p.coords.altitudeAccuracy;
    const gpsAltOk=Number.isFinite(a)&&!(Number.isFinite(aAcc)&&aAcc>50);
    if(gpsAltOk)setAlt(a,'GPS');else showTerrainAltitude(p.coords);
    status('GPS: '+p.coords.latitude.toFixed(5)+', '+p.coords.longitude.toFixed(5)+' • ±'+Math.round(p.coords.accuracy)+' m');
    routeProgress(p.coords);updateTemperature(p.coords);onFix();
    if(!map)return;ensureMarker();const point=[p.coords.longitude,p.coords.latitude];
    const hasHeading=Number.isFinite(p.coords.heading)&&Number.isFinite(p.coords.speed)&&p.coords.speed>1;
    if(marker){marker.setLngLat(point);if(!marker._map)marker.addTo(map);pinEl.classList.toggle('no-heading',!hasHeading);if(hasHeading)marker.setRotation(p.coords.heading)}
    if(!follow)return;
    // Keep the last bearing when stationary instead of snapping back to north
    const bearing=hasHeading?p.coords.heading:map.getBearing();
    map.easeTo({center:point,bearing:bearing,zoom:Math.max(map.getZoom(),mode3d?ZOOM_FOLLOW:12),pitch:mode3d?PITCH_3D:0,duration:750})}
  // ---- GPX route (V0.4.0, V0.4.1: readable profile panel, smooth profile, 10 m climb threshold; V0.5.2: stronger route line) ----
  // Import a GPX file, draw the route colored by elevation, show the elevation profile and distance / time to the end.
  const ROUTE_KEY='xj6-pwa-route',ROUTE_AVG_KMH=60,ROUTE_OFF_M=300,ELEV_STEP_M=100,ASC_STEP_M=10;
  let route=null; // {name, pts:[[lon,lat,ele]], cum:[m], total, min, max, ascent, duration?}
  let fuelMarkers=[],fuelLimitIdx=-1,fuelStops=[],fuelSeq=0; // V0.7.5: fuelStops = every planned refuel on the route; // V0.6.1: declared early - the profile drawing uses it while a saved route is loaded at start-up
  let routeIdx=-1; // index of the route point nearest to the current GPS position (-1 = off route / unknown)
  let routeNear=-1,routeNearD=Infinity,lastOnIdx=0; // V0.6.2: nearest route point also when off route, last index while on route
  function hav(a,b){const R=6371000,r=Math.PI/180,dLat=(b[1]-a[1])*r,dLon=(b[0]-a[0])*r;const s=Math.sin(dLat/2)**2+Math.cos(a[1]*r)*Math.cos(b[1]*r)*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.min(1,Math.sqrt(s)))}
  // Simple text parser (no DOMParser needed): track points, else route points, else waypoints
  function parseGpx(text){const pts=[];let name='';const nm=/<name>\s*(?:<!\[CDATA\[)?([^<\]]*)/i.exec(text);if(nm)name=nm[1].trim();
    for(const tag of ['trkpt','rtept','wpt']){const re=new RegExp('<'+tag+'\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/'+tag+'>)','gi');let m;
      while((m=re.exec(text))){const la=/\blat\s*=\s*["']([^"']+)/i.exec(m[1]),lo=/\blon\s*=\s*["']([^"']+)/i.exec(m[1]);if(!la||!lo)continue;
        const lat=parseFloat(la[1]),lon=parseFloat(lo[1]);if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)continue;
        const e=m[2]?/<ele>\s*([-0-9.eE+]+)\s*<\/ele>/i.exec(m[2]):null;const ele=e?parseFloat(e[1]):NaN;pts.push([lon,lat,Number.isFinite(ele)?ele:NaN])}
      if(pts.length>=2)break;pts.length=0}
    return{name,pts}}
  function buildRoute(name,pts){const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+hav(pts[i-1],pts[i]));
    return{name,pts,cum,total:cum[cum.length-1]}}
  function elevStats(r){let min=Infinity,max=-Infinity,asc=0,prev=null;for(const p of r.pts){const e=p[2];if(!Number.isFinite(e))continue;if(e<min)min=e;if(e>max)max=e;
      // 10 m threshold so terrain-data noise does not inflate the total climb
      if(prev===null)prev=e;else if(e-prev>=ASC_STEP_M){asc+=e-prev;prev=e}else if(prev-e>=ASC_STEP_M)prev=e}
    r.min=min;r.max=max;r.ascent=Math.round(asc)}
  // Fill missing elevations from the terrain tiles: sample every ELEV_STEP_M, grouped by tile, then interpolate
  async function fillElevations(r,onProgress){const n=r.pts.length;const missing=r.pts.filter(p=>!Number.isFinite(p[2])).length;if(missing<n*0.5)return;
    const idx=[0];let lastD=0;for(let i=1;i<n;i++){if(r.cum[i]-lastD>=ELEV_STEP_M||i===n-1){idx.push(i);lastD=r.cum[i]}}
    const byTile=new Map();for(const i of idx){const t=demTileFor(r.pts[i][1],r.pts[i][0]);const k=t.x+'/'+t.y;if(!byTile.has(k))byTile.set(k,[]);byTile.get(k).push(i)}
    const known=new Map();let done=0;
    for(const list of byTile.values()){for(const i of list){try{const e=await terrainAltitude(r.pts[i][1],r.pts[i][0]);if(Number.isFinite(e))known.set(i,e)}catch(e){}done++}
      if(onProgress)onProgress(done/idx.length)}
    const ks=[...known.keys()].sort((a,b)=>a-b);if(!ks.length)return;
    for(let i=0;i<n;i++){if(Number.isFinite(r.pts[i][2]))continue;let j=0;while(j<ks.length-1&&ks[j+1]<=i)j++;const a=ks[j],b=ks[Math.min(j+1,ks.length-1)];
      const ea=known.get(a),eb=known.get(b);r.pts[i][2]=(b===a||i<=a)?ea:(i>=b?eb:ea+(eb-ea)*(r.cum[i]-r.cum[a])/(r.cum[b]-r.cum[a]))}}
  // Elevation color scale, relative to the route's own lowest / highest point: green - yellow - orange - red
  // V0.5.2: deeper, more saturated colors so the route stands out from yellow / orange roads
  const ELEV_COLORS=[[0,[0,140,60]],[0.4,[200,170,0]],[0.7,[230,90,0]],[1,[200,0,30]]];
  function elevColor(t){t=Math.max(0,Math.min(1,t));for(let i=1;i<ELEV_COLORS.length;i++){const[a,ca]=ELEV_COLORS[i-1],[b,cb]=ELEV_COLORS[i];if(t<=b){const f=(t-a)/(b-a);return'rgb('+ca.map((v,k)=>Math.round(v+(cb[k]-v)*f)).join(',')+')'}}return'rgb(200,0,30)'}
  function elevT(r,e){return r.max>r.min?(e-r.min)/(r.max-r.min):0.5}
  function gradientExpr(r){const stops=['interpolate',['linear'],['line-progress']];const N=Math.min(200,r.pts.length);let lastP=-1;
    for(let k=0;k<N;k++){const i=Math.round(k*(r.pts.length-1)/(N-1));const p=r.total>0?r.cum[i]/r.total:k/(N-1);if(p<=lastP)continue;lastP=p;stops.push(p,elevColor(elevT(r,r.pts[i][2])))}
    if(stops.length<7){stops.push(lastP<0?0:1,elevColor(0.5));if(stops.length<7)stops.push(1,elevColor(0.5))}
    return stops}
  function routeGeoJSON(r){return{type:'FeatureCollection',features:[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:r.pts.map(p=>[p[0],p[1]])}}]}}
  // V0.5.2: dark outer outline + white inner edge + colored core, wider at all zoom levels
  function drawRouteOnMap(fit){if(!map||!route||!map.getStyle)return;try{
    const data=routeGeoJSON(route);const src=map.getSource('xj6-route');
    if(src&&src.setData)src.setData(data);else{
      map.addSource('xj6-route',{type:'geojson',data,lineMetrics:true});
      const before=firstLabelLayer();const lay={'line-join':'round','line-cap':'round'};
      map.addLayer({id:'xj6-route-outline',type:'line',source:'xj6-route',layout:lay,paint:{'line-color':'#102922','line-width':['interpolate',['linear'],['zoom'],6,9,10,12,14,17,18,26],'line-opacity':0.85}},before);
      map.addLayer({id:'xj6-route-casing',type:'line',source:'xj6-route',layout:lay,paint:{'line-color':'#ffffff','line-width':['interpolate',['linear'],['zoom'],6,7,10,9,14,13,18,20]}},before);
      map.addLayer({id:'xj6-route',type:'line',source:'xj6-route',layout:lay,paint:{'line-width':['interpolate',['linear'],['zoom'],6,4,10,6,14,9,18,14]}},before)}
    map.setPaintProperty('xj6-route','line-gradient',gradientExpr(route));
    if(fit){let w=180,s=90,e=-180,n=-90;for(const p of route.pts){if(p[0]<w)w=p[0];if(p[0]>e)e=p[0];if(p[1]<s)s=p[1];if(p[1]>n)n=p[1]}
      follow=false;$('btnFollow').hidden=false;map.fitBounds([[w,s],[e,n]],{padding:60,pitch:0,bearing:0,duration:800})}
  }catch(e){status('Trasa: błąd rysowania – '+e.message)}}
  // V0.5.6: other route variants drawn as grey lines under the chosen route
  function drawAlts(list){if(!map||!map.getStyle)return;try{
    const data={type:'FeatureCollection',features:(list||[]).map((o,i)=>({type:'Feature',properties:{i},geometry:{type:'LineString',coordinates:o.pts.map(p=>[p[0],p[1]])}}))};
    const src=map.getSource('xj6-alts');if(src&&src.setData){src.setData(data);return}
    map.addSource('xj6-alts',{type:'geojson',data});
    const before=map.getLayer('xj6-route-outline')?'xj6-route-outline':firstLabelLayer();
    map.addLayer({id:'xj6-alts',type:'line',source:'xj6-alts',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#56645f','line-width':['interpolate',['linear'],['zoom'],6,4,10,6,14,9],'line-opacity':0.75}},before)}catch(e){}}
  function removeAlts(){if(!map)return;try{if(map.getLayer('xj6-alts'))map.removeLayer('xj6-alts');if(map.getSource('xj6-alts'))map.removeSource('xj6-alts')}catch(e){}}
  function removeRouteFromMap(){if(!map)return;try{for(const id of ['xj6-route','xj6-route-casing','xj6-route-outline'])if(map.getLayer(id))map.removeLayer(id);if(map.getSource('xj6-route'))map.removeSource('xj6-route')}catch(e){}}
  // ---- Existing panels: elevation profile placeholder and distance / time fields are found by their visible labels ----
  function findByText(txt){const all=document.querySelectorAll?document.querySelectorAll('body *'):[];let best=null;
    for(const el of all){if(el.id==='xj6-profile'||el.tagName==='SCRIPT'||el.tagName==='STYLE')continue;const t=el.textContent||'';if(t.includes(txt)&&(!best||best.contains&&best.contains(el)))best=el}return best}
  function valueElFor(label){const box=findByText(label);if(!box)return null;const v=box.querySelector&&box.querySelector('b,strong');if(v)return v;
    const p=box.parentElement;return p&&p.querySelector?p.querySelector('b,strong'):null}
  let distEl=null,timeEl=null,profileHost=null,profileCanvas=null,profileInfo=null,profileOrig='';
  let profGeo=null,pickIdx=-1,pickMarker=null,pickTimer=null; // V0.6.3: profile geometry and the point chosen on the profile
  function ensurePanels(){if(!distEl)distEl=valueElFor('Odległość');if(!timeEl)timeEl=valueElFor('Czas do celu');
    if(!profileHost){profileHost=findByText('Profil wysokości');if(profileHost)profileOrig=profileHost.textContent}}
  function fmtKm(m){return m>=10000?Math.round(m/1000)+' km':(m/1000).toFixed(1).replace('.',',')+' km'}
  function fmtDur(s){const h=Math.floor(s/3600),m=Math.round((s%3600)/60);return h?h+' h '+String(m).padStart(2,'0')+' min':m+' min'}
  function updateRouteFields(){ensurePanels();if(!route){if(distEl)distEl.textContent='—';if(timeEl)timeEl.textContent='—';return}
    const left=routeIdx>=0?route.total-route.cum[routeIdx]:route.total;
    if(distEl)distEl.textContent=fmtKm(left);
    // router time (BRouter) scaled to the remaining part; GPX routes keep the 60 km/h assumption
    if(timeEl)timeEl.textContent=fmtDur(route.duration&&route.total>0?route.duration*left/route.total:left/(ROUTE_AVG_KMH/3.6))}
  // Elevation profile drawn into the existing placeholder (full route; white line = current position)
  // V0.7.0: look of the design - transparent frame, height scale with grid lines, gradient line + soft fill,
  // start ring, finish flag and a "Profil trasy / Min / Max" block on the right
  const PROF_H=74,PROF_L=46,PROF_RW=124;
  function niceStep(span){for(const s of [10,20,25,50,100,200,250,500,1000,2000])if(span/s<=3)return s;return 5000}
  function profZoomFix(){if(map)setTimeout(()=>{try{placeZoomButtons()}catch(e){}},0)} // + / - / compass follow the height of the profile panel
  function drawProfile(){ensurePanels();if(!profileHost)return;
    if(!route){if(profileCanvas){profileCanvas.remove();profileCanvas=null}if(profileInfo){profileInfo.remove();profileInfo=null}for(const k of ['background','borderRadius','padding','color'])profileHost.style[k]='';profileHost.textContent=profileOrig;profZoomFix();return}
    if(!profileCanvas){profileHost.textContent='';profileHost.style.background='linear-gradient(rgba(6,14,24,0),rgba(6,14,24,.45) 35%,rgba(6,14,24,.6))';profileHost.style.borderRadius='0';profileHost.style.padding='2px 12px 4px';profileHost.style.color='#fff';
      profileInfo=document.createElement('div');profileInfo.id='xj6-prof-info';profileInfo.style.cssText='font-size:12px;line-height:16px;font-weight:600;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.9);white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
      profileCanvas=document.createElement('canvas');profileCanvas.id='xj6-profile';profileCanvas.style.cssText='display:block;width:100%;height:'+PROF_H+'px;pointer-events:auto;touch-action:none';profileHost.style.pointerEvents='auto';profileHost.append(profileInfo,profileCanvas);
      hookProfile(profileCanvas)}
    profileInfo.textContent=(route.name?route.name+' • ':'')+fmtKm(route.total)+' • ↑ '+(route.ascent||0)+' m'+(fuelStops.length?' • ⛽ '+fuelStops.length+'× tankowanie':'')+(route.info?' • '+route.info:'');
    const W=Math.max(260,Math.round(profileCanvas.clientWidth||profileHost.clientWidth||600)),H=PROF_H,dpr=(typeof window!=='undefined'&&window.devicePixelRatio)||1;
    profileCanvas.width=W*dpr;profileCanvas.height=H*dpr;const ctx=profileCanvas.getContext&&profileCanvas.getContext('2d');if(!ctx||!Number.isFinite(route.min)){profZoomFix();return}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
    const st=niceStep(Math.max(1,route.max-route.min)),lo=Math.floor(route.min/st)*st,hi=Math.max(lo+st,Math.ceil(route.max/st)*st),span=hi-lo;
    const L=PROF_L,PW=W-L-PROF_RW-18,top=8,bot=H-8;
    const X=i=>L+(route.total>0?route.cum[i]/route.total*PW:0),Y=e=>bot-(e-lo)/span*(bot-top);profGeo={L,PW,W};
    ctx.font='600 11px system-ui,sans-serif';ctx.textBaseline='middle';ctx.lineWidth=1;
    for(let v=lo;v<=hi+0.1;v+=st){const y=Math.round(Y(v))+.5;ctx.strokeStyle='rgba(255,255,255,.22)';ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(L+PW,y);ctx.stroke();
      ctx.fillStyle='#fff';ctx.shadowColor='rgba(0,0,0,.9)';ctx.shadowBlur=3;const t=v+' m';ctx.fillText(t,L-6-(ctx.measureText?ctx.measureText(t).width:28),y);ctx.shadowBlur=0}
    const step=Math.max(1,Math.floor(route.pts.length/PW));const grad=ctx.createLinearGradient(L,0,L+PW,0);let lastG=-1;const n=route.pts.length-1;
    const pts=[];for(let i=0;i<route.pts.length;i+=step)pts.push(i);if(pts[pts.length-1]!==n)pts.push(n);
    for(const i of pts){const g=(X(i)-L)/PW;if(g>lastG&&g<=1){grad.addColorStop(Math.max(0,g),elevColor(elevT(route,route.pts[i][2])));lastG=g}}
    if(lastG<1)grad.addColorStop(1,elevColor(elevT(route,route.pts[n][2])));
    ctx.beginPath();ctx.moveTo(L,bot);for(const i of pts)ctx.lineTo(X(i),Y(route.pts[i][2]));ctx.lineTo(L+PW,bot);ctx.closePath();
    ctx.globalAlpha=0.45;ctx.fillStyle=grad;ctx.fill();ctx.globalAlpha=1;
    ctx.beginPath();pts.forEach((i,k)=>{const x=X(i),y=Y(route.pts[i][2]);if(k)ctx.lineTo(x,y);else ctx.moveTo(x,y)});
    ctx.strokeStyle=grad;ctx.lineWidth=3;ctx.lineJoin='round';ctx.shadowColor='rgba(0,0,0,.6)';ctx.shadowBlur=3;ctx.stroke();ctx.shadowBlur=0;
    const ring=(x,y)=>{ctx.beginPath();ctx.arc(x,y,5,0,7);ctx.fillStyle='#102922';ctx.fill();ctx.lineWidth=2.5;ctx.strokeStyle='#fff';ctx.stroke()};
    ring(X(0),Y(route.pts[0][2]));ring(X(n),Y(route.pts[n][2]));
    ctx.font='16px system-ui';ctx.textBaseline='bottom';ctx.fillStyle='#fff';ctx.fillText('🏁',X(n)+2,Math.max(18,Y(route.pts[n][2])-2));
    if(route.appr&&route.appr.n>1&&route.appr.n<n){const x=X(route.appr.n-1);ctx.strokeStyle='rgba(63,182,255,.9)';ctx.setLineDash&&ctx.setLineDash([3,3]);ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,top-4);ctx.lineTo(x,bot);ctx.stroke();ctx.setLineDash&&ctx.setLineDash([])} // V0.7.1: start of the GPX part
    if(routeIdx>=0){const x=X(routeIdx);ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x,top-4);ctx.lineTo(x,bot);ctx.stroke();
      ctx.beginPath();ctx.arc(x,Y(route.pts[routeIdx][2]),6,0,7);ctx.fillStyle='#4fc3ff';ctx.fill();ctx.lineWidth=2.5;ctx.strokeStyle='#fff';ctx.stroke()}
    if(pickIdx>=0&&pickIdx<route.pts.length){const x=X(pickIdx),y=Y(route.pts[pickIdx][2]);ctx.strokeStyle='#ffd83d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,top-4);ctx.lineTo(x,bot);ctx.stroke();
      ctx.fillStyle='#ffd83d';ctx.beginPath();ctx.arc(x,y,5,0,7);ctx.fill();ctx.strokeStyle='#102922';ctx.stroke();
      const lab=fmtKm(route.cum[pickIdx])+' • '+(Number.isFinite(route.pts[pickIdx][2])?Math.round(route.pts[pickIdx][2])+' m':'');ctx.font='700 11px system-ui,sans-serif';ctx.textBaseline='top';
      const tw=ctx.measureText?ctx.measureText(lab).width:60;const tx=Math.min(Math.max(L,x+6),L+PW-tw);ctx.fillStyle='rgba(8,18,32,.85)';ctx.fillRect(tx-2,0,tw+4,14);ctx.fillStyle='#ffd83d';ctx.fillText(lab,tx,1)}
    // V0.7.5: every planned refuel (orange ⛽n) and the end of each safe range (red dashed)
    for(const f of fuelStops){if(f.lim>0&&f.lim<route.pts.length){const x=X(f.lim);ctx.strokeStyle='#ff6b5a';ctx.setLineDash&&ctx.setLineDash([4,3]);ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,top-4);ctx.lineTo(x,bot);ctx.stroke();ctx.setLineDash&&ctx.setLineDash([])}
      const xs=X(f.k);ctx.fillStyle='#ff9f1a';ctx.beginPath();ctx.arc(xs,bot-2,4,0,7);ctx.fill();ctx.font='700 11px system-ui';ctx.textBaseline='top';ctx.fillText('⛽'+(fuelStops.length>1?f.n:''),xs+3,0)}
    const bx=W-PROF_RW+4;ctx.fillStyle='#fff';ctx.shadowColor='rgba(0,0,0,.9)';ctx.shadowBlur=3;ctx.textBaseline='top';
    ctx.font='600 15px system-ui,sans-serif';ctx.fillText('Profil trasy',bx,6);
    ctx.font='500 13px system-ui,sans-serif';ctx.fillStyle='#dfe8ee';ctx.fillText('Min: '+Math.round(route.min)+' m',bx+6,29);ctx.fillText('Max: '+Math.round(route.max)+' m',bx+6,49);ctx.shadowBlur=0;profZoomFix()}
  // V0.6.3: tap / drag on the elevation profile puts a yellow dot on the route at that place (hidden after 30 s)
  function hookProfile(cv){let down=false;const pick=ev=>{if(!route||!profGeo)return;const r=cv.getBoundingClientRect();const x=ev.clientX-r.left;
      const f=Math.max(0,Math.min(1,(x-profGeo.L)/profGeo.PW)),d=f*route.total;let lo=0,hi=route.cum.length-1;while(lo<hi){const m=(lo+hi)>>1;if(route.cum[m]<d)lo=m+1;else hi=m}
      showPick(lo)};
    cv.addEventListener('pointerdown',ev=>{down=true;try{cv.setPointerCapture(ev.pointerId)}catch(e){}pick(ev)});
    cv.addEventListener('pointermove',ev=>{if(down)pick(ev)});
    const up=ev=>{down=false;try{cv.releasePointerCapture(ev.pointerId)}catch(e){}};cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up)}
  function showPick(i){if(!route)return;pickIdx=i;drawProfile();clearTimeout(pickTimer);pickTimer=setTimeout(clearPick,30000);
    if(!map||typeof maplibregl==='undefined')return;const p=route.pts[i];
    if(!pickMarker){const e=document.createElement('div');e.id='xj6-pick';e.style.cssText='width:18px;height:18px;border-radius:50%;background:#ffd83d;border:3px solid #102922;box-shadow:0 0 0 3px rgba(255,216,61,.45);pointer-events:none';
      pickMarker=new maplibregl.Marker({element:e,anchor:'center'})}
    pickMarker.setLngLat([p[0],p[1]]);if(!pickMarker._map)pickMarker.addTo(map);
    // V0.7.1: the map follows the point while you move it along the profile
    try{if(follow)setFollow(false);map.easeTo({center:[p[0],p[1]],duration:250})}catch(e){}}
  function clearPick(){clearTimeout(pickTimer);pickIdx=-1;if(pickMarker){try{pickMarker.remove()}catch(e){}pickMarker._map=null}if(route)drawProfile()}
  // Nearest route point to the GPS position; off route if farther than ROUTE_OFF_M
  function routeProgress(c){if(!route)return;const me=[c.longitude,c.latitude];let best=-1,bd=Infinity;
    for(let i=0;i<route.pts.length;i++){const d=hav(me,route.pts[i]);if(d<bd){bd=d;best=i}}
    routeNear=best;routeNearD=bd;const idx=bd<=ROUTE_OFF_M?best:-1;if(idx>=0)lastOnIdx=idx;if(idx!==routeIdx){routeIdx=idx;drawProfile()}updateRouteFields()}
  function saveRoute(){try{localStorage.setItem(ROUTE_KEY,JSON.stringify({name:route.name,info:route.info||null,appr:route.appr||null,duration:route.duration||null,man:route.man||null,pts:route.pts.map(p=>[+p[0].toFixed(6),+p[1].toFixed(6),Number.isFinite(p[2])?Math.round(p[2]*10)/10:null])}))}catch(e){status('Trasa wczytana, ale za duża do zapamiętania po zamknięciu aplikacji')}}
  function setRoute(r,fit){route=r;routeIdx=-1;if(typeof vReset==='function')vReset();lastOnIdx=0;clearRejoin();pickIdx=-1;if(pickMarker){try{pickMarker.remove()}catch(e){}pickMarker._map=null}elevStats(route);drawRouteOnMap(fit);drawProfile();updateRouteFields();if(last)routeProgress(last);updateRouteButtons();onRouteSet()}
  function clearRoute(){route=null;if(apprBox)apprBox.hidden=true;clearPick();setTimeout(()=>{try{navUpdate();if(typeof speechSynthesis!=='undefined')speechSynthesis.cancel()}catch(e){}},0);removeAlts();clearFuel();clearRejoin();clearPoi();planVia=[];renderVia();lastOnIdx=0;destFlag();showRain(null);routeIdx=-1;try{localStorage.removeItem(ROUTE_KEY)}catch(e){}removeRouteFromMap();drawProfile();updateRouteFields();updateRouteButtons()}
  async function importGpxText(text){const g=parseGpx(text);if(g.pts.length<2){alert('W pliku nie ma trasy (brak punktów trkpt / rtept / wpt).');return false}
    const r=buildRoute(g.name,g.pts);status('Trasa: '+g.pts.length+' punktów, '+fmtKm(r.total));
    await fillElevations(r,f=>status('Trasa: wysokości z terenu '+Math.round(f*100)+'%'));
    setRoute(r,true);saveRoute();status('Trasa wczytana: '+fmtKm(r.total)+', ↑ '+r.ascent+' m');return true}
  // Buttons added next to the existing ☂ button, using its style
  let btnGpx=null,btnClear=null,fileInput=null;
  function addRouteButtons(){const ref=$('btnRadar');if(!ref||btnGpx)return;
    fileInput=document.createElement('input');fileInput.type='file';fileInput.hidden=true; // no accept filter: Android often does not know the GPX file type
    fileInput.addEventListener('change',async()=>{const f=fileInput.files&&fileInput.files[0];fileInput.value='';if(!f)return;try{await importGpxText(await f.text())}catch(e){alert('Nie udało się wczytać pliku: '+e.message)}});
    btnGpx=document.createElement('button');btnGpx.type='button';btnGpx.className=ref.className.replace(/\boff\b/,'').trim();btnGpx.textContent='GPX';btnGpx.title='Wczytaj trasę GPX';btnGpx.setAttribute('aria-label','Wczytaj trasę GPX');
    btnGpx.addEventListener('click',()=>fileInput.click());
    btnClear=document.createElement('button');btnClear.type='button';btnClear.className=btnGpx.className;btnClear.textContent='✕';btnClear.title='Usuń trasę';btnClear.setAttribute('aria-label','Usuń trasę');
    btnClear.addEventListener('click',()=>{if(confirm('Usunąć trasę z mapy?'))clearRoute()});
    ref.after(btnGpx,btnClear,fileInput);updateRouteButtons()}
  function updateRouteButtons(){if(btnClear)btnClear.hidden=!route}
  function loadSavedRoute(){try{const s=JSON.parse(localStorage.getItem(ROUTE_KEY)||'null');if(!s||!Array.isArray(s.pts)||s.pts.length<2)return;
    const r=buildRoute(s.name||'',s.pts.map(p=>[p[0],p[1],p[2]==null?NaN:p[2]]));if(s.duration)r.duration=s.duration;if(s.info)r.info=s.info;if(s.appr)r.appr=s.appr;if(Array.isArray(s.man))r.man=s.man;route=r;elevStats(route)}catch(e){}}
  loadSavedRoute();addRouteButtons();drawProfile();updateRouteFields();
  window.XJ6_route={showPick,clearPick,get pickIdx(){return pickIdx},parseGpx,buildRoute,elevStats,gradientExpr,importGpxText,get route(){return route},get idx(){return routeIdx}}; // exposed for testing
  // ---- Route planner (V0.5.0; V0.5.2: Photon search with suggestions and local bias, parallel requests, profile fallback chain;
  //      V0.5.3: 60 s request limit; V0.5.4: sequential requests with retry, live seconds counter, result summary instead of a stale message, curve score in the profile panel;
  //      V0.5.8: tapping Kręta / Najszybsza / Ekonomiczna starts the calculation (no separate button), place name for a destination tapped on the map;
  //      V0.5.7: whole curvy calculation limited to 100 s, single fallback (moped, 1 variant), reason of a fallback shown in the profile panel;
  //      V0.5.6: all calculated curvy variants listed in the planner, the rider picks one (others shown grey on the map);
  //      V0.5.5: 180 s request limit, stage name in error messages, fewer variants for long routes, curvy route still calculated when the reference route fails) ----
  // Destination search (Photon by komoot, OpenStreetMap data) or a tap on the map, then routing with BRouter (brouter.de, free, no key).
  // Modes: 'curvy' = own BRouter profile (minor paved roads, no motorways) + curvature scoring of alternatives (Kurviger-like),
  //        'fast'  = BRouter car-fast, 'eco' = BRouter car-eco (energy saving).
  const BROUTER='https://brouter.de/brouter',PHOTON='https://photon.komoot.io/api/';
  const SUGGEST_MIN_CHARS=3,SUGGEST_DELAY_MS=500; // suggestions start after 3 letters and a 0.5 s pause in typing
  const ROUTER_TIMEOUT_MS=180000; // V0.5.5: one routing request may take at most 180 s (long curvy routes are slow on brouter.de)
  const LONG_ROUTE_KM=150,LONG_ROUTE_ALTS=2; // V0.5.5: start-destination distance above 150 km in a straight line -> only 2 curvy variants
  const CURVY_MAX_DETOUR=1.6;   // curvy route may be at most 60% longer than the fastest one
  const CURVY_ALTS=[0,1,2,3];   // BRouter alternatives that are scored for curvature
  const CURVY_FALLBACKS=['moped']; // V0.5.7: one built-in fallback when the own profile fails (moped: no motorways / expressways); car-eco removed, it is not curvy
  const CURVY_BUDGET_MS=100000; // V0.5.7: the whole curvy calculation (all requests together) may take at most 100 s
  let planDeadline=0; // time (ms) when the current curvy calculation must stop; 0 = no overall limit
  const MODE_KEY='xj6-pwa-route-mode',MODE_NAMES={curvy:'Kręta',fast:'Najszybsza',eco:'Ekonomiczna'};
  // Own profile for curvy riding: prefers secondary / tertiary / unclassified paved roads, avoids motorways, trunk roads,
  // towns, unpaved roads and private access. Climbs are not penalised (hills usually mean bends).
  const CURVY_PROFILE=[
  '---context:global',
  'assign validForCars 1',
  'assign pass1coefficient 1',
  'assign pass2coefficient 0',
  'assign downhillcost 0',
  'assign downhillcutoff 0',
  'assign uphillcost 0',
  'assign uphillcutoff 0',
  'assign turnInstructionMode 1', // V0.6.0: turn hints on (needed for turn-by-turn)
  '---context:way',
  'assign ismotorway or highway=motorway highway=motorway_link',
  'assign istrunk or highway=trunk highway=trunk_link',
  'assign isprimary or highway=primary highway=primary_link',
  'assign issecondary or highway=secondary highway=secondary_link',
  'assign istertiary or highway=tertiary highway=tertiary_link',
  'assign isminor highway=unclassified',
  'assign isurban or highway=residential highway=living_street',
  'assign isservice highway=service',
  'assign isunpaved or surface=unpaved or surface=gravel or surface=dirt or surface=ground or surface=grass or surface=sand surface=compacted',
  'assign noaccess or access=no or access=private or motor_vehicle=no motorcar=no',
  'assign isroundabout junction=roundabout',
  'assign isoneway or isroundabout or oneway=yes ismotorway',
  'assign badoneway switch reversedirection=yes isoneway oneway=-1',
  'assign basecost switch ismotorway 4 switch istrunk 2.5 switch isprimary 1.6 switch issecondary 1 switch istertiary 1 switch isminor 1.25 switch isurban 3 switch isservice 6 10000',
  'assign costfactor switch or noaccess badoneway 10000 switch isunpaved 10000 basecost',
  'assign turncost 0',
  'assign initialcost 0',
  '---context:node',
  'assign initialcost switch or barrier=bollard barrier=block 1000000 0',
  ''].join('\n');
  let curvyProfileId=null;
  let planMode='curvy';try{const m=localStorage.getItem(MODE_KEY);if(MODE_NAMES[m])planMode=m}catch(e){}
  let planDest=null,pickOnMap=false,planPanel=null,btnPlan=null,planBusy=false;
  let planVia=[]; // V0.6.2: stops on the way (fuel, food, ...): [{lonlat,name,ri}] ordered along the route
  // Curvature score: total heading change per km, counting only real bends (10°..150° over 25 m steps; ignores noise and junction U-turns)
  function bearing(a,b){const r=Math.PI/180,y=Math.sin((b[0]-a[0])*r)*Math.cos(b[1]*r),x=Math.cos(a[1]*r)*Math.sin(b[1]*r)-Math.sin(a[1]*r)*Math.cos(b[1]*r)*Math.cos((b[0]-a[0])*r);return Math.atan2(y,x)/r}
  function resample(pts,step){const out=[pts[0]];let acc=0;for(let i=1;i<pts.length;i++){const d=hav(pts[i-1],pts[i]);acc+=d;if(acc>=step){out.push(pts[i]);acc=0}}if(out[out.length-1]!==pts[pts.length-1])out.push(pts[pts.length-1]);return out}
  function curvature(pts){if(!pts||pts.length<3)return 0;const p=resample(pts,25);let turn=0,len=0;
    for(let i=1;i<p.length;i++)len+=hav(p[i-1],p[i]);
    for(let i=2;i<p.length;i++){let d=Math.abs(bearing(p[i-1],p[i])-bearing(p[i-2],p[i-1]));if(d>180)d=360-d;if(d>=10&&d<=150)turn+=d}
    return len>0?turn/(len/1000):0}
  // fetch with a time limit, so a slow server never leaves the planner waiting forever
  // V0.5.7: the request also stops when the overall curvy time limit (planDeadline) is reached
  async function fetchT(url,opt,maxMs){const left=planDeadline&&!maxMs?planDeadline-Date.now():Infinity;
    if(left<1000)throw new Error('limit czasu krętej trasy ('+Math.round(CURVY_BUDGET_MS/1000)+' s) wyczerpany');
    const lim=maxMs||ROUTER_TIMEOUT_MS,ms=Math.min(lim,left),byBudget=ms<lim&&!maxMs;
    const c=typeof AbortController!=='undefined'?new AbortController():null;const t=c?setTimeout(()=>c.abort(),ms):null;
    try{return await fetch(url,Object.assign({},opt||{},c?{signal:c.signal}:{}))}
    catch(e){throw new Error(e&&e.name==='AbortError'?(byBudget?'limit czasu krętej trasy ('+Math.round(CURVY_BUDGET_MS/1000)+' s) wyczerpany':'serwer nie odpowiedział w '+Math.round(lim/1000)+' s'):(e&&e.message)||'błąd sieci')}
    finally{if(t)clearTimeout(t)}}
  async function uploadCurvyProfile(){if(curvyProfileId)return curvyProfileId;
    const r=await fetchT(BROUTER+'/profile',{method:'POST',body:CURVY_PROFILE});const txt=await r.text();if(!r.ok)throw new Error('HTTP '+r.status+' '+txt.slice(0,80));
    let j;try{j=JSON.parse(txt)}catch(e){throw new Error(txt.slice(0,80))}if(!j||!j.profileid||j.error)throw new Error(String(j&&j.error||'brak id').slice(0,80));curvyProfileId=j.profileid;return curvyProfileId}
  // One BRouter request -> {pts:[[lon,lat,ele]], length m, time s}
  // V0.5.4: brouter.de stops older requests from the same user when a new one arrives ("killed by thread-priority-watchdog"),
  // so requests now go one after another, with up to 2 retries after a short pause when the server stops one.
  const ROUTER_RETRIES=3,ROUTER_RETRY_MS=2500; // V0.7.3: one more retry, longer pause
  // V0.5.5: run one step and prefix its error with the step name, so the message shows where it failed
  async function step(name,fn){try{return await fn()}catch(e){throw new Error(name+': '+((e&&e.message)||'błąd'))}}
  function lastPt(to){return Array.isArray(to[0])?to[to.length-1]:to} // V0.6.2: destination of a point or a stop list
  async function brouter(from,to,profile,alt,maxMs){for(let a=0;;a++){try{return await brouterOnce(from,to,profile,alt,maxMs)}
    catch(e){if(a<ROUTER_RETRIES&&/watchdog|killed/i.test(e.message||'')){await new Promise(r=>setTimeout(r,ROUTER_RETRY_MS));continue}throw e}}}
  async function brouterOnce(from,to,profile,alt,maxMs){const all=[from].concat(Array.isArray(to[0])?to:[to]);
    const url=BROUTER+'?lonlats='+all.map(p=>p[0].toFixed(6)+','+p[1].toFixed(6)).join('|')+'&profile='+encodeURIComponent(profile)+'&alternativeidx='+(alt||0)+'&format=geojson&timode=1';
    const r=await fetchT(url,undefined,maxMs);const txt=await r.text();if(!r.ok)throw new Error(txt.slice(0,120)||('HTTP '+r.status));
    let j;try{j=JSON.parse(txt)}catch(e){throw new Error(txt.slice(0,120))}const f=j.features&&j.features[0];if(!f||!f.geometry||!f.geometry.coordinates)throw new Error('brak trasy');
    const pts=f.geometry.coordinates.map(c=>[c[0],c[1],Number.isFinite(c[2])?c[2]:NaN]);const pr=f.properties||{};
    return{pts,length:Number(pr['track-length'])||NaN,time:Number(pr['total-time'])||NaN,profile,alt,hints:Array.isArray(pr.voicehints)?pr.voicehints:null}}
  // All alternatives of one profile, one after another; failed alternatives are skipped, the last error is kept for the message
  // V0.5.5: long routes (straight line above LONG_ROUTE_KM) use only the first LONG_ROUTE_ALTS variants
  let lastAltError='',lastAltRaw='',serverSlow=false; // serverSlow: a variant hit the time limit -> do not queue more long requests
  function altList(from,to){return hav(from,lastPt(to))/1000>LONG_ROUTE_KM?CURVY_ALTS.slice(0,LONG_ROUTE_ALTS):CURVY_ALTS}
  async function alternatives(from,to,prof,say,label,maxAlts){let alts=altList(from,to);if(maxAlts)alts=alts.slice(0,maxAlts);const out=[];
    for(const a of alts){if(say)say('Kręta: '+label+', wariant '+(a+1)+'/'+alts.length+'…');try{out.push(await brouter(from,to,prof,a))}catch(e){lastAltError=label+' wariant '+(a+1)+': '+e.message;lastAltRaw=e.message;
      if(/nie odpowiedział|limit czasu/.test(e.message)){serverSlow=true;break}}}return out}
  async function planRoute(from,to,mode,say){
    if(mode==='fast'){say('Najszybsza: liczę trasę…');return Object.assign(await step('trasa najszybsza',()=>brouter(from,to,'car-fast',0)),{used:'car-fast',note:''})}
    if(mode==='eco'){say('Ekonomiczna: liczę trasę…');return Object.assign(await step('trasa ekonomiczna',()=>brouter(from,to,'car-eco',0)),{used:'car-eco',note:''})}
    lastAltError='';lastAltRaw='';serverSlow=false;
    // 1) reference route (fastest) - V0.5.5: optional, only used for the detour limit and the comparison
    say('Kręta: trasa odniesienia…');
    let ref=null,refErr='';try{ref=await brouter(from,to,'car-fast',0)}catch(e){refErr=e.message}
    planDeadline=Date.now()+CURVY_BUDGET_MS; // V0.5.7: overall limit for the curvy part
    try{return await planCurvy(from,to,say,ref,refErr)}finally{planDeadline=0}}
  async function planCurvy(from,to,say,ref,refErr){
    // 2) own curvy profile upload
    say('Kręta: wysyłam profil…');
    const up=await uploadCurvyProfile().then(id=>({id}),e=>({err:e.message}));
    const refLen=ref?(ref.length||buildRoute('',ref.pts).total):Infinity;let cands=[],used='',note='';
    // 3) curvy variants (V0.5.7: profile is uploaded again only when the server reports a profile problem)
    if(up.id){cands=await alternatives(from,to,up.id,say,'profil kręty');
      if(!cands.length&&!serverSlow&&/profile/i.test(lastAltRaw)){curvyProfileId=null;try{const id=await uploadCurvyProfile();cands=await alternatives(from,to,id,say,'profil kręty (ponownie)')}catch(e){}} // server may have dropped the old profile
      if(cands.length)used='własny kręty'}
    const why=()=>(up.err?'wysyłanie profilu: '+up.err:lastAltError).slice(0,110);
    if(!cands.length){note='profil kręty nie zadziałał – '+why();
      if(!serverSlow)for(const fb of CURVY_FALLBACKS){cands=await alternatives(from,to,fb,say,'profil zapasowy '+fb,1);if(cands.length){used=fb;break}}}
    if(!cands.length){if(ref)return Object.assign(ref,{used:'car-fast',info:'',note:'brak wariantu krętego, pokazano najszybszą – '+why()});
      throw new Error((lastAltError||('trasa odniesienia: '+refErr))+' – serwer tras jest przeciążony, spróbuj za chwilę lub wybierz bliższy cel')}
    for(const c of cands){c.len=c.length||buildRoute('',c.pts).total;c.curv=curvature(c.pts)}
    const ok=cands.filter(c=>c.len<=refLen*CURVY_MAX_DETOUR);const pool=ok.length?ok:cands;pool.sort((a,b)=>b.curv-a.curv);
    const refTxt=ref?'(najszybsza '+Math.round(curvature(ref.pts))+'°/km)':'(bez porównania z najszybszą)';
    // V0.5.6: every variant keeps its own info; within the detour limit first, most curvy first; duplicates (same length and curve score) removed
    const rest=cands.filter(c=>!pool.includes(c)).sort((a,b)=>b.curv-a.curv);const options=[];
    for(const c of pool.concat(rest)){if(options.some(o=>Math.abs(o.len-c.len)<50&&Math.abs(o.curv-c.curv)<1))continue;c.used=used;c.note=note;c.tooLong=c.len>refLen*CURVY_MAX_DETOUR;c.info='zakręty '+Math.round(c.curv)+'°/km '+refTxt;options.push(c)}
    const best=options[0];best.options=options;return best}
  // Photon search with location bias: GPS position (or map centre) so places near you come first.
  // Public demo server: fine for occasional personal searches; results cached, only the latest request is kept.
  const geoCache=new Map();let geoAbort=null;
  function biasPoint(){if(last)return[last.longitude,last.latitude];if(map&&map.getCenter){const c=map.getCenter();return[c.lng,c.lat]}return null}
  function placeLabel(p){const parts=[p.name,p.street?(p.street+(p.housenumber?' '+p.housenumber:'')):null,p.city&&p.city!==p.name?p.city:null,p.county,p.state,p.country].filter(Boolean);
    return parts.filter((v,i)=>parts.indexOf(v)===i).join(', ')}
  async function geocode(q){const b=biasPoint();const key=q.toLowerCase()+'|'+(b?b[0].toFixed(1)+','+b[1].toFixed(1):'');if(geoCache.has(key))return geoCache.get(key);
    if(geoAbort)geoAbort.abort();geoAbort=typeof AbortController!=='undefined'?new AbortController():null;
    const url=PHOTON+'?q='+encodeURIComponent(q)+'&limit=6&lang=default'+(b?'&lat='+b[1].toFixed(4)+'&lon='+b[0].toFixed(4)+'&zoom=7&location_bias_scale=0.2':'');
    const r=await fetch(url,geoAbort?{signal:geoAbort.signal}:undefined);if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();
    const seen=new Set(),list=[];for(const f of (j&&j.features)||[]){const c=f.geometry&&f.geometry.coordinates;if(!c||!Number.isFinite(c[0])||!Number.isFinite(c[1]))continue;
      const p=f.properties||{};const name=placeLabel(p);if(!name||seen.has(name))continue;seen.add(name);list.push({name,short:p.name||name.split(',')[0],lon:c[0],lat:c[1]})}
    if(geoCache.size>100)geoCache.delete(geoCache.keys().next().value);geoCache.set(key,list);return list}
  // ---- Planner panel (added by code, index.html unchanged) ----
  function el(tag,css,text){const e=document.createElement(tag);if(css)e.style.cssText=css;if(text!==undefined)e.textContent=text;return e}
  const BTN_CSS='border:0;border-radius:8px;padding:8px 10px;margin:3px 4px 3px 0;font:600 14px system-ui,sans-serif;background:#2c4a40;color:#fff;cursor:pointer';
  function buildPlanner(){if(planPanel)return planPanel;
    planPanel=el('div','position:absolute;left:12px;top:56px;z-index:20;width:min(360px,calc(100% - 140px));max-height:calc(100% - 120px);overflow:auto;background:rgba(16,41,34,.92);color:#fff;border-radius:12px;padding:10px 12px;font:14px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35)');
    planPanel.id='xj6-planner';planPanel.hidden=true;
    const head=el('div','display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:6px','Wyznacz trasę');const x=el('button',BTN_CSS+';background:transparent;font-size:18px','✕');x.type='button';x.addEventListener('click',()=>showPlanner(false));head.append(x);
    const row=el('div','display:flex;gap:4px');const q=el('input','flex:1;min-width:0;border:0;border-radius:8px;padding:8px;font:14px system-ui,sans-serif');q.type='search';q.placeholder='Cel: miejscowość, adres…';q.id='xj6-plan-q';q.autocomplete='off';
    const go=el('button',BTN_CSS,'Szukaj');go.type='button';row.append(q,go);
    const results=el('div','margin:4px 0');results.id='xj6-plan-results';
    const pick=el('button',BTN_CSS,'📍 Wskaż cel na mapie');pick.type='button';pick.id='xj6-plan-pick';
    const dest=el('div','margin:6px 0;opacity:.9','Cel: nie wybrano');dest.id='xj6-plan-dest';
    const modes=el('div','margin:4px 0');modes.id='xj6-plan-modes';
    for(const m of ['curvy','fast','eco']){const b=el('button',BTN_CSS,MODE_NAMES[m]);b.type='button';b.dataset.mode=m;b.addEventListener('click',()=>{if(planBusy){planMsg('Poczekaj – trwa liczenie trasy');return}planMode=m;try{localStorage.setItem(MODE_KEY,m)}catch(e){}paintModes();if(planDest)runPlan();else planMsg('Najpierw wybierz cel')});modes.append(b)}
    const msg=el('div','margin-top:6px;font-size:13px;opacity:.9','');msg.id='xj6-plan-msg';
    const via=el('div','margin:4px 0');via.id='xj6-plan-via';
    const credit=el('div','margin-top:6px;font-size:11px;opacity:.7','Trasy: BRouter (brouter.de) • Wyszukiwanie: Photon (komoot) • © OpenStreetMap');
    planPanel.append(head,row,results,pick,dest,via,modes,msg,credit); // V0.5.8: no separate 'Wyznacz trasę' button, the mode buttons start the calculation
    let searchSeq=0,typeTimer=null;
    const doSearch=async()=>{const t=q.value.trim();clearTimeout(typeTimer);if(!t){results.textContent='';return}const my=++searchSeq;results.textContent='Szukam…';
      try{const list=await geocode(t);if(my!==searchSeq)return;results.textContent='';if(!list.length){results.textContent='Nic nie znaleziono';return}
        for(const it of list){const b=el('button',BTN_CSS+';display:block;width:100%;text-align:left;font-weight:400;background:#1f3a32',it.name);b.type='button';b.addEventListener('click',()=>{setDest([it.lon,it.lat],it.short);results.textContent='';q.value=it.short;planMsg('Wybierz rodzaj trasy: Kręta, Najszybsza lub Ekonomiczna')});results.append(b)}}
      catch(e){if(my!==searchSeq||(e&&e.name==='AbortError'))return;results.textContent='Wyszukiwanie niedostępne: '+e.message}};
    go.addEventListener('click',doSearch);q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();doSearch()}});
    // suggestions while typing (after a short pause, from 3 letters)
    q.addEventListener('input',()=>{clearTimeout(typeTimer);if(q.value.trim().length<SUGGEST_MIN_CHARS){searchSeq++;results.textContent='';return}typeTimer=setTimeout(doSearch,SUGGEST_DELAY_MS)});
    pick.addEventListener('click',()=>{pickOnMap=true;planPanel.hidden=true;status('Dotknij mapy w miejscu celu')});
    const host=(map&&map.getContainer&&map.getContainer().parentElement)||document.body;host.append(planPanel);paintModes();renderVia();return planPanel}
  function paintModes(){if(!planPanel)return;for(const b of planPanel.querySelectorAll('#xj6-plan-modes button')){const on=b.dataset.mode===planMode;b.style.background=on?'#75b6a0':'#2c4a40';b.style.color=on?'#102922':'#fff'}}
  function setDest(lonlat,name){planDest={lonlat,name:name||(lonlat[1].toFixed(4)+', '+lonlat[0].toFixed(4))};const d=document.getElementById('xj6-plan-dest');if(d)d.textContent='Cel: '+planDest.name}
  // V0.6.2: stops shown in the planner, each can be removed with ✕
  function renderVia(){const box=document.getElementById('xj6-plan-via');if(!box)return;box.textContent='';if(!planVia.length)return;
    box.append(el('div','font-weight:700;margin:2px 0','Przystanki:'));
    planVia.forEach((v,i)=>{const r=el('div','display:flex;align-items:center;gap:4px');r.append(el('span','flex:1',(i+1)+'. '+v.name));
      const x=el('button',BTN_CSS+';padding:4px 8px;margin:2px 0','✕');x.type='button';x.title='Usuń przystanek';
      x.addEventListener('click',()=>{if(planBusy)return;planVia.splice(i,1);renderVia();/* V0.6.6: last added stop -> previous route restored without recalculation */if(v.prev&&v.after&&route===v.after){setRoute(v.prev,false);saveRoute();planMsg('Przystanek usunięty – przywrócono poprzednią trasę')}else if(planDest)runPlan()});r.append(x);box.append(r)})}
  // Adds a stop (POI) and recalculates the route: start = current position, then the stops, then the destination
  function addStop(lonlat,name){if(planBusy){alert('Poczekaj – trwa liczenie trasy');return}
    if(!planDest){if(!route){setDest(lonlat,name);buildPlanner();showPlanner(true);planMsg('Cel ustawiony – wybierz rodzaj trasy');return}
      const e=route.pts[route.pts.length-1];setDest([e[0],e[1]],(route.name||'').split('→').pop().trim()||'cel trasy')}
    let ri=0;if(route){let bd=Infinity;for(let i=0;i<route.pts.length;i+=3){const d=hav(lonlat,route.pts[i]);if(d<bd){bd=d;ri=i}}}
    const v={lonlat,name,ri};planVia.push(v);planVia.sort((a,b)=>a.ri-b.ri);buildPlanner();renderVia();showPlanner(true);
    if(route)insertStop(v);else runPlan()}
  // V0.6.6: adding a stop to an existing route calculates only the detour (~1 km before the stop -> stop -> ~1 km after)
  // with car-fast and splices it into the route, instead of recalculating the whole route. Falls back to a full calculation.
  const STOP_SPAN_M=1500,STOP_TIMEOUT_MS=25000;
  async function insertStop(v){const r0=route;if(!r0)return runPlan();planBusy=true;const t0=Date.now();planMsg('Dodaję przystanek – liczę tylko objazd…');
    try{let bi=0,bd=Infinity;for(let i=0;i<r0.pts.length;i++){const d=hav(v.lonlat,r0.pts[i]);if(d<bd){bd=d;bi=i}}
      let ia=bi;while(ia>0&&r0.cum[bi]-r0.cum[ia]<STOP_SPAN_M)ia--;let ib=bi;while(ib<r0.pts.length-1&&r0.cum[ib]-r0.cum[bi]<STOP_SPAN_M)ib++;
      const a=r0.pts[ia],b=r0.pts[ib];const det=await brouter([a[0],a[1]],[v.lonlat,[b[0],b[1]]],'car-fast',0,STOP_TIMEOUT_MS);
      if(route!==r0)return;const dp=det.pts.map(p=>[p[0],p[1],Number.isFinite(p[2])?p[2]:NaN]);
      const pts=r0.pts.slice(0,ia).concat(dp,r0.pts.slice(ib+1));const nr=buildRoute(r0.name,pts);nr.info=r0.info;
      const shift=dp.length-(ib-ia+1);const dm=hintsToMan(det.hints,dp.length).map(m=>({i:m.i+ia,s:m.s,t:m.t}));
      nr.man=(r0.man||[]).filter(m=>m.i<ia).concat(dm,(r0.man||[]).filter(m=>m.i>ib).map(m=>({i:m.i+shift,s:m.s,t:m.t})));
      if(r0.duration){const segOld=r0.cum[ib]-r0.cum[ia],sp=r0.total/r0.duration;nr.duration=Math.max(0,r0.duration-segOld/sp+(Number.isFinite(det.time)?det.time:buildRoute('',dp).total/sp))}
      v.prev=r0;v.after=nr;await fillElevations(nr);setRoute(nr,false);saveRoute();
      planMsg('Przystanek dodany w '+Math.round((Date.now()-t0)/1000)+' s: '+fmtKm(nr.total)+(nr.duration?', ok. '+fmtDur(nr.duration):'')+' (objazd +'+fmtKm(Math.max(0,nr.total-r0.total))+')')}
    catch(e){planMsg('Szybki objazd nie wyszedł ('+e.message+') – liczę całą trasę…');planBusy=false;return runPlan()}
    finally{planBusy=false}}
  function showPlanner(v){buildPlanner();planPanel.hidden=!v;if(v&&poiPanel)poiPanel.hidden=true;if(!v)pickOnMap=false;navUpdate()}
  function planMsg(t){const m=document.getElementById('xj6-plan-msg');if(m)m.textContent=t}
  async function runPlan(){if(planBusy)return;if(!planDest){planMsg('Najpierw wybierz cel');return}
    let from;if(last)from=[last.longitude,last.latitude];else if(map){const c=map.getCenter();from=[c.lng,c.lat]}else{planMsg('Brak pozycji startowej');return}
    planBusy=true;const go=document.getElementById('xj6-plan-go');if(go)go.disabled=true;const t0=Date.now();let stage='';
    const secs=()=>Math.round((Date.now()-t0)/1000);
    const say=t=>{stage=t;planMsg(t+' ('+secs()+' s)')};const tick=setInterval(()=>{if(stage)planMsg(stage+' ('+secs()+' s)')},1000);
    try{removeAlts();clearChoices();const target=planVia.length?planVia.map(v=>v.lonlat).concat([planDest.lonlat]):planDest.lonlat;const res=await planRoute(from,target,planMode,say);const mode=planMode,destName=planDest.name;
      const r=await showOption(res,mode,destName,true,say);stage='';
      // summary of the last calculation stays in the panel (no stale "calculating" text)
      planMsg('Gotowe w '+secs()+' s: '+fmtKm(r.total)+(r.duration?', ok. '+fmtDur(r.duration):'')+(res.info?' • '+res.info:'')+(res.note?' • '+res.note:''));
      // V0.5.6: more than one curvy variant -> list them and keep the panel open so the rider can choose
      if(res.options&&res.options.length>1){renderChoices(res.options,mode,destName);drawAlts(res.options.filter(o=>o!==res));drawRouteOnMap(false)}else showPlanner(false)}
    catch(e){stage='';planMsg('Nie udało się wyznaczyć trasy: '+e.message)}
    finally{clearInterval(tick);planBusy=false;if(go)go.disabled=false}}
  // V0.5.6: builds the route from one variant, fills missing heights, draws it and saves it
  async function showOption(opt,mode,destName,fit,say){
    const r=buildRoute(MODE_NAMES[mode]+(mode==='curvy'?' ('+opt.used+')':'')+' → '+destName,opt.pts);if(Number.isFinite(opt.time))r.duration=opt.time;r.info=[opt.info,opt.note].filter(Boolean).join(' • ')||undefined;r.man=hintsToMan(opt.hints,opt.pts.length); // V0.5.7: fallback reason visible in the profile panel
    await fillElevations(r,f=>{if(say)say('Wysokości z terenu '+Math.round(f*100)+'%')});setRoute(r,fit);saveRoute();return r}
  function choicesBox(){let b=document.getElementById('xj6-plan-choices');if(!b&&planPanel){b=el('div','margin-top:6px');b.id='xj6-plan-choices';const m=document.getElementById('xj6-plan-msg');if(m&&m.after)m.after(b);else planPanel.append(b)}return b}
  function clearChoices(){const b=document.getElementById('xj6-plan-choices');if(b)b.textContent=''}
  function renderChoices(options,mode,destName){const box=choicesBox();if(!box)return;box.textContent='';
    box.append(el('div','font-weight:700;margin:4px 0','Wybierz wariant (szare linie na mapie):'));
    let cur=options[0];
    const paint=()=>{for(const b of box.querySelectorAll('button')){const on=b.dataset.k===String(options.indexOf(cur));b.style.background=on?'#75b6a0':'#1f3a32';b.style.color=on?'#102922':'#fff'}};
    options.forEach((o,i)=>{const t='Wariant '+(i+1)+': '+fmtKm(o.len)+(Number.isFinite(o.time)?' • '+fmtDur(o.time):'')+' • zakręty '+Math.round(o.curv)+'°/km'+(i===0?' (najbardziej kręta)':'')+(o.tooLong?' (dużo dłuższa niż najszybsza)':'');
      const b=el('button',BTN_CSS+';display:block;width:100%;text-align:left;font-weight:400',t);b.type='button';b.dataset.k=String(i);
      b.addEventListener('click',async()=>{if(cur===o)return;cur=o;paint();await showOption(o,mode,destName,false,null);drawAlts(options.filter(x=>x!==o));planMsg('Wybrano wariant '+(i+1)+': '+fmtKm(o.len)+' • '+o.info)});box.append(b)});
    const done=el('button',BTN_CSS+';background:#d9a520;color:#102922;width:100%','Gotowe – jedź tą trasą');done.type='button';
    done.addEventListener('click',()=>{removeAlts();box.textContent='';showPlanner(false)});box.append(done);paint()}
  window.XJ6_choices={showOption,renderChoices}; // exposed for testing
  function addPlanButton(){if(btnPlan||!btnGpx)return;btnPlan=document.createElement('button');btnPlan.type='button';btnPlan.className=btnGpx.className;btnPlan.textContent='➤';btnPlan.title='Wyznacz trasę';btnPlan.setAttribute('aria-label','Wyznacz trasę');
    btnPlan.addEventListener('click',()=>{buildPlanner();showPlanner(planPanel.hidden)});btnGpx.before(btnPlan)}
  function onMapClickForPlan(e){if(!pickOnMap||!e||!e.lngLat)return;pickOnMap=false;const ll=[e.lngLat.lng,e.lngLat.lat];setDest(ll);showPlanner(true);planMsg('Cel wybrany – wybierz rodzaj trasy: Kręta, Najszybsza lub Ekonomiczna');
    // V0.5.8: place name instead of coordinates (Photon reverse search); coordinates stay if it fails
    reverseName(ll).then(n=>{if(n&&planDest&&planDest.lonlat===ll){setDest(ll,n);const q=document.getElementById('xj6-plan-q');if(q)q.value=n}}).catch(()=>{})}
  async function reverseName(ll){const r=await fetch(PHOTON.replace('/api/','/reverse')+'?lon='+ll[0].toFixed(5)+'&lat='+ll[1].toFixed(5)+'&lang=default&limit=1');if(!r.ok)return null;
    const j=await r.json();const p=j&&j.features&&j.features[0]&&j.features[0].properties;if(!p)return null;return p.city||p.name||p.locality||p.district||p.county||null}
  addPlanButton();
  setTimeout(()=>{addExtraButtons();clockTick();setInterval(clockTick,1000)},0); // V0.6.0
  window.XJ6_plan={addStop,get via(){return planVia},get dest(){return planDest},resetProfile(){curvyProfileId=null},curvature,planRoute,geocode,setDest,runPlan,CURVY_PROFILE,get mode(){return planMode},set mode(m){planMode=m}}; // exposed for testing
  // ---- Precipitation radar (V0.3.1 legend colors, V0.3.4: 50% more transparent, V0.3.5: below roads/buildings/names) ----
  // RainViewer public API: free for personal use, no key, max zoom 7, new frame every 10 min on their side
  const RADAR_API='https://api.rainviewer.com/public/weather-maps.json',RADAR_REFRESH_MS=600000,RADAR_OPACITY=0.375,RADAR_SAT_OPACITY=0.6; // V0.3.1 used 0.75; V0.6.2: frames come every 10 min, satellite view needs a stronger radar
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
  const LEGEND_RGB=[[0x24,0x8a,0xff],[0x32,0xbf,0x5c],[0xff,0xd8,0x3d],[0xe8,0x41,0x41],[0x9b,0x4d,0xe2],[0xff,0xff,0xff]];
  const MIN_DBZ=5; // below this: noise / no real precipitation
  function dbzToClass(dbz,snow){if(dbz<MIN_DBZ)return -1;if(snow)return dbz<25?4:5;if(dbz<20)return 0;if(dbz<35)return 1;if(dbz<45)return 2;return 3}
  const classCache=new Map();
  // Nearest reference color decides dBZ and rain/snow; result cached per RGB
  function classifyRGB(r,g,b){const key=(r<<16)|(g<<8)|b;let c=classCache.get(key);if(c!==undefined)return c;
    let best=null,bd=Infinity;for(const ref of UB_REF){const d=(ref.r-r)**2+(ref.g-g)**2+(ref.b-b)**2;if(d<bd){bd=d;best=ref}}
    c=bd>2500?-1:dbzToClass(best.dbz,best.snow);classCache.set(key,c);return c}
  // Recolors RGBA pixel data in place
  function recolorPixels(px){for(let i=0;i<px.length;i+=4){if(px[i+3]<8){px[i+3]=0;continue}
    const c=classifyRGB(px[i],px[i+1],px[i+2]);if(c<0){px[i+3]=0;continue}
    const rgb=LEGEND_RGB[c];px[i]=rgb[0];px[i+1]=rgb[1];px[i+2]=rgb[2];px[i+3]=230}}
  window.XJ6_recolorPixels=recolorPixels; // exposed for testing
  window.XJ6_radar={scheduleRadar,refreshRadar,get timer(){return radarTimer}}; // exposed for testing
  // Custom tile protocol: downloads the RainViewer tile and returns a recolored PNG
  let protocolReady=false;
  function registerRadarProtocol(){if(protocolReady||typeof maplibregl==='undefined'||!maplibregl.addProtocol)return;
    maplibregl.addProtocol('xj6radar',async(params,abort)=>{
      const resp=await fetch(params.url.replace('xj6radar://','https://'),{signal:abort&&abort.signal});
      if(!resp.ok)throw new Error('radar tile '+resp.status);
      const bmp=await createImageBitmap(await resp.blob());const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0);
      const img=ctx.getImageData(0,0,c.width,c.height);lowBluePixels(img.data); /* V0.6.4: original colours, weakest echoes light blue */ctx.putImageData(img,0,0);
      const blob=await new Promise(res=>c.toBlob(res,'image/png'));return{data:await blob.arrayBuffer()}});
    protocolReady=true}
  // smooth=0 keeps exact table colors so classification stays reliable; snow=1 separates snow
  // V0.6.3: original RainViewer colour scale on the map (Universal Blue, smoothed, snow separated); the 4-class recolouring is only used for the alerts
  // V0.6.4: original scale, but the weakest echoes (grey/beige, 5-14 dBZ) are drawn light blue so they do not blend with the map
  const LOW_BLUE=[[0x1e,0x5a,0xc8],[0x2a,0x78,0xe0]]; // V0.6.5: dark blue for the weakest echoes, easy to see on the map
  function radarRef(r,g,b){let best=null,bd=Infinity;for(const ref of UB_REF){const d=(ref.r-r)**2+(ref.g-g)**2+(ref.b-b)**2;if(d<bd){bd=d;best=ref}}return bd>2500?null:best}
  const lowCache=new Map();
  function lowBluePixels(px){for(let i=0;i<px.length;i+=4){if(px[i+3]<8)continue;const key=(px[i]<<16)|(px[i+1]<<8)|px[i+2];let v=lowCache.get(key);
      if(v===undefined){const ref=radarRef(px[i],px[i+1],px[i+2]);v=!ref||ref.snow||ref.dbz>=15?0:(ref.dbz<MIN_DBZ?-1:(ref.dbz<10?1:2));lowCache.set(key,v)}
      if(v===0)continue;if(v<0){px[i+3]=0;continue}const c=LOW_BLUE[v-1];px[i]=c[0];px[i+1]=c[1];px[i+2]=c[2];if(px[i+3]<230)px[i+3]=230}}
  window.XJ6_lowBlue=lowBluePixels; // exposed for testing
  function radarTileUrl(host,path){const base=protocolReady?host.replace('https://','xj6radar://'):host;return base+path+'/256/{z}/{x}/{y}/2/1_1.png'}
  function fmtTime(unix){const d=new Date(unix*1000);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
  async function refreshRadar(){if(!map||!radarOn)return;try{
    const r=await fetch(RADAR_API,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);
    const data=await r.json();const frames=(data.radar&&data.radar.past)||[];if(!frames.length)throw new Error('brak klatek');
    radarData=data;wxRadarAt=Date.now();wxTick();const f=frames[frames.length-1];$('radarTime').textContent='Radar: '+fmtTime(f.time);scheduleRadar(f.time);
    if(f.path===radarPath)return;radarPath=f.path;rainCheck(true); /* V0.6.2: new frame -> check the route ahead once */const url=radarTileUrl(data.host,f.path);
    const src=map.getSource('xj6-radar');
    if(src&&src.setTiles){src.setTiles([url])}else{
      if(map.getLayer('xj6-radar'))map.removeLayer('xj6-radar');if(src)map.removeSource('xj6-radar');
      map.addSource('xj6-radar',{type:'raster',tiles:[url],tileSize:256,maxzoom:7,attribution:'Radar © <a href="https://www.rainviewer.com/" target="_blank">RainViewer</a>'});
      map.addLayer({id:'xj6-radar',type:'raster',source:'xj6-radar',paint:{'raster-opacity':satOn?RADAR_SAT_OPACITY:RADAR_OPACITY,'raster-fade-duration':0}},radarBeforeLayer())}
  }catch(e){$('radarTime').textContent='Radar: niedostępny';clearTimeout(radarTimer);if(radarOn)radarTimer=setTimeout(refreshRadar,120000)}} // V0.6.2: retry after 2 min
  // V0.6.2: next download ~45 s after the next 10-minute frame is due (no polling every minute)
  function scheduleRadar(frameSec){clearTimeout(radarTimer);if(!radarOn)return;let ms=frameSec?(frameSec+600+45)*1000-Date.now():RADAR_REFRESH_MS;
    if(!(ms>=60000))ms=60000;if(ms>RADAR_REFRESH_MS+60000)ms=RADAR_REFRESH_MS;radarTimer=setTimeout(()=>{if(!document.hidden)refreshRadar();else scheduleRadar(0)},ms)}
  function startRadar(){registerRadarProtocol();clearTimeout(radarTimer);if(!radarOn)return;refreshRadar();scheduleRadar(0)}
  function setRadar(v){radarOn=v;try{localStorage.setItem('xj6-pwa-radar',v?'1':'0')}catch(e){}updateRadarButton();
    if(map&&map.getLayer('xj6-radar'))map.setLayoutProperty('xj6-radar','visibility',v?'visible':'none');
    if(v){startRadar()}else{clearTimeout(radarTimer);$('radarTime').textContent='Radar: wyłączony'}}
  $('btnRadar').addEventListener('click',()=>setRadar(!radarOn));
  document.addEventListener&&document.addEventListener('visibilitychange',()=>{if(!document.hidden&&radarOn)refreshRadar()});
  if(!radarOn)$('radarTime').textContent='Radar: wyłączony';
  // V0.6.3: legend in the weather bar shows the original continuous scale instead of the 4 classes
  function radarLegend(){try{const all=document.querySelectorAll('body *');let box=null;
      for(const e of all){const t=e.textContent||'';if(t.includes('Mżawka')&&t.includes('Intensywne')&&(!box||box.contains(e)))box=e}
      if(!box||document.getElementById('xj6-legend'))return;const rt=$('radarTime');
      for(const c of [...box.childNodes]){if(rt&&c.contains&&c.contains(rt))continue;const t=(c.textContent||'').trim();if(t==='Opady')continue;c.remove()}
      const grad=(arr,from,to,stepN)=>{const st=[];for(let i=from;i<=to;i+=stepN)st.push('#'+arr[i]);return 'linear-gradient(90deg,'+st.join(',')+')'};
      const lg=document.createElement('span');lg.id='xj6-legend';lg.style.cssText='display:inline-flex;align-items:center;gap:5px;margin-left:6px;font:600 11px system-ui,sans-serif;vertical-align:middle';
      lg.innerHTML='<span>słabe</span><span style="display:inline-block;width:130px;height:10px;border-radius:5px;border:1px solid rgba(255,255,255,.6);background:linear-gradient(90deg,#1e5ac8,#2a78e0,'+grad(UB_RAIN,25,75,3).slice(22)+'"></span><span>ulewa</span>'+
        '<span style="display:inline-block;width:44px;height:10px;border-radius:5px;border:1px solid rgba(255,255,255,.6);margin-left:6px;background:'+grad(UB_SNOW,15,60,5)+'"></span><span>śnieg</span>';
      const lab=[...box.childNodes].find(c=>(c.textContent||'').trim()==='Opady');if(lab&&lab.after)lab.after(lg);else box.prepend(lg)}catch(e){}}
  radarLegend();
  if(navigator.geolocation)navigator.geolocation.watchPosition(setFix,e=>status('GPS: '+e.message),{enableHighAccuracy:true,maximumAge:3000,timeout:15000});else status('GPS niedostępny');
  // =====================================================================================
  // V0.6.0 – six features towards the final look:
  //  1) turn-by-turn panel, 2) precipitation alert ahead on the route, 3) richer elevation profile + climb trend,
  //  4) fuel range on the route + fuel stations, 5) clock, destination flag, compass, map/satellite layer button,
  //  6) wind (value in the temperature box + arrows on the map)
  // =====================================================================================
  function fixedBox(id,css){let b=document.getElementById(id);if(b)return b;b=document.createElement('div');b.id=id;b.style.cssText=css;document.body.append(b);return b}
  function riderSpeed(){const s=last&&Number.isFinite(last.speed)?last.speed:NaN;if(s>3)return s;
    if(route&&route.duration&&route.total)return route.total/route.duration;return ROUTE_AVG_KMH/3.6}
  // ---- 1) Turn-by-turn ----
  // BRouter voice hints: [point index, command, roundabout exit, ...]; command numbers follow BRouter's VoiceHint list
  const TURN={1:['↑','prosto'],2:['←','w lewo'],3:['↖','lekko w lewo'],4:['↙','ostro w lewo'],5:['→','w prawo'],6:['↗','lekko w prawo'],7:['↘','ostro w prawo'],
    8:['↖','trzymaj się lewej'],9:['↗','trzymaj się prawej'],10:['↶','zawróć'],11:['↶','zawróć'],12:['↷','zawróć'],13:['↗','zjedź'],14:['↻','rondo'],15:['↺','rondo']};
  function hintsToMan(h,n){const out=[];for(const v of h||[]){if(!Array.isArray(v))continue;const i=Number(v[0]),c=Number(v[1]),ex=Number(v[2]);
      if(!Number.isFinite(i)||i<=0||i>=n||c===1)continue;const t=TURN[c]||['↑','dalej'];out.push({i,s:t[0],t:t[1]+(c>=14&&ex>0?', zjazd '+ex:'')})}
    return out.sort((a,b)=>a.i-b.i)}
  let navBox=null;
  // V0.6.7: speaker icon (voice on / off) added after every refresh of the navigation box
  function navUpdate(){navUpdate0();if(navBox&&navBox.style.display!=='none'){const v=document.createElement('span');v.id='xj6-voice';v.textContent=voiceOn?'🔊':'🔇';v.title=voiceOn?'Wyłącz komunikaty głosowe':'Włącz komunikaty głosowe';v.style.cssText='margin-left:auto;font-size:22px;cursor:default;padding:0 2px';navBox.append(v)}layoutBoxes();watchPanel(planPanel);watchPanel(poiPanel)}
  function navUpdate0(){try{dimUpdate()}catch(e){}if(!navBox){navBox=fixedBox('xj6-nav','position:fixed;left:12px;top:44px;z-index:25;min-width:180px;max-width:320px;background:rgba(16,41,34,.85);color:#fff;border:1px solid rgba(120,200,255,.5);border-radius:12px;padding:8px 12px;font:600 15px system-ui,sans-serif;display:flex;gap:10px;align-items:center');
      navBox.addEventListener('click',e=>{if(e.target&&e.target.id==='xj6-voice')setVoice(!voiceOn);if(e.target&&e.target.id==='xj6-appr-btn')apprPanel(true,'go')})}
    if(!route||planPanel&&!planPanel.hidden){navBox.hidden=true;navBox.style.display='none';return}
    navBox.hidden=false;navBox.style.display='flex';
    const dest=(route.name||'').split('→').pop().trim();
    if(routeIdx<0){if(apprOffer())return; /* V0.7.1: far from a route not ridden yet -> offer an approach route */if(navRejoin())return;rejoinRequest();
      navBox.innerHTML='<span style="font-size:30px">⚠</span><div>Poza trasą<div style="font-weight:400;font-size:13px">'+(rejoinBusy?'Szukam drogi powrotnej…':'Wróć na kolorową linię')+(routeNear>=0?' • do trasy '+fmtKm(routeNearD):'')+'</div></div>';return}
    if(rejoin)clearRejoin();
    const m=(route.man||[]).find(x=>x.i>routeIdx);
    const d=m?route.cum[m.i]-route.cum[routeIdx]:route.total-route.cum[routeIdx];
    const sym=m?m.s:'🏁',txt=m?m.t:'cel: '+dest;
    navBox.innerHTML='<span style="font-size:34px;line-height:34px">'+sym+'</span><div><div style="font-size:22px">'+fmtKm(d)+'</div><div style="font-weight:400;font-size:13px">'+txt+(m&&dest?' • '+dest:'')+'</div></div>'}
  // ---- V0.6.2: route back to the planned route (rejoin) ----
  // Off route: BRouter car-fast from the position to a route point ~1 km ahead of the nearest one (never behind the last point
  // ridden on the route). Max one request per 30 s and only after moving 200 m; one request may take at most 25 s.
  const REJOIN_MIN_MS=30000,REJOIN_MOVE_M=200,REJOIN_AHEAD_M=1000,REJOIN_TIMEOUT_MS=25000;
  let rejoin=null,rejoinBusy=false,rejoinLast=null,rejoinSeq=0;
  function rejoinTarget(){if(!route)return -1;const me=last?[last.longitude,last.latitude]:null;if(!me)return -1;
    let best=-1,bd=Infinity;for(let i=Math.max(0,lastOnIdx);i<route.pts.length;i++){const d=hav(me,route.pts[i]);if(d<bd){bd=d;best=i}}
    if(best<0)return -1;let j=best;while(j<route.pts.length-1&&route.cum[j]-route.cum[best]<REJOIN_AHEAD_M)j++;return j}
  function rejoinRequest(force){if(!route||!last||rejoinBusy||planBusy)return;const me=[last.longitude,last.latitude],now=Date.now();
    if(!force&&rejoinLast&&(now-rejoinLast.t<REJOIN_MIN_MS||hav(me,rejoinLast.p)<REJOIN_MOVE_M))return;
    const ti=rejoinTarget();if(ti<0)return;rejoinBusy=true;rejoinLast={t:now,p:me};const my=++rejoinSeq,r0=route;
    brouter(me,[route.pts[ti][0],route.pts[ti][1]],'car-fast',0,REJOIN_TIMEOUT_MS).then(res=>{if(my!==rejoinSeq||route!==r0||routeIdx>=0)return;
      const b=buildRoute('',res.pts);rejoin={pts:res.pts,cum:b.cum,total:b.total,man:hintsToMan(res.hints,res.pts.length),ti};drawRejoin();navUpdate()})
      .catch(e=>{status('Powrót na trasę: '+((e&&e.message)||'błąd'))}).finally(()=>{rejoinBusy=false})}
  function drawRejoin(){if(!map||!map.getStyle)return;try{const data={type:'FeatureCollection',features:rejoin?[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:rejoin.pts.map(p=>[p[0],p[1]])}}]:[]};
    const src=map.getSource('xj6-rejoin');if(src&&src.setData){src.setData(data);return}if(!rejoin)return;map.addSource('xj6-rejoin',{type:'geojson',data});
    map.addLayer({id:'xj6-rejoin',type:'line',source:'xj6-rejoin',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#1e90ff','line-width':['interpolate',['linear'],['zoom'],6,4,14,9],'line-dasharray':[1.5,1.2]}},firstLabelLayer())}catch(e){}}
  function clearRejoin(){rejoinSeq++;rejoin=null;rejoinLast=null;drawRejoin()}
  // Guidance along the rejoin route; false when there is none (or it no longer fits the position)
  function navRejoin(){if(!rejoin||!last)return false;const me=[last.longitude,last.latitude];let k=-1,bd=Infinity;
    for(let i=0;i<rejoin.pts.length;i++){const d=hav(me,rejoin.pts[i]);if(d<bd){bd=d;k=i}}
    if(bd>ROUTE_OFF_M){rejoin=null;drawRejoin();return false} // left the rejoin route too -> a new one is requested
    const m=rejoin.man.find(x=>x.i>k),d=m?rejoin.cum[m.i]-rejoin.cum[k]:rejoin.total-rejoin.cum[k];
    navBox.innerHTML='<span style="font-size:34px;line-height:34px">'+(m?m.s:'⤴')+'</span><div><div style="font-size:22px">'+fmtKm(d)+'</div><div style="font-weight:400;font-size:13px">'+(m?m.t+' • ':'')+'powrót na trasę (niebieska przerywana)</div></div>';return true}
  // ---- 3) Climb trend next to the altitude: height change over the next 5 km of the route ----
  let trendEl=null;
  function trendUpdate(){const a=$('alt');if(!a)return;if(!trendEl){trendEl=document.createElement('div');trendEl.id='xj6-trend';trendEl.style.cssText='font-size:12px;font-weight:600;opacity:.9';a.after&&a.after(trendEl)}
    if(!route||routeIdx<0||!Number.isFinite(route.pts[routeIdx][2])){trendEl.textContent='';return}
    let j=routeIdx;while(j<route.pts.length-1&&route.cum[j]-route.cum[routeIdx]<5000)j++;
    const dh=route.pts[j][2]-route.pts[routeIdx][2],km=(route.cum[j]-route.cum[routeIdx])/1000;if(km<0.5){trendEl.textContent='';return}
    trendEl.textContent=(dh>=0?'↑ +':'↓ ')+Math.round(dh)+' m / '+(km>=4.5?5:km.toFixed(1).replace('.',','))+' km';trendEl.style.color=dh>=30?'#7dff9a':dh<=-30?'#8fd0ff':'#fff'}
  // ---- 2) Precipitation ahead on the route (RainViewer radar / nowcast frames) ----
  const RAIN_LOOK_MIN=15,RAIN_STEP_M=1000,RAIN_MOVE_M=3000,RAIN_Z=7; // V0.6.2: check after a new radar frame; V0.6.3: and after every 3 km ridden
  let radarData=null,rainLast=0,rainLastC=-1,rainBusy=false,rainBox=null;const rainTiles=new Map();
  const RAIN_NAMES=['mżawka','lekki deszcz','silny deszcz','intensywny deszcz','śnieg','intensywny śnieg'];
  function rainMinClass(){const a=String(cfg.alerts||'all').toLowerCase();if(/off|none|brak|wy/.test(a))return 99;if(/heavy|strong|silne|intens/.test(a))return 2;return 0}
  async function rainTile(path,x,y){const k=path+'/'+x+'/'+y;if(rainTiles.has(k))return rainTiles.get(k);
    const r=await fetch(radarData.host+path+'/256/'+RAIN_Z+'/'+x+'/'+y+'/2/0_1.png');if(!r.ok)throw new Error('radar '+r.status);
    const bmp=await createImageBitmap(await r.blob());const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0);
    if(rainTiles.size>40)rainTiles.delete(rainTiles.keys().next().value);rainTiles.set(k,ctx);return ctx}
  function frameFor(tsec){const fr=[...((radarData.radar&&radarData.radar.past)||[]),...((radarData.radar&&radarData.radar.nowcast)||[])];let best=null;
    for(const f of fr)if(!best||Math.abs(f.time-tsec)<Math.abs(best.time-tsec))best=f;return best}
  async function rainCheck(force){if(rainBusy||!route||routeIdx<0||!radarData||!radarOn)return;const now=Date.now(),c0=route.cum[routeIdx];if(!force&&rainLastC>=0&&Math.abs(c0-rainLastC)<RAIN_MOVE_M)return;
    const minC=rainMinClass();if(minC>5){showRain(null);return}rainBusy=true;rainLast=now;rainLastC=c0;
    try{const v=riderSpeed(),maxD=v*RAIN_LOOK_MIN*60;let hit=null;
      for(let i=routeIdx,nextD=0;i<route.pts.length;i++){const d=route.cum[i]-c0;if(d>maxD)break;if(d<nextD)continue;nextD=d+RAIN_STEP_M;
        const eta=d/v,f=frameFor(now/1000+eta);if(!f)break;const p=route.pts[i];const n=2**RAIN_Z,latR=p[1]*Math.PI/180;
        const xf=(p[0]+180)/360*n,yf=(1-Math.log(Math.tan(latR)+1/Math.cos(latR))/Math.PI)/2*n,tx=Math.floor(xf),ty=Math.floor(yf);
        const ctx=await rainTile(f.path,tx,ty);const px=ctx.getImageData(Math.min(255,Math.floor((xf-tx)*256)),Math.min(255,Math.floor((yf-ty)*256)),1,1).data;
        if(px[3]<8)continue;const cls=classifyRGB(px[0],px[1],px[2]);if(cls>=0&&(cls>=minC||(cls>=4&&minC<99))){hit={d,eta,cls};break}}
      showRain(hit)}catch(e){}finally{rainBusy=false}}
  function showRain(hit){if(!rainBox)rainBox=fixedBox('xj6-rain','position:fixed;left:50%;transform:translateX(-50%);top:40px;z-index:45;padding:8px 14px;border-radius:12px;font:700 15px system-ui,sans-serif;color:#102922;box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none');
    if(!hit){rainBox.style.display='none';rainBox.dataset.on='0';return}const strong=hit.cls===3||hit.cls===5||hit.cls===2;
    rainBox.style.display='block';rainBox.style.background=strong?'#ff6b5a':'#ffd83d';
    rainBox.dataset.on='1';
    rainBox.textContent='☔ '+RAIN_NAMES[hit.cls]+(hit.d<500?' – jesteś w strefie opadów':' za ~'+Math.max(1,Math.round(hit.eta/60))+' min ('+fmtKm(hit.d)+')');} // V0.6.2: no vibration
  // ---- 4) Fuel range on the route + fuel stations near the end of the safe range ----
  function safeRangeM(){const f=Number(cfg.fuel),t=Number(cfg.tank),r=Number(cfg.reserve);return f>0&&t>r?(t-r)/f*100*1000:Infinity}
  function clearFuel(){fuelSeq++;for(const m of fuelMarkers)try{m.remove()}catch(e){}fuelMarkers=[];fuelLimitIdx=-1;fuelStops=[]}
  // V0.7.5: refuels planned along the WHOLE route (approach + GPX + way back), not only the first one.
  // Full tank at the route start. Each refuel is searched around 85% of the safe range from the previous refuel;
  // the station closest to the route is taken as the assumed stop and the next range is counted from there.
  const FUEL_AT=0.85,FUEL_RADII=[8000,20000],FUEL_MAX_STOPS=30;
  function idxAt(m){const i=route.cum.findIndex(c=>c>=m);return i<0?route.pts.length-1:i}
  function nearestRouteIdx(ll,from,to){let bi=from,bd=Infinity;for(let i=from;i<=to;i++){const d=hav(ll,route.pts[i]);if(d<bd){bd=d;bi=i}}return{i:bi,d:bd}}
  async function fuelStations(p){for(const rad of FUEL_RADII){const ql='[out:json][timeout:20];node[amenity=fuel](around:'+rad+','+p[1].toFixed(5)+','+p[0].toFixed(5)+');out 8;';
      const r=await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(ql));if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();
      const st=(j.elements||[]).filter(x=>Number.isFinite(x.lat));if(st.length)return st}return[]}
  function fuelLimitMarker(i,n){if(!map||typeof maplibregl==='undefined')return;const e=document.createElement('div');e.textContent='⛽✕'+(n>1?' '+n:'');e.title='Koniec bezpiecznego zasięgu'+(n>1?' po tankowaniu '+(n-1):'');
    e.style.cssText='font:700 14px system-ui;background:#ff6b5a;color:#fff;border-radius:8px;padding:2px 6px;border:2px solid #fff';const q=route.pts[i];fuelMarkers.push(new maplibregl.Marker({element:e}).setLngLat([q[0],q[1]]).addTo(map))}
  async function fuelPlan(){clearFuel();if(!route)return;const R=safeRangeM();if(!(R<route.total))return;const my=++fuelSeq,r0=route;
    let pos=0,errs=0;const L=route.pts.length-1;
    while(route.total-pos>R&&fuelStops.length<FUEL_MAX_STOPS){const n=fuelStops.length+1,lim=idxAt(pos+R),k=idxAt(pos+R*FUEL_AT),p=route.pts[k];
      if(n===1)fuelLimitIdx=lim;const stop={n,k,lim,at:route.cum[k],stations:0,st:null};fuelStops.push(stop);fuelLimitMarker(lim,n);drawProfile();
      status('Paliwo: szukam stacji na tankowanie '+n+'…');
      let st=[];try{st=await fuelStations(p)}catch(e){errs++}
      if(my!==fuelSeq||route!==r0)return;
      // stations shown on the map (clickable: add as stop / go there); the one closest to the route between the previous refuel and the end of range is taken
      const lo=idxAt(pos),best=st.map(s=>({s,o:nearestRouteIdx([s.lon,s.lat],Math.max(lo,0),lim)})).filter(x=>x.o.i>lo).sort((a,b)=>a.o.d-b.o.d||b.o.i-a.o.i)[0];
      for(const s of st){const m=poiMarker({lon:s.lon,lat:s.lat,tags:s.tags||{},cat:'fuel'});if(m){fuelMarkers.push(m);if(best&&best.s===s){const el=m.getElement&&m.getElement();if(el){el.style.border='3px solid #ff9f1a';el.style.boxShadow='0 0 0 3px rgba(255,159,26,.5)';el.title='Planowane tankowanie '+n+': '+el.title}}}}
      stop.stations=st.length;if(best){stop.st=best.s;stop.k=best.o.i;stop.at=route.cum[best.o.i]}
      pos=Math.max(stop.at,pos+1000);drawProfile();if(fuelStops.length<FUEL_MAX_STOPS)await new Promise(r=>setTimeout(r,800))} // short pause: free Overpass server
    if(my!==fuelSeq||route!==r0)return;drawProfile();
    const miss=fuelStops.filter(x=>!x.stations).length;
    status('Paliwo: zasięg '+fmtKm(R)+' – '+fuelStops.length+'× tankowanie na trasie ('+fuelStops.map(x=>'km '+Math.round(x.at/1000)).join(', ')+')'+(miss?' • '+miss+'× brak stacji w promieniu 20 km':'')+(errs?' • serwer stacji nie odpowiedział '+errs+'×':''))}
  window.XJ6_fuel={fuelPlan,get stops(){return fuelStops}};
  // ---- V0.6.2: POI along the route (V0.6.3: max 5 km from it) or around you when there is no route ----
  // Overpass API (OpenStreetMap). One request per category, results limited, so the free server is not overloaded.
  const POI_MAX_M=5000,POI_LIMIT=150,POI_KEY='xj6-pwa-poi';
  const POI_CATS={fuel:{ico:'⛽',name:'Paliwo',q:'nwr["amenity"="fuel"]'},
    camp:{ico:'⛺',name:'Biwak / kemping',q:'nwr["tourism"~"^(camp_site|caravan_site)$"]'},
    hotel:{ico:'🏨',name:'Nocleg',q:'nwr["tourism"~"^(hotel|motel|guest_house|hostel|chalet)$"]'},
    food:{ico:'🍴',name:'Jedzenie',q:'nwr["amenity"~"^(restaurant|fast_food|cafe)$"]'}};
  let poiOn=false,poiSel={fuel:true,camp:false,hotel:false,food:false},poiMarkers=[],poiPanel=null,poiBusy=false,poiSeq=0,poiItems=[];
  try{const s=JSON.parse(localStorage.getItem(POI_KEY)||'null');if(s&&typeof s==='object')for(const k in poiSel)if(typeof s[k]==='boolean')poiSel[k]=s[k]}catch(e){}
  function esc(t){return String(t==null?'':t).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]))}
  function poiName(tags,cat){return tags.name||tags.brand||tags.operator||POI_CATS[cat].name}
  // simplified route line for the Overpass 'around' filter: one point every ~2 km, at most 200 points
  function poiLine(){const out=[];let lastC=-Infinity;const step=Math.max(2000,route.total/200);
    for(let i=0;i<route.pts.length;i++)if(route.cum[i]-lastC>=step||i===route.pts.length-1){out.push(route.pts[i]);lastC=route.cum[i]}return out}
  // distance from the route and position along it (for sorting and the list)
  function poiOnRoute(ll){let bd=Infinity,bi=0;for(let i=0;i<route.pts.length;i+=2){const d=hav(ll,route.pts[i]);if(d<bd){bd=d;bi=i}}return{off:bd,along:route.cum[bi]}}
  function poiQuery(cat){let area;if(route){const l=poiLine();area='(around:'+POI_MAX_M+','+l.map(p=>p[1].toFixed(4)+','+p[0].toFixed(4)).join(',')+')'}
    else{const b=biasPoint();if(!b)return null;area='(around:'+POI_MAX_M+','+b[1].toFixed(4)+','+b[0].toFixed(4)+')'}
    return '[out:json][timeout:25];'+POI_CATS[cat].q+area+';out center '+POI_LIMIT+';'}
  function poiMarker(p){if(!map||typeof maplibregl==='undefined')return null;const c=POI_CATS[p.cat],tags=p.tags||{},name=poiName(tags,p.cat),ll=[p.lon,p.lat];
    const e=document.createElement('div');e.className='xj6-poi';e.textContent=c.ico;e.title=name;e.setAttribute('role','button');e.setAttribute('aria-label',name);
    e.style.cssText='font-size:18px;background:#fff;border-radius:50%;width:30px;height:30px;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.45);border:2px solid #102922;cursor:default';
    const box=document.createElement('div');box.style.cssText='font:14px system-ui,sans-serif;color:#102922;min-width:170px';
    const info=route?poiOnRoute(ll):null;
    box.innerHTML='<div style="font-weight:700">'+c.ico+' '+esc(name)+'</div>'+(tags.opening_hours?'<div style="font-size:12px">'+esc(tags.opening_hours)+'</div>':'')+
      (info?'<div style="font-size:12px">'+fmtKm(info.along)+' od startu trasy • '+fmtKm(info.off)+' od trasy</div>':'');
    const bs='border:0;border-radius:8px;padding:7px 9px;margin:6px 4px 0 0;font:600 13px system-ui,sans-serif;cursor:pointer';
    const stop=document.createElement('button');stop.type='button';stop.textContent='➕ Dodaj jako przystanek';stop.style.cssText=bs+';background:#d9a520;color:#102922';
    const go=document.createElement('button');go.type='button';go.textContent='🏁 Jedź tutaj';go.style.cssText=bs+';background:#2c4a40;color:#fff';
    let mk=null;const close=()=>{try{const pp=mk&&mk.getPopup&&mk.getPopup();if(pp)pp.remove()}catch(_){}};
    stop.addEventListener('click',()=>{close();addStop(ll,c.ico+' '+name)});
    go.addEventListener('click',()=>{close();planVia=[];setDest(ll,name);buildPlanner();renderVia();showPlanner(true);const q=document.getElementById('xj6-plan-q');if(q)q.value=name;planMsg('Cel: '+name+' – wybierz rodzaj trasy')});
    box.append(stop,go);
    const pop=new maplibregl.Popup({offset:18,closeButton:true,maxWidth:'260px'}).setDOMContent(box);
    mk=new maplibregl.Marker({element:e}).setLngLat(ll).setPopup(pop).addTo(map);return mk}
  function clearPoi(){poiSeq++;for(const m of poiMarkers)try{m.remove()}catch(e){}poiMarkers=[];poiItems=[];renderPoiList()}
  async function poiSearch(){if(!poiOn)return;clearPoi();const my=poiSeq;const cats=Object.keys(POI_CATS).filter(k=>poiSel[k]);
    if(!cats.length){poiMsg('Wybierz przynajmniej jedną kategorię');return}poiBusy=true;
    let errs=0;try{for(const cat of cats){poiMsg('Szukam: '+POI_CATS[cat].name+'…');const ql=poiQuery(cat);if(!ql){poiMsg('Brak pozycji – włącz GPS lub przesuń mapę');return}
      try{const r=await fetch('https://overpass-api.de/api/interpreter',{method:'POST',body:'data='+encodeURIComponent(ql),headers:{'Content-Type':'application/x-www-form-urlencoded'}});
        if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();if(my!==poiSeq)return;
        for(const x of j.elements||[]){const lat=Number.isFinite(x.lat)?x.lat:x.center&&x.center.lat,lon=Number.isFinite(x.lon)?x.lon:x.center&&x.center.lon;if(!Number.isFinite(lat)||!Number.isFinite(lon))continue;
          const it={cat,lat,lon,tags:x.tags||{}};if(route){const o=poiOnRoute([lon,lat]);if(o.off>POI_MAX_M+500)continue;it.along=o.along;it.off=o.off}
          else{const b=biasPoint();it.off=b?hav(b,[lon,lat]):0;it.along=it.off}
          poiItems.push(it);const m=poiMarker(it);if(m)poiMarkers.push(m)}}
      catch(e){errs++;if(my!==poiSeq)return}}
    poiItems.sort((a,b)=>a.along-b.along);renderPoiList();
    poiMsg((poiItems.length?'Znaleziono '+poiItems.length+' miejsc'+(route?' do 5 km od trasy':' do 5 km od Ciebie'):'Brak miejsc w tym obszarze')+(errs?' • serwer POI nie odpowiedział dla '+errs+' kategorii – spróbuj ponownie':''))}
    finally{if(my===poiSeq)poiBusy=false}}
  function poiMsg(t){const m=document.getElementById('xj6-poi-msg');if(m)m.textContent=t}
  function poiPanelOpen(){return !!(poiPanel&&!poiPanel.hidden)}
  function renderPoiList(){const box=document.getElementById('xj6-poi-list');if(!box)return;box.textContent='';
    for(const it of poiItems.slice(0,60)){const c=POI_CATS[it.cat];const t=c.ico+' '+poiName(it.tags,it.cat)+' • '+(route?fmtKm(it.along)+' trasy, '+fmtKm(it.off)+' w bok':fmtKm(it.off));
      const b=el('button',BTN_CSS+';display:block;width:100%;text-align:left;font-weight:400;background:#1f3a32',t);b.type='button';
      b.addEventListener('click',()=>{if(!map)return;setFollow(false);map.easeTo({center:[it.lon,it.lat],zoom:Math.max(map.getZoom(),13),duration:600});
        const m=poiMarkers.find(x=>{const l=x.getLngLat&&x.getLngLat();return l&&Math.abs(l.lng-it.lon)<1e-7&&Math.abs(l.lat-it.lat)<1e-7});if(m&&m.togglePopup&&!(m.getPopup()&&m.getPopup().isOpen&&m.getPopup().isOpen()))m.togglePopup()});box.append(b)}}
  function buildPoiPanel(){if(poiPanel)return poiPanel;
    poiPanel=el('div','position:absolute;left:12px;top:56px;z-index:21;width:min(340px,calc(100% - 140px));max-height:calc(100% - 120px);overflow:auto;background:rgba(16,41,34,.92);color:#fff;border-radius:12px;padding:10px 12px;font:14px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.35)');
    poiPanel.id='xj6-poi';poiPanel.hidden=true;
    const head=el('div','display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:6px','Miejsca przy trasie (do 5 km)');
    const x=el('button',BTN_CSS+';background:transparent;font-size:18px','✕');x.type='button';x.addEventListener('click',()=>showPoiPanel(false));head.append(x);
    const cats=el('div','margin:4px 0');cats.id='xj6-poi-cats';
    for(const k of Object.keys(POI_CATS)){const b=el('button',BTN_CSS,POI_CATS[k].ico+' '+POI_CATS[k].name);b.type='button';b.dataset.cat=k;
      b.addEventListener('click',()=>{poiSel[k]=!poiSel[k];try{localStorage.setItem(POI_KEY,JSON.stringify(poiSel))}catch(e){}paintPoiCats();poiOn=true;poiSearch()});cats.append(b)}
    const hide=el('button',BTN_CSS,'Ukryj punkty');hide.type='button';hide.addEventListener('click',()=>{poiOn=false;clearPoi();poiMsg('Punkty ukryte')});
    const msg=el('div','margin-top:6px;font-size:13px;opacity:.9','');msg.id='xj6-poi-msg';
    const hint=el('div','margin-top:4px;font-size:12px;opacity:.8','Dotknij punktu na mapie: „Dodaj jako przystanek” przelicza trasę przez to miejsce.');
    const list=el('div','margin-top:6px');list.id='xj6-poi-list';
    const credit=el('div','margin-top:6px;font-size:11px;opacity:.7','Miejsca: Overpass API • © OpenStreetMap');
    poiPanel.append(head,cats,hide,msg,hint,list,credit);
    const host=(map&&map.getContainer&&map.getContainer().parentElement)||document.body;host.append(poiPanel);paintPoiCats();return poiPanel}
  function paintPoiCats(){if(!poiPanel)return;for(const b of poiPanel.querySelectorAll('#xj6-poi-cats button')){const on=!!poiSel[b.dataset.cat];b.style.background=on?'#75b6a0':'#2c4a40';b.style.color=on?'#102922':'#fff'}}
  function showPoiPanel(v){buildPoiPanel();poiPanel.hidden=!v;setTimeout(()=>{try{navUpdate()}catch(e){}},0);if(v){if(planPanel&&!planPanel.hidden)showPlanner(false);poiOn=true;if(!poiItems.length&&!poiBusy)poiSearch();else renderPoiList()}}
  window.XJ6_poi={poiQuery,poiSearch,showPoiPanel,addStop,get items(){return poiItems},get markers(){return poiMarkers},set on(v){poiOn=v},sel:poiSel};
  // ---- 5) Clock, destination flag, map / satellite layers ----
  // V0.6.6: 3D buildings can be switched on / off with a button (saved), on every map type
  let bldOn=true;try{bldOn=localStorage.getItem('xj6-pwa-bld')!=='0'}catch(e){}
  function applyBuildings(){if(!map||!map.getStyle)return;try{for(const l of map.getStyle().layers||[])if(l.type==='fill-extrusion')map.setLayoutProperty(l.id,'visibility',bldOn?'visible':'none')}catch(e){}}
  function setBuildings(v){bldOn=v;try{localStorage.setItem('xj6-pwa-bld',v?'1':'0')}catch(e){}applyBuildings()}
  let clockBox=null,destMarker=null,satOn=false,wxRadarAt=0,wxTempAt=0;
  function clockTick(){if(!clockBox)clockBox=fixedBox('xj6-clock','position:fixed;top:6px;right:12px;z-index:40;font:700 13px system-ui,sans-serif;color:#fff;background:rgba(16,41,34,.72);border-radius:8px;padding:3px 9px;pointer-events:none');
    wxTick()}
  // V0.6.3: last successful weather download (radar / temperature); orange when older than 15 min
  function hm(t){const d=new Date(t);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
  // V0.7.0: one time + "Radar" + refresh icon when radar and temperature were refreshed together (wxText)
  function wxTick(){if(!clockBox)return;const now=Date.now();
    const html='<span>'+wxText()+'</span>'+REFRESH_SVG;if(wxHtml!==html){wxHtml=html;clockBox.innerHTML=html}clockBox.title='Ostatnie odświeżenie pogody (radar opadów i temperatura)';
    const old=(wxRadarAt&&now-wxRadarAt>900000)||(wxTempAt&&now-wxTempAt>900000);clockBox.classList.toggle('xj6-old',!!old)} // V0.7.1: orange frame when older than 15 min
  function destFlag(){try{if(destMarker){destMarker.remove();destMarker=null}if(!route||!map||typeof maplibregl==='undefined')return;
    const q=route.pts[route.pts.length-1],name=(route.name||'').split('→').pop().trim();const e=document.createElement('div');
    e.innerHTML='<span style="font-size:22px">🏁</span>'+(name?'<span style="font:700 13px system-ui;color:#fff;background:rgba(16,41,34,.85);border-radius:6px;padding:1px 6px;margin-left:2px">'+name.replace(/[<>&]/g,'')+'</span>':'');
    e.style.cssText='display:flex;align-items:center;transform:translate(10px,-14px)';destMarker=new maplibregl.Marker({element:e}).setLngLat([q[0],q[1]]).addTo(map)}catch(e){}}

  // V0.8.0: editable Mapbox satellite token; EOX fallback.
  const MAPBOX_DEFAULT='pk.eyJ1IjoieXJpYWtpIiwiYSI6ImNteTk3MjRpbzI5b3kzMW51NzVkeGhsOXcifQ.j2fkgE-V4umb8hy8VD8mNQ', MAPBOX_KEY='xj6-mapbox-token';
  function mapboxToken(){try{const x=localStorage.getItem(MAPBOX_KEY);return x===null?MAPBOX_DEFAULT:x.trim()}catch(e){return MAPBOX_DEFAULT}}
  (function(){const box=$('settings');if(!box)return;const label=document.createElement('label');label.textContent='Klucz Mapbox (satelita)';label.style.display='block';const input=document.createElement('input');input.id='xj6-mapbox-key';input.type='text';input.value=mapboxToken();input.style.width='100%';label.append(input);const save=$('save');label.style.cssText='display:block;visibility:visible;opacity:1;position:relative;color:#fff;background:rgba(8,18,32,.92);border:1px solid #3fb6ff;border-radius:8px;padding:8px;margin:8px 0;font:600 13px system-ui';input.style.cssText='display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:7px;background:#13283c;color:#fff;border:1px solid #79b9e9;border-radius:6px';const heading=box.querySelector('h2');if(heading)heading.after(label);else box.prepend(label);if(save)save.addEventListener('click',()=>{const v=input.value.trim();if(v&&!/^pk\.[A-Za-z0-9._-]+$/.test(v))return;try{localStorage.setItem(MAPBOX_KEY,v)}catch(e){}},true)})();
  let satFallback=false;
  function satTiles(){const t=mapboxToken();return t&&!satFallback?['https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token='+encodeURIComponent(t)]:['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg']}
  function satError(e){if(!satOn||satFallback||!e||e.sourceId!=='xj6-sat')return;satFallback=true;const src=map.getSource('xj6-sat');if(src&&src.setTiles)src.setTiles(satTiles());status('Mapbox niedostępny – przełączono na EOX')}
  // Satellite: EOX Sentinel-2 cloudless mosaic (free, attribution required), drawn under roads and names
  function setSatellite(v){satOn=v;if(!map)return;try{
    if(v&&!map.getSource('xj6-sat')){map.addSource('xj6-sat',{type:'raster',tiles:satTiles(),tileSize:256,maxzoom:19,attribution:'Imagery © Mapbox; fallback Sentinel-2 cloudless © EOX'}); // V0.6.3: z14 = native photo resolution, fewer tile reloads
      map.addLayer({id:'xj6-sat',type:'raster',source:'xj6-sat',paint:{'raster-opacity':0.9,'raster-fade-duration':0}},map.getLayer('xj6-radar')?'xj6-radar':radarBeforeLayer())} // V0.6.2: below the radar
    if(map.getLayer('xj6-sat'))map.setLayoutProperty('xj6-sat','visibility',v?'visible':'none');
    if(map.getLayer('xj6-sat')&&map.getLayer('xj6-radar'))map.moveLayer('xj6-sat','xj6-radar'); // keep the radar above the photo
    if(map.getLayer('xj6-radar'))map.setPaintProperty('xj6-radar','raster-opacity',v?RADAR_SAT_OPACITY:RADAR_OPACITY);
    // V0.6.4: 3D buildings stay visible on every map (map and satellite)
    applyBuildings()}catch(e){status('Satelita niedostępny: '+e.message)}}
  // ---- 6) Wind: grid of arrows on the visible map (Open-Meteo, several points in one request) ----
  let windOn=false,windMarkers=[],windKey='',windTimer=null;
  const WIND_ICON='<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true" style="display:block;margin:auto"><path d="M3 8h10.5a3 3 0 1 0-3-3"/><path d="M3 12h16a3 3 0 1 1-3 3"/><path d="M3 16h7.5a2.5 2.5 0 1 1-2.5 2.5"/></svg>';
  // V0.6.2: colour by speed - green below 20 km/h, yellow below 40, red from 40
  function windColor(kmh){return kmh<20?'#2ecc71':kmh<40?'#ffd83d':'#ff4d4d'}
  function windArrowHtml(dirFrom,kmh){const col=windColor(kmh),rot=dirFrom+180-(map&&map.getBearing?map.getBearing():0);
    return '<svg class="xj6-wa" data-dir="'+dirFrom+'" viewBox="0 0 48 48" width="46" height="46" style="display:block;margin:auto;transform:rotate('+rot+'deg);filter:drop-shadow(0 1px 2px rgba(0,0,0,.7))">'+
      '<path d="M24 3 L38 22 H29 V45 H19 V22 H10 Z" fill="'+col+'" stroke="#102922" stroke-width="3" stroke-linejoin="round"/></svg>'+
      '<div style="font:800 13px system-ui,sans-serif;color:#102922;background:'+col+';border:2px solid #102922;border-radius:10px;padding:0 6px;margin:-2px auto 0;width:max-content">'+Math.round(kmh)+' km/h</div>'}
  function rotateWind(){if(!map)return;const br=map.getBearing();for(const m of windMarkers){const s=m.getElement&&m.getElement().querySelector('.xj6-wa');if(s)s.style.transform='rotate('+(Number(s.dataset.dir)+180-br)+'deg)'}}
  function clearWind(){for(const m of windMarkers)try{m.remove()}catch(e){}windMarkers=[];windKey=''}
  async function drawWind(){if(!windOn||!map||typeof maplibregl==='undefined')return;const b=map.getBounds();const W=b.getWest(),E=b.getEast(),S=b.getSouth(),N=b.getNorth();
    const key=[W,E,S,N].map(v=>v.toFixed(2)).join(',')+'|'+Math.floor(Date.now()/600000);if(key===windKey)return;
    const lats=[],lons=[];for(let r=1;r<=3;r++)for(let c=1;c<=4;c++){lats.push((S+(N-S)*r/4).toFixed(3));lons.push((W+(E-W)*c/5).toFixed(3))}
    try{const res=await fetch(TEMP_URL+'?latitude='+lats.join(',')+'&longitude='+lons.join(',')+'&current=wind_speed_10m,wind_direction_10m');if(!res.ok)throw new Error('HTTP '+res.status);
      let j=await res.json();if(!Array.isArray(j))j=[j];clearWind();windKey=key;
      j.forEach((o,i)=>{const c=o&&o.current;if(!c||!Number.isFinite(c.wind_speed_10m))return;const e=document.createElement('div');const sp=Math.round(c.wind_speed_10m);
        // meteorological direction = where the wind comes FROM; the arrow points where it blows TO
        e.innerHTML=windArrowHtml(c.wind_direction_10m,sp);e.className='xj6-wind';
        e.style.pointerEvents='none';windMarkers.push(new maplibregl.Marker({element:e}).setLngLat([+lons[i],+lats[i]]).addTo(map))})}catch(e){status('Wiatr niedostępny: '+e.message)}}
  function setWind(v){windOn=v;if(!v){clearWind();return}drawWind()}
  // ---- extra buttons in the right column (same style as the existing ones) ----
  function addExtraButtons(){const ref=btnPlan||btnGpx;if(!ref||document.getElementById('xj6-btn-layers'))return;
    const mk=(id,txt,title,fn)=>{const b=document.createElement('button');b.type='button';b.id=id;b.className=ref.className;b.textContent=txt;b.title=title;b.setAttribute('aria-label',title);b.addEventListener('click',()=>fn(b));return b};
    // V0.6.2: the layer button shows the view you switch TO (🛰 on the map, 🗺 on the satellite photo)
    // V0.7.9: the layer button cycles Mapa -> Teren (natural colours, snow on peaks) -> Satelita; it shows the view you switch TO
    const lay=mk('xj6-btn-layers',modeIcon(nextMode()),modeTitle(),b=>{setMapMode(nextMode());b.textContent=modeIcon(nextMode());b.title=modeTitle();b.setAttribute('aria-label',modeTitle())});
    // V0.6.2: clear wind icon (wind lines), green frame when the wind layer is on
    const wind=mk('xj6-btn-wind','','Wiatr na mapie – włącz / wyłącz',b=>{setWind(!windOn);paintToggle(b,windOn)});wind.innerHTML=WIND_ICON;paintToggle(wind,false);
    const poi=mk('xj6-btn-poi','📍','Miejsca przy trasie (paliwo, biwak, nocleg, jedzenie)',()=>showPoiPanel(!poiPanelOpen()));
    const bt=()=>bldOn?'Ukryj budynki 3D':'Pokaż budynki 3D';
    const bld=mk('xj6-btn-bld','🏢',bt(),b=>{setBuildings(!bldOn);paintToggle(b,bldOn);b.title=bt();b.setAttribute('aria-label',bt())});paintToggle(bld,bldOn);
    // V0.6.7: side-by-side rows, so the column is not taller (the follow button stays visible)
    const row=(...b)=>{const w=document.createElement('div');w.className='xj6-row';w.style.cssText='display:flex;flex-direction:row-reverse;gap:8px;overflow:visible;align-items:center';w.append(...b);return w};
    ref.before(row(lay,bld),wind,poi);
    const rec=mk('xj6-btn-rec','REC','Zapis przejechanej trasy – start / stop',()=>recToggle());rec.style.fontSize='13px';rec.style.fontWeight='800';
    if(btnGpx){const g=row();btnGpx.before(g);g.append(btnGpx,rec)}else ref.after(rec);
    recPaint();
    // V0.6.8: less used buttons go into a ☰ menu that opens to the left, so the column does not reach the info panel on the right
    const menu=mk('xj6-btn-menu','☰','Więcej: radar, mapa/satelita, budynki, wiatr, miejsca, GPX, zapis trasy',()=>openMenu(!menuOpen));
    (btnPlan||ref).before(menu);
    fly=document.createElement('div');fly.id='xj6-fly';fly.style.cssText='position:fixed;z-index:30;display:none;flex-direction:row-reverse;gap:8px;align-items:center;padding:6px;border-radius:14px;background:rgba(16,41,34,.55);box-shadow:0 4px 14px rgba(0,0,0,.3)';
    fly.append(...[$('btnRadar'),lay.parentElement,wind,poi,btnGpx?btnGpx.parentElement:rec].filter(Boolean));document.body.append(fly);recPaint();
    fly.addEventListener('pointerdown',()=>armMenuClose());
    fly.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('button');if(b&&(b===btnGpx||b.id==='xj6-btn-poi'))openMenu(false)});
    document.addEventListener('pointerdown',e=>{if(menuOpen&&!menuPin&&!fly.contains(e.target)&&!menu.contains(e.target))openMenu(false)});
    window.addEventListener('resize',()=>{if(menuOpen)placeMenu()});
    // V0.6.7: column buttons get a common class for dimming during navigation
    const colEl=$('btn3d')&&$('btn3d').parentElement;for(const b of [...(colEl?colEl.querySelectorAll('button'):[]),...fly.querySelectorAll('button'),menu])b.classList.add('xj6-colbtn'); // V0.7.0: only column / menu buttons
    for(const b of document.querySelectorAll('.xj6-colbtn'))b.addEventListener('pointerdown',undimBriefly);
    dimUpdate();placeColumn();setTimeout(placeColumn,800)}
  function paintToggle(b,on){b.style.opacity=on?'1':'.6';b.style.boxShadow=on?'inset 0 0 0 3px #7dff9a':'';b.setAttribute('aria-pressed',on?'true':'false')}
  // ===== V0.6.9: look of the target design =====
  (function themeCss(){try{const st=document.createElement('style');st.id='xj6-theme';st.textContent=[
    '.xj6-colbtn,#xj6-btn-menu{width:52px!important;height:52px!important;min-width:52px;border-radius:50%!important;background:rgba(8,18,32,.88)!important;color:#fff!important;border:2px solid rgba(70,170,255,.55)!important;box-shadow:0 2px 10px rgba(0,0,0,.45)!important;display:flex;align-items:center;justify-content:center;font-weight:700;padding:0!important}',
    '#xj6-nav{background:rgba(8,18,32,.88)!important;border:2px solid #3fb6ff!important;box-shadow:0 0 12px rgba(63,182,255,.55)!important;border-radius:16px!important}',
    '#xj6-gps{background:rgba(8,18,32,.8)!important;border:1px solid rgba(70,170,255,.35)}',
    '#xj6-info{background:rgba(8,18,32,.72)!important;border:1px solid rgba(120,200,255,.35)!important;border-radius:16px!important;backdrop-filter:blur(3px)}',
    '#xj6-fly{background:rgba(8,18,32,.6)!important;border:1px solid rgba(70,170,255,.35)}'].join('');document.head.append(st)}catch(e){}})();
  // Info panel (height / temperature / distance / time) found by its labels
  function infoPanel(){const all=document.querySelectorAll('body *');let best=null;for(const e of all){const t=e.textContent||'';if(t.includes('Wysokość')&&t.includes('Czas do celu')&&!e.contains(document.getElementById('btn3d'))&&(!best||best.contains(e)))best=e}return best}
  // Button column placed just left of the info panel, from its top edge (like the design); zoom + compass join the column
  function placeColumn(){try{const b3=$('btn3d');if(!b3)return;const col=b3.parentElement;if(!col||col===document.body)return;col.id=col.id||'xj6-col';if(col.id!=='xj6-col')col.classList.add('xj6-colwrap');
      const ip=infoPanel();if(ip&&!ip.id)ip.id='xj6-info';const r=ip?ip.getBoundingClientRect():null;if(r&&!r.width&&col.style.top)return; // panel hidden for a moment: keep the last position
      
      col.style.position='fixed';col.style.display='flex';col.style.flexDirection='column';col.style.alignItems='center';col.style.gap='8px';col.style.bottom='auto';col.style.left='auto';col.style.zIndex='25';
      col.style.top=(r&&r.height?Math.round(r.top):130)+'px';col.style.right=(r&&r.width?Math.round(window.innerWidth-r.left+12):12)+'px';
      // V0.7.0: zoom + compass stay on the left
      if(fly&&menuOpen)placeMenu()}catch(e){}}
  window.addEventListener('resize',()=>placeColumn());
  // ===== V0.6.8: ☰ menu and free-space layout of the boxes =====
  let fly=null,menuOpen=false,menuPin=false,menuTimer=null;
  function placeMenu(){const m=document.getElementById('xj6-btn-menu');if(!m||!fly)return;const r=m.getBoundingClientRect();
    fly.style.right=Math.round(window.innerWidth-r.left+8)+'px';fly.style.top=Math.max(4,Math.round(r.top+r.height/2-fly.offsetHeight/2))+'px'}
  function armMenuClose(){clearTimeout(menuTimer);if(!menuPin)menuTimer=setTimeout(()=>openMenu(false),8000)}
  function openMenu(v){if(!fly)return;menuOpen=v;fly.style.display=v?'flex':'none';const m=document.getElementById('xj6-btn-menu');if(m)m.setAttribute('aria-expanded',v?'true':'false');
    if(v){placeMenu();armMenuClose()}else clearTimeout(menuTimer)}
  // Navigation box: under an open side panel (planner / places); if there is no room below, to the right of it
  function layoutBoxes(){const tf=topFree();for(const q of [planPanel,poiPanel,apprBox])if(q)q.style.top=tf+'px';if(!navBox)return;const p=[planPanel,poiPanel,apprBox].find(x=>x&&!x.hidden);let top=tf,left=12; // V0.7.0: below the bike name
    if(p){const r=p.getBoundingClientRect(),h=navBox.offsetHeight||60;if(r.bottom+8+h<window.innerHeight-110)top=Math.round(r.bottom)+8;else{left=Math.round(r.right)+8}}
    navBox.style.top=top+'px';navBox.style.left=left+'px'}
  function watchPanel(p){try{if(p&&typeof ResizeObserver!=='undefined'&&!p._xj6ro){p._xj6ro=new ResizeObserver(()=>layoutBoxes());p._xj6ro.observe(p)}}catch(e){}}
  window.XJ6_v069={placeColumn,infoPanel,voiceStart};
  window.addEventListener('resize',()=>{try{layoutBoxes()}catch(e){}});
  window.XJ6_v068={openMenu,set pin(v){menuPin=v},get menuOpen(){return menuOpen},layoutBoxes};
  // ===== V0.6.7 =====
  // ---- Buttons half transparent while navigating (route set, planner / POI closed, map follows you); a tap shows them for 6 s ----
  (function dimCss(){try{const st=document.createElement('style');st.textContent='.xj6-colbtn{transition:opacity .3s}body.xj6-dim:not(.xj6-undim) .xj6-colbtn{opacity:.45!important}';document.head.append(st)}catch(e){}})();
  let undimTimer=null;
  function undimBriefly(){document.body.classList.add('xj6-undim');clearTimeout(undimTimer);undimTimer=setTimeout(()=>document.body.classList.remove('xj6-undim'),6000)}
  function dimUpdate(){const on=!!route&&follow&&!(planPanel&&!planPanel.hidden)&&!(poiPanel&&!poiPanel.hidden);document.body.classList.toggle('xj6-dim',on)}
  // ---- Screen stays on (Screen Wake Lock API; re-requested when the app comes back to the front) ----
  let wakeLock=null;
  async function keepAwake(){try{if(!navigator.wakeLock||document.hidden||wakeLock)return;wakeLock=await navigator.wakeLock.request('screen');wakeLock.addEventListener&&wakeLock.addEventListener('release',()=>{wakeLock=null})}catch(e){wakeLock=null}}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)keepAwake()});document.addEventListener('pointerdown',keepAwake);
  // ---- Voice guidance (speechSynthesis, Polish). First message: distance to the first manoeuvre, then Google-Maps-like at 2 km, 500 m and "now" ----
  let voiceOn=true;try{voiceOn=localStorage.getItem('xj6-pwa-voice')!=='0'}catch(e){}
  let vState={key:null,stage:0,started:false,off:false,arrived:false},voiceLog=[];
  function vReset(){vState={key:null,stage:0,started:false,off:false,arrived:false}}
  function say(t){voiceLog.push(t);if(voiceLog.length>50)voiceLog.shift();if(!voiceOn||typeof speechSynthesis==='undefined'||typeof SpeechSynthesisUtterance==='undefined')return;
    try{const u=new SpeechSynthesisUtterance(t);u.lang='pl-PL';u.rate=1.05;speechSynthesis.speak(u)}catch(e){}}
  // iPhone: speech must be unlocked by a first tap
  document.addEventListener('pointerdown',function unlock(){try{if(typeof speechSynthesis!=='undefined'){const u=new SpeechSynthesisUtterance(' ');u.volume=0;speechSynthesis.speak(u)}}catch(e){}document.removeEventListener('pointerdown',unlock)});
  function speakDist(d){if(d<1000){const r=d<300?Math.round(d/50)*50:Math.round(d/100)*100;return 'za '+Math.max(50,r)+' metrów'}
    const km=d/1000;if(km<10){const v=Math.round(km*2)/2;if(v===1)return 'za 1 kilometr';return 'za '+String(v).replace('.',',')+(Number.isInteger(v)?(v<5?' kilometry':' kilometrów'):' kilometra')}return 'za '+Math.round(km)+' kilometrów'}
  const ORD=['','pierwszym','drugim','trzecim','czwartym','piątym','szóstym','siódmym','ósmym'];
  function phrase(m){if(!m)return 'dojedziesz do celu';const t=m.t||'';if(/^rondo/.test(t)){const ex=/zjazd (\d+)/.exec(t);return ex&&ORD[+ex[1]]?'na rondzie zjedź '+ORD[+ex[1]]+' zjazdem':'jedź przez rondo'}
    if(/^(w |lekko|ostro)/.test(t))return 'skręć '+t;return t}
  function nowDist(){const v=last&&Number.isFinite(last.speed)&&last.speed>0?last.speed:12;return Math.max(60,v*7)}
  function vThresholds(){return[2000,500,nowDist()]}
  function vStageOf(d){const T=vThresholds();let s=-1;for(let i=0;i<T.length;i++)if(d<=T[i])s=i;return s} // -1 = farther than 2 km
  function vText(m,d,s){if(s>=2)return m?'Teraz '+phrase(m):'Za chwilę cel podróży';const p=phrase(m);return speakDist(d).replace(/^za/,'Za')+' '+p}
  function announce(key,m,d){const s=vStageOf(d);
    if(key!==vState.key){vState.key=key;vState.stage=s+1;if(s>=1)say(vText(m,d,s));return} // new manoeuvre already within 500 m: say it at once
    if(s>=vState.stage){say(vText(m,d,s));vState.stage=s+1}}
  function vFirst(){const m=(route.man||[]).find(x=>x.i>routeIdx),dEnd=route.total-route.cum[routeIdx],d=m?route.cum[m.i]-route.cum[routeIdx]:dEnd;
    say(m?'Ruszamy. Pierwszy manewr '+speakDist(d)+': '+phrase(m)+'.':'Ruszamy. Jedź prosto, cel '+speakDist(dEnd)+'.');vState.key=m?'m'+m.i:'end';vState.stage=vStageOf(d)+1}
  function voiceStart(){if(!route||vState.started||!last)return;vState.started=true;const tot=route.total; // waits for the first GPS fix
    if(routeIdx<0){vState.off=true;const near=routeNear>=0?routeNearD:NaN;
      say('Trasa gotowa: '+fmtKm(tot).replace(',',' przecinek ')+'.'+(Number.isFinite(near)?' Do trasy masz '+speakDist(near).replace(/^za /,'')+'.':''));return}
    vState.everOn=true;vFirst()}
  function voiceUpdate(){if(!route)return;if(!vState.started){voiceStart();return}if(!last||(planPanel&&!planPanel.hidden))return;
    if(routeIdx<0){if(!vState.off){vState.off=true;vState.key=null;say('Zjechałeś z trasy. Wyznaczam drogę powrotną.')}
      if(rejoin){const me=[last.longitude,last.latitude];let k=0,bd=Infinity;for(let i=0;i<rejoin.pts.length;i++){const d=hav(me,rejoin.pts[i]);if(d<bd){bd=d;k=i}}
        const m=rejoin.man.find(x=>x.i>k);if(m)announce('r'+rejoin.ti+'-'+m.i,m,rejoin.cum[m.i]-rejoin.cum[k])}return}
    if(vState.off){vState.off=false;vState.key=null;if(!vState.everOn){vState.everOn=true;vFirst();return}say('Wróciłeś na trasę.')}
    const m=(route.man||[]).find(x=>x.i>routeIdx),dEnd=route.total-route.cum[routeIdx];
    if(!vState.started){vState.started=true;const d=m?route.cum[m.i]-route.cum[routeIdx]:dEnd;
      say(m?'Ruszamy. Pierwszy manewr '+speakDist(d)+': '+phrase(m)+'.':'Ruszamy. Jedź prosto, cel '+speakDist(dEnd)+'.');vState.key=m?'m'+m.i:'end';vState.stage=vStageOf(d)+1;return}
    if(dEnd<40){if(!vState.arrived){vState.arrived=true;say('Jesteś u celu.')}return}
    if(m)announce('m'+m.i,m,route.cum[m.i]-route.cum[routeIdx]);else announce('end',null,dEnd)}
  function setVoice(v){voiceOn=v;try{localStorage.setItem('xj6-pwa-voice',v?'1':'0')}catch(e){}if(!v&&typeof speechSynthesis!=='undefined')try{speechSynthesis.cancel()}catch(e){}navUpdate()}
  // ---- Track recording: REC button left of GPX; points every 10 m (accuracy up to 50 m), saved as you ride, GPX download on stop ----
  const REC_KEY='xj6-pwa-rec';let recOn=false,recPts=[],recStart=0;
  try{const r=JSON.parse(localStorage.getItem(REC_KEY)||'null');if(r&&r.on&&Array.isArray(r.pts)){recOn=true;recPts=r.pts;recStart=r.start||Date.now()}}catch(e){}
  function recSave(){try{localStorage.setItem(REC_KEY,JSON.stringify({on:recOn,start:recStart,pts:recPts}))}catch(e){}}
  function recLen(){let m=0;for(let i=1;i<recPts.length;i++)m+=hav(recPts[i-1],recPts[i]);return m}
  function recPaint(){const b=document.getElementById('xj6-btn-rec');if(!b)return;b.style.background=recOn?'#d93025':'';b.style.color=recOn?'#fff':'';
    b.textContent=recOn?'● '+(recLen()/1000).toFixed(1).replace('.',','):'REC';b.title=recOn?'Zapis trwa – dotknij, aby zakończyć i pobrać GPX':'Zapis przejechanej trasy – start';b.setAttribute('aria-pressed',recOn?'true':'false');const mb=document.getElementById('xj6-btn-menu');if(mb)mb.style.boxShadow=recOn?'inset 0 0 0 3px #d93025':''}
  function recFix(c){if(!recOn||!c||!(c.accuracy<=50))return;const p=[+c.longitude.toFixed(6),+c.latitude.toFixed(6),Number.isFinite(c.altitude)?Math.round(c.altitude):null,Date.now()];
    if(recPts.length&&hav(recPts[recPts.length-1],p)<10)return;recPts.push(p);if(recPts.length%10===0)recSave();if(recPts.length%5===0)recPaint()}
  function recGpx(){const iso=t=>new Date(t).toISOString();let x='<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="XJ6 Navigator" xmlns="http://www.topografix.com/GPX/1/1">\n<trk><name>XJ6 '+iso(recStart)+'</name><trkseg>\n';
    for(const p of recPts)x+='<trkpt lat="'+p[1]+'" lon="'+p[0]+'">'+(p[2]!=null?'<ele>'+p[2]+'</ele>':'')+'<time>'+iso(p[3])+'</time></trkpt>\n';return x+'</trkseg></trk>\n</gpx>\n'}
  function recFileName(){const d=new Date(recStart),z=v=>String(v).padStart(2,'0');return 'XJ6_trasa_'+d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate())+'_'+z(d.getHours())+z(d.getMinutes())+'.gpx'}
  function recDownload(){const blob=new Blob([recGpx()],{type:'application/gpx+xml'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=recFileName();document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},4000)}
  function recToggle(){if(!recOn){recOn=true;recPts=[];recStart=Date.now();if(last)recFix(last);recSave();recPaint();status('Zapis trasy włączony');return}
    if(!confirm('Zakończyć zapis i pobrać plik GPX ('+(recLen()/1000).toFixed(1).replace('.',',')+' km)?'))return;
    recOn=false;if(recPts.length>=2)recDownload();else alert('Za mało punktów – trasa nie została zapisana.');recPts=[];try{localStorage.removeItem(REC_KEY)}catch(e){}recPaint()}
  window.XJ6_v067={say,voiceUpdate,speakDist,phrase,get voiceLog(){return voiceLog},setVoice,recToggle,recGpx,get recPts(){return recPts},dimUpdate,keepAwake,get wake(){return wakeLock}};
  // ---- hooks used by the existing code ----
  function onRouteSet(){setTimeout(()=>{try{voiceUpdate()}catch(e){}},0);fuelPlan();destFlag();navUpdate();trendUpdate();rainLast=0;rainLastC=-1;rainCheck(true);if(poiOn)poiSearch()}
  function onFix(){navUpdate();voiceUpdate();trendUpdate();rainCheck(false);recFix(last)}
  window.XJ6_v066={setBuildings,get bldOn(){return bldOn}};
  window.XJ6_v062={rejoinRequest,rejoinTarget,clearRejoin,get rejoin(){return rejoin},get lastOnIdx(){return lastOnIdx},rainCheck,get rainLastC(){return rainLastC}};
  window.XJ6_v060={hintsToMan,navUpdate,trendUpdate,rainCheck,showRain,fuelPlan,safeRangeM,setWind,setSatellite,get radarData(){return radarData},set radarData(v){radarData=v}}; // exposed for testing
  function placeZoomButtons(){try{const box=map.getContainer().querySelector('.maplibregl-ctrl-bottom-left');if(!box)return;
    ensurePanels();const st=profileHost;const r=st&&st.getBoundingClientRect?st.getBoundingClientRect():null;const mr=map.getContainer().getBoundingClientRect();
    // V0.5.9: just above the elevation panel (coordinates moved to the top); fallback 110 px when it cannot be measured
    const bottom=r&&r.height?Math.max(0,Math.round(mr.bottom-r.top)+6):110;box.style.bottom=bottom+'px'}catch(e){}}
  // ---- Temperature at the current position (V0.5.8) ----
  // Open-Meteo (free, no key): current 2 m air temperature; refreshed every 10 min or after moving more than 5 km
  const TEMP_URL='https://api.open-meteo.com/v1/forecast',TEMP_REFRESH_MS=600000,TEMP_MOVE_M=5000;
  let tempEl=null,tempLast=null,tempBusy=false;
  function updateTemperature(c,force){if(tempBusy||!c)return;const here=[c.longitude,c.latitude],now=Date.now();
    if(!force&&tempLast&&now-tempLast.t<TEMP_REFRESH_MS&&hav(here,tempLast.p)<TEMP_MOVE_M)return;
    if(!tempEl)tempEl=valueElFor('Temperatura');if(!tempEl)return;tempBusy=true;
    fetch(TEMP_URL+'?latitude='+c.latitude.toFixed(3)+'&longitude='+c.longitude.toFixed(3)+'&current=temperature_2m,wind_speed_10m,wind_direction_10m')
      .then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()})
      .then(j=>{const v=j&&j.current&&j.current.temperature_2m;if(Number.isFinite(v)){const ws=j.current.wind_speed_10m,wd=j.current.wind_direction_10m;
        tempEl.textContent=Math.round(v)+'°C';windLine(ws,wd);tempLast={t:now,p:here};wxTempAt=Date.now();wxTick()}})
      .catch(()=>{tempLast={t:now-TEMP_REFRESH_MS+60000,p:here}}) // try again after 1 min
      .finally(()=>{tempBusy=false})}
  // V0.6.2: wind in its own line under the temperature (no wrapping), arrow = where the wind blows to
  let windLineEl=null;
  function windLine(ws,wd){if(!tempEl)return;if(!windLineEl){windLineEl=document.createElement('div');windLineEl.id='xj6-windline';windLineEl.style.cssText='font:600 12px system-ui,sans-serif;white-space:nowrap;opacity:.95';tempEl.after&&tempEl.after(windLineEl)}
    windLineEl.textContent=Number.isFinite(ws)?'Wiatr '+Math.round(ws)+' km/h '+'↓↙←↖↑↗→↘'[Math.round(((wd%360)+360)%360/45)%8]:''}
  window.XJ6_temp={updateTemperature}; // exposed for testing
  // ===== V0.7.0 / V0.7.1: interface polish towards the agreed design =====
  // bike name with glowing underline, trapezoid toggle, weather time box styled like the info cards,
  // attribution collapsed, zoom + compass round on the left, info cards with icons, compact settings window,
  // V0.7.1: approach route from the current position to the start of a GPX route + optional way back
  const SVG_ICON={
    alt:'<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><path d="M2 26 L11 11 L16 18 L20 13 L30 26 Z"/><path d="M9 14.5 L11 11 L13 14"/></svg>',
    temp:'<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M13 5a3 3 0 0 1 6 0v13.2a6 6 0 1 1-6 0Z"/><circle cx="16" cy="23" r="2.6" fill="currentColor"/><path d="M16 21V11"/></svg>',
    dist:'<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 22s-5-5.2-5-9a5 5 0 0 1 10 0c0 3.8-5 9-5 9Z"/><circle cx="8" cy="13" r="1.7" fill="currentColor"/><path d="M24 15s-4-4.2-4-7.2a4 4 0 0 1 8 0c0 3-4 7.2-4 7.2Z"/><circle cx="24" cy="8" r="1.4" fill="currentColor"/><path d="M8 27c4 0 6-2 8-5s5-5 8-5" stroke-dasharray="2.5 2.5"/></svg>',
    time:'<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="16" cy="18" r="10"/><path d="M13 3h6M16 3v5M16 18V12.5M24 9l2-2"/></svg>'};
  const REFRESH_SVG='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="margin-left:10px;flex:none"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8"/><path d="M4 3v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16"/><path d="M20 21v-5h-5"/></svg>';
  const svgUri=s=>'url("data:image/svg+xml,'+encodeURIComponent(s)+'")';
  const ICON_PLUS=svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><path d="M14.5 7v15M7 14.5h15" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>');
  const ICON_MINUS=svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><path d="M7 14.5h15" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>');
  const ICON_COMPASS=svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29"><path d="M14.5 3 L19 14.5 H10 Z" fill="#ff3b30"/><path d="M14.5 26 L10 14.5 H19 Z" fill="#fff"/><circle cx="14.5" cy="14.5" r="1.6" fill="#0b1626"/></svg>');
  // V0.7.1: trapezoid toggle like the design: dark body, blue outline with glow, wide top, narrower bottom
  const TOGGLE_BG=svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 132 52"><defs><filter id="g" x="-20%" y="-40%" width="140%" height="180%"><feGaussianBlur stdDeviation="3"/></filter></defs>'+
    '<path d="M6 0 L30 40 Q33 45 39 45 H93 Q99 45 102 40 L126 0" fill="rgba(8,18,32,0.92)" stroke="#3fb6ff" stroke-width="4" filter="url(#g)" opacity=".9"/>'+
    '<path d="M6 0 L30 40 Q33 45 39 45 H93 Q99 45 102 40 L126 0 Z" fill="rgba(8,18,32,0.92)"/>'+
    '<path d="M6 0 L30 40 Q33 45 39 45 H93 Q99 45 102 40 L126 0" fill="none" stroke="#5cc4ff" stroke-width="2.2" stroke-linejoin="round"/></svg>');
  const CARD_CSS='background:rgba(10,22,34,.32)!important;border:1px solid rgba(255,255,255,.42)!important;border-radius:14px!important;backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);box-shadow:0 2px 10px rgba(0,0,0,.22)!important;text-shadow:0 1px 3px rgba(0,0,0,.85)';
  (function v070Css(){try{const st=document.createElement('style');st.id='xj6-v070';st.textContent=[
    '.xj6-colbtn[hidden]{display:none!important}',
    // bike name: no box, glowing blue underline and a small arrow like the design
    '#bike{top:8px!important;left:12px!important;max-width:min(32vw,280px)!important;height:auto!important;min-height:0!important;padding:5px 14px 9px!important;color:#fff!important;font:600 19px system-ui,sans-serif!important;z-index:26;'+CARD_CSS+';'+
      'background-image:linear-gradient(90deg,rgba(63,182,255,0),#3fb6ff 12%,#3fb6ff 88%,rgba(63,182,255,0))!important;background-repeat:no-repeat!important;background-position:left 10px bottom 3px!important;background-size:calc(100% - 20px) 3px!important;filter:drop-shadow(0 2px 4px rgba(63,182,255,.45))}', // V0.7.2: card background like the weather box + neon underline
    '#bike::after{content:"⌄";font-size:16px;margin-left:8px;vertical-align:4px;opacity:.85}',
    // zoom + compass on the left, round
    '.maplibregl-ctrl-bottom-left{left:4px!important}',
    '.maplibregl-ctrl-bottom-left .maplibregl-ctrl-group{background:transparent!important;box-shadow:none!important;border:0!important;display:flex;flex-direction:column;gap:10px;margin-left:8px!important}',
    '.maplibregl-ctrl-bottom-left .maplibregl-ctrl-group button{width:50px!important;height:50px!important;border-radius:50%!important;background-color:rgba(10,22,38,.9)!important;border:2px solid rgba(90,185,255,.75)!important;box-shadow:0 2px 10px rgba(0,0,0,.5)!important;display:flex;align-items:center;justify-content:center}',
    '.maplibregl-ctrl-bottom-left .maplibregl-ctrl-group button+button{border-top:2px solid rgba(90,185,255,.75)!important}',
    '.maplibregl-ctrl-bottom-left .maplibregl-ctrl-group button .maplibregl-ctrl-icon{width:34px;height:34px;filter:none!important;background-size:34px 34px;background-repeat:no-repeat;background-position:center}',
    '.maplibregl-ctrl-bottom-left .maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon{background-image:'+ICON_PLUS+'!important}',
    '.maplibregl-ctrl-bottom-left .maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon{background-image:'+ICON_MINUS+'!important}',
    '.maplibregl-ctrl-bottom-left .maplibregl-ctrl-compass .maplibregl-ctrl-icon{background-image:'+ICON_COMPASS+'!important}',
    '.maplibregl-ctrl-bottom-left .maplibregl-ctrl-compass{order:-1}',
    '@media(max-height:430px){.maplibregl-ctrl-bottom-left .maplibregl-ctrl-group button{width:44px!important;height:44px!important}.maplibregl-ctrl-bottom-left .maplibregl-ctrl-group{gap:7px}}',
    // info panel: transparent cards with icons
    '#right{background:transparent!important;border:0!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;overflow:visible!important;width:clamp(178px,19vw,230px)!important;display:flex;flex-direction:column;gap:6px}',
    '#right section{display:grid;grid-template-columns:36px minmax(0,1fr);column-gap:10px;align-items:center;padding:6px 10px!important;'+CARD_CSS+'}',
    '#right section>*:not(.xj6-ico){grid-column:2;min-width:0}',
    '#right .xj6-ico{grid-column:1;grid-row:1/span 4;width:34px;height:34px;color:#fff;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8))}',
    '#right .xj6-ico svg{width:100%;height:100%;display:block}',
    '#right small{font-size:12px!important;color:#eef4f8!important;line-height:15px}',
    '#right strong{font-size:clamp(17px,2.1vw,24px)!important;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;overflow-wrap:normal!important}',
    '#right strong .xj6-src{font-size:11px;font-weight:600;opacity:.8;margin-left:4px}',
    '#xj6-trend,#xj6-windline{font-size:11px!important;line-height:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    // weather time box: same look as the info cards (V0.7.1)
    '#xj6-clock{display:flex;align-items:center;font:700 17px system-ui,sans-serif!important;color:#fff!important;padding:6px 12px!important;'+CARD_CSS+'}',
    '#xj6-clock.xj6-old{border-color:#ffa53a!important;color:#ffd9a8!important}',
    // compact settings window
    '#settings{inset:auto!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%);width:min(430px,94vw);max-height:92vh;overflow-y:auto!important;padding:12px 16px!important;z-index:200!important;border:1px solid rgba(70,170,255,.55)!important;box-shadow:0 10px 40px rgba(0,0,0,.6)}',
    '#settings h2{font-size:17px;margin:0 0 4px}#settings label{margin:6px 0!important;font-size:13px}#settings .row{gap:8px}#settings .row label{min-width:120px}',
    '#settings input,#settings select{width:100%;padding:6px 8px}#settings p{margin:6px 0}#settings>p:last-child{display:none}',
    '#settings button{width:auto!important;height:auto!important;border-radius:10px!important;padding:8px 14px!important}',
    'body.xj6-settings #mapBtns,body.xj6-settings #xj6-fly,body.xj6-settings #xj6-nav,body.xj6-settings .maplibregl-ctrl-bottom-left,body.xj6-settings #xj6-gps,body.xj6-settings #xj6-rain,body.xj6-settings #xj6-appr{visibility:hidden!important}',
    // trapezoid legend toggle (V0.7.1)
    '#toggle{width:112px!important;min-width:112px!important;height:34px!important;min-height:0!important;padding:0 0 6px!important;line-height:22px!important;font-size:20px!important;color:#bfe6ff!important;border:0!important;border-radius:0!important;box-shadow:none!important;background:'+TOGGLE_BG+' no-repeat center/100% 100%!important;text-shadow:0 0 6px rgba(63,182,255,.9)}',
    // attribution collapsed
    '.maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show) .maplibregl-ctrl-attrib-inner{display:none}',
    // approach panel buttons
    '#xj6-appr-btn{margin-top:6px;border:0;border-radius:8px;padding:6px 10px;font:700 13px system-ui,sans-serif;background:#3fb6ff;color:#08121f;cursor:pointer}'
  ].join('');document.head.append(st)}catch(e){}})();
  // icons in the info cards; the small glyph in front of each label is removed (labels stay, other code finds the boxes by them)
  function infoIcons(){try{const host=$('right');if(!host||host.dataset.xj6Icons)return;const map4=[['Wysokość','alt'],['Temperatura','temp'],['Odległość','dist'],['Czas do celu','time']];
      for(const sec of host.querySelectorAll('section')){const lab=sec.querySelector('small');if(!lab)continue;const t=lab.textContent||'';const hit=map4.find(m=>t.includes(m[0]));if(!hit)continue;
        lab.textContent=t.replace(/^[^A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż]+/,'');const ic=document.createElement('span');ic.className='xj6-ico';ic.setAttribute('aria-hidden','true');ic.innerHTML=SVG_ICON[hit[1]];sec.prepend(ic)}
      host.dataset.xj6Icons='1';setTimeout(placeColumn,50)}catch(e){}}
  function setAlt(m,src){const a=$('alt');if(!a)return;a.innerHTML=Math.round(m)+' m<span class="xj6-src">'+src+'</span>'}
  function topFree(){const b=$('bike');if(!b||!b.getBoundingClientRect)return 44;const r=b.getBoundingClientRect();return r.height?Math.max(44,Math.round(r.bottom)+10):44}
  // attribution: collapsed at start; when its text changes it opens for 1 s; a tap on (i) keeps it open for 15 s
  let attrTimer=null,attrManual=0;
  function attrEl(){return map&&map.getContainer?map.getContainer().querySelector('.maplibregl-ctrl-attrib'):null}
  function attrShow(v){const a=attrEl();if(!a)return;a.classList.toggle('maplibregl-compact-show',v);if(v)a.setAttribute('open','');else a.removeAttribute('open')}
  function attrFlash(){clearTimeout(attrTimer);if(Date.now()<attrManual)return;attrShow(true);attrTimer=setTimeout(()=>{attrTimer=null;attrShow(false)},1000)}
  function attrSetup(){try{const a=attrEl();if(!a||a.dataset.xj6)return;a.dataset.xj6='1';attrShow(false);
      const btn=a.querySelector('.maplibregl-ctrl-attrib-button');if(btn)btn.addEventListener('click',()=>{attrManual=Date.now()+15000;clearTimeout(attrTimer);attrTimer=setTimeout(()=>{attrTimer=null;attrManual=0;attrShow(false)},15000)});
      const inner=a.querySelector('.maplibregl-ctrl-attrib-inner');let lastTxt=inner?inner.textContent:'';
      if(inner&&typeof MutationObserver!=='undefined')new MutationObserver(()=>{const t=inner.textContent;if(t!==lastTxt){lastTxt=t;attrFlash()}}).observe(inner,{childList:true,subtree:true,characterData:true});
      if(typeof MutationObserver!=='undefined')new MutationObserver(()=>{if(a.classList.contains('maplibregl-compact-show')&&Date.now()>=attrManual&&!attrTimer)attrTimer=setTimeout(()=>{attrTimer=null;attrShow(false)},1000)}).observe(a,{attributes:true,attributeFilter:['class','open']})}catch(e){}}
  (function settingsWatch(){try{const s=$('settings');if(!s)return;const upd=()=>document.body.classList.toggle('xj6-settings',!s.hidden);upd();
      if(typeof MutationObserver!=='undefined')new MutationObserver(upd).observe(s,{attributes:true,attributeFilter:['hidden']})}catch(e){}})();
  // one time when radar and temperature were refreshed within 2 minutes of each other
  const WX_SAME_MS=120000;let wxHtml='';
  function wxText(){const r=wxRadarAt?hm(wxRadarAt):(radarOn?'—':'wył.'),t=wxTempAt?hm(wxTempAt):'—';
    if(wxRadarAt&&wxTempAt&&Math.abs(wxRadarAt-wxTempAt)<=WX_SAME_MS)return 'Radar '+hm(Math.max(wxRadarAt,wxTempAt));
    return 'Radar '+r+' • Temp. '+t}
  // ===== V0.7.1: approach route to the start of a loaded route (GPX) and optional way back =====
  // Shown instead of the automatic way back when you have not been on the route yet and are farther than 300 m from it.
  let apprBox=null;
  function needApproach(){if(!route||!last||routeIdx>=0||lastOnIdx>0||route.appr)return false;return hav([last.longitude,last.latitude],route.pts[0])>ROUTE_OFF_M}
  function apprOffer(){if(!needApproach())return false;const d=hav([last.longitude,last.latitude],route.pts[0]);
    navBox.innerHTML='<span style="font-size:30px">⚠</span><div>Poza trasą<div style="font-weight:400;font-size:13px">Do startu trasy '+fmtKm(d)+'</div><button type="button" id="xj6-appr-btn">Wytycz dojazd</button></div>';return true}
  function apprMsg(t){const m=document.getElementById('xj6-appr-msg');if(m)m.textContent=t;layoutBoxes()} // V0.7.3: nav box moves when the panel grows
  // V0.7.3: brouter.de stops long calculations ("thread-priority-watchdog"), so long approaches (over 100 km in a straight line)
  // are calculated in legs of about 70 km, one after another; each leg starts where the previous one really ended on the road
  const LEG_KM=70,LEG_KM_FAST=35,LEG_FROM_KM=100; // V0.7.8: 35 km legs for Najszybsza / Ekonomiczna, 70 km for Kręta
  async function planLegs(from,to,mode,say){const d=hav(from,to)/1000;if(d<=LEG_FROM_KM)return planRoute(from,to,mode,say);
    const n=Math.ceil(d/(mode==='curvy'?LEG_KM:LEG_KM_FAST));let pts=[],man=[],time=0,cur=from;
    for(let k=1;k<=n;k++){const f=k/n,tgt=k===n?to:[from[0]+(to[0]-from[0])*f,from[1]+(to[1]-from[1])*f];
      const leg=await step('odcinek '+k+'/'+n,()=>planRoute(cur,tgt,mode,t=>say('Odcinek '+k+'/'+n+': '+t)));
      const lp=leg.pts.map(p=>[p[0],p[1],Number.isFinite(p[2])?p[2]:NaN]);const off=pts.length?pts.length-1:0;
      man=man.concat(shiftMan(hintsToMan(leg.hints,lp.length),off));pts=pts.length?pts.concat(lp.slice(1)):lp;
      time+=Number.isFinite(leg.time)?leg.time:buildRoute('',lp).total/(ROUTE_AVG_KMH/3.6);const e=lp[lp.length-1];cur=[e[0],e[1]];legPreview(pts,to,k<n)}
    return{pts,time,man}}
  // V0.7.4: legs already calculated are drawn at once (blue line), the rest of the way as a thin dashed line to the target;
  // the map shows the end of the last ready leg. Removed when the whole route is ready or the calculation fails.
  function legPreview(pts,to,more){if(!map||!map.getStyle)return;try{
    const e=pts[pts.length-1],done={type:'Feature',properties:{k:'done'},geometry:{type:'LineString',coordinates:pts.map(p=>[p[0],p[1]])}};
    const rest={type:'Feature',properties:{k:'rest'},geometry:{type:'LineString',coordinates:more?[[e[0],e[1]],[to[0],to[1]]]:[]}};
    const data={type:'FeatureCollection',features:[done,rest]};const src=map.getSource('xj6-legs');
    if(src&&src.setData)src.setData(data);else{map.addSource('xj6-legs',{type:'geojson',data});const before=firstLabelLayer();
      map.addLayer({id:'xj6-legs',type:'line',source:'xj6-legs',filter:['==',['get','k'],'done'],layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#3fb6ff','line-width':['interpolate',['linear'],['zoom'],6,4,12,8],'line-opacity':0.9}},before);
      map.addLayer({id:'xj6-legs-rest',type:'line',source:'xj6-legs',filter:['==',['get','k'],'rest'],paint:{'line-color':'#3fb6ff','line-width':2,'line-dasharray':[2,2],'line-opacity':0.8}},before)}
    if(follow)setFollow(false);legFit(pts)}catch(err){}}
  // V0.7.6: after each leg the map zooms out to show ALL legs calculated so far (leg 1, then 1-2, then 1-3 ...);
  // when the approach reaches the GPX start the whole route is shown (setRoute with fit)
  function legFit(pts){let w=180,s=90,e=-180,n=-90;for(const p of pts){if(p[0]<w)w=p[0];if(p[0]>e)e=p[0];if(p[1]<s)s=p[1];if(p[1]>n)n=p[1]}
    const box=apprBox&&!apprBox.hidden?apprBox.getBoundingClientRect():null,W=window.innerWidth||800,H=window.innerHeight||400;
    const left=Math.min(W*0.45,box?Math.round(box.right)+20:60),right=Math.min(W*0.3,260),top=70,bottom=Math.min(H*0.35,130);
    map.fitBounds([[w,s],[e,n]],{padding:{top,bottom,left,right},pitch:0,bearing:0,duration:800,maxZoom:13})}
  function clearLegPreview(){if(!map)return;try{for(const id of ['xj6-legs-rest','xj6-legs'])if(map.getLayer(id))map.removeLayer(id);if(map.getSource('xj6-legs'))map.removeSource('xj6-legs')}catch(e){}}
  function legMan(res){return res.man||hintsToMan(res.hints,res.pts.length)}
  // step 'go' = approach to the start, step 'back' = way back from the end to where you started
  function apprPanel(v,stepName){if(!apprBox){apprBox=el('div','position:absolute;left:12px;top:56px;z-index:22;width:min(340px,calc(100% - 140px));background:rgba(8,18,32,.92);color:#fff;border:1px solid rgba(63,182,255,.6);border-radius:12px;padding:10px 12px;font:14px system-ui,sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.4)');
      apprBox.id='xj6-appr';apprBox.hidden=true;const host=(map&&map.getContainer&&map.getContainer().parentElement)||document.body;host.append(apprBox)}
    if(!v){apprBox.hidden=true;navUpdate();return}
    const back=stepName==='back';apprBox.dataset.step=back?'back':'go';apprBox.textContent='';
    const head=el('div','display:flex;justify-content:space-between;align-items:center;font-weight:700;margin-bottom:6px',back?'Trasa powrotna':'Dojazd do startu trasy');
    const x=el('button',BTN_CSS+';background:transparent;font-size:18px','✕');x.type='button';x.addEventListener('click',()=>apprPanel(false));head.append(x);
    const txt=el('div','font-size:13px;margin-bottom:4px',back?'Wytyczyć trasę powrotną z końca trasy do miejsca, z którego ruszasz?':'Wybierz rodzaj trasy dojazdowej. Zostanie dodana przed trasą i połączy się z jej startem.');
    const modes=el('div','margin:4px 0');for(const m of ['curvy','fast','eco']){const b=el('button',BTN_CSS,MODE_NAMES[m]);b.type='button';b.dataset.mode=m;b.addEventListener('click',()=>back?runReturn(m):runApproach(m));modes.append(b)}
    if(back){const no=el('button',BTN_CSS+';background:#56645f','Nie');no.type='button';no.addEventListener('click',()=>apprPanel(false));modes.append(no)}
    const msg=el('div','margin-top:6px;font-size:13px;opacity:.9','');msg.id='xj6-appr-msg';
    apprBox.append(head,txt,modes,msg);apprBox.hidden=false;watchPanel(apprBox);if(planPanel)planPanel.hidden=true;if(poiPanel)poiPanel.hidden=true;navUpdate()}
  function shiftMan(list,by){return (list||[]).map(m=>({i:m.i+by,s:m.s,t:m.t}))}
  function routeDur(r){return r.duration||r.total/(ROUTE_AVG_KMH/3.6)}
  async function runApproach(mode){if(planBusy||!route||!last)return;const base=route,from=[last.longitude,last.latitude],to=[base.pts[0][0],base.pts[0][1]];
    planBusy=true;const t0=Date.now();let stage='';const show=()=>{if(stage)apprMsg(stage+' ('+Math.round((Date.now()-t0)/1000)+' s)')};const say=t=>{stage=t;show()};const tick=setInterval(show,1000); // V0.7.7: seconds counter runs all the time
    try{const res=await planLegs(from,to,mode,say);const ap=res.pts.map(p=>[p[0],p[1],Number.isFinite(p[2])?p[2]:NaN]);if(base!==route)return;
      const pts=ap.concat(base.pts.slice(1));const dest=(base.name||'').split('→').pop().trim()||'cel';
      const nr=buildRoute('Dojazd ('+MODE_NAMES[mode]+') + '+(base.name||'trasa').split('→')[0].trim()+' → '+dest,pts);
      nr.man=legMan(res).concat(shiftMan(base.man,ap.length-1));nr.info=base.info;
      nr.duration=(Number.isFinite(res.time)?res.time:buildRoute('',ap).total/(ROUTE_AVG_KMH/3.6))+routeDur(base);
      nr.appr={n:ap.length,home:from};clearLegPreview();await fillElevations(nr);setRoute(nr,true);saveRoute();
      clearInterval(tick);planBusy=false;apprPanel(true,'back');apprMsg('Dojazd dodany: '+fmtKm(buildRoute('',ap).total)+' • cała trasa '+fmtKm(nr.total))}
    catch(e){clearInterval(tick);clearLegPreview();apprMsg('Nie udało się wyznaczyć dojazdu: '+e.message+(/watchdog|killed/i.test(e.message)?' (serwer tras przerwał liczenie – spróbuj Najszybsza albo ponownie za chwilę)':''))}finally{clearInterval(tick);planBusy=false}}
  async function runReturn(mode){if(planBusy||!route||!route.appr)return;const base=route,n=base.pts.length-1,from=[base.pts[n][0],base.pts[n][1]],to=base.appr.home;
    planBusy=true;const t0=Date.now();let stage='';const show=()=>{if(stage)apprMsg(stage+' ('+Math.round((Date.now()-t0)/1000)+' s)')};const say=t=>{stage=t;show()};const tick=setInterval(show,1000); // V0.7.7: seconds counter runs all the time
    try{const res=await planLegs(from,to,mode,say);const rp=res.pts.map(p=>[p[0],p[1],Number.isFinite(p[2])?p[2]:NaN]);if(base!==route)return;
      const nr=buildRoute((base.name||'').split('→')[0].trim()+' + powrót ('+MODE_NAMES[mode]+') → Start',base.pts.concat(rp.slice(1)));
      nr.man=(base.man||[]).concat(shiftMan(legMan(res),n));nr.info=base.info;
      nr.duration=routeDur(base)+(Number.isFinite(res.time)?res.time:buildRoute('',rp).total/(ROUTE_AVG_KMH/3.6));
      nr.appr={n:base.appr.n,home:base.appr.home,back:true};clearLegPreview();await fillElevations(nr);setRoute(nr,false);saveRoute();
      clearInterval(tick);apprMsg('Powrót dodany: '+fmtKm(buildRoute('',rp).total)+' • cała trasa '+fmtKm(nr.total));setTimeout(()=>{if(apprBox&&apprBox.dataset.step==='back')apprPanel(false)},2500)}
    catch(e){clearInterval(tick);clearLegPreview();apprMsg('Nie udało się wyznaczyć powrotu: '+e.message)}finally{clearInterval(tick);planBusy=false}}
  window.XJ6_v070={infoIcons,setAlt,topFree,wxText,attrFlash,attrShow,niceStep,set wxAt(v){wxRadarAt=v[0];wxTempAt=v[1]}};
  window.XJ6_v071={needApproach,apprPanel,runApproach,runReturn,get apprBox(){return apprBox}};
  infoIcons();

  // ===== V0.7.9: natural terrain look (no satellite photo needed) =====
  // Colour by height from the same DEM as the 3D terrain (green lowlands -> darker forest -> rock -> snow on the peaks),
  // OpenStreetMap land cover on top in natural colours (forest, grass, farmland, sand, rock, glacier), stronger hillshade.
  const MODE_KEY2='xj6-pwa-mapmode',MAP_MODES=['map','terrain','sat'];
  let mapMode='map';try{const m=localStorage.getItem(MODE_KEY2);if(MAP_MODES.includes(m))mapMode=m}catch(e){}
  const RELIEF_RAMP=['interpolate',['linear'],['elevation'],-50,'#3f7a3a',0,'#6f9e4a',300,'#5f9440',700,'#467f34',1100,'#3d6e30',1500,'#5d6b3c',1800,'#857f64',2100,'#a39e93',2400,'#d7d7d4',2650,'#ffffff'];
  const LC_COLORS=['match',['get','class'],['wood','forest'],'#2c6127',['grass','meadow','park'],'#86b553',['farmland','farm'],'#a7bf6a',['sand','beach'],'#e3d09b',['rock','bare_rock','scree'],'#9c968c',['ice','glacier'],'#f2f6f8',['wetland','swamp'],'#5c8a58','#7aa64e'];
  let terrainSaved=null;
  function nextMode(){return MAP_MODES[(MAP_MODES.indexOf(mapMode)+1)%3]}
  function modeIcon(m){return m==='terrain'?'⛰':m==='sat'?'🛰':'🗺'}
  function modeTitle(){const n=nextMode();return 'Przełącz na: '+(n==='terrain'?'teren (kolory natury)':n==='sat'?'zdjęcia satelitarne':'mapę')}
  function setPaintSafe(id,k,v){try{map.setPaintProperty(id,k,v)}catch(e){}}
  function applyTerrainLook(on){if(!map||!map.getStyle)return;const layers=map.getStyle().layers||[];
    if(on&&!terrainSaved){terrainSaved=[];
      for(const l of layers){const sl=l['source-layer'];
        const keep=(k)=>{let v;try{v=map.getPaintProperty(l.id,k)}catch(e){}terrainSaved.push([l.id,k,v])};
        if(l.type==='background'){keep('background-color');setPaintSafe(l.id,'background-color','#6f9e4a')}
        else if(l.type==='fill'&&sl==='landcover'){keep('fill-color');keep('fill-opacity');setPaintSafe(l.id,'fill-color',LC_COLORS);setPaintSafe(l.id,'fill-opacity',0.55)}
        else if(l.type==='fill'&&(sl==='park'||(sl==='landuse'&&/park|grass|wood|forest|farm|meadow/.test(l.id)))){keep('fill-color');keep('fill-opacity');setPaintSafe(l.id,'fill-color','#6f9e4a');setPaintSafe(l.id,'fill-opacity',0.35)}
        else if(l.type==='fill'&&sl==='landuse'){keep('fill-opacity');setPaintSafe(l.id,'fill-opacity',0.35)}
        else if(l.type==='fill'&&sl==='water'){keep('fill-color');setPaintSafe(l.id,'fill-color','#3f7fb5')}}
      if(map.getLayer('xj6-hillshade')){for(const k of ['hillshade-exaggeration','hillshade-shadow-color','hillshade-highlight-color'])terrainSaved.push(['xj6-hillshade',k,map.getPaintProperty('xj6-hillshade',k)]);
        setPaintSafe('xj6-hillshade','hillshade-exaggeration',0.8);setPaintSafe('xj6-hillshade','hillshade-shadow-color','#14240f');setPaintSafe('xj6-hillshade','hillshade-highlight-color','#fffbe6')}
      // colour by height: MapLibre 'color-relief' layer (newer MapLibre); if not supported the land cover colours above still apply
      try{if(!map.getLayer('xj6-relief')&&map.getSource('xj6-hill')){const first=layers.find(l=>l.type!=='background');
          map.addLayer({id:'xj6-relief',type:'color-relief',source:'xj6-hill',paint:{'color-relief-color':RELIEF_RAMP,'color-relief-opacity':1}},first?first.id:undefined)}}catch(e){status('Kolory wysokości niedostępne – zostaje kolorowanie terenu')}
    }
    if(!on&&terrainSaved){for(const [id,k,v] of terrainSaved){if(map.getLayer(id))setPaintSafe(id,k,v===undefined?null:v)}terrainSaved=null;
      try{if(map.getLayer('xj6-relief'))map.removeLayer('xj6-relief')}catch(e){}}}
  function setMapMode(m,initial){mapMode=m;try{localStorage.setItem(MODE_KEY2,m)}catch(e){}
    applyTerrainLook(m==='terrain');if(m==='sat'||satOn)setSatellite(m==='sat');
    if(map&&map.getLayer('xj6-radar'))setPaintSafe('xj6-radar','raster-opacity',m==='map'?RADAR_OPACITY:RADAR_SAT_OPACITY);
    const b=document.getElementById('xj6-btn-layers');if(b){b.textContent=modeIcon(nextMode());b.title=modeTitle()}}
  window.XJ6_v079={setMapMode,get mode(){return mapMode},applyTerrainLook};
  function loadMap(){const script=document.createElement('script');script.src='https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.js';script.onload=()=>{const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.css';document.head.append(css);try{
    map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:last?[last.longitude,last.latitude]:[5.304,51.698],zoom:10,maxPitch:75,attributionControl:{compact:true,customAttribution:'Teren © Mapterhorn | Trasy: BRouter | Wyszukiwanie: Photon'}});
    ensureMarker();
    map.on('load',()=>{$('fallback').style.display='none';setTimeout(placeColumn,300);attrSetup();setTimeout(attrSetup,1500);infoIcons();tidyStyle();applyBuildings();addTerrain();startRadar();setTimeout(()=>{if(mapMode!=='map')setMapMode(mapMode,true)},0);if(route){drawRouteOnMap(false);onRouteSet()}});
    map.on('moveend',()=>{clearTimeout(windTimer);windTimer=setTimeout(drawWind,800)});
    map.on('rotate',rotateWind); // V0.6.2: wind arrows keep the true direction when the map turns
    map.on('click',onMapClickForPlan);
    map.on('error',e=>{
      if(e&&(e.sourceId==='xj6-dem'||e.sourceId==='xj6-hill')){if(!terrainFailed){terrainFailed=true;try{map.setTerrain(null)}catch(_){}status('Teren 3D chwilowo niedostępny – mapa działa w 2D')}return}
      if(e&&e.sourceId==='xj6-sat'){satError(e);return}if(e&&e.sourceId==='xj6-radar')return; // a missing radar tile must not hide the map
      if(!map.loaded())$('fallback').style.display='grid'});
    map.on('dragstart',()=>{if(follow)setFollow(false)});
    map.addControl(new maplibregl.NavigationControl({showCompass:true,visualizePitch:false}) /* V0.6.3: compass only turns north, the 3D tilt stays */,'bottom-left');
    // V0.5.8: + / - buttons lifted above the elevation panel, so they do not cover the GPS coordinates
    placeZoomButtons();window.addEventListener&&window.addEventListener('resize',placeZoomButtons);setTimeout(placeZoomButtons,600);attrSetup()
  }catch(e){status('Mapa online niedostępna: '+e.message)}};script.onerror=()=>status('Mapa online zablokowana przez sieć. GPS pozostaje aktywny.');document.head.append(script)}
  loadMap();if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});})();

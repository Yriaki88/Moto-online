(()=>{'use strict';const $=id=>document.getElementById(id);const defaults={name:'Yamaha XJ6',fuel:5,tank:17.3,reserve:3,alerts:'all'};let cfg={...defaults};try{const s=JSON.parse(localStorage.getItem('xj6-pwa-config')||'null');if(s&&typeof s==='object')cfg={...cfg,...s}}catch(e){}let open=true,timer=null,map=null,last=null,marker=null,pinEl=null;const status=s=>$('status').textContent=s;function bar(v){open=v;$('weather').hidden=!v;$('top').classList.toggle('expanded',v);$('toggle').textContent=v?'⌃':'⌄';$('bike').style.opacity=v?'1':'.6'; /* V0.5.9: collapsed bike name 40% more visible (was .2) */clearTimeout(timer);if(v)timer=setTimeout(()=>bar(false),5000)}$('toggle').addEventListener('click',()=>bar(!open));$('bike').addEventListener('click',()=>{$('settings').hidden=false;$('name').value=cfg.name;$('fuel').value=cfg.fuel;$('tank').value=cfg.tank;$('reserve').value=cfg.reserve;$('alerts').value=cfg.alerts;calc()});$('close').addEventListener('click',()=>{$('settings').hidden=true});function calc(){const f=Number($('fuel').value),t=Number($('tank').value),r=Number($('reserve').value);$('range').textContent=Number.isFinite(f)&&f>0&&Number.isFinite(t)&&Number.isFinite(r)&&r<t?'Bezpieczny zasięg: '+Math.round((t-r)/f*100)+' km':'Sprawdź wartości paliwa'}['fuel','tank','reserve'].forEach(k=>$(k).addEventListener('input',calc));$('save').addEventListener('click',()=>{const n=$('name').value.trim(),f=Number($('fuel').value),t=Number($('tank').value),r=Number($('reserve').value);if(!n||!Number.isFinite(f)||f<.5||f>30||!Number.isFinite(t)||t<1||t>80||!Number.isFinite(r)||r<0||r>=t){alert('Sprawdź nazwę i dane paliwa.');return}cfg={name:n,fuel:f,tank:t,reserve:r,alerts:$('alerts').value};try{localStorage.setItem('xj6-pwa-config',JSON.stringify(cfg))}catch(e){alert('Przeglądarka zablokowała zapis ustawień.')}$('bike').textContent=cfg.name;$('settings').hidden=true});$('bike').textContent=cfg.name;bar(true);
  // V0.5.10: GPS coordinates in an own box fixed at the top, right of the centre toggle (the page box could not be moved by style);
  // the original status box is hidden and its text is copied into the new box
  (function moveStatus(){try{const st=$('status');if(!st)return;
    const box=document.createElement('div');box.id='xj6-gps';
    box.style.cssText='position:fixed;top:6px;left:calc(50% + 44px);z-index:40;max-width:calc(50% - 240px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:600 12px system-ui,sans-serif;color:#fff;background:rgba(16,41,34,.72);border-radius:8px;padding:4px 8px;pointer-events:none';
    document.body.append(box);
    const copy=()=>{box.textContent=st.textContent;box.hidden=!st.textContent};copy();
    if(typeof MutationObserver!=='undefined')new MutationObserver(copy).observe(st,{childList:true,characterData:true,subtree:true});
    st.style.display='none';const p=st.parentElement;if(p&&p!==document.body&&p.children&&p.children.length===1)p.style.display='none'}catch(e){}})();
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
  let fuelMarkers=[],fuelLimitIdx=-1; // V0.6.1: declared early - the profile drawing uses it while a saved route is loaded at start-up
  let routeIdx=-1; // index of the route point nearest to the current GPS position (-1 = off route / unknown)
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
  function drawProfile(){ensurePanels();if(!profileHost)return;
    if(!route){if(profileCanvas){profileCanvas.remove();profileCanvas=null}if(profileInfo){profileInfo.remove();profileInfo=null}for(const k of ['background','borderRadius','padding','color'])profileHost.style[k]='';profileHost.textContent=profileOrig;return}
    if(!profileCanvas){profileHost.textContent='';profileHost.style.background='rgba(16,41,34,.72)';profileHost.style.borderRadius='10px';profileHost.style.padding='4px 8px';profileHost.style.color='#fff';
      profileInfo=document.createElement('div');profileInfo.style.cssText='font-size:13px;line-height:18px;font-weight:600;color:#fff';
      profileCanvas=document.createElement('canvas');profileCanvas.id='xj6-profile';profileCanvas.style.cssText='display:block;width:100%;height:64px';profileHost.append(profileInfo,profileCanvas)}
    profileInfo.textContent=(route.name?route.name+' • ':'')+fmtKm(route.total)+' • ↑ '+(route.ascent||0)+' m • '+(Number.isFinite(route.min)?Math.round(route.min)+'–'+Math.round(route.max)+' m n.p.m.':'brak wysokości')+(route.info?' • '+route.info:'');
    const W=Math.max(200,Math.round(profileCanvas.clientWidth||profileHost.clientWidth||600)),H=64,dpr=(typeof window!=='undefined'&&window.devicePixelRatio)||1;
    profileCanvas.width=W*dpr;profileCanvas.height=H*dpr;const ctx=profileCanvas.getContext&&profileCanvas.getContext('2d');if(!ctx||!Number.isFinite(route.min))return;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);const pad=4,span=Math.max(1,route.max-route.min);
    const L=44,PW=W-L-14; // V0.6.0: left margin for the height scale, right margin for the finish flag
    const X=i=>L+(route.total>0?route.cum[i]/route.total*PW:0),Y=e=>H-pad-(e-route.min)/span*(H-2*pad);
    const step=Math.max(1,Math.floor(route.pts.length/W));const grad=ctx.createLinearGradient(0,0,W,0);let lastG=-1;
    ctx.beginPath();ctx.moveTo(L,H);
    for(let i=0;i<route.pts.length;i+=step){const x=X(i);ctx.lineTo(x,Y(route.pts[i][2]));const g=x/W;if(g>lastG&&g<=1){grad.addColorStop(g,elevColor(elevT(route,route.pts[i][2])));lastG=g}}
    const n=route.pts.length-1;ctx.lineTo(L+PW,Y(route.pts[n][2]));ctx.lineTo(L+PW,H);ctx.closePath();
    if(lastG<1)grad.addColorStop(1,elevColor(elevT(route,route.pts[n][2])));ctx.fillStyle=grad;ctx.fill();
    if(routeIdx>=0){const x=X(routeIdx);ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke()}
    // V0.6.0: scale (max / min), start circle, finish flag, current position dot, end of fuel range
    ctx.fillStyle='#fff';ctx.font='600 10px system-ui,sans-serif';ctx.textBaseline='top';ctx.fillText(Math.round(route.max)+' m',2,1);ctx.textBaseline='bottom';ctx.fillText(Math.round(route.min)+' m',2,H-1);
    ctx.strokeStyle='rgba(255,255,255,.25)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(L,Y(route.max)+.5);ctx.lineTo(L+PW,Y(route.max)+.5);ctx.moveTo(L,Y(route.min)-.5);ctx.lineTo(L+PW,Y(route.min)-.5);ctx.stroke();
    ctx.fillStyle='#fff';ctx.strokeStyle='#102922';ctx.lineWidth=2;ctx.beginPath();ctx.arc(X(0),Y(route.pts[0][2]),4,0,7);ctx.fill();ctx.stroke();
    ctx.font='14px system-ui';ctx.textBaseline='bottom';ctx.fillText('🏁',L+PW-2,Math.max(16,Y(route.pts[n][2])));
    if(routeIdx>=0){ctx.fillStyle='#4fc3ff';ctx.beginPath();ctx.arc(X(routeIdx),Y(route.pts[routeIdx][2]),5,0,7);ctx.fill();ctx.strokeStyle='#fff';ctx.stroke()}
    if(fuelLimitIdx>0){const x=X(fuelLimitIdx);ctx.strokeStyle='#ff6b5a';ctx.setLineDash&&ctx.setLineDash([4,3]);ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();ctx.setLineDash&&ctx.setLineDash([]);ctx.fillStyle='#ff6b5a';ctx.font='12px system-ui';ctx.textBaseline='top';ctx.fillText('⛽',x+2,1)}}
  // Nearest route point to the GPS position; off route if farther than ROUTE_OFF_M
  function routeProgress(c){if(!route)return;const me=[c.longitude,c.latitude];let best=-1,bd=Infinity;
    for(let i=0;i<route.pts.length;i++){const d=hav(me,route.pts[i]);if(d<bd){bd=d;best=i}}
    const idx=bd<=ROUTE_OFF_M?best:-1;if(idx!==routeIdx){routeIdx=idx;drawProfile()}updateRouteFields()}
  function saveRoute(){try{localStorage.setItem(ROUTE_KEY,JSON.stringify({name:route.name,info:route.info||null,duration:route.duration||null,man:route.man||null,pts:route.pts.map(p=>[+p[0].toFixed(6),+p[1].toFixed(6),Number.isFinite(p[2])?Math.round(p[2]*10)/10:null])}))}catch(e){status('Trasa wczytana, ale za duża do zapamiętania po zamknięciu aplikacji')}}
  function setRoute(r,fit){route=r;routeIdx=-1;elevStats(route);drawRouteOnMap(fit);drawProfile();updateRouteFields();if(last)routeProgress(last);updateRouteButtons();onRouteSet()}
  function clearRoute(){route=null;removeAlts();clearFuel();destFlag();showRain(null);routeIdx=-1;try{localStorage.removeItem(ROUTE_KEY)}catch(e){}removeRouteFromMap();drawProfile();updateRouteFields();updateRouteButtons()}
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
    const r=buildRoute(s.name||'',s.pts.map(p=>[p[0],p[1],p[2]==null?NaN:p[2]]));if(s.duration)r.duration=s.duration;if(s.info)r.info=s.info;if(Array.isArray(s.man))r.man=s.man;route=r;elevStats(route)}catch(e){}}
  loadSavedRoute();addRouteButtons();drawProfile();updateRouteFields();
  window.XJ6_route={parseGpx,buildRoute,elevStats,gradientExpr,importGpxText,get route(){return route},get idx(){return routeIdx}}; // exposed for testing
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
  // Curvature score: total heading change per km, counting only real bends (10°..150° over 25 m steps; ignores noise and junction U-turns)
  function bearing(a,b){const r=Math.PI/180,y=Math.sin((b[0]-a[0])*r)*Math.cos(b[1]*r),x=Math.cos(a[1]*r)*Math.sin(b[1]*r)-Math.sin(a[1]*r)*Math.cos(b[1]*r)*Math.cos((b[0]-a[0])*r);return Math.atan2(y,x)/r}
  function resample(pts,step){const out=[pts[0]];let acc=0;for(let i=1;i<pts.length;i++){const d=hav(pts[i-1],pts[i]);acc+=d;if(acc>=step){out.push(pts[i]);acc=0}}if(out[out.length-1]!==pts[pts.length-1])out.push(pts[pts.length-1]);return out}
  function curvature(pts){if(!pts||pts.length<3)return 0;const p=resample(pts,25);let turn=0,len=0;
    for(let i=1;i<p.length;i++)len+=hav(p[i-1],p[i]);
    for(let i=2;i<p.length;i++){let d=Math.abs(bearing(p[i-1],p[i])-bearing(p[i-2],p[i-1]));if(d>180)d=360-d;if(d>=10&&d<=150)turn+=d}
    return len>0?turn/(len/1000):0}
  // fetch with a time limit, so a slow server never leaves the planner waiting forever
  // V0.5.7: the request also stops when the overall curvy time limit (planDeadline) is reached
  async function fetchT(url,opt){const left=planDeadline?planDeadline-Date.now():Infinity;
    if(left<1000)throw new Error('limit czasu krętej trasy ('+Math.round(CURVY_BUDGET_MS/1000)+' s) wyczerpany');
    const ms=Math.min(ROUTER_TIMEOUT_MS,left),byBudget=ms<ROUTER_TIMEOUT_MS;
    const c=typeof AbortController!=='undefined'?new AbortController():null;const t=c?setTimeout(()=>c.abort(),ms):null;
    try{return await fetch(url,Object.assign({},opt||{},c?{signal:c.signal}:{}))}
    catch(e){throw new Error(e&&e.name==='AbortError'?(byBudget?'limit czasu krętej trasy ('+Math.round(CURVY_BUDGET_MS/1000)+' s) wyczerpany':'serwer nie odpowiedział w '+Math.round(ROUTER_TIMEOUT_MS/1000)+' s'):(e&&e.message)||'błąd sieci')}
    finally{if(t)clearTimeout(t)}}
  async function uploadCurvyProfile(){if(curvyProfileId)return curvyProfileId;
    const r=await fetchT(BROUTER+'/profile',{method:'POST',body:CURVY_PROFILE});const txt=await r.text();if(!r.ok)throw new Error('HTTP '+r.status+' '+txt.slice(0,80));
    let j;try{j=JSON.parse(txt)}catch(e){throw new Error(txt.slice(0,80))}if(!j||!j.profileid||j.error)throw new Error(String(j&&j.error||'brak id').slice(0,80));curvyProfileId=j.profileid;return curvyProfileId}
  // One BRouter request -> {pts:[[lon,lat,ele]], length m, time s}
  // V0.5.4: brouter.de stops older requests from the same user when a new one arrives ("killed by thread-priority-watchdog"),
  // so requests now go one after another, with up to 2 retries after a short pause when the server stops one.
  const ROUTER_RETRIES=2,ROUTER_RETRY_MS=1500;
  // V0.5.5: run one step and prefix its error with the step name, so the message shows where it failed
  async function step(name,fn){try{return await fn()}catch(e){throw new Error(name+': '+((e&&e.message)||'błąd'))}}
  async function brouter(from,to,profile,alt){for(let a=0;;a++){try{return await brouterOnce(from,to,profile,alt)}
    catch(e){if(a<ROUTER_RETRIES&&/watchdog|killed/i.test(e.message||'')){await new Promise(r=>setTimeout(r,ROUTER_RETRY_MS));continue}throw e}}}
  async function brouterOnce(from,to,profile,alt){const url=BROUTER+'?lonlats='+from[0].toFixed(6)+','+from[1].toFixed(6)+'|'+to[0].toFixed(6)+','+to[1].toFixed(6)+'&profile='+encodeURIComponent(profile)+'&alternativeidx='+(alt||0)+'&format=geojson&timode=1';
    const r=await fetchT(url);const txt=await r.text();if(!r.ok)throw new Error(txt.slice(0,120)||('HTTP '+r.status));
    let j;try{j=JSON.parse(txt)}catch(e){throw new Error(txt.slice(0,120))}const f=j.features&&j.features[0];if(!f||!f.geometry||!f.geometry.coordinates)throw new Error('brak trasy');
    const pts=f.geometry.coordinates.map(c=>[c[0],c[1],Number.isFinite(c[2])?c[2]:NaN]);const pr=f.properties||{};
    return{pts,length:Number(pr['track-length'])||NaN,time:Number(pr['total-time'])||NaN,profile,alt,hints:Array.isArray(pr.voicehints)?pr.voicehints:null}}
  // All alternatives of one profile, one after another; failed alternatives are skipped, the last error is kept for the message
  // V0.5.5: long routes (straight line above LONG_ROUTE_KM) use only the first LONG_ROUTE_ALTS variants
  let lastAltError='',lastAltRaw='',serverSlow=false; // serverSlow: a variant hit the time limit -> do not queue more long requests
  function altList(from,to){return hav(from,to)/1000>LONG_ROUTE_KM?CURVY_ALTS.slice(0,LONG_ROUTE_ALTS):CURVY_ALTS}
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
    const credit=el('div','margin-top:6px;font-size:11px;opacity:.7','Trasy: BRouter (brouter.de) • Wyszukiwanie: Photon (komoot) • © OpenStreetMap');
    planPanel.append(head,row,results,pick,dest,modes,msg,credit); // V0.5.8: no separate 'Wyznacz trasę' button, the mode buttons start the calculation
    let searchSeq=0,typeTimer=null;
    const doSearch=async()=>{const t=q.value.trim();clearTimeout(typeTimer);if(!t){results.textContent='';return}const my=++searchSeq;results.textContent='Szukam…';
      try{const list=await geocode(t);if(my!==searchSeq)return;results.textContent='';if(!list.length){results.textContent='Nic nie znaleziono';return}
        for(const it of list){const b=el('button',BTN_CSS+';display:block;width:100%;text-align:left;font-weight:400;background:#1f3a32',it.name);b.type='button';b.addEventListener('click',()=>{setDest([it.lon,it.lat],it.short);results.textContent='';q.value=it.short;planMsg('Wybierz rodzaj trasy: Kręta, Najszybsza lub Ekonomiczna')});results.append(b)}}
      catch(e){if(my!==searchSeq||(e&&e.name==='AbortError'))return;results.textContent='Wyszukiwanie niedostępne: '+e.message}};
    go.addEventListener('click',doSearch);q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();doSearch()}});
    // suggestions while typing (after a short pause, from 3 letters)
    q.addEventListener('input',()=>{clearTimeout(typeTimer);if(q.value.trim().length<SUGGEST_MIN_CHARS){searchSeq++;results.textContent='';return}typeTimer=setTimeout(doSearch,SUGGEST_DELAY_MS)});
    pick.addEventListener('click',()=>{pickOnMap=true;planPanel.hidden=true;status('Dotknij mapy w miejscu celu')});
    const host=(map&&map.getContainer&&map.getContainer().parentElement)||document.body;host.append(planPanel);paintModes();return planPanel}
  function paintModes(){if(!planPanel)return;for(const b of planPanel.querySelectorAll('#xj6-plan-modes button')){const on=b.dataset.mode===planMode;b.style.background=on?'#75b6a0':'#2c4a40';b.style.color=on?'#102922':'#fff'}}
  function setDest(lonlat,name){planDest={lonlat,name:name||(lonlat[1].toFixed(4)+', '+lonlat[0].toFixed(4))};const d=document.getElementById('xj6-plan-dest');if(d)d.textContent='Cel: '+planDest.name}
  function showPlanner(v){buildPlanner();planPanel.hidden=!v;if(!v)pickOnMap=false;navUpdate()}
  function planMsg(t){const m=document.getElementById('xj6-plan-msg');if(m)m.textContent=t}
  async function runPlan(){if(planBusy)return;if(!planDest){planMsg('Najpierw wybierz cel');return}
    let from;if(last)from=[last.longitude,last.latitude];else if(map){const c=map.getCenter();from=[c.lng,c.lat]}else{planMsg('Brak pozycji startowej');return}
    planBusy=true;const go=document.getElementById('xj6-plan-go');if(go)go.disabled=true;const t0=Date.now();let stage='';
    const secs=()=>Math.round((Date.now()-t0)/1000);
    const say=t=>{stage=t;planMsg(t+' ('+secs()+' s)')};const tick=setInterval(()=>{if(stage)planMsg(stage+' ('+secs()+' s)')},1000);
    try{removeAlts();clearChoices();const res=await planRoute(from,planDest.lonlat,planMode,say);const mode=planMode,destName=planDest.name;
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
  window.XJ6_plan={resetProfile(){curvyProfileId=null},curvature,planRoute,geocode,setDest,runPlan,CURVY_PROFILE,get mode(){return planMode},set mode(m){planMode=m}}; // exposed for testing
  // ---- Precipitation radar (V0.3.1 legend colors, V0.3.4: 50% more transparent, V0.3.5: below roads/buildings/names) ----
  // RainViewer public API: free for personal use, no key, max zoom 7, new frame every 10 min on their side
  const RADAR_API='https://api.rainviewer.com/public/weather-maps.json',RADAR_REFRESH_MS=60000,RADAR_OPACITY=0.375; // V0.3.1 used 0.75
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
  // Custom tile protocol: downloads the RainViewer tile and returns a recolored PNG
  let protocolReady=false;
  function registerRadarProtocol(){if(protocolReady||typeof maplibregl==='undefined'||!maplibregl.addProtocol)return;
    maplibregl.addProtocol('xj6radar',async(params,abort)=>{
      const resp=await fetch(params.url.replace('xj6radar://','https://'),{signal:abort&&abort.signal});
      if(!resp.ok)throw new Error('radar tile '+resp.status);
      const bmp=await createImageBitmap(await resp.blob());const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0);
      const img=ctx.getImageData(0,0,c.width,c.height);recolorPixels(img.data);ctx.putImageData(img,0,0);
      const blob=await new Promise(res=>c.toBlob(res,'image/png'));return{data:await blob.arrayBuffer()}});
    protocolReady=true}
  // smooth=0 keeps exact table colors so classification stays reliable; snow=1 separates snow
  function radarTileUrl(host,path){const base=protocolReady?host.replace('https://','xj6radar://'):host;return base+path+'/256/{z}/{x}/{y}/2/0_1.png'}
  function fmtTime(unix){const d=new Date(unix*1000);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
  async function refreshRadar(){if(!map||!radarOn)return;try{
    const r=await fetch(RADAR_API,{cache:'no-store'});if(!r.ok)throw new Error('HTTP '+r.status);
    const data=await r.json();const frames=(data.radar&&data.radar.past)||[];if(!frames.length)throw new Error('brak klatek');
    radarData=data;const f=frames[frames.length-1];$('radarTime').textContent='Radar: '+fmtTime(f.time);
    if(f.path===radarPath)return;radarPath=f.path;const url=radarTileUrl(data.host,f.path);
    const src=map.getSource('xj6-radar');
    if(src&&src.setTiles){src.setTiles([url])}else{
      if(map.getLayer('xj6-radar'))map.removeLayer('xj6-radar');if(src)map.removeSource('xj6-radar');
      map.addSource('xj6-radar',{type:'raster',tiles:[url],tileSize:256,maxzoom:7,attribution:'Radar © <a href="https://www.rainviewer.com/" target="_blank">RainViewer</a>'});
      map.addLayer({id:'xj6-radar',type:'raster',source:'xj6-radar',paint:{'raster-opacity':RADAR_OPACITY,'raster-fade-duration':300,'raster-resampling':'nearest'}},radarBeforeLayer())}
  }catch(e){$('radarTime').textContent='Radar: niedostępny'}}
  function startRadar(){registerRadarProtocol();clearInterval(radarTimer);if(!radarOn)return;refreshRadar();radarTimer=setInterval(()=>{if(!document.hidden)refreshRadar()},RADAR_REFRESH_MS)}
  function setRadar(v){radarOn=v;try{localStorage.setItem('xj6-pwa-radar',v?'1':'0')}catch(e){}updateRadarButton();
    if(map&&map.getLayer('xj6-radar'))map.setLayoutProperty('xj6-radar','visibility',v?'visible':'none');
    if(v){startRadar()}else{clearInterval(radarTimer);$('radarTime').textContent='Radar: wyłączony'}}
  $('btnRadar').addEventListener('click',()=>setRadar(!radarOn));
  document.addEventListener&&document.addEventListener('visibilitychange',()=>{if(!document.hidden&&radarOn)refreshRadar()});
  if(!radarOn)$('radarTime').textContent='Radar: wyłączony';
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
  function navUpdate(){if(!navBox)navBox=fixedBox('xj6-nav','position:fixed;left:12px;top:44px;z-index:25;min-width:180px;max-width:320px;background:rgba(16,41,34,.85);color:#fff;border:1px solid rgba(120,200,255,.5);border-radius:12px;padding:8px 12px;font:600 15px system-ui,sans-serif;display:flex;gap:10px;align-items:center');
    if(!route||planPanel&&!planPanel.hidden){navBox.hidden=true;navBox.style.display='none';return}
    navBox.hidden=false;navBox.style.display='flex';
    const dest=(route.name||'').split('→').pop().trim();
    if(routeIdx<0){navBox.innerHTML='<span style="font-size:30px">⚠</span><div>Poza trasą<div style="font-weight:400;font-size:13px">Wróć na kolorową linię</div></div>';return}
    const m=(route.man||[]).find(x=>x.i>routeIdx);
    const d=m?route.cum[m.i]-route.cum[routeIdx]:route.total-route.cum[routeIdx];
    const sym=m?m.s:'🏁',txt=m?m.t:'cel: '+dest;
    navBox.innerHTML='<span style="font-size:34px;line-height:34px">'+sym+'</span><div><div style="font-size:22px">'+fmtKm(d)+'</div><div style="font-weight:400;font-size:13px">'+txt+(m&&dest?' • '+dest:'')+'</div></div>'}
  // ---- 3) Climb trend next to the altitude: height change over the next 5 km of the route ----
  let trendEl=null;
  function trendUpdate(){const a=$('alt');if(!a)return;if(!trendEl){trendEl=document.createElement('div');trendEl.id='xj6-trend';trendEl.style.cssText='font-size:12px;font-weight:600;opacity:.9';a.after&&a.after(trendEl)}
    if(!route||routeIdx<0||!Number.isFinite(route.pts[routeIdx][2])){trendEl.textContent='';return}
    let j=routeIdx;while(j<route.pts.length-1&&route.cum[j]-route.cum[routeIdx]<5000)j++;
    const dh=route.pts[j][2]-route.pts[routeIdx][2],km=(route.cum[j]-route.cum[routeIdx])/1000;if(km<0.5){trendEl.textContent='';return}
    trendEl.textContent=(dh>=0?'↑ +':'↓ ')+Math.round(dh)+' m / '+(km>=4.5?5:km.toFixed(1).replace('.',','))+' km';trendEl.style.color=dh>=30?'#7dff9a':dh<=-30?'#8fd0ff':'#fff'}
  // ---- 2) Precipitation ahead on the route (RainViewer radar / nowcast frames) ----
  const RAIN_LOOK_MIN=15,RAIN_STEP_M=1000,RAIN_CHECK_MS=120000,RAIN_Z=7;
  let radarData=null,rainLast=0,rainBusy=false,rainBox=null;const rainTiles=new Map();
  const RAIN_NAMES=['mżawka','lekki deszcz','silny deszcz','intensywny deszcz','śnieg','intensywny śnieg'];
  function rainMinClass(){const a=String(cfg.alerts||'all').toLowerCase();if(/off|none|brak|wy/.test(a))return 99;if(/heavy|strong|silne|intens/.test(a))return 2;return 0}
  async function rainTile(path,x,y){const k=path+'/'+x+'/'+y;if(rainTiles.has(k))return rainTiles.get(k);
    const r=await fetch(radarData.host+path+'/256/'+RAIN_Z+'/'+x+'/'+y+'/2/0_1.png');if(!r.ok)throw new Error('radar '+r.status);
    const bmp=await createImageBitmap(await r.blob());const c=document.createElement('canvas');c.width=bmp.width;c.height=bmp.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0);
    if(rainTiles.size>40)rainTiles.delete(rainTiles.keys().next().value);rainTiles.set(k,ctx);return ctx}
  function frameFor(tsec){const fr=[...((radarData.radar&&radarData.radar.past)||[]),...((radarData.radar&&radarData.radar.nowcast)||[])];let best=null;
    for(const f of fr)if(!best||Math.abs(f.time-tsec)<Math.abs(best.time-tsec))best=f;return best}
  async function rainCheck(force){if(rainBusy||!route||routeIdx<0||!radarData||!radarOn)return;const now=Date.now();if(!force&&now-rainLast<RAIN_CHECK_MS)return;
    const minC=rainMinClass();if(minC>5){showRain(null);return}rainBusy=true;rainLast=now;
    try{const v=riderSpeed(),maxD=v*RAIN_LOOK_MIN*60,c0=route.cum[routeIdx];let hit=null;
      for(let i=routeIdx,nextD=0;i<route.pts.length;i++){const d=route.cum[i]-c0;if(d>maxD)break;if(d<nextD)continue;nextD=d+RAIN_STEP_M;
        const eta=d/v,f=frameFor(now/1000+eta);if(!f)break;const p=route.pts[i];const n=2**RAIN_Z,latR=p[1]*Math.PI/180;
        const xf=(p[0]+180)/360*n,yf=(1-Math.log(Math.tan(latR)+1/Math.cos(latR))/Math.PI)/2*n,tx=Math.floor(xf),ty=Math.floor(yf);
        const ctx=await rainTile(f.path,tx,ty);const px=ctx.getImageData(Math.min(255,Math.floor((xf-tx)*256)),Math.min(255,Math.floor((yf-ty)*256)),1,1).data;
        if(px[3]<8)continue;const cls=classifyRGB(px[0],px[1],px[2]);if(cls>=0&&(cls>=minC||(cls>=4&&minC<99))){hit={d,eta,cls};break}}
      showRain(hit)}catch(e){}finally{rainBusy=false}}
  function showRain(hit){if(!rainBox)rainBox=fixedBox('xj6-rain','position:fixed;left:50%;transform:translateX(-50%);top:40px;z-index:45;padding:8px 14px;border-radius:12px;font:700 15px system-ui,sans-serif;color:#102922;box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none');
    if(!hit){rainBox.style.display='none';return}const strong=hit.cls===3||hit.cls===5||hit.cls===2;
    rainBox.style.display='block';rainBox.style.background=strong?'#ff6b5a':'#ffd83d';
    const wasHidden=rainBox.dataset.on!=='1';rainBox.dataset.on='1';
    rainBox.textContent='☔ '+RAIN_NAMES[hit.cls]+(hit.d<500?' – jesteś w strefie opadów':' za ~'+Math.max(1,Math.round(hit.eta/60))+' min ('+fmtKm(hit.d)+')');
    if(wasHidden&&navigator.vibrate)try{navigator.vibrate([200,100,200])}catch(e){}}
  // ---- 4) Fuel range on the route + fuel stations near the end of the safe range ----
  function safeRangeM(){const f=Number(cfg.fuel),t=Number(cfg.tank),r=Number(cfg.reserve);return f>0&&t>r?(t-r)/f*100*1000:Infinity}
  function clearFuel(){for(const m of fuelMarkers)try{m.remove()}catch(e){}fuelMarkers=[];fuelLimitIdx=-1}
  async function fuelPlan(){clearFuel();if(!route)return;const R=safeRangeM();if(!(R<route.total))return;   // assumes a full tank at the route start
    fuelLimitIdx=route.cum.findIndex(c=>c>=R);drawProfile();
    // search around 85% of the safe range, so a station is reached before the reserve
    const k=route.cum.findIndex(c=>c>=R*0.85),p=route.pts[Math.max(0,k)];
    if(map&&typeof maplibregl!=='undefined'){const e=document.createElement('div');e.textContent='⛽✕';e.title='Koniec bezpiecznego zasięgu';e.style.cssText='font:700 14px system-ui;background:#ff6b5a;color:#fff;border-radius:8px;padding:2px 6px;border:2px solid #fff';
      const q=route.pts[fuelLimitIdx];fuelMarkers.push(new maplibregl.Marker({element:e}).setLngLat([q[0],q[1]]).addTo(map))}
    for(const rad of [8000,20000]){try{
      const ql='[out:json][timeout:20];node[amenity=fuel](around:'+rad+','+p[1].toFixed(5)+','+p[0].toFixed(5)+');out 8;';
      const r=await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(ql));if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();
      const st=(j.elements||[]).filter(x=>Number.isFinite(x.lat));if(!st.length)continue;
      if(map&&typeof maplibregl!=='undefined')for(const s of st){const e=document.createElement('div');e.textContent='⛽';e.title=(s.tags&&(s.tags.brand||s.tags.name))||'Stacja paliw';
        e.style.cssText='font-size:18px;background:#fff;border-radius:50%;width:28px;height:28px;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 4px rgba(0,0,0,.4)';
        fuelMarkers.push(new maplibregl.Marker({element:e}).setLngLat([s.lon,s.lat]).addTo(map))}
      status('Paliwo: zasięg '+fmtKm(R)+' – '+st.length+' stacji przed końcem zasięgu');return}catch(e){status('Paliwo: nie udało się pobrać stacji ('+e.message+')');return}}
    status('Paliwo: zasięg '+fmtKm(R)+' – brak stacji w promieniu 20 km od punktu tankowania')}
  // ---- 5) Clock, destination flag, map / satellite layers ----
  let clockBox=null,destMarker=null,satOn=false;
  function clockTick(){if(!clockBox)clockBox=fixedBox('xj6-clock','position:fixed;top:6px;right:12px;z-index:40;font:700 15px system-ui,sans-serif;color:#fff;background:rgba(16,41,34,.72);border-radius:8px;padding:3px 9px;pointer-events:none');
    const d=new Date();clockBox.textContent=[d.getHours(),d.getMinutes(),d.getSeconds()].map(v=>String(v).padStart(2,'0')).join(':')}
  function destFlag(){try{if(destMarker){destMarker.remove();destMarker=null}if(!route||!map||typeof maplibregl==='undefined')return;
    const q=route.pts[route.pts.length-1],name=(route.name||'').split('→').pop().trim();const e=document.createElement('div');
    e.innerHTML='<span style="font-size:22px">🏁</span>'+(name?'<span style="font:700 13px system-ui;color:#fff;background:rgba(16,41,34,.85);border-radius:6px;padding:1px 6px;margin-left:2px">'+name.replace(/[<>&]/g,'')+'</span>':'');
    e.style.cssText='display:flex;align-items:center;transform:translate(10px,-14px)';destMarker=new maplibregl.Marker({element:e}).setLngLat([q[0],q[1]]).addTo(map)}catch(e){}}
  // Satellite: EOX Sentinel-2 cloudless mosaic (free, attribution required), drawn under roads and names
  function setSatellite(v){satOn=v;if(!map)return;try{
    if(v&&!map.getSource('xj6-sat')){map.addSource('xj6-sat',{type:'raster',tiles:['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg'],tileSize:256,maxzoom:15,attribution:'Sentinel-2 cloudless © EOX'});
      map.addLayer({id:'xj6-sat',type:'raster',source:'xj6-sat',paint:{'raster-opacity':0.9}},radarBeforeLayer())}
    if(map.getLayer('xj6-sat'))map.setLayoutProperty('xj6-sat','visibility',v?'visible':'none')}catch(e){status('Satelita niedostępny: '+e.message)}}
  // ---- 6) Wind: grid of arrows on the visible map (Open-Meteo, several points in one request) ----
  let windOn=false,windMarkers=[],windKey='',windTimer=null;
  function clearWind(){for(const m of windMarkers)try{m.remove()}catch(e){}windMarkers=[];windKey=''}
  async function drawWind(){if(!windOn||!map||typeof maplibregl==='undefined')return;const b=map.getBounds();const W=b.getWest(),E=b.getEast(),S=b.getSouth(),N=b.getNorth();
    const key=[W,E,S,N].map(v=>v.toFixed(2)).join(',')+'|'+Math.floor(Date.now()/600000);if(key===windKey)return;
    const lats=[],lons=[];for(let r=1;r<=3;r++)for(let c=1;c<=4;c++){lats.push((S+(N-S)*r/4).toFixed(3));lons.push((W+(E-W)*c/5).toFixed(3))}
    try{const res=await fetch(TEMP_URL+'?latitude='+lats.join(',')+'&longitude='+lons.join(',')+'&current=wind_speed_10m,wind_direction_10m');if(!res.ok)throw new Error('HTTP '+res.status);
      let j=await res.json();if(!Array.isArray(j))j=[j];clearWind();windKey=key;
      j.forEach((o,i)=>{const c=o&&o.current;if(!c||!Number.isFinite(c.wind_speed_10m))return;const e=document.createElement('div');const sp=Math.round(c.wind_speed_10m);
        // meteorological direction = where the wind comes FROM; the arrow points where it blows TO
        e.innerHTML='<div style="font-size:26px;color:rgba(140,210,255,.95);text-shadow:0 0 3px #000;transform:rotate('+(c.wind_direction_10m+180)+'deg)">↑</div><div style="font:700 11px system-ui;color:#fff;text-shadow:0 0 3px #000;text-align:center">'+sp+'</div>';
        e.style.pointerEvents='none';windMarkers.push(new maplibregl.Marker({element:e}).setLngLat([+lons[i],+lats[i]]).addTo(map))})}catch(e){status('Wiatr niedostępny: '+e.message)}}
  function setWind(v){windOn=v;if(!v){clearWind();return}drawWind()}
  // ---- extra buttons in the right column (same style as the existing ones) ----
  function addExtraButtons(){const ref=btnPlan||btnGpx;if(!ref||document.getElementById('xj6-btn-layers'))return;
    const mk=(id,txt,title,fn)=>{const b=document.createElement('button');b.type='button';b.id=id;b.className=ref.className;b.textContent=txt;b.title=title;b.setAttribute('aria-label',title);b.addEventListener('click',()=>fn(b));return b};
    const lay=mk('xj6-btn-layers','🗺','Mapa / satelita',b=>{setSatellite(!satOn);b.textContent=satOn?'🛰':'🗺'});
    const wind=mk('xj6-btn-wind','💨','Wiatr na mapie',b=>{setWind(!windOn);b.style.opacity=windOn?'1':'.55'});wind.style.opacity='.55';
    ref.before(lay,wind)}
  // ---- hooks used by the existing code ----
  function onRouteSet(){fuelPlan();destFlag();navUpdate();trendUpdate();rainLast=0}
  function onFix(){navUpdate();trendUpdate();rainCheck(false)}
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
        tempEl.textContent=Math.round(v)+'°C'+(Number.isFinite(ws)?' • 💨 '+Math.round(ws)+' km/h '+'↓↙←↖↑↗→↘'[Math.round(((wd%360)+360)%360/45)%8]:'');tempLast={t:now,p:here}}})
      .catch(()=>{tempLast={t:now-TEMP_REFRESH_MS+60000,p:here}}) // try again after 1 min
      .finally(()=>{tempBusy=false})}
  window.XJ6_temp={updateTemperature}; // exposed for testing
  function loadMap(){const script=document.createElement('script');script.src='https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.js';script.onload=()=>{const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/maplibre-gl@5.7.1/dist/maplibre-gl.css';document.head.append(css);try{
    map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:last?[last.longitude,last.latitude]:[5.304,51.698],zoom:10,maxPitch:75,attributionControl:{compact:true,customAttribution:'Teren © Mapterhorn | Trasy: BRouter | Wyszukiwanie: Photon'}});
    ensureMarker();
    map.on('load',()=>{$('fallback').style.display='none';tidyStyle();addTerrain();startRadar();if(route){drawRouteOnMap(false);onRouteSet()}});
    map.on('moveend',()=>{clearTimeout(windTimer);windTimer=setTimeout(drawWind,800)});
    map.on('click',onMapClickForPlan);
    map.on('error',e=>{
      if(e&&(e.sourceId==='xj6-dem'||e.sourceId==='xj6-hill')){if(!terrainFailed){terrainFailed=true;try{map.setTerrain(null)}catch(_){}status('Teren 3D chwilowo niedostępny – mapa działa w 2D')}return}
      if(e&&e.sourceId==='xj6-radar')return; // a missing radar tile must not hide the map
      if(!map.loaded())$('fallback').style.display='grid'});
    map.on('dragstart',()=>{if(follow)setFollow(false)});
    map.addControl(new maplibregl.NavigationControl({showCompass:true,visualizePitch:true}),'bottom-left');
    // V0.5.8: + / - buttons lifted above the elevation panel, so they do not cover the GPS coordinates
    placeZoomButtons();window.addEventListener&&window.addEventListener('resize',placeZoomButtons)
  }catch(e){status('Mapa online niedostępna: '+e.message)}};script.onerror=()=>status('Mapa online zablokowana przez sieć. GPS pozostaje aktywny.');document.head.append(script)}
  loadMap();if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('./sw.js').catch(()=>{});})();

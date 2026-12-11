/** Runs before the visible home shell is parsed, including before hydration. */
export function InitialFrame(){return <>
 <style id="cabo-poster-restore" suppressHydrationWarning>{''}</style>
 <script dangerouslySetInnerHTML={{__html:`(()=>{try{const style=document.getElementById('cabo-poster-restore');const nav=performance.getEntriesByType('navigation')[0];const saved=JSON.parse(sessionStorage.getItem('cabo-cinematic-frame-v3')||'null');const restoring=nav&&nav.type!=='navigate';if(saved&&restoring&&saved.path==='/'&&saved.width===innerWidth&&saved.height===innerHeight&&/^data:image\\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(saved.frame)){style.textContent='.cine-poster{background-image:url("'+saved.frame+'")!important}';}else if(location.hash&&location.hash!=='#tower'||restoring&&saved&&saved.progress>.01){style.textContent='.cine-poster{background-image:none!important}';}}catch{}})();`}}/>
 </>;}

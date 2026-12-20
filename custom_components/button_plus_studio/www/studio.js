const DOMAIN = "button_plus_studio";
const E = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ACTIONS = ["light.toggle","switch.toggle","cover.open_cover","cover.close_cover","cover.stop_cover","media_player.media_play_pause","media_player.volume_up","media_player.volume_down","media_player.media_next_track","media_player.media_previous_track","script.turn_on","scene.turn_on","automation.trigger","fan.toggle"];
const EVENTS = ["shortpress","click","release","longpress","longrepeat","doubleclick","tripleclick"];
const clone = v => JSON.parse(JSON.stringify(v));
const opt = (v, current) => '<option value="'+E(v)+'" '+(v===current?'selected':'')+'>'+E(v)+'</option>';

class Studio extends HTMLElement {
  constructor() {
    super(); this.attachShadow({mode:"open"}); this.page=1; this.selected=null; this.config=null;
    this.profile=null; this.profiles=[]; this.events=[]; this.displayValues={}; this.address=""; this.original=null; this.reading=false; this.writing=false; this.readAddress=""; this.paused=false; this.notice=""; this._busy=false;
  }
  set hass(v) { this._hass=v; if(!this._started && v){this._started=true;this.render();this.refresh(true);} else if(v){this.updatePreview();} }
  connectedCallback(){this.render();this.timer=setInterval(()=>{if(!this.paused && this._hass && this.isConnected)this.refresh(false)},2000)}
  disconnectedCallback(){clearInterval(this.timer)}
  async refresh(initial){
    if(this._busy)return; this._busy=true;
    try {
      const result=await this._hass.callWS({type:DOMAIN+"/state"});
      this.profiles=result.profiles; this.events=result.events; this.displayValues=result.display_values||{};
      if(initial)this.render(); else {this.renderMonitor();this.updatePreview();}
    }catch(e){this.notice=e.message||String(e); if(initial)this.render()}
    finally{this._busy=false}
  }
  get id(){return this.config?.core?.deviceid || this.config?.info?.id || this.profile?.device_id}
  importConfig(raw){
    if(!raw?.core || !Array.isArray(raw.buttons)||!Array.isArray(raw.displayitems)||!Array.isArray(raw.brokers))throw Error("Not a Button+ JSON configuration");
    const id=raw.core.deviceid||raw.info?.id;
    if(!/^[A-Za-z0-9_-]{1,64}$/.test(id||""))throw Error("Invalid device ID");
    this.readAddress="";this.original=clone(raw);this.config=clone(raw);this.profile=clone(this.profiles.find(p=>p.device_id===id)||{device_id:id,enabled:false,bindings:[],displays:[]});this.page=1;this.selected=null;this.notice="Imported locally. Nothing has been sent to the panel.";this.render()
  }
  openProfile(id){this.profile=clone(this.profiles.find(p=>p.device_id===id));this.config=null;this.original=null;this.readAddress="";this.selected=null;this.render()}
  async readDevice(){
    if(this.reading)return;
    if(this.config && this.hasChanges && !confirm("Discard the current unsaved layout draft?"))return;
    this.reading=true;this.notice="Reading device configuration…";this.render();
    try{const raw=await this._hass.callWS({type:DOMAIN+"/read_config",address:this.address.trim()});
      this.importConfig(raw);this.readAddress=this.address.trim();this.notice="Device configuration loaded. No changes sent.";
    }catch(e){this.notice=e.message||String(e);}
    finally{this.reading=false;this.render()}
  }
  get layoutChanged(){return this.original&&this.config&&["buttons","displayitems"].some(k=>JSON.stringify(this.original[k])!==JSON.stringify(this.config[k]))}
  get canWrite(){return !!(this.readAddress&&this.address.trim()===this.readAddress&&this.layoutChanged&&!this.writing&&!this.reading)}
  async writeDevice(){
    if(!this.canWrite)return;
    const sections=["buttons","displayitems"];
    const pick=raw=>Object.fromEntries(sections.map(k=>[k,clone(raw[k])]));
    if(!confirm("Apply changed button/display layout to "+this.id+" at "+this.readAddress+"? The panel may briefly reinitialize. MQTT brokers and core settings will not be sent."))return;
    const baseline=pick(this.original),draft=pick(this.config),address=this.readAddress;
    this.writing=true;this.notice="Applying layout and verifying readback…";this.render();
    try{
      const result=await this._hass.callWS({type:DOMAIN+"/write_layout",address,device_id:this.id,baseline,draft});
      if(!result.verified){this.readAddress="";this.notice="Write not verified: "+result.reason+" Export draft if needed, then read the device again.";return}
      this.original=clone(result.config);this.config=clone(result.config);
      this.selected=null;if(!this.pages.includes(this.page))this.page=this.pages[0];
      this.notice=result.changed.length?"Layout applied and verified on device. Save runtime separately for HA actions.":"No changes needed.";
    }catch(e){this.readAddress="";this.notice="Write stopped: "+(e.message||String(e))+". Read the device again before retrying."}
    finally{this.writing=false;this.render()}
  }
  get hasChanges(){return this.config&&this.original&&JSON.stringify(this.config)!==JSON.stringify(this.original)}
  get changeSummary(){
    if(!this.original||!this.config)return "";
    return ["core","buttons","displayitems","brokers","sensors"].filter(k=>JSON.stringify(this.original[k])!==JSON.stringify(this.config[k])).join(", ")||"None";
  }
  displayValue(item){
    const binding=this.profile?.displays.find(x=>x.id===String(item.displayitemid));
    const raw=binding?this._hass?.states?.[binding.entity]?.state:this.displayValues[this.id]?.[String(item.displayitemid)];
    if(raw===undefined||raw===null)return "—";
    const n=Number(raw);return raw!==""&&Number.isFinite(n)&&Number.isInteger(item.round)&&item.round>=0&&item.round<=6?n.toFixed(item.round):String(raw);
  }
  updatePreview(){
    if(!this.config)return;
    this.shadowRoot.querySelectorAll("[data-field]").forEach(el=>{
      const item=this.config.displayitems.find(x=>String(x.displayitemid)===el.dataset.field);
      const value=el.querySelector(".live-value");if(item&&value)value.textContent=this.displayValue(item)
    });
  }
  download(raw,suffix){
    const blob=new Blob([JSON.stringify(raw,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download=this.id+suffix+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  get pages(){return [...new Set([1,...(this.config?.buttons||[]).map(b=>Number(b.page)),...(this.config?.displayitems||[]).map(b=>Number(b.page))])].filter(n=>n>0).sort((a,b)=>a-b)}
  get broker(){return this.config?.brokers.find(b=>b.defaultschema)?.brokerid}
  button(pos,create=false){
    let b=this.config.buttons.find(x=>x.position===pos&&x.page===this.page)||this.config.buttons.find(x=>x.position===pos&&x.page===0);
    if(!b&&create){b={buttonid:pos+"-"+this.page,position:pos,page:this.page,toplabel:"",label:"",svg:"",longdelay:40,longrepeat:15,leds:pos>2?[{frontwall:"front",onrgb:0,topics:[]},{frontwall:"wall",onrgb:0,topics:[]}]:[],topics:[]};this.config.buttons.push(b)}
    return b
  }
  addPage(){
    const n=Math.max(...this.pages)+1;if(n>20){this.notice="Page limit reached.";this.render();return}
    if(this.config.displayitems.some(x=>x.page===0)){this.notice="Move existing global display items to page 1 before adding pages, to avoid overlapping layouts.";this.render();return}
    this.page=n;this.button(3,true);this.selected=null;this.render()
  }
  addItem(){
    const used=new Set(this.config.displayitems.map(i=>String(i.displayitemid)));let id=0;while(used.has(String(id)))id++;
    this.config.displayitems.push({displayitemid:String(id),x:2,y:15,page:this.page,boxtype:0,fontsize:2,align:1,width:47,label:"New field",unit:"",round:1,topics:[]});this.selected={kind:"display",id:String(id)};this.render()
  }
  bindButton(b,entity,service,event){
    this.profile.bindings=this.profile.bindings.filter(x=>!(x.button===b.buttonid&&x.event===event));
    if(entity&&service)this.profile.bindings.push({button:b.buttonid,event,entity,service})
  }
  bindDisplay(b,entity){
    const id=String(b.displayitemid);this.profile.displays=this.profile.displays.filter(x=>x.id!==id);
    if(entity){
      if(!this.broker)throw Error("No default local MQTT broker in imported configuration");
      this.profile.displays.push({id,entity});
      b.topics=(b.topics||[]).filter(t=>t.eventtype!==15);
      b.topics.push({brokerid:this.broker,topic:"buttonplus/studio/"+this.id+"/display/"+id,payload:"",eventtype:15})
    }else b.topics=(b.topics||[]).filter(t=>!(t.eventtype===15&&t.topic.startsWith("buttonplus/studio/")))
  }
  configureNav(){
    if(!this.broker){this.notice="No default MQTT broker.";this.render();return}
    for(const [pos,payload] of [[1,"previous"],[2,"next"]]){
      this.config.buttons=this.config.buttons.filter(b=>b.position!==pos);
      this.profile.bindings=this.profile.bindings.filter(b=>!b.button.startsWith(pos+"-"));
      this.config.buttons.push({buttonid:pos+"-0",position:pos,page:0,toplabel:"",svg:"",longdelay:40,longrepeat:15,leds:[],topics:[{brokerid:this.broker,topic:"buttonplus/"+this.id+"/page/set",payload,eventtype:0}]})
    }this.notice="Navigation added to draft. Export and apply manually to verify.";this.render()
  }
  entities(domain=""){return Object.keys(this._hass?.states||{}).filter(x=>!domain||x.startsWith(domain+".")).sort()}
  async save(){
    try{const p=await this._hass.callWS({type:DOMAIN+"/save",profile:this.profile});this.profile=p;this.notice=p.enabled?"Runtime bindings saved and enabled.":"Runtime bindings saved (disabled).";await this.refresh(false);this.render()}catch(e){this.notice=e.message||String(e);this.render()}
  }
  exportConfig(){
    this.download(this.config,"-studio");
    this.notice="Exported draft. Keep your original backup and restore actual broker credentials if redacted.";this.render()
  }
  get selectedItem(){return this.selected?.kind==="display"?this.config?.displayitems.find(x=>String(x.displayitemid)===this.selected.id):null}
  renderInspector(){
    if(!this.config||!this.selected)return '<p class="muted">Select a display field or button to edit it.</p>';
    if(this.selected.kind==="button"){
      const b=this.button(this.selected.pos,true);const binding=this.profile.bindings.find(x=>x.button===b.buttonid && x.event===(this.editEvent||"shortpress"));
      const service=binding?.service||this.editService||"light.toggle";
      const entity=binding?.entity||"";
      return '<h3>Button '+E(b.buttonid)+'</h3><label>Top label<input id="toplabel" value="'+E(b.toplabel)+'"></label><label>Label<input id="label" value="'+E(b.label)+'"></label><label>Event<select id="event">'+EVENTS.map(v=>opt(v,this.editEvent||"shortpress")).join("")+'</select></label><label>Action<select id="service">'+ACTIONS.map(v=>opt(v,service)).join("")+'</select></label><label>Entity<select id="entity"><option value="">Unassigned</option>'+this.entities(service.split(".")[0]).map(v=>opt(v,entity)).join("")+'</select></label><button id="bind">Set binding</button><button id="labelsave">Update labels</button>'
    }
    const b=this.selectedItem;if(!b)return "";
    const binding=this.profile.displays.find(x=>x.id===String(b.displayitemid));
    return '<h3>Display field '+E(b.displayitemid)+'</h3><label>Label<input id="label" value="'+E(b.label)+'"></label><label>Unit<input id="unit" value="'+E(b.unit)+'"></label>'+["x","y","width","fontsize","round","page"].map(k=>'<label>'+k+'<input id="'+k+'" type="number" min="0" max="'+(k==="fontsize"?5:k==="round"?3:k==="page"?20:100)+'" value="'+E(b[k])+'"></label>').join("")+'<label>HA entity<select id="entity"><option value="">Keep existing / unassigned</option>'+this.entities().map(v=>opt(v,binding?.entity)).join("")+'</select></label><button id="displaySave">Update field</button><button id="deleteField" class="secondary">Remove field</button>'
  }
  render(){
    const cfg=this.config,p=this.profile;
    let device=cfg?'<div class="device"><div class="display" id="display">'+cfg.displayitems.filter(i=>i.page===0||i.page===this.page).map(i=>{
      const binding=p.displays.find(x=>x.id===String(i.displayitemid));
      const v=this.displayValue(i);
      return '<button class="field" data-field="'+E(i.displayitemid)+'" style="left:'+Math.max(0,Math.min(100,Number(i.x)||0))+'%;top:'+Math.max(0,Math.min(100,Number(i.y)||0))+'%;width:'+Math.max(10,Math.min(100,Number(i.width)||47))+'%"><small>'+E(i.label)+'</small><strong><span class="live-value">'+E(v??"—")+'</span> <small>'+E(i.unit)+'</small></strong></button>'
    }).join("")+'</div><div class="nav"><button data-pos="1">‹</button><span>PAGE '+this.page+'</span><button data-pos="2">›</button></div>'+[3,5,7].map(n=>'<div class="bar">'+[n,n+1].map(pos=>{const b=this.button(pos);return '<button data-pos="'+pos+'"><small>'+E(b?.toplabel||"Unassigned")+'</small><strong>'+E(b?.label||"")+'</strong></button>'}).join("")+'</div>').join("")+'</div>':'<div class="empty">Import an existing Button+ JSON configuration to open the layout editor.</div>';
    this.shadowRoot.innerHTML='<style>'+CSS+'</style><header><button id="menu" class="secondary" aria-label="Open sidebar">☰</button><div><h1>Button+ Studio</h1><p>Home Assistant · Local MQTT</p></div><span class="version">0.3.0</span></header><main><div class="toolbar connection"><label for="address">Button+ IP</label><input id="address" placeholder="192.168.x.x" value="'+E(this.address)+'" autocomplete="off"><button id="read" '+(this.reading?"disabled":"")+'>'+(this.reading?"Reading…":"Read device")+'</button><span class="muted">Local device</span></div><div class="toolbar"><label class="file">Import JSON<input id="import" type="file" accept=".json,application/json"></label><button id="export" '+(!cfg?"disabled":"")+'>Export draft</button><button id="apply" '+(!this.canWrite?"disabled":"")+'>'+(this.writing?"Applying…":"Apply layout")+'</button><button id="backup" class="secondary" '+(!this.original?"disabled":"")+'>Original backup</button><button id="reset" class="secondary" '+(!this.original||!this.hasChanges?"disabled":"")+'>Reset layout</button><button id="save" '+(!p?"disabled":"")+'>Save runtime</button><select id="profiles"><option value="">Saved profiles</option>'+this.profiles.map(x=>opt(x.device_id,p?.device_id)).join("")+'</select></div><p class="notice" role="status">'+E(this.notice)+'</p>'+(cfg?'<div class="device-info"><b>'+E(this.id)+'</b> · Firmware '+E(cfg.info?.firmware||'unknown')+' · PSRAM '+E(cfg.info?.psram===false?'no':cfg.info?.psram===true?'yes':'unknown')+' · Changed sections: '+E(this.changeSummary)+'</div>':'')+(p?'<label class="toggle"><input id="enabled" type="checkbox" '+(p.enabled?"checked":"")+'> Enable runtime actions and display publishing after Save runtime</label>':'')+'<section class="layout"><div><div class="pages">'+(cfg?this.pages.map(n=>'<button data-page="'+n+'" class="'+(n===this.page?"active":"secondary")+'">'+n+'</button>').join("")+'<button id="addPage" class="secondary">+ Page</button><button id="global" class="secondary">Global → page 1</button>':'')+'</div>'+device+(cfg?'<div class="toolbar"><button id="addItem">+ Field</button><button id="nav" class="secondary">Set navigation</button></div>':'')+'</div><aside>'+this.renderInspector()+'</aside></section>'+(p?'<details><summary>Runtime bindings ('+(p.bindings.length+p.displays.length)+')</summary><pre>'+E(JSON.stringify(p,null,2))+'</pre></details>':'')+'<section class="monitor"><div class="toolbar"><h2>MQTT event monitor</h2><button id="pause" class="secondary">'+(this.paused?"Resume":"Pause")+'</button><button id="filter" class="secondary">'+(this.onlyCurrent?"All devices":"Current device only")+'</button></div><div id="monitor"></div></section></main>';
    const $=id=>this.shadowRoot.getElementById(id); const on=(id,fn)=>{if($(id))$(id).onclick=fn};
    on("menu",()=>this.dispatchEvent(new CustomEvent("hass-toggle-menu",{bubbles:true,composed:true})));
    $("address").oninput=e=>{this.address=e.target.value;$("apply").disabled=!this.canWrite};
    $("address").onkeydown=e=>{if(e.key==="Enter")this.readDevice()};
    on("read",()=>this.readDevice());on("apply",()=>this.writeDevice());on("backup",()=>this.download(this.original,"-original"));on("reset",()=>{if(confirm("Reset layout and discard unsaved bindings?")){const address=this.readAddress;this.importConfig(this.original);this.readAddress=address;this.render()}});
    $("import").onchange=async e=>{try{if(this.hasChanges&&!confirm("Discard unsaved layout changes?"))return;if(e.target.files[0])this.importConfig(JSON.parse(await e.target.files[0].text()))}catch(err){this.notice=err.message;this.render()}};
    $("profiles").onchange=e=>{if(e.target.value)this.openProfile(e.target.value)};
    on("export",()=>this.exportConfig());on("save",()=>this.save());on("pause",()=>{this.paused=!this.paused;this.render()});on("filter",()=>{this.onlyCurrent=!this.onlyCurrent;this.render()});
    if($("enabled"))$("enabled").onchange=e=>{p.enabled=e.target.checked};
    this.shadowRoot.querySelectorAll("[data-page]").forEach(el=>el.onclick=()=>{this.page=Number(el.dataset.page);this.selected=null;this.render()});
    this.shadowRoot.querySelectorAll("[data-pos]").forEach(el=>el.onclick=()=>{this.selected={kind:"button",pos:Number(el.dataset.pos)};this.editEvent="shortpress";this.editService=null;this.render()});
    this.shadowRoot.querySelectorAll("[data-field]").forEach(el=>el.onclick=()=>{this.selected={kind:"display",id:el.dataset.field};this.render()});
    on("addPage",()=>this.addPage());on("global",()=>{cfg.displayitems.forEach(i=>{if(i.page===0)i.page=1});this.render()});on("addItem",()=>this.addItem());on("nav",()=>this.configureNav());
    if($("event"))$("event").onchange=e=>{this.editEvent=e.target.value;this.render()};
    if($("service"))$("service").onchange=e=>{this.editService=e.target.value;const sel=$("entity");sel.innerHTML='<option value="">Unassigned</option>'+this.entities(this.editService.split(".")[0]).map(v=>opt(v)).join("")};
    on("labelsave",()=>{const b=this.button(this.selected.pos,true);b.toplabel=$("toplabel").value;b.label=$("label").value;this.render()});
    on("bind",()=>{const b=this.button(this.selected.pos,true);b.toplabel=$("toplabel").value;b.label=$("label").value;this.bindButton(b,$("entity").value,$("service").value,$("event").value);this.render()});
    on("displaySave",()=>{try{const b=this.selectedItem;for(const k of ["x","y","width","fontsize","round","page"]){if(!$(k).checkValidity())throw Error("Invalid "+k)}b.label=$("label").value;b.unit=$("unit").value;for(const k of ["x","y","width","fontsize","round","page"])b[k]=Number($(k).value);this.bindDisplay(b,$("entity").value);this.render()}catch(e){this.notice=e.message;this.render()}});
    on("deleteField",()=>{const id=this.selected.id;cfg.displayitems=cfg.displayitems.filter(i=>String(i.displayitemid)!==id);p.displays=p.displays.filter(i=>i.id!==id);this.selected=null;this.render()});
    if(this.writing || this.reading)this.shadowRoot.querySelectorAll("main button, main input, main select").forEach(el=>{el.disabled=true});
    this.renderMonitor();this.updatePreview()
  }
  renderMonitor(){
    const el=this.shadowRoot.getElementById("monitor");if(!el)return;
    const events=this.events.filter(e=>!this.onlyCurrent||e.device===this.id);
    el.innerHTML=events.length?events.slice(0,40).map(e=>'<div class="event"><time>'+E(new Date(e.time).toLocaleTimeString())+'</time><span>'+E(e.device)+'</span><span>'+E(e.button)+'</span><b>'+E(e.event)+'</b></div>').join(""):'<p class="muted">Waiting for button events…</p>'
  }
}
const CSS=`
:host{display:block;color:var(--primary-text-color,#20252b);background:var(--primary-background-color,#f3f5f7);min-height:100vh;font:14px Manrope,system-ui,sans-serif}
*{box-sizing:border-box}header{display:flex;align-items:center;gap:14px;padding:20px 24px;border-bottom:1px solid var(--divider-color,#d5dbe0);background:var(--card-background-color,#fff)}
h1{font-size:23px;margin:0}header p{margin:4px 0 0;color:var(--secondary-text-color,#697580)}.version{margin-left:auto;font:12px 'IBM Plex Mono',monospace}
main{max-width:1180px;margin:auto;padding:20px}.toolbar,.pages{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
button,.file{cursor:pointer;border:0;border-radius:8px;padding:10px 13px;background:#1a7990;color:#fff;font:inherit;font-weight:600}button:disabled{opacity:.4;cursor:default}
.secondary{background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#d5dbe0);color:var(--primary-text-color,#232b31)}
.active{background:#1a7990}.file input{display:none}.notice{min-height:20px;color:var(--secondary-text-color,#697580)}
.layout{display:grid;grid-template-columns:minmax(230px,380px) minmax(240px,1fr);gap:24px;align-items:start}
aside,details,.monitor{background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#d5dbe0);border-radius:14px;padding:18px;margin-bottom:16px}
aside label{display:grid;gap:5px;margin:12px 0}input,select{width:100%;padding:10px;border:1px solid var(--divider-color,#d5dbe0);border-radius:7px;background:var(--primary-background-color,#f3f5f7);color:inherit;font:inherit}
.connection input{width:180px}.device-info{padding:10px 12px;border:1px solid var(--divider-color,#d5dbe0);border-radius:8px;margin-bottom:12px;overflow-wrap:anywhere}.toolbar select{width:auto}.toggle{display:flex;align-items:center;gap:8px;margin-bottom:15px}.toggle input{width:auto}.device{background:#1c2026;border:1px solid #343943;border-radius:12px;padding:12px;max-width:380px;color:#c3edf9}
.display{position:relative;aspect-ratio:4/3;background:#061221;border-radius:5px;overflow:hidden}.field{position:absolute;background:transparent;color:#b1e6f4;border-bottom:1px solid #237d99;text-align:left;padding:5px;border-radius:0;overflow:hidden}.field strong,.bar strong{display:block;font:600 19px 'IBM Plex Mono',monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.field small,.bar small{font-size:12px;display:block}.field strong small{display:inline;font-size:10px;font-weight:400}.field strong{line-height:1.2}.field:hover,.bar button:hover{outline:2px solid #4bb7d5}
.nav,.bar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:8px;background:#262a31;padding:9px;border-radius:4px}.nav button{background:#353b45}.bar button{width:46%;min-height:58px;background:#09172a;color:#c3edf9;overflow:hidden}
.empty{padding:30px;border:1px dashed var(--divider-color,#b6c0c5);border-radius:12px}.muted{color:var(--secondary-text-color,#697580)}
.monitor{margin-top:20px}.monitor h2{margin:0 auto 0 0;font-size:17px}.event{display:grid;grid-template-columns:75px 1fr 50px 1fr;gap:8px;padding:8px;border-top:1px solid var(--divider-color,#d5dbe0);font:12px 'IBM Plex Mono',monospace;overflow-wrap:anywhere}pre{overflow:auto;font:12px 'IBM Plex Mono',monospace}
@media(max-width:680px){main{padding:12px}.layout{grid-template-columns:1fr}header{padding:14px}.event{grid-template-columns:65px 1fr 40px 1fr}.device{margin:auto}}
`;
customElements.define("button-plus-studio",Studio);

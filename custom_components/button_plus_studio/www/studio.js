const DOMAIN = "button_plus_studio";
const VERSION = "0.9.3";
const E = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ACTION_GROUPS = {
  "Lighting": {
    "light.toggle":"Toggle light","light.turn_on":"Light on","light.turn_off":"Light off","light.dim_up":"Dim up (custom step)","light.dim_down":"Dim down (custom step)"
  },
  "Media · playback": {
    "media_player.media_play_pause":"Play / pause","media_player.media_play":"Play","media_player.media_pause":"Pause","media_player.media_stop":"Stop","media_player.media_next_track":"Next track","media_player.media_previous_track":"Previous track","media_player.turn_on":"Player on","media_player.turn_off":"Player off",
    "media_player.shuffle_toggle":"Toggle shuffle","media_player.shuffle_set":"Set shuffle","media_player.repeat_cycle":"Cycle repeat mode","media_player.repeat_set":"Set repeat mode"
  },
  "Media · volume": {
    "media_player.volume_step_down":"Volume down (custom step)","media_player.volume_step_up":"Volume up (custom step)","media_player.volume_set":"Set volume","media_player.volume_mute":"Mute / unmute","media_player.volume_down":"Volume down (HA default)","media_player.volume_up":"Volume up (HA default)"
  },
  "Media · source and sound": {
    "media_player.select_source":"Select input source","media_player.source_next":"Next input source","media_player.source_previous":"Previous input source","media_player.select_sound_mode":"Select sound mode / EQ","media_player.sound_mode_next":"Next sound mode / EQ","media_player.sound_mode_previous":"Previous sound mode / EQ"
  },
  "Covers": {"cover.open_cover":"Open cover","cover.close_cover":"Close cover","cover.stop_cover":"Stop cover"},
  "Other": {"switch.toggle":"Toggle switch","switch.turn_on":"Switch on","switch.turn_off":"Switch off","script.turn_on":"Run script","scene.turn_on":"Activate scene","automation.trigger":"Run automation","fan.toggle":"Toggle fan"}
};
const ACTIONS=Object.values(ACTION_GROUPS).flatMap(Object.keys);
const ACTION_LABELS=Object.assign({},...Object.values(ACTION_GROUPS));
const actionOptions=current=>Object.entries(ACTION_GROUPS).map(([group,actions])=>'<optgroup label="'+E(group)+'">'+Object.entries(actions).map(([value,label])=>'<option value="'+E(value)+'" '+(value===current?"selected":"")+'>'+E(label)+'</option>').join("")+'</optgroup>').join("");
const choiceOptions=(service,entity,states)=>{
  if(service==="media_player.shuffle_set")return ["on","off"];
  if(service==="media_player.repeat_set")return ["off","all","one"];
  const key=["media_player.select_source","media_player.source_next","media_player.source_previous"].includes(service)?"source_list":["media_player.select_sound_mode","media_player.sound_mode_next","media_player.sound_mode_previous"].includes(service)?"sound_mode_list":"";
  const values=states?.[entity]?.attributes?.[key];
  return key&&Array.isArray(values)?[...new Set(values.filter(x=>typeof x==="string"&&x.length<=120&&x.trim()))].slice(0,256):[];
};
const CYCLE_ACTIONS=new Set(["media_player.source_next","media_player.source_previous","media_player.sound_mode_next","media_player.sound_mode_previous"]);
const CHOICE_ACTIONS=new Set(["media_player.select_source","media_player.select_sound_mode","media_player.shuffle_set","media_player.repeat_set"]);

const EVENTS = ["shortpress","click","release","longpress","longrepeat","doubleclick","tripleclick"];
const clone = v => JSON.parse(JSON.stringify(v));
const validColor = v => Number.isInteger(v)&&v>=0&&v<=0xffffff;
const hexColor = v => "#"+(validColor(v)?v:0xffffff).toString(16).padStart(6,"0");
const clamp = (n,min,max) => Math.min(max,Math.max(min,n));
const geometry = (item,dx,dy,resize,height=10) => {
  const x=clamp(Number(item.x)||0,0,95),y=clamp(Number(item.y)||0,0,100);
  const w=clamp(Number(item.width)||47,5,100-x);
  return resize?{x,y,width:clamp(Math.round(w+dx),5,100-x)}:
    {x:clamp(Math.round(x+dx),0,100-w),y:clamp(Math.round(y+dy),0,Math.max(0,100-height)),width:w};
};
const opt = (v, current) => '<option value="'+E(v)+'" '+(v===current?'selected':'')+'>'+E(v)+'</option>';

const fold = v => String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[_-]/g," ");
const searchEntities = (states,domain,query) => {
  const tokens=fold(query).trim().split(/\s+/).filter(Boolean);
  return Object.entries(states||{}).filter(([id])=>!domain||id.startsWith(domain+".")).map(([id,state])=>{
    const name=String(state.attributes?.friendly_name||id), hay=fold(name+" "+id+" "+state.state);
    return {id,name,state:String(state.state??"—"),match:tokens.every(t=>hay.includes(t)),rank:fold(name).startsWith(fold(query))?0:1};
  }).filter(x=>x.match).sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
};
const ICONS={
  light:'<circle cx="12" cy="9" r="5"/><path d="M9 15h6v3H9zM10 21h4" fill="none" stroke="#fff" stroke-width="2"/>',
  power:'<path d="M12 2v10M6 5a8 8 0 1 0 12 0" fill="none" stroke="#fff" stroke-width="2.5"/>',
  music:'<path d="M9 5v13a3 3 0 1 1-2-3V7l13-3v11a3 3 0 1 1-2-3V2z"/>',
  play:'<path d="M6 3l15 9-15 9z"/>',
  pause:'<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
  plus:'<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z"/>',
  minus:'<rect x="4" y="10" width="16" height="4"/>',
  house:'<path d="M2 11l10-9 10 9h-3v10h-5v-6h-4v6H5V11z"/>',
  sun:'<circle cx="12" cy="12" r="5"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3M4 4l2 2M18 18l2 2M4 20l2-2M18 6l2-2" stroke="#fff" stroke-width="2" fill="none"/>',
  energy:'<path d="M13 1L4 14h7l-1 9 10-14h-7z"/>',
  temperature:'<path d="M9 4a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0z" fill="none" stroke="#fff" stroke-width="2"/><circle cx="12" cy="18" r="2"/>',
  water:'<path d="M12 2C8 8 4 12 4 16a8 8 0 0 0 16 0c0-4-4-8-8-14z"/>',
  blinds:'<path d="M3 3h18v2H3zm0 4h18v2H3zm0 4h18v2H3zm0 4h18v2H3zm0 4h18v2H3z"/>',
  moon:'<path d="M20 16a9 9 0 0 1-12-12 9 9 0 1 0 12 12z"/>',
  car:'<path d="M5 5h14l3 8v6h-3v-3H5v3H2v-6zM7 7l-2 5h14l-2-5z" fill-rule="evenodd"/>'
};
const iconSvg = key => ICONS[key]?'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="#ffffff">'+ICONS[key]+'</svg>':"";
const iconKey = svg => Object.keys(ICONS).find(key=>iconSvg(key)===svg)||"";
const PRESETS={Spotify:"#1ed760",TIDAL:"#ffffff","Apple Music":"#fa243c","YouTube Music":"#ff0000",Deezer:"#a238ff",Qobuz:"#164cff","Amazon Music":"#00a8e1",SoundCloud:"#ff5500",Bandcamp:"#629aa9",TuneIn:"#14d8cc","Music Assistant":"#18bdf5",Plex:"#e5a00d",Navidrome:"#46c3b1",Subsonic:"#ff8800",Jellyfin:"#aa5cc3",Roon:"#9ca3af",AirPlay:"#e5e7eb",Bluetooth:"#0066ff",WiiM:"#00c2ff",TV:"#a78bfa",Radio:"#f59e0b",Off:"#000000"};
const scalar=(state,attr="")=>{if(!state||["unknown","unavailable"].includes(state.state))return null;const v=attr?state.attributes?.[attr]:state.state;return ["string","number","boolean"].includes(typeof v)?v:null};
const formatValue=(state,b)=>{const v=scalar(state,b.attribute);if(v==null)return "—";if(b.format==="percent")return v!==""&&Number.isFinite(Number(v))?String(Math.round(Number(v)*100)):"—";return String(v).slice(0,120)};
const matches=(actual,expected,op="equals")=>actual!=null&&(op==="contains"?String(actual).toLowerCase().includes(String(expected).toLowerCase()):String(actual).toLowerCase()===String(expected).toLowerCase());
const ledAppearance=(l,state,states={})=>{const r=(l.conditions||[]).find(r=>matches(scalar(r.entity?states[r.entity]:state,r.attribute),r.value,r.operator));return r?[r.color,r.brightness]:matches(scalar(state,l.attribute),l.active)?[l.on,l.brightness]:[l.off,l.other_brightness??l.brightness]};
const RELATIVE=new Set(["media_player.volume_step_up","media_player.volume_step_down","light.dim_up","light.dim_down","media_player.volume_set"]);
const REPEAT=new Set([...RELATIVE].filter(x=>x!=="media_player.volume_set").concat(["media_player.volume_up","media_player.volume_down"]));
const numberField=(id,label,value,min,max)=>'<label>'+E(label)+'<input type="number" id="'+id+'" min="'+min+'" max="'+max+'" step="1" value="'+E(value)+'"></label>';
const TEMPLATES={
  home:{name:"Home",fields:[["Room","°C"],["Outside","°C"],["Power","W"],["Time",""]],buttons:["Lights","Blinds","Music","TV","Night","All off"]},
  energy:{name:"Energy",fields:[["Grid","W"],["Solar","W"],["Price","€/kWh"],["Battery","%"],["Charging","W"],["Today","kWh"]],buttons:["Charging","Battery","Solar","Boiler","Eco","Auto"]},
  audio:{name:"Audio",fields:[["Source",""],["Volume",""],["Artist",""],["Track",""]],buttons:["Vol +","Vol −","Previous","Next","Play / pause","Surround"]},
  climate:{name:"Climate",fields:[["Room","°C"],["Outside","°C"],["COP",""],["Flow","°C"],["Boiler","°C"],["Power","W"]],buttons:["Warmer","Cooler","Heat","Cool","Hot water","Eco"]}
};

class Studio extends HTMLElement {
  constructor() {
    super(); this.attachShadow({mode:"open"}); this.page=1; this.selected=null; this.config=null;
    this.profile=null; this.profiles=[]; this.events=[]; this.displayValues={}; this.mediaStatus={}; this.address=""; this.original=null; this.reading=false; this.writing=false; this.readAddress=""; this.paused=false; this.notice=""; this._busy=false;this.devices=[];
  }
  set hass(v) { this._hass=v; if(!this._started && v){this._started=true;this.render();this.refresh(true);this.discover();} else if(v){this.updatePreview();this.updateChoiceOptions(this.shadowRoot?.getElementById("entity")?.value||"");} }
  connectedCallback(){this.render();this.timer=setInterval(()=>{if(!this.paused && this._hass && this.isConnected)this.refresh(false)},2000)}
  disconnectedCallback(){clearInterval(this.timer)}
  async refresh(initial){
    if(this._busy)return; this._busy=true;
    try {
      const result=await this._hass.callWS({type:DOMAIN+"/state"});
      this.profiles=result.profiles; this.events=result.events; this.displayValues=result.display_values||{}; this.mediaStatus=result.media_status||{};
      this.mergeObserved(result.observed_ids||[]);
      const latest=this.events.find(e=>e.device===this.id&&(e.event==="click"||e.event==="shortpress"));
      if(latest&&latest.time!==this.lastPhysical){this.lastPhysical=latest.time;this.physicalButton=latest.button;if(this.learn&&this.config){const b=this.config.buttons.find(x=>x.buttonid===latest.button);if(b){if(b.page>0)this.page=b.page;this.selected={kind:"button",pos:b.position};this.editEvent="shortpress";this.editService=null;this.ledSide="front";this.learn=false;this.notice="Learned physical button "+b.buttonid;this.render()}}}
      if(initial)this.render(); else {this.renderMonitor();this.updatePreview();}
    }catch(e){this.notice=e.message||String(e); if(initial)this.render()}
    finally{this._busy=false}
  }
  mergeObserved(ids){
    for(const id of ids)if(!this.devices.some(d=>d.id===id))this.devices.push({id,name:id,address:null,source:"Seen on MQTT"});
    this.updateDeviceOptions()
  }
  async discover(){
    try{const found=await this._hass.callWS({type:DOMAIN+"/discover"});
      const old=this.devices;this.devices=found;this.mergeObserved(old.map(d=>d.id));this.updateDeviceOptions()
    }catch(e){this.notice="Discovery unavailable: "+(e.message||String(e));const el=this.shadowRoot.getElementById("discovery-status");if(el)el.textContent=this.notice}
  }
  deviceOptions(){
    return '<option value="">Detected / remembered devices</option>'+this.devices.map(d=>'<option value="'+E(d.id)+'">'+E(d.name===d.id?d.id:d.name+" · "+d.id)+(d.address?" · "+E(d.address):" · IP unknown")+'</option>').join("")
  }
  updateDeviceOptions(){
    const el=this.shadowRoot?.getElementById("discovered");if(!el)return;
    const html=this.deviceOptions();if(el.dataset.options===html)return;el.dataset.options=html;const value=el.value;el.innerHTML=html;if(this.devices.some(d=>d.id===value))el.value=value;
  }
  get id(){return this.config?.core?.deviceid || this.config?.info?.id || this.profile?.device_id}
  importConfig(raw){
    if(!raw?.core || !Array.isArray(raw.buttons)||!Array.isArray(raw.displayitems)||!Array.isArray(raw.brokers))throw Error("Not a Button+ JSON configuration");
    const id=raw.core.deviceid||raw.info?.id;
    if(!/^[A-Za-z0-9_-]{1,64}$/.test(id||""))throw Error("Invalid device ID");
    this.readAddress="";this.original=clone(raw);this.config=clone(raw);this.profile=clone(this.profiles.find(p=>p.device_id===id)||{device_id:id,enabled:false,bindings:[],displays:[],leds:[]});this.profile.leds ||= [];this.profile.labels ||= [];this.page=this.pages[0];this.selected=null;this.notice="Imported locally. Nothing has been sent to the panel.";this.render()
  }
  restoreDraft(raw){
    if(!this.original||!this.config||!this.readAddress||this.address.trim()!==this.readAddress||this.reading||this.writing)throw Error("Read the current device first.");
    if(!raw?.core||!Array.isArray(raw.buttons)||!Array.isArray(raw.displayitems))throw Error("Not a Button+ layout draft.");
    if((raw.core.deviceid||raw.info?.id)!==this.id)throw Error("Draft belongs to a different device.");
    const brokers=new Set(this.original.brokers.map(b=>b.brokerid));
    for(const [section,key,limit] of [["buttons","buttonid",128],["displayitems","displayitemid",64]]){
      const ids=new Set();
      if(raw[section].length>limit)throw Error("Draft exceeds layout limit.");
      for(const item of raw[section]){
        if(!item||typeof item!=="object"||item[key]==null||!String(item[key])||ids.has(String(item[key])))throw Error("Invalid or duplicate layout item.");
        ids.add(String(item[key]));
        for(const topic of [...(item.topics||[]),...(item.leds||[]).flatMap(l=>l.topics||[])]){
          if(topic.brokerid&&!brokers.has(topic.brokerid))throw Error("Draft references a broker not present on the device.");
        }
      }
    }
    if(!confirm("Restore the draft buttons and display fields into the editor? Current broker, core and runtime settings stay unchanged. Nothing is written until Apply layout."))return;
    this.config={...clone(this.original),buttons:clone(raw.buttons),displayitems:clone(raw.displayitems)};
    this.page=this.pages[0];this.selected=null;
    this.notice="Draft restored into editor. Review pages, export the current Original backup, then Apply layout. Runtime bindings unchanged.";
    this.render();
  }
  openProfile(id){this.profile=clone(this.profiles.find(p=>p.device_id===id));this.profile.leds ||= [];this.profile.labels ||= [];this.config=null;this.original=null;this.readAddress="";this.selected=null;this.render()}
  async readDevice(){
    if(this.reading||this.writing)return;
    if(this.config && this.hasChanges && !confirm("Discard the current unsaved layout draft?"))return;
    this.reading=true;this.notice="Reading device configuration…";this.render();
    try{const raw=await this._hass.callWS({type:DOMAIN+"/read_config",address:this.address.trim()});
      this.importConfig(raw);this.readAddress=this.address.trim();this.notice="Device configuration loaded. No changes sent.";this.discover();
    }catch(e){this.notice=e.message||String(e);}
    finally{this.reading=false;this.render()}
  }
  get layoutChanged(){return this.original&&this.config&&(["buttons","displayitems"].some(k=>JSON.stringify(this.original[k])!==JSON.stringify(this.config[k]))||this.original.core.color!==this.config.core.color)}
  get canWrite(){return !!(this.readAddress&&this.address.trim()===this.readAddress&&this.layoutChanged&&!this.writing&&!this.reading)}
  async writeDevice(){
    if(!this.canWrite)return;
    const sections=["buttons","displayitems"];
    const colorChanged=this.original.core.color!==this.config.core.color;
    const pick=raw=>({...Object.fromEntries(sections.map(k=>[k,clone(raw[k])])),...(colorChanged?{core_color:raw.core.color}:{})});
    if(!confirm("Apply changed layout / main color to "+this.id+" at "+this.readAddress+"? The panel may briefly reinitialize. MQTT brokers are not sent. Only an explicitly changed main color can modify core settings."))return;
    const baseline=pick(this.original),draft=pick(this.config),address=this.readAddress;
    this.writeDiagnostics=null;this.writing=true;this.notice="Applying layout and verifying readback…";this.render();
    try{
      const result=await this._hass.callWS({type:DOMAIN+"/write_layout",address,device_id:this.id,baseline,draft});
      if(!result.verified){this.writeDiagnostics=result.diagnostics||null;this.readAddress="";this.notice="Write not verified: "+result.reason+" Export draft if needed, then read the device again.";return}
      this.original=clone(result.config);this.config=clone(result.config);
      this.selected=null;if(!this.pages.includes(this.page))this.page=this.pages[0];
      this.notice=result.changed.length?"Layout applied and verified on device. Save runtime separately for HA actions.":"No changes needed.";
    }catch(e){this.readAddress="";this.notice="Write stopped: "+(e.message||String(e))+". Read the device again before retrying."}
    finally{this.writing=false;this.render()}
  }
  changelogContent(){
    if(!this.changelogEntries)return '<p class="muted">'+(this.changelogError?"Could not load local version history. Close and reopen to retry.":"Loading version history…")+'</p>';
    return this.changelogEntries.map(entry=>'<section class="release-note"><h3>v'+E(entry.version)+(entry.version===VERSION?' · installed':'')+'</h3>'+(entry.date?'<p class="muted">'+E(entry.date)+'</p>':'')+'<ul>'+entry.changes.map(c=>'<li>'+E(c)+'</li>').join("")+'</ul>'+(entry.notes||[]).map(n=>'<p class="muted">'+E(n)+'</p>').join("")+'</section>').join("");
  }
  changelogPanel(){
    return '<section id="changelogPanel" class="changelog" '+(this.changelogOpen?"":"hidden")+'><div class="toolbar"><h2>Version history</h2><button id="closeChangelog" class="secondary">Close</button></div><div id="changelogContent">'+this.changelogContent()+'</div><a href="https://github.com/sin7ek/button-plus-studio/blob/main/CHANGELOG.md" target="_blank" rel="noopener noreferrer">Full changelog on GitHub</a></section>';
  }
  async toggleChangelog(){
    this.changelogOpen=!this.changelogOpen;
    const panel=this.shadowRoot.getElementById("changelogPanel");
    panel.hidden=!this.changelogOpen;
    this.shadowRoot.getElementById("changelogToggle").setAttribute("aria-expanded",String(this.changelogOpen));
    if(!this.changelogOpen||this.changelogEntries||this.changelogLoading)return;
    this.changelogError=false;this.changelogLoading=true;
    const update=()=>{const el=this.shadowRoot.getElementById("changelogContent");if(el)el.innerHTML=this.changelogContent()};
    update();
    try{
      const response=await fetch("/button-plus-studio-assets/changelog.json?v="+encodeURIComponent(VERSION),{cache:"no-cache"});
      if(!response.ok)throw Error("Changelog unavailable");
      const data=await response.json();
      if(!Array.isArray(data)||!data.length||data[0].version!==VERSION||data.some(e=>typeof e.version!=="string"||!Array.isArray(e.changes)))throw Error("Invalid changelog");
      this.changelogEntries=data;
    }catch(e){this.changelogError=true}
    finally{this.changelogLoading=false;update()}
  }
  diagnosticsPanel(){
    const d=this.writeDiagnostics;
    if(!d)return "";
    return '<details open class="memory"><summary>Layout write diagnostics</summary><p class="muted">HTTP status: '+E(d.http_status??"No response")+' · Successful readbacks: '+E(d.successful_reads??0)+'</p><p>Copy this report for troubleshooting. No MQTT payloads or broker credentials included.</p><textarea id="writeReport" readonly rows="12" style="width:100%;font-family:monospace">'+E(JSON.stringify(d,null,2))+'</textarea><button id="copyReport" class="secondary">Select report</button></details>';
  }
  get hasChanges(){return this.config&&this.original&&JSON.stringify(this.config)!==JSON.stringify(this.original)}
  get changeSummary(){
    if(!this.original||!this.config)return "";
    return ["core","buttons","displayitems","brokers","sensors"].filter(k=>JSON.stringify(this.original[k])!==JSON.stringify(this.config[k])).join(", ")||"None";
  }
  displayValue(item){
    const binding=this.profile?.displays.find(x=>x.id===String(item.displayitemid));
    const raw=binding?formatValue(this.mediaBindingState(binding),binding):this.displayValues[this.id]?.[String(item.displayitemid)];
    if(raw===undefined||raw===null)return "—";
    const n=Number(raw);return raw!==""&&Number.isFinite(n)&&Number.isInteger(item.round)&&item.round>=0&&item.round<=6?n.toFixed(item.round):String(raw);
  }
  mediaBindingState(binding){
    const state=this._hass?.states?.[binding.entity],m=this.mediaStatus?.[this.id],d=this.profile?.media_detector;
    if(!binding.attribute?.startsWith("studio_media_")||!m||![d?.primary,d?.fallback].includes(binding.entity))return state;
    return {state:"detected",attributes:{...state?.attributes,studio_media_provider:m.route==="none"?"":m.provider,studio_media_quality:m.quality,studio_media_source:m.route==="none"?"":m.key}};
  }
  mediaStatusText(){
    const m=this.mediaStatus?.[this.id];
    return m?m.provider+" · "+m.state+" · "+({ma_queue:"MA queue",primary:"Primary player",fallback:"Fallback player",none:"No active player"}[m.route]||m.route)+(m.quality?" · "+m.quality:""):"Save and enable runtime to detect the current source.";
  }
  updatePreview(){
    const status=this.shadowRoot?.getElementById("mediaStatus");if(status){status.textContent=this.mediaStatusText();status.style.color=this.mediaStatus?.[this.id]?.color||""}
    if(!this.config)return;
    this.shadowRoot.querySelectorAll("[data-field]").forEach(el=>{
      const item=this.config.displayitems.find(x=>String(x.displayitemid)===el.dataset.field);
      const value=el.querySelector(".live-value");if(item&&value)value.textContent=this.displayValue(item)
    });
    this.shadowRoot.querySelectorAll(".bar [data-pos]").forEach(el=>{const b=this.button(Number(el.dataset.pos));el.style.setProperty("--led-color",this.ledColor(b,"front"));el.style.setProperty("--wall-color",this.ledColor(b,"wall"));const top=el.querySelector("small"),label=el.querySelector("strong");if(top)top.textContent=this.dynamicText(b,"toplabel")||"Unassigned";if(label){const icon=this.dynamicIcon(b);if(icon){if(label.innerHTML!==icon)label.innerHTML=icon}else label.textContent=this.dynamicText(b,"label")}});
    this.shadowRoot.querySelectorAll("[data-memory]").forEach(el=>{const s=this._hass?.states?.[el.dataset.memory];if(s)el.querySelector("span").textContent=s.state+" "+(s.attributes?.unit_of_measurement||"")});
  }
  download(raw,suffix){
    const blob=new Blob([JSON.stringify(raw,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download=this.id+suffix+".json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  get pages(){const pages=[...new Set([...(this.config?.buttons||[]).map(b=>Number(b.page)),...(this.config?.displayitems||[]).map(b=>Number(b.page))])].filter(n=>Number.isInteger(n)&&n>0).sort((a,b)=>a-b);return pages.length?pages:[1]}
  get broker(){return this.config?.brokers.find(b=>b.defaultschema)?.brokerid}
  button(pos,create=false){
    let b=this.config.buttons.find(x=>x.position===pos&&x.page===this.page)||this.config.buttons.find(x=>x.position===pos&&x.page===0);
    if(!b&&create){b={buttonid:pos+"-"+this.page,position:pos,page:this.page,toplabel:"",label:"",svg:"",longdelay:40,longrepeat:15,leds:pos>2?[{frontwall:"front",onrgb:0,topics:[]},{frontwall:"wall",onrgb:0,topics:[]}]:[],topics:[]};this.config.buttons.push(b)}
    return b
  }
  addTemplate(key){
    const t=TEMPLATES[key];if(!t||!this.config)return;
    const n=Math.max(...this.pages)+1;if(n>20){this.notice="Page limit reached.";this.render();return}
    if(this.config.displayitems.some(x=>x.page===0)){this.notice="Move global fields to page 1 first to avoid overlapping layouts.";this.render();return}
    if(this.config.displayitems.length+t.fields.length>64||this.config.buttons.length+6>128){this.notice="Layout limit reached.";this.render();return}
    this.page=n;
    t.fields.forEach(([label,unit],index)=>{
      this.config.displayitems.push({displayitemid:this.nextItemId(),x:2+49*(index%2),y:15+25*Math.floor(index/2),page:n,boxtype:0,fontsize:2,align:1,width:47,label,unit,round:1,topics:[]})
    });
    t.buttons.forEach((label,i)=>{
      const pos=i+3;
      if(this.config.buttons.some(b=>b.position===pos&&b.page===0))return;
      const b=this.button(pos,true);b.toplabel=label;b.label="";b.svg=""
    });
    this.selected=null;this.notice=t.name+" template added as page "+n+". Select fields/buttons to connect entities and actions. Nothing activated.";this.render()
  }
  addPage(){
    const n=Math.max(...this.pages)+1;if(n>20){this.notice="Page limit reached.";this.render();return}
    if(this.config.displayitems.some(x=>x.page===0)){this.notice="Move existing global display items to page 1 before adding pages, to avoid overlapping layouts.";this.render();return}
    this.page=n;this.button(3,true);this.selected=null;this.render()
  }
  duplicatePage(){
    if(this.config.displayitems.some(x=>x.page===0)){this.notice="Move global fields to page 1 before duplicating a page.";this.render();return}
    const from=this.page,n=Math.max(...this.pages)+1;if(n>20)return;
    const items=this.config.displayitems.filter(i=>i.page===from),buttons=this.config.buttons.filter(b=>b.page===from);
    if(this.config.displayitems.length+items.length>64||this.config.buttons.length+buttons.length>128){this.notice="Layout limit reached.";this.render();return}
    for(const i of items){
      const copy=clone(i);copy.displayitemid=this.nextItemId();copy.page=n;
      copy.topics=(copy.topics||[]).filter(t=>t.eventtype===15&&!String(t.topic).startsWith("buttonplus/studio/"));
      this.config.displayitems.push(copy)
    }
    for(const b of buttons){
      const copy=clone(b);copy.page=n;copy.buttonid=copy.position+"-"+n;copy.topics=[];
      copy.leds=(copy.leds||[]).map(l=>({...l,onrgb:0,topics:[]}));this.config.buttons.push(copy)
    }
    this.page=n;this.selected=null;this.notice="Page duplicated: layout only, no button commands or Studio bindings copied.";this.render()
  }
  removePage(){
    if(this.pages.length<2||!confirm("Remove page "+this.page+" and its runtime bindings?"))return;
    const buttons=new Set(this.config.buttons.filter(b=>b.page===this.page).map(b=>b.buttonid));
    const items=new Set(this.config.displayitems.filter(i=>i.page===this.page).map(i=>String(i.displayitemid)));
    this.config.buttons=this.config.buttons.filter(b=>b.page!==this.page);
    this.config.displayitems=this.config.displayitems.filter(i=>i.page!==this.page);
    this.profile.bindings=this.profile.bindings.filter(b=>!buttons.has(b.button));
    this.profile.leds=this.profile.leds.filter(b=>!buttons.has(b.button));
    this.profile.displays=this.profile.displays.filter(b=>!items.has(b.id));
    this.profile.labels=(this.profile.labels||[]).filter(b=>!buttons.has(b.button));
    this.page=this.pages[0];this.selected=null;this.render()
  }
  nextItemId(){const used=new Set(this.config.displayitems.map(i=>String(i.displayitemid)));let id=0;while(used.has(String(id)))id++;return String(id)}
  attachFieldDrag(el){
    const item=this.config.displayitems.find(i=>String(i.displayitemid)===el.dataset.field);
    if(!item)return;
    el.addEventListener("pointerdown",e=>{
      if(this.reading||this.writing||e.button!==0)return;
      const frame=el.parentElement.getBoundingClientRect(),box=el.getBoundingClientRect();
      if(!frame.width||!frame.height)return;
      const resizing=e.target.classList.contains("resize-handle"),initial={x:item.x,y:item.y,width:item.width};
      const startX=e.clientX,startY=e.clientY;let moved=false,next=initial;
      el.setPointerCapture(e.pointerId);
      const move=ev=>{
        if(ev.pointerId!==e.pointerId)return;
        const dx=ev.clientX-startX,dy=ev.clientY-startY;
        if(!moved&&Math.hypot(dx,dy)<4)return;moved=true;
        next=geometry(initial,dx/frame.width*100,dy/frame.height*100,resizing,box.height/frame.height*100);
        el.style.left=next.x+"%";el.style.top=next.y+"%";el.style.width=next.width+"%";el.classList.add("dragging");
      };
      const end=ev=>{
        if(ev.pointerId!==e.pointerId)return;
        el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",end);el.removeEventListener("pointercancel",cancel);
        if(moved){Object.assign(item,next);this.selected={kind:"display",id:String(item.displayitemid)};this.render()}
      };
      const cancel=ev=>{if(ev.pointerId!==e.pointerId)return;el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",end);el.removeEventListener("pointercancel",cancel);this.render()};
      el.addEventListener("pointermove",move);el.addEventListener("pointerup",end);el.addEventListener("pointercancel",cancel);
    })
  }
  get nativeLed(){return !!this.broker && String(this.config?.info?.firmware||"").startsWith("3.")}
  setLedRule(b,side,entity,active,on,off,brightness=20,other_brightness=brightness,attribute="",conditions=[],auto_source=false){
    if(!["front","wall"].includes(side))return;
    const eventtype=side==="front"?28:29;
    const topic="buttonplus/studio/"+this.id+"/led/"+b.buttonid+"/"+side;
    const native=this.nativeLed;
    if(entity&&!this.broker)throw Error("No default local MQTT broker.");
    if(entity&&(!active.trim()||active.length>120))throw Error("Enter an active state, e.g. on or playing.");
    if(!Number.isInteger(brightness)||brightness<0||brightness>100)throw Error("Brightness must be 0–100.");
    const existing=(b.topics||[]).filter(t=>t.eventtype===eventtype&&t.topic!==topic);
    if(entity&&existing.length&&!confirm(native?"Other custom RGB topics may conflict with native control. Keep them and continue?":"Replace the existing custom RGB topic for this LED?"))return;
    this.profile.leds=this.profile.leds.filter(l=>!(l.button===b.buttonid&&l.side===side));
    b.topics=(b.topics||[]).filter(t=>!(t.eventtype===eventtype&&(t.topic===topic||(!native&&entity))));
    if(entity){
      if(!native)b.topics.push({brokerid:this.broker,eventtype,topic,payload:""});
      this.profile.leds.push({button:b.buttonid,side,entity,active,on,off,transport:native?"native":"custom",brightness,other_brightness,attribute,conditions,auto_source})
    }
    this.notice=native?(this.layoutChanged?"LED rule updated. Apply layout to remove any old Studio topic, then Save runtime.":"LED rule updated. Enable and Save runtime; no layout write required."):"LED rule updated. Apply layout, then enable and Save runtime.";
    this.render()
  }
  ledColor(b,side){
    const l=this.profile?.leds?.find(x=>x.button===b?.buttonid&&x.side===side);if(!l)return "#000000";
    const m=this.mediaStatus?.[this.id];if(l.auto_source&&m?.playing)return m.color;
    return ledAppearance(l,this._hass?.states?.[l.entity],this._hass?.states)[0];
  }
  addItem(){
    const id=this.nextItemId();
    if(this.config.displayitems.length>=64){this.notice="Display field limit reached.";this.render();return}
    this.config.displayitems.push({displayitemid:id,x:2,y:15,page:this.page,boxtype:0,fontsize:2,align:1,width:47,label:"New field",unit:"",round:1,topics:[]});this.selected={kind:"display",id:String(id)};this.render()
  }
  bindButton(b,entity,service,event,params={}){
    this.profile.bindings=this.profile.bindings.filter(x=>!(x.button===b.buttonid&&x.event===event));
    if(entity&&service)this.profile.bindings.push({button:b.buttonid,event,entity,service,...params})
  }
  bindDisplay(b,entity,attribute="",format="raw"){
    const id=String(b.displayitemid);this.profile.displays=this.profile.displays.filter(x=>x.id!==id);
    if(entity){
      if(!this.broker)throw Error("No default local MQTT broker in imported configuration");
      this.profile.displays.push({id,entity,attribute,format});
      b.topics=(b.topics||[]).filter(t=>t.eventtype!==15);
      b.topics.push({brokerid:this.broker,topic:"buttonplus/studio/"+this.id+"/display/"+id,payload:"",eventtype:15})
    }else b.topics=(b.topics||[]).filter(t=>!(t.eventtype===15&&t.topic.startsWith("buttonplus/studio/")))
  }
  configureNav(){
    if(!this.broker){this.notice="No default MQTT broker.";this.render();return}
    if(!confirm("Replace both display-button configurations on all pages with previous / next navigation?"))return;
    for(const [pos,payload] of [[1,"previous"],[2,"next"]]){
      this.config.buttons=this.config.buttons.filter(b=>b.position!==pos);
      this.profile.bindings=this.profile.bindings.filter(b=>!b.button.startsWith(pos+"-"));
      this.profile.leds=this.profile.leds.filter(b=>!b.button.startsWith(pos+"-"));
      this.profile.labels=(this.profile.labels||[]).filter(b=>!b.button.startsWith(pos+"-"));
      this.config.buttons.push({buttonid:pos+"-0",position:pos,page:0,toplabel:"",svg:"",longdelay:40,longrepeat:15,leds:[],topics:[{brokerid:this.broker,topic:"buttonplus/"+this.id+"/page/set",payload,eventtype:0}]})
    }this.notice="Navigation added to draft. Apply layout to verify.";this.render()
  }
  entities(domain=""){return searchEntities(this._hass?.states,domain,"").map(e=>e.id)}
  renderEntityPicker(id,domain,current,label){
    const chosen=this._hass?.states?.[current];const name=chosen?.attributes?.friendly_name||current||"Unassigned";
    return '<div class="entity-picker" data-picker="'+id+'" data-domain="'+E(domain)+'"><label for="'+id+'Search">'+E(label)+'</label><input id="'+id+'" type="hidden" value="'+E(current||"")+'"><div class="selection"><span id="'+id+'Chosen">'+E(name)+(current&&name!==current?' · '+E(current):'')+'</span><button type="button" class="secondary clear-choice" id="'+id+'Clear" aria-label="Clear selection">×</button></div><input id="'+id+'Search" type="search" placeholder="Search name or entity ID…" autocomplete="off" aria-controls="'+id+'Results"><div id="'+id+'Results" class="entity-results" hidden></div></div>'
  }
  attachPicker(id){
    const $=key=>this.shadowRoot.getElementById(key),input=$(id+"Search"),value=$(id),list=$(id+"Results");
    if(!input||!value||!list)return;
    const root=input.closest("[data-picker]");
    const choose=row=>{value.value=row?.id||"";this.updateAttributeLists(id,value.value);if(id==="entity")this.updateChoiceOptions(value.value);$(id+"Chosen").textContent=row?row.name+(row.name===row.id?"":" · "+row.id):"Unassigned";input.value="";list.hidden=true};
    const show=()=>{
      const rows=searchEntities(this._hass?.states,root.dataset.domain,input.value),visible=rows.slice(0,40);
      list.hidden=false;
      list.innerHTML=visible.map(r=>'<button type="button" class="entity-option" data-entity="'+E(r.id)+'"><span><b>'+E(r.name)+'</b><small>'+E(r.id)+'</small></span><span class="entity-state">'+E(r.state)+'</span></button>').join("")+'<p class="result-note">'+(rows.length?rows.length+" matching"+(rows.length>40?" · refine search":""):"No matching entities")+'</p>';
      list.querySelectorAll("[data-entity]").forEach(el=>el.onclick=()=>choose(visible.find(r=>r.id===el.dataset.entity)));
      input.onkeydown=e=>{if(e.key==="Escape"){list.hidden=true;return}if(e.key==="Enter"&&visible.length){e.preventDefault();choose(visible[0])}if(e.key==="ArrowDown"&&visible.length){e.preventDefault();list.querySelector("button")?.focus()}};
    };
    input.oninput=show;input.onfocus=show;$(id+"Clear").onclick=()=>choose(null);
    root.addEventListener("focusout",()=>setTimeout(()=>{if(!root.contains(this.shadowRoot.activeElement))list.hidden=true},0));
    root.setDomain=domain=>{root.dataset.domain=domain;if(value.value&&!value.value.startsWith(domain+"."))choose(null);if(!list.hidden)show()};
  }
  async save(){
    try{const p=await this._hass.callWS({type:DOMAIN+"/save",profile:this.profile});this.profile=p;this.profile.leds ||= [];this.profile.labels ||= [];this.notice=p.enabled?"Runtime bindings saved and enabled. "+p.bindings.length+" actions, "+p.leds.length+" LED rules.":"Runtime bindings saved (disabled).";await this.refresh(false);this.render()}catch(e){this.notice=e.message||String(e);this.render()}
  }
  exportConfig(){
    this.download(this.config,"-studio");
    this.notice="Exported draft. Keep your original backup and restore actual broker credentials if redacted.";this.render()
  }
  get selectedItem(){return this.selected?.kind==="display"?this.config?.displayitems.find(x=>String(x.displayitemid)===this.selected.id):null}
  renderIconEditor(b){
    if(b.position<=2)return "";
    const key=iconKey(b.svg),existing=!!b.svg&&!key;
    return '<div class="icon-editor"><h3>Button icon</h3><div class="toolbar"><select id="iconChoice">'+(existing?'<option value="existing" selected>Existing custom SVG</option>':'')+opt("None",!existing&&!key?"None":"")+Object.keys(ICONS).map(v=>opt(v,key)).join("")+'</select><button id="iconSave">Set icon</button></div><p class="muted">Simple SVG. On V1, use sparingly; icons may replace the main label.</p></div>'
  }
  attributeNames(entity,picker){
    const attrs=Object.keys(this._hass?.states?.[entity]?.attributes||{}).filter(x=>/^[a-zA-Z0-9_]+$/.test(x));
    const d=this.profile?.media_detector;
    if(["entity","labelEntity"].includes(picker)&&entity&&[d?.primary,d?.fallback].includes(entity))attrs.push("studio_media_provider","studio_media_source","studio_media_quality");
    return [...new Set(attrs)].sort();
  }
  attributeInput(id,entityPicker,entity,current){
    const attrs=this.attributeNames(entity,entityPicker);
    return '<label>Attribute (blank = entity state)<input id="'+id+'" list="'+id+'List" maxlength="80" value="'+E(current||"")+'"></label><datalist id="'+id+'List" data-attrs-for="'+entityPicker+'">'+attrs.map(a=>'<option value="'+E(a)+'"></option>').join("")+'</datalist>'
  }
  updateAttributeLists(picker,entity){
    const attrs=this.attributeNames(entity,picker);
    this.shadowRoot?.querySelectorAll('[data-attrs-for="'+picker+'"]').forEach(el=>el.innerHTML=attrs.map(a=>'<option value="'+E(a)+'"></option>').join(""))
  }
  formatInput(id,format){return '<label>Format<select id="'+id+'">'+["raw","percent"].map(v=>opt(v,format||"raw")).join("")+'</select></label>'}
  actionChoiceHTML(service,b={},entity=b?.entity||""){
    if(CYCLE_ACTIONS.has(service)){
      const options=choiceOptions(service,entity,this._hass?.states),selected=b?.choices||[];
      const all=[...new Set([...selected,...options])];
      return '<label>Cycle only these choices (optional)<select id="cycleChoices" multiple size="6">'+all.map(v=>'<option value="'+E(v)+'" '+(selected.includes(v)?"selected":"")+'>'+E(v)+(options.includes(v)?"":" (currently unavailable)")+'</option>').join("")+'</select></label><p class="muted" id="choiceStatus">No selection cycles through all live choices. Selected values that disappear are skipped.</p>'
    }
    if(!CHOICE_ACTIONS.has(service))return "";
    const options=choiceOptions(service,entity,this._hass?.states),choice=b?.choice||"";
    return '<label>Choice<select id="actionChoice"><option value="">Select a value</option>'+(choice&&!options.includes(choice)?'<option value="'+E(choice)+'" selected>'+E(choice)+' (currently unavailable)</option>':"")+options.map(v=>opt(v,choice)).join("")+'</select></label><p class="muted" id="choiceStatus">'+(options.length?"Available choices from HA: "+options.length:"No choices exposed by selected entity")+'</p>'
  }
  updateChoiceOptions(entity){
    const select=this.shadowRoot?.getElementById("actionChoice"),service=this.shadowRoot?.getElementById("service")?.value;
    const cycle=this.shadowRoot?.getElementById("cycleChoices");
    if(!service)return;
    if(cycle){
      const selected=Array.from(cycle.selectedOptions).map(o=>o.value),options=choiceOptions(service,entity,this._hass?.states),signature=JSON.stringify([entity,options]);
      if(cycle.dataset.signature===signature)return;
      cycle.dataset.signature=signature;
      cycle.innerHTML=[...new Set([...selected,...options])].map(v=>'<option value="'+E(v)+'" '+(selected.includes(v)?"selected":"")+'>'+E(v)+(options.includes(v)?"":" (currently unavailable)")+'</option>').join("");
      return;
    }
    if(!select)return;
    const value=select.value,options=choiceOptions(service,entity,this._hass?.states);
    const signature=JSON.stringify([entity,options]);
    if(select.dataset.signature===signature)return;
    select.dataset.signature=signature;
    select.innerHTML='<option value="">Select a value</option>'+(value&&!options.includes(value)?'<option value="'+E(value)+'">'+E(value)+' (currently unavailable)</option>':"")+options.map(v=>opt(v,value)).join("");
    select.value=value;
    const status=this.shadowRoot.getElementById("choiceStatus");
    if(status)status.textContent=options.length?"Available choices from HA: "+options.length:"No choices exposed by selected entity";
  }
  actionParamsHTML(service,b={},entity=b?.entity||""){
    return (RELATIVE.has(service)?'<div class="form-grid">'+(service==="media_player.volume_set"?numberField("actValue","Target %",b.value??20,0,100):numberField("actStep","Step %",b.step??2,1,25))+numberField("actMax","Ceiling %",b.maximum??60,1,100)+'</div>':"")+(REPEAT.has(service)?numberField("actInterval","Minimum repeat interval (ms)",b.interval??300,200,2000):"")+this.actionChoiceHTML(service,b,entity)
  }
  readActionParams(){
    const out={};for(const [id,key] of [["actValue","value"],["actStep","step"],["actMax","maximum"],["actInterval","interval"]]){const e=this.shadowRoot.getElementById(id);if(e){if(!e.value||!e.checkValidity())throw Error("Invalid action setting");out[key]=Number(e.value)}}const choice=this.shadowRoot.getElementById("actionChoice");if(choice){if(!choice.value)throw Error("Select an action choice");out.choice=choice.value}const cycle=this.shadowRoot.getElementById("cycleChoices");if(cycle)out.choices=Array.from(cycle.selectedOptions).map(o=>o.value);return out
  }
  conditionRow(r={}){
    return '<div class="condition"><label>Optional other entity ID<input data-rule="entity" value="'+E(r.entity||"")+'" placeholder="media_player.other"></label><div class="form-grid"><label>Attribute<input data-rule="attribute" list="ledAttributeList" value="'+E(r.attribute||"")+'" placeholder="state"></label><label>Match<select data-rule="operator">'+["equals","contains"].map(x=>opt(x,r.operator||"contains")).join("")+'</select></label><label>Value<input data-rule="value" value="'+E(r.value||"")+'" placeholder="Spotify"></label><label>Preset<select data-preset><option value="">Choose color</option>'+Object.entries(PRESETS).map(([k,v])=>'<option value="'+v+'">'+E(k)+'</option>').join("")+'</select></label><label>Color<input type="color" data-rule="color" value="'+E(r.color||"#1ed760")+'"></label><label>Brightness<input type="number" min="0" max="100" step="1" data-rule="brightness" value="'+E(r.brightness??20)+'"></label></div><button class="secondary" data-remove-rule>Remove condition</button></div>'
  }
  readConditions(){
    return Array.from(this.shadowRoot.querySelectorAll(".condition")).map(el=>{const out={};for(const input of el.querySelectorAll("[data-rule]")){if(!input.checkValidity()||input.dataset.rule==="value"&&!input.value.trim())throw Error("Complete all condition values");out[input.dataset.rule]=input.dataset.rule==="brightness"?Number(input.value):input.value}return out})
  }
  renderDynamicLabel(b){
    if(!this.nativeLed||b.position<=2)return "";
    const field=this.dynamicField||"label",l=(this.profile.labels||[]).find(x=>x.button===b.buttonid&&x.field===field);
    return '<div class="led-editor"><h3>Dynamic text (native MQTT)</h3><label>Field<select id="dynamicField">'+["label","toplabel","svg"].map(v=>opt(v,field)).join("")+'</select></label>'+this.renderEntityPicker("labelEntity","",l?.entity,"HA entity")+this.attributeInput("labelAttribute","labelEntity",l?.entity,l?.attribute)+(field==="svg"?'<label>Match<select id="iconOperator">'+["equals","contains"].map(v=>opt(v,l?.operator||"equals")).join("")+'</select></label><label>Match value<input id="iconMatch" value="'+E(l?.value||"playing")+'"></label><label>Matching icon<select id="activeIcon">'+["","music","play","pause","power","light","house"].map(v=>opt(v,l?.active_icon||"")).join("")+'</select></label><label>Other icon<select id="otherIcon">'+["","music","play","pause","power","light","house"].map(v=>opt(v,l?.other_icon||"")).join("")+'</select></label><p class="muted">Experimental on V1; one tiny icon at a time. Empty clears the icon. Avoid many dynamic SVGs.</p>':this.formatInput("labelFormat",l?.format))+'<button id="dynamicSave">Set dynamic text</button><p class="muted">Enable and Save runtime. Clear entity to remove mapping. Percent multiplies a 0–1 attribute by 100.</p></div>'
  }
  dynamicText(b,field){
    const l=(this.profile?.labels||[]).find(x=>x.button===b?.buttonid&&x.field===field);
    return l?formatValue(this.mediaBindingState(l),l):b?.[field]||""
  }
  dynamicIcon(b){
    const l=(this.profile?.labels||[]).find(x=>x.button===b?.buttonid&&x.field==="svg");
    if(l){const key=matches(scalar(this.mediaBindingState(l),l.attribute),l.value,l.operator)?l.active_icon:l.other_icon;return iconSvg(key)}
    return iconKey(b?.svg)?iconSvg(iconKey(b.svg)):b?.svg?"[SVG]":""
  }
  mediaPanel(){
    if(!this.profile)return "";
    const d=this.profile.media_detector||{};
    return '<details class="memory" '+(d.primary||d.fallback?"open":"")+'><summary>Media source detection</summary><p id="mediaStatus">'+E(this.mediaStatusText())+'</p>'+this.renderEntityPicker("mediaPrimary","media_player",d.primary,"Primary player (optional Music Assistant entity)")+this.renderEntityPicker("mediaFallback","media_player",d.fallback,"Fallback player (native WiiM or other HA player)")+'<button id="mediaSave" class="secondary">Set media detection</button><p class="muted">Uses the current MA stream provider when available, otherwise player attributes. Save runtime to activate. No additional device topics or credentials.</p></details>'
  }
  memoryPanel(){
    const cfg=this.config;if(!cfg)return "";
    const icons=cfg.buttons.filter(b=>b.svg).length,svgBytes=cfg.buttons.reduce((n,b)=>n+String(b.svg||"").length,0),topics=[...cfg.buttons,...cfg.displayitems].reduce((n,b)=>n+(b.topics||[]).length+(b.leds||[]).reduce((a,l)=>a+(l.topics||[]).length,0),0);
    const candidates=Object.entries(this._hass?.states||{}).filter(([id,s])=>id===this.profile?.memory_entity||(id.startsWith("sensor.")&&id.includes(this.id.toLowerCase())&&/heap|memory|geheugen/i.test(id+" "+s.attributes?.friendly_name)));
    return '<details class="memory"><summary>Device resource monitor · '+(cfg.info?.psram===false?"V1 / no PSRAM":"Device")+'</summary><p>'+this.pages.length+' pages · '+cfg.displayitems.length+' fields · '+topics+' custom topics · '+icons+' SVGs ('+svgBytes+' source characters) · '+(this.profile?.labels||[]).filter(l=>l.field==="svg").length+' dynamic icon mappings</p><p class="muted">Layout counts, not measured heap usage. Native feedback rules run in HA.</p><div id="heapSensors">'+candidates.map(([id,s])=>'<div data-memory="'+E(id)+'">'+E(s.attributes?.friendly_name||id)+': <span>'+E(s.state)+' '+E(s.attributes?.unit_of_measurement||"")+'</span></div>').join("")+(candidates.length?"":"No matching HA memory sensor exposed. Firmware status bar remains authoritative.")+'</div>'+this.renderEntityPicker("memoryEntity","sensor",this.profile?.memory_entity,"Optional free-heap sensor")+'<button id="memorySave" class="secondary">Set memory sensor</button></details>'
  }
  renderLedEditor(b){
    if(b.position<=2)return "";
    const side=this.ledSide||"front",l=this.profile.leds.find(x=>x.button===b.buttonid&&x.side===side);
    const brightness=l?.brightness??20,native=this.nativeLed;
    return '<div class="led-editor"><h3>RGB status feedback</h3><div class="toolbar"><span>Front: '+E(this.ledColor(b,"front"))+'</span><span>Wall: '+E(this.ledColor(b,"wall"))+'</span></div><label>LED<select id="ledSide">'+["front","wall"].map(v=>opt(v,side)).join("")+'</select></label>'+this.renderEntityPicker("ledEntity","",l?.entity,"HA state entity")+this.attributeInput("ledAttribute","ledEntity",l?.entity,l?.attribute)+'<label>Active state<input id="ledActive" value="'+E(l?.active||"on")+'" maxlength="120"></label><div class="color-pair"><label>Active<input id="ledOn" type="color" value="'+E(l?.on||"#00ff00")+'"></label><label>Other state<input id="ledOff" type="color" value="'+E(l?.off||"#000000")+'"></label></div><label>Active brightness (0–100)<input id="ledBrightness" type="number" min="0" max="100" step="1" value="'+E(brightness)+'" '+(!native?"disabled":"")+'></label>'+numberField("ledOtherBrightness","Other brightness (0–100)",l?.other_brightness??brightness,0,100)+'<label class="toggle"><input id="ledAutoSource" type="checkbox" '+(l?.auto_source?"checked":"")+'> Automatic media source color while playing</label><p class="muted">Uses the profile media detector; otherwise the regular LED rule applies.</p><h3>Priority conditions</h3><p class="muted">First match wins; blank attribute matches state. Optional entity ID overrides the selected entity for a condition.</p><div id="conditions">'+(l?.conditions||[]).map(r=>this.conditionRow(r)).join("")+'</div><button id="addCondition" class="secondary">+ Condition</button><p class="muted">'+(native?"Native MQTT · "+(l?.transport==="custom"||l&&!l.transport?"Set LED rule to migrate the old custom binding.":"No layout write needed for new rules."):"Legacy custom topic · brightness is controlled by firmware.")+'</p><div class="toolbar"><button id="ledSave">Set LED rule</button><button id="testLed" class="secondary">Test active color</button><button id="testLedOff" class="secondary">Test other color</button></div><p class="muted">Test colors send non-retained MQTT commands, independent of runtime. Save runtime to restore the state-driven color.</p></div>'
  }
  renderButtonBindings(b){
    const rules=this.profile.bindings.filter(x=>x.button===b.buttonid);
    return '<div class="binding-summary"><h3>Configured button events</h3>'+(rules.length?rules.map(r=>'<button type="button" class="secondary binding-row" data-edit-event="'+E(r.event)+'"><b>'+E(r.event)+'</b><span>'+E(ACTION_LABELS[r.service]||r.service)+(r.choice?" · "+E(r.choice):"")+'<small>'+E(r.entity)+'</small></span></button>').join(""):'<p class="muted">No actions configured yet.</p>')+'</div>'
  }
  renderInspector(){
    if(!this.config||!this.selected)return '<p class="muted">Select a display field or button to edit it.</p>';
    if(this.selected.kind==="button"){
      const b=this.button(this.selected.pos,true);const binding=this.profile.bindings.find(x=>x.button===b.buttonid && x.event===(this.editEvent||"shortpress"));
      const service=this.editService||binding?.service||"light.toggle";
      const entity=binding?.entity||"";
      return '<h2>Button '+E(b.buttonid)+'</h2><h3>Appearance</h3><div class="form-grid"><label>Top label<input id="toplabel" value="'+E(b.toplabel)+'"></label><label>Label<input id="label" value="'+E(b.label)+'"></label></div><button id="labelsave" class="secondary">Update labels</button><h3 class="section-title">Home Assistant action</h3><div class="form-grid"><label>Event<select id="event">'+EVENTS.map(v=>opt(v,this.editEvent||"shortpress")).join("")+'</select></label><label>Action<select id="service">'+actionOptions(service)+'</select></label></div>'+this.renderEntityPicker("entity",service.split(".")[0],entity,"Entity")+'<div id="actionParams">'+this.actionParamsHTML(service,binding)+'</div><div class="toolbar"><button id="bind">Set binding</button><button id="testAction" class="secondary">Test action</button></div><p class="muted">Set binding, enable runtime, then Save runtime. Studio volume_step and dim actions use the configured step and ceiling; standard volume_up/down use HA defaults. Test action executes once without saving.</p>'+this.renderButtonBindings(b)+this.renderIconEditor(b)+this.renderLedEditor(b)+this.renderDynamicLabel(b)
    }
    const b=this.selectedItem;if(!b)return "";
    const binding=this.profile.displays.find(x=>x.id===String(b.displayitemid));
    return '<h2>Display field '+E(b.displayitemid)+'</h2><div class="form-grid"><label>Label<input id="label" value="'+E(b.label)+'"></label><label>Unit<input id="unit" value="'+E(b.unit)+'"></label></div><h3>Position &amp; appearance</h3><div class="form-grid compact">'+["x","y","width","fontsize","round","page"].map(k=>'<label>'+k+'<input id="'+k+'" type="number" min="0" max="'+(k==="fontsize"?5:k==="round"?3:k==="page"?20:100)+'" value="'+E(b[k])+'"></label>').join("")+'</div>'+this.renderEntityPicker("entity","",binding?.entity,"HA entity")+this.attributeInput("displayAttribute","entity",binding?.entity,binding?.attribute)+this.formatInput("displayFormat",binding?.format)+'<button id="displaySave">Update field</button><button id="deleteField" class="secondary">Remove field</button>'
  }
  render(){
    const cfg=this.config,p=this.profile;
    let device=cfg?'<div class="device" style="--label-color:'+E(hexColor(cfg.core.color))+'"><div class="display" id="display">'+cfg.displayitems.filter(i=>i.page===0||i.page===this.page).map(i=>{
      const binding=p.displays.find(x=>x.id===String(i.displayitemid));
      const v=this.displayValue(i);
      return '<button class="field '+(this.selected?.id===String(i.displayitemid)?"selected-field":"")+'" data-field="'+E(i.displayitemid)+'" style="left:'+Math.max(0,Math.min(100,Number(i.x)||0))+'%;top:'+Math.max(0,Math.min(100,Number(i.y)||0))+'%;width:'+Math.max(5,Math.min(100,Number(i.width)||47))+'%"><small>'+E(i.label)+'</small><strong style="font-size:'+(10+clamp(Number(i.fontsize)||2,1,5)*4)+'px"><span class="live-value">'+E(v??"—")+'</span> <small>'+E(i.unit)+'</small></strong><span class="resize-handle" aria-hidden="true"></span></button>'
    }).join("")+'</div><div class="nav"><button data-pos="1">‹</button><span>PAGE '+this.page+'</span><button data-pos="2">›</button></div>'+[3,5,7].map(n=>'<div class="bar">'+[n,n+1].map(pos=>{const b=this.button(pos);return '<button data-pos="'+pos+'" style="--led-color:'+E(this.ledColor(b,"front"))+';--wall-color:'+E(this.ledColor(b,"wall"))+'"><small>'+E(this.dynamicText(b,"toplabel")||"Unassigned")+'</small><strong>'+(this.dynamicIcon(b)||E(this.dynamicText(b,"label")))+'</strong></button>'}).join("")+'</div>').join("")+'</div>':'<div class="empty">Import an existing Button+ JSON configuration to open the layout editor.</div>';
    this.shadowRoot.innerHTML='<style>'+CSS+'</style><header><button id="menu" class="secondary" aria-label="Open sidebar">☰</button><div><h1>Button+ Studio</h1><p>Home Assistant · Local MQTT</p></div><button id="changelogToggle" class="secondary version" aria-controls="changelogPanel" aria-expanded="'+String(!!this.changelogOpen)+'">v'+VERSION+' · Changelog</button></header><main>'+this.changelogPanel()+'<div class="toolbar discovery"><select id="discovered">'+this.deviceOptions()+'</select><button id="discover" class="secondary">Discover</button><span id="discovery-status" class="muted">Passive MQTT discovery</span></div><div class="toolbar connection"><label for="address">Button+ IP</label><input id="address" placeholder="192.168.x.x" value="'+E(this.address)+'" autocomplete="off"><button id="read" '+(this.reading?"disabled":"")+'>'+(this.reading?"Reading…":"Read device")+'</button><span class="muted">Local device</span></div><div class="toolbar"><label class="file">Import JSON<input id="import" type="file" accept=".json,application/json"></label><label class="file">Restore draft<input id="restoreDraft" type="file" accept=".json,application/json" '+(!this.readAddress||this.reading||this.writing?"disabled":"")+'></label><button id="export" '+(!cfg?"disabled":"")+'>Export draft</button><button id="apply" '+(!this.canWrite?"disabled":"")+'>'+(this.writing?"Applying…":"Apply layout")+'</button><button id="backup" class="secondary" '+(!this.original?"disabled":"")+'>Original backup</button><button id="reset" class="secondary" '+(!this.original||!this.hasChanges?"disabled":"")+'>Reset layout</button><button id="save" '+(!p?"disabled":"")+'>Save runtime</button><select id="profiles"><option value="">Saved profiles</option>'+this.profiles.map(x=>opt(x.device_id,p?.device_id)).join("")+'</select></div><p class="notice" role="status">'+E(this.notice)+'</p>'+this.diagnosticsPanel()+(cfg?'<div class="device-info"><b>'+E(this.id)+'</b> · Firmware '+E(cfg.info?.firmware||'unknown')+' · PSRAM '+E(cfg.info?.psram===false?'no':cfg.info?.psram===true?'yes':'unknown')+' · Changed sections: '+E(this.changeSummary)+'</div>':'')+(cfg&&validColor(cfg.core.color)?'<div class="toolbar main-color"><label for="mainColor">Main text / label color</label><input id="mainColor" type="color" value="'+E(hexColor(cfg.core.color))+'"><span class="muted">Global firmware color · Apply layout to save</span></div>':'')+(p?'<label class="toggle"><input id="enabled" type="checkbox" '+(p.enabled?"checked":"")+'> Enable runtime actions and display publishing after Save runtime</label>':'')+'<section class="layout"><div><div class="pages">'+(cfg?this.pages.map(n=>'<button data-page="'+n+'" class="'+(n===this.page?"active":"secondary")+'">'+n+'</button>').join("")+'<button id="addPage" class="secondary">+ Page</button><button id="duplicatePage" class="secondary">Duplicate</button><button id="removePage" class="secondary" '+(this.pages.length<=1?"disabled":"")+'>Delete page</button><button id="global" class="secondary">Global → page 1</button>':'')+'</div>'+device+(cfg?'<div class="toolbar"><button id="addItem">+ Field</button><select id="template"><option value="">Page templates</option>'+Object.entries(TEMPLATES).map(([k,t])=>'<option value="'+k+'">'+E(t.name)+'</option>').join("")+'</select><button id="addTemplate" class="secondary">Add template</button><button id="nav" class="secondary">Set navigation</button></div>':'')+'</div><aside>'+this.renderInspector()+'</aside></section>'+this.mediaPanel()+this.memoryPanel()+(p?'<details><summary>Runtime bindings ('+(p.bindings.length+p.displays.length+(p.leds?.length||0)+(p.labels?.length||0))+')</summary><pre>'+E(JSON.stringify(p,null,2))+'</pre></details>':'')+'<section class="monitor"><div class="toolbar"><h2>MQTT event monitor</h2><button id="learn" class="secondary">'+(this.learn?"Learning…":"Learn button")+'</button><button id="pause" class="secondary">'+(this.paused?"Resume":"Pause")+'</button><button id="filter" class="secondary">'+(this.onlyCurrent?"All devices":"Current device only")+'</button></div><div id="monitor"></div></section></main>';
    const $=id=>this.shadowRoot.getElementById(id); const on=(id,fn)=>{if($(id))$(id).onclick=fn};
    on("changelogToggle",()=>this.toggleChangelog());on("closeChangelog",()=>this.toggleChangelog());
    on("copyReport",()=>{$("writeReport").focus();$("writeReport").select()});
    on("menu",()=>this.dispatchEvent(new CustomEvent("hass-toggle-menu",{bubbles:true,composed:true})));
    this.attachPicker("entity");this.attachPicker("ledEntity");this.attachPicker("labelEntity");this.attachPicker("memoryEntity");this.attachPicker("mediaPrimary");this.attachPicker("mediaFallback");
    on("discover",()=>this.discover());
    on("mediaSave",()=>{const primary=$("mediaPrimary").value,fallback=$("mediaFallback").value;if(primary&&primary===fallback){this.notice="Select different players.";}else{this.profile.media_detector={primary,fallback};this.notice="Media detection configured; enable and Save runtime.";}this.render()});
    on("memorySave",()=>{this.profile.memory_entity=$("memoryEntity").value;this.notice="Memory sensor selected; Save runtime to remember it.";this.render()});
    if($("mainColor"))$("mainColor").oninput=e=>{cfg.core.color=parseInt(e.target.value.slice(1),16);this.shadowRoot.querySelector(".device")?.style.setProperty("--label-color",e.target.value);$("apply").disabled=!this.canWrite;$("reset").disabled=!this.hasChanges;const info=this.shadowRoot.querySelector(".device-info");if(info)info.textContent=this.id+" · Firmware "+(cfg.info?.firmware||"unknown")+" · PSRAM "+(cfg.info?.psram===false?"no":cfg.info?.psram===true?"yes":"unknown")+" · Changed sections: "+this.changeSummary};
    $("discovered").onchange=e=>{const d=this.devices.find(x=>x.id===e.target.value);if(!d)return;if(d.address){this.address=d.address;$("address").value=d.address;$("apply").disabled=!this.canWrite}else{this.address="";$("address").value="";$("apply").disabled=true;this.notice="Device detected, but its local IP is unknown. Enter the IP manually.";$("address").focus();this.shadowRoot.querySelector(".notice").textContent=this.notice}};
    on("addTemplate",()=>{const key=$("template").value;if(key)this.addTemplate(key)});
    on("iconSave",()=>{const choice=$("iconChoice").value,b=this.button(this.selected.pos,true);if(choice!=="existing")b.svg=iconSvg(choice);this.render()});
    $("address").oninput=e=>{this.address=e.target.value;$("apply").disabled=!this.canWrite};
    $("address").onkeydown=e=>{if(e.key==="Enter")this.readDevice()};
    on("read",()=>this.readDevice());on("apply",()=>this.writeDevice());on("backup",()=>this.download(this.original,"-original"));on("reset",()=>{if(confirm("Reset layout and discard unsaved bindings?")){const address=this.readAddress;this.importConfig(this.original);this.readAddress=address;this.render()}});
    $("restoreDraft").onchange=async e=>{try{if(e.target.files[0])this.restoreDraft(JSON.parse(await e.target.files[0].text()))}catch(err){this.notice=err.message;this.render()}};
    $("import").onchange=async e=>{try{if(this.hasChanges&&!confirm("Discard unsaved layout changes?"))return;if(e.target.files[0])this.importConfig(JSON.parse(await e.target.files[0].text()))}catch(err){this.notice=err.message;this.render()}};
    $("profiles").onchange=e=>{if(e.target.value)this.openProfile(e.target.value)};
    on("export",()=>this.exportConfig());on("save",()=>this.save());on("learn",()=>{this.learn=!this.learn;this.paused=false;this.render()});on("pause",()=>{this.paused=!this.paused;this.render()});on("filter",()=>{this.onlyCurrent=!this.onlyCurrent;this.render()});
    if($("enabled"))$("enabled").onchange=e=>{p.enabled=e.target.checked};
    this.shadowRoot.querySelectorAll("[data-page]").forEach(el=>el.onclick=()=>{this.page=Number(el.dataset.page);this.selected=null;this.render()});
    this.shadowRoot.querySelectorAll("[data-pos]").forEach(el=>el.onclick=()=>{this.selected={kind:"button",pos:Number(el.dataset.pos)};this.editEvent="shortpress";this.editService=null;this.ledSide="front";this.render()});
    this.shadowRoot.querySelectorAll("[data-field]").forEach(el=>{el.onclick=()=>{this.selected={kind:"display",id:el.dataset.field};this.render()};this.attachFieldDrag(el)});
    on("addPage",()=>this.addPage());on("duplicatePage",()=>this.duplicatePage());on("removePage",()=>this.removePage());on("global",()=>{if(confirm("Move all shared display fields to page 1?")){cfg.displayitems.forEach(i=>{if(i.page===0)i.page=1});this.page=1;this.selected=null;this.render()}});on("addItem",()=>this.addItem());on("nav",()=>this.configureNav());
    this.shadowRoot.querySelectorAll("[data-edit-event]").forEach(el=>el.onclick=()=>{this.editEvent=el.dataset.editEvent;this.editService=null;this.render()});
    if($("event"))$("event").onchange=e=>{this.editEvent=e.target.value;this.editService=null;this.render()};
    if($("service"))$("service").onchange=e=>{this.editService=e.target.value;const root=this.shadowRoot.querySelector('[data-picker="entity"]');root?.setDomain(this.editService.split(".")[0]);$("actionParams").innerHTML=this.actionParamsHTML(this.editService,{},$("entity").value)};
    if($("ledSide"))$("ledSide").onchange=e=>{this.ledSide=e.target.value;this.render()};
    on("testAction",()=>{try{const entity=$("entity").value,service=$("service").value,button=this.button(this.selected.pos,true).buttonid;if(!entity){this.notice="Select an HA entity first.";this.render();return}if(!confirm("Execute "+(ACTION_LABELS[service]||service)+" on "+entity+" now?"))return;this.runTest("test_action",{device_id:this.id,binding:{button,event:$("event").value,service,entity,...this.readActionParams()}})}catch(e){this.notice=e.message;this.render()}});
    const testLed=(color,brightness)=>{const b=this.button(this.selected.pos,true);this.runTest("test_led",{device_id:this.id,button:b.buttonid,side:$("ledSide").value,color,transport:this.nativeLed?"native":"custom",brightness:Number(brightness)})};
    on("testLed",()=>testLed($("ledOn").value,$("ledBrightness").value));on("testLedOff",()=>testLed($("ledOff").value,$("ledOtherBrightness").value));
    on("ledSave",()=>{try{this.setLedRule(this.button(this.selected.pos,true),$("ledSide").value,$("ledEntity").value,$("ledActive").value,$("ledOn").value,$("ledOff").value,Number($("ledBrightness").value),Number($("ledOtherBrightness").value),$("ledAttribute").value,this.readConditions(),$("ledAutoSource").checked)}catch(e){this.notice=e.message;this.render()}});
    on("addCondition",()=>{const el=$("conditions");if(el.children.length<24)el.insertAdjacentHTML("beforeend",this.conditionRow())});
    if($("conditions")){$("conditions").onclick=e=>{if(e.target.matches("[data-remove-rule]"))e.target.closest(".condition").remove()};$("conditions").onchange=e=>{if(e.target.matches("[data-preset]")&&e.target.value)e.target.closest(".condition").querySelector('[data-rule="color"]').value=e.target.value}}
    if($("dynamicField"))$("dynamicField").onchange=e=>{this.dynamicField=e.target.value;this.render()};
    on("dynamicSave",()=>{const b=this.button(this.selected.pos,true),field=$("dynamicField").value,entity=$("labelEntity").value;this.profile.labels=(this.profile.labels||[]).filter(l=>l.button!==b.buttonid||l.field!==field);if(entity)this.profile.labels.push({button:b.buttonid,field,entity,attribute:$("labelAttribute").value,format:$("labelFormat")?.value||"raw",...(field==="svg"?{value:$("iconMatch").value,operator:$("iconOperator").value,active_icon:$("activeIcon").value,other_icon:$("otherIcon").value}:{})});this.notice="Dynamic text updated; Save runtime to activate.";this.render()});
    on("labelsave",()=>{const b=this.button(this.selected.pos,true);b.toplabel=$("toplabel").value;b.label=$("label").value;this.render()});
    on("bind",()=>{try{const params=this.readActionParams(),b=this.button(this.selected.pos,true);b.toplabel=$("toplabel").value;b.label=$("label").value;this.bindButton(b,$("entity").value,$("service").value,$("event").value,params);this.render()}catch(e){this.notice=e.message;this.render()}});
    on("displaySave",()=>{try{const b=this.selectedItem;for(const k of ["x","y","width","fontsize","round","page"]){if(!$(k).checkValidity())throw Error("Invalid "+k)}b.label=$("label").value;b.unit=$("unit").value;for(const k of ["x","y","width","fontsize","round","page"])b[k]=Number($(k).value);this.bindDisplay(b,$("entity").value,$("displayAttribute").value,$("displayFormat").value);this.render()}catch(e){this.notice=e.message;this.render()}});
    on("deleteField",()=>{const id=this.selected.id;cfg.displayitems=cfg.displayitems.filter(i=>String(i.displayitemid)!==id);p.displays=p.displays.filter(i=>i.id!==id);this.selected=null;this.render()});
    if(this.writing || this.reading)this.shadowRoot.querySelectorAll("main button, main input, main select").forEach(el=>{el.disabled=true});
    this.renderMonitor();this.updatePreview()
  }
  async runTest(command,data){
    if(this.testing)return;this.testing=true;
    const notice=this.shadowRoot.querySelector(".notice");
    if(notice)notice.textContent="Testing…";
    try{const result=await this._hass.callWS({type:DOMAIN+"/"+command,...data});this.notice=result.message+(result.topic?" · "+result.topic:"")}
    catch(e){this.notice="Test failed: "+(e.message||String(e))}
    finally{this.testing=false;const el=this.shadowRoot.querySelector(".notice");if(el)el.textContent=this.notice}
  }
  renderMonitor(){
    const el=this.shadowRoot.getElementById("monitor");if(!el)return;
    const events=this.events.filter(e=>!this.onlyCurrent||e.device===this.id);
    if(this.config)for(const button of this.shadowRoot.querySelectorAll("[data-pos]")){const b=this.button(Number(button.dataset.pos));button.classList.toggle("recent-press",!!b&&b.buttonid===this.physicalButton&&Date.now()-Date.parse(this.lastPhysical)<3500)}
    el.innerHTML=events.length?events.slice(0,40).map(e=>'<div class="event"><time>'+E(new Date(e.time).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",second:"2-digit",fractionalSecondDigits:3}))+'</time><span>'+E(e.device)+'</span><span>'+E(e.button)+'</span><b>'+E(e.event)+'</b><span class="event-result">'+E(e.action?e.action+' · ':'')+E(e.result||'')+'</span></div>').join(""):'<p class="muted">Waiting for button events…</p>'
  }
}
const CSS=`
:host{display:block;color:var(--primary-text-color,#20252b);background:var(--primary-background-color,#f3f5f7);min-height:100vh;font:14px Manrope,system-ui,sans-serif}
*{box-sizing:border-box}header{display:flex;align-items:center;gap:14px;padding:20px 24px;border-bottom:1px solid var(--divider-color,#d5dbe0);background:var(--card-background-color,#fff)}
h1{font-size:23px;margin:0}header p{margin:4px 0 0;color:var(--secondary-text-color,#697580)}.version{margin-left:auto;white-space:nowrap;font:12px 'IBM Plex Mono',monospace}
main{max-width:1180px;margin:auto;padding:20px}.toolbar,.pages{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px}
button,.file{cursor:pointer;border:0;border-radius:8px;padding:10px 13px;background:#1a7990;color:#fff;font:inherit;font-weight:600}button:disabled{opacity:.4;cursor:default}
.secondary{background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#d5dbe0);color:var(--primary-text-color,#232b31)}
.active{background:#1a7990}.file input{display:none}.notice{min-height:20px;color:var(--secondary-text-color,#697580)}
.layout{display:grid;grid-template-columns:minmax(230px,380px) minmax(240px,1fr);gap:24px;align-items:start}
aside,details,.monitor{background:var(--card-background-color,#fff);border:1px solid var(--divider-color,#d5dbe0);border-radius:14px;padding:18px;margin-bottom:16px}
aside h2{margin:0 0 16px;font-size:20px}aside h3{margin:15px 0 6px;font-size:15px}.section-title{border-top:1px solid var(--divider-color,#d5dbe0);padding-top:16px}.form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}.form-grid.compact{grid-template-columns:repeat(3,minmax(0,1fr))}aside label{display:grid;gap:5px;margin:9px 0}input,select{width:100%;padding:10px;border:1px solid var(--divider-color,#d5dbe0);border-radius:7px;background:var(--primary-background-color,#f3f5f7);color:inherit;font:inherit}
.discovery select{max-width:100%;width:min(420px,100%)}.connection input{width:180px}.device-info{padding:10px 12px;border:1px solid var(--divider-color,#d5dbe0);border-radius:8px;margin-bottom:12px;overflow-wrap:anywhere}.toolbar select{width:auto}.toggle{display:flex;align-items:center;gap:8px;margin-bottom:15px}.toggle input{width:auto}.device{background:#1c2026;border:1px solid #343943;border-radius:12px;padding:12px;max-width:380px;color:#c3edf9}
.display{position:relative;aspect-ratio:4/3;background:#061221;border-radius:5px;overflow:hidden}.field{position:absolute;background:transparent;color:#b1e6f4;border-bottom:1px solid #237d99;text-align:left;padding:5px;border-radius:0;overflow:hidden}.field strong,.bar strong{display:block;font:600 19px 'IBM Plex Mono',monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.field small,.bar small{font-size:12px;display:block}.field strong small{display:inline;font-size:10px;font-weight:400}.field strong{line-height:1.2}.field:hover,.bar button:hover{outline:2px solid #4bb7d5}.field{touch-action:none;cursor:grab}.field.dragging{cursor:grabbing;z-index:5}.selected-field{outline:2px solid #4bb7d5;z-index:2}.resize-handle{position:absolute;bottom:0;right:0;width:17px;height:17px;background:linear-gradient(135deg,transparent 50%,#4bb7d5 51%);cursor:ew-resize}.led-editor{border-top:1px solid var(--divider-color,#d5dbe0);margin-top:16px;padding-top:8px}.color-pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}.color-pair input{height:42px;padding:4px}.entity-picker{position:relative;margin:12px 0}.entity-picker label{margin:0 0 6px}.selection{display:flex;align-items:center;gap:8px;font-size:12px;margin-bottom:6px;overflow-wrap:anywhere}.selection span{flex:1}.clear-choice{padding:3px 8px}.entity-results{border:1px solid var(--divider-color,#d5dbe0);border-radius:8px;max-height:236px;overflow:auto;background:var(--card-background-color,#fff);margin-top:5px}.entity-option{width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;text-align:left;background:transparent;color:inherit;border-radius:0;border-bottom:1px solid var(--divider-color,#d5dbe0);padding:10px;font-weight:400}.entity-option:hover,.entity-option:focus{background:var(--secondary-background-color,#e4edf0)}.entity-option small{display:block;color:var(--secondary-text-color,#697580);overflow-wrap:anywhere;font-size:11px}.entity-option span:first-child{min-width:0}.entity-state{font:11px "IBM Plex Mono",monospace;text-align:right;max-width:35%;overflow-wrap:anywhere}.result-note{margin:8px;font-size:11px;color:var(--secondary-text-color,#697580)}.icon-editor{border-top:1px solid var(--divider-color,#d5dbe0);margin-top:16px;padding-top:8px}.icon-editor select{min-width:125px}.bar strong svg{vertical-align:middle}
.nav,.bar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:8px;background:#262a31;padding:9px;border-radius:4px}.nav button{background:#353b45}.bar button{width:46%;min-height:58px;background:#09172a;color:#c3edf9;overflow:hidden;border-left:4px solid var(--led-color,#000);box-shadow:0 0 10px var(--wall-color,#000)}
.device .field>small,.device .bar button>small{color:var(--label-color,#fff)}.main-color input{width:55px;height:36px;padding:3px}.empty{padding:30px;border:1px dashed var(--divider-color,#b6c0c5);border-radius:12px}.muted{color:var(--secondary-text-color,#697580)}
.monitor{margin-top:20px}.monitor h2{margin:0 auto 0 0;font-size:17px}.event{display:grid;grid-template-columns:110px 1fr 50px 1fr;gap:8px;padding:8px;border-top:1px solid var(--divider-color,#d5dbe0);font:12px 'IBM Plex Mono',monospace;overflow-wrap:anywhere}.binding-row{display:flex;align-items:center;text-align:left;gap:12px;width:100%;margin:4px 0}.binding-row span{min-width:0;overflow-wrap:anywhere}.binding-row small{display:block;color:var(--secondary-text-color,#777);font-weight:400}.recent-press{outline:2px solid #22d3ee;outline-offset:2px}.condition{border:1px solid var(--divider-color,#444);border-radius:8px;padding:8px;margin:8px 0}.event-result{grid-column:2/-1;color:var(--secondary-text-color,#697580)}pre{overflow:auto;font:12px 'IBM Plex Mono',monospace}
.changelog{padding:16px;margin-bottom:16px;border:1px solid var(--divider-color,#444);border-radius:8px;background:var(--card-background-color,#fff)}.changelog[hidden]{display:none}.changelog .toolbar h2{margin:0 auto 0 0}.release-note{padding:12px 0;border-top:1px solid var(--divider-color,#444)}.release-note h3{margin:0}.release-note li{margin:6px 0}.changelog a{color:var(--primary-color,#0089a8)}
@media(max-width:680px){main{padding:12px}.layout{grid-template-columns:1fr}header{padding:14px}.event{grid-template-columns:95px 1fr 40px 1fr}.device{margin:auto}}
`;
customElements.define("button-plus-studio",Studio);

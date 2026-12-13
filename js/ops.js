function panel(title,html){
  $('opsContent').innerHTML='<h2>'+esc(title)+'</h2>'+html
  if(!$('ops').open)$('ops').showModal()
}
let lastResponse=0
function renderHealth(){
  lastResponse=Date.now()
  if(state.health)appStartedAt=Date.now()-state.health.uptime*1000
  healthLabel()
}
function healthLabel(){
  const h=state.health
  const stale=Date.now()-lastResponse>Math.max(35000,(state.settings.autoRefresh||0)*3000)
  const lost=stale&&(!lastResponse||Number(state.settings.autoRefresh)>0)
  const problem=lost||h?.error||h?.active===false
  $('healthButton').classList.toggle('offline',!!problem)
  $('healthButton').textContent=lost?'Нет обновлений':problem?'Сбой мониторинга':h?.internet===false?'Нет связи':'Система'
}
setInterval(healthLabel,5000)
function fields(data){
  return '<div class="fields">'+Object.entries(data).map(([k,v])=>'<div>'+esc(k)+'<strong>'+esc(v??'—')+'</strong></div>').join('')+'</div>'
}
async function openSystem(){
  const {health:h,settings:s}=await api('/api/state')
  const date=t=>t?new Date(t).toLocaleString():'—'
  panel('Состояние системы',fields({
    'Процесс работает':Math.floor(h.uptime/86400)+' д '+Math.floor(h.uptime/3600)%24+' ч '+Math.floor(h.uptime/60)%60+' мин',
    'Мониторинг':h.error||(!h.active?'Остановлен':h.busy?'Проверка':'Ожидание'),
    'Последний цикл':date(h.cycle),'Длительность':h.seconds+' с','Ожидается результатов':h.pending,'В очереди Telegram':h.queue,
    'База':(h.db/1048576).toFixed(1)+' МБ','Обслуживание базы':date(h.cleanup*1000),
    'Память MoonFox, МБ':h.resources.rssMB,'Память ПК, %':h.resources.memoryPercent,
    'Свободно, ГБ':h.resources.freeGB,'Последняя копия':h.backup,
    'Интернет':h.internet==null?'Выкл':h.internet?'Есть связь':'Нет ответа'
  })+'<p>Аптайм в таблицах рассчитан по успешным проверкам за текущий и 23 предыдущих часа. Часовые сводки хранятся год, события 90 дней.</p>'+
  [['backupEnabled','Ежедневные копии в data/backups (7 последних, включая настройки и токен)'],
  ['internetCheck','Проверять доступ в интернет через 1.1.1.1 и 8.8.8.8 раз в минуту'],
  ['dailyReport','Ежедневная сводка в Telegram']].map(([key,title])=>'<label><input type="checkbox" id="'+key+'" '+((s[key]??(key==='backupEnabled'))?'checked':'')+'> '+title+'</label>').join('')+
  '<label>Время отправки<input type="time" id="dailyTime" value="'+esc(s.dailyTime||'09:00')+'"></label><button id="sysSave">Сохранить</button>')
  $('sysSave').onclick=async()=>{
    await api('/api/settings/save',{backupEnabled:$('backupEnabled').checked,internetCheck:$('internetCheck').checked,dailyReport:$('dailyReport').checked,dailyTime:$('dailyTime').value||'09:00'})
    $('ops').close()
    await load()
  }
}
function objectLink(kind,x){
  return '<button class="objectLink" data-obj="'+esc(x.id)+'" data-type="'+kind+'" onclick="openObject(this.dataset.type,this.dataset.obj)">'+esc(x.name)+'</button>'
}
async function openObject(kind,id){
  const site=kind==='site',obj=(site?state.sites:state.routers).find(o=>o.id===id)
  if(!obj)return
  const {series,incidents,duration}=await api('/api/details',{kind,id})
  const r=obj.rule||{}
  const num=(key,title,max)=>'<label>'+title+'<input type="number" min="0" max="'+max+'" id="rule_'+key+'" value="'+Number(r[key]||0)+'"></label>'
  const times=['start','end'].map((k,i)=>'<label>'+(i?'До':'Без уведомлений с')+'<input type="time" id="rule_'+k+'" value="'+esc(r[k]||'')+'"></label>').join('')
  panel(obj.name,'<p>'+esc(obj.url||obj.address)+' · '+esc(statusText(obj.status))+'</p>'+
    '<select id="daysCount"><option>30</option><option>90</option><option>365</option></select><p>Доступность по дням · зелёный 100%, жёлтый от 95%, красный ниже, серый без данных</p><div id="trend"></div>'+
    '<h3>Правила</h3><p>Ноль означает общую настройку. Период тишины повторяется ежедневно.</p><form id="ruleForm"><div class="fields"><label>Шаблон<select id="preset"><option value="">Свой</option><option value="50,150,3">Роутер</option><option value="100,300,3">Сервер</option><option value="20,100,2">NAS</option><option value="1000,3000,2">Веб-сервис</option></select></label>'+
    num('warn','Предупреждение, мс',1000000)+num('crit','Критично, мс',1000000)+num('confirm','Проверок подряд',10)+num('minutes','Минимум минут сбоя',1440)+times+
    (site?'':'<label>SNMP v2c · переменная Windows с community<input id="snmpEnv" placeholder="MOONFOX_SNMP_NAS" value="'+esc(r.snmpEnv||'')+'">Аптайм агента, сек · '+(obj.snmpUptime??'нет данных')+'</label>')+
    '<label>Зависит от<select id="parentRouter"><option value="">Нет</option>'+state.routers.filter(o=>o.id!==id).map(o=>'<option value="'+esc(o.id)+'" '+(o.id===r.parent?'selected':'')+'>'+esc(o.name)+'</option>').join('')+'</select></label></div>'+
    '<button>Сохранить правила</button> <span id="ruleMessage"></span></form>'+
    '<h3>Инциденты · последние 200</h3>'+ (incidents.map(i=>'<p>'+new Date(i.started).toLocaleString()+' · '+esc(i.reason)+' · '+(i.ended?new Date(i.ended).toLocaleString():'продолжается')+' ('+Math.round(((i.ended||Date.now())-i.started)/60000)+' мин)</p>').join('')||'Нет инцидентов'))
  $('daysCount').onchange=()=>{
    const days=new Map()
    for(let i=Number($('daysCount').value)-1;i>=0;i--){
      const d=new Date()
      d.setDate(d.getDate()-i)
      days.set(d.toLocaleDateString(),{n:0,up:0,peak:0})
    }
    let count=0,ok=0
    for(const h of series){
      const d=days.get(new Date(h.hour*3600000).toLocaleDateString())
      if(!d)continue
      d.n+=h.n;d.up+=h.up;d.peak=Math.max(d.peak,h.high)
      count+=h.n;ok+=h.up
    }
    const peak=Math.max(1,...Array.from(days.values(),d=>d.peak))
    let bars='',cells=''
    for(const [date,d] of days){
      const rate=d.n?d.up/d.n:null
      const title=date+' · '+(d.n?(100*rate).toFixed(2)+'% · '+d.n+' проверок · пик '+d.peak+' мс':'нет данных')
      cells+='<span title="'+title+'" style="background:'+(rate===null?'#384461':rate===1?'#47db96':rate>=.95?'#ffbf45':'#ff5169')+'"></span>'
      bars+='<div title="'+title+'" style="flex:1;background:#44dcec;height:'+100*d.peak/peak+'%"></div>'
    }
    $('trend').innerHTML='<div class="days">'+cells+'</div>'+fields({'SLA по проверкам':count?(100*ok/count).toFixed(3)+'%':'—','Проверок':count,'Неуспешных':count-ok,'Инциденты за выбранное число суток, мин':Math.round(duration[$('daysCount').value]/60000)})+'<p>Пиковый отклик по дням, мс</p><div style="display:flex;align-items:end;gap:1px;height:80px">'+bars+'</div>'
  }
  $('daysCount').onchange()
  $('preset').onchange=e=>{if(e.target.value)e.target.value.split(',').forEach((v,i)=>$('rule_'+['warn','crit','confirm'][i]).value=v)}
  $('ruleForm').onsubmit=async e=>{
    e.preventDefault()
    const rule={parent:$('parentRouter').value}
    if(!site)rule.snmpEnv=$('snmpEnv').value.trim()
    for(const key of ['warn','crit','confirm','minutes','start','end'])rule[key]=$('rule_'+key).value
    const result=await api('/api/rule',{kind,id,rule})
    if(result.error){$('ruleMessage').textContent=result.error;return}
    $('ops').close()
    await load()
  }
}
const widgets=Array.from(document.querySelectorAll('#overview > .grid > .panel'))
function applyLayout(){
  const grid=widgets[0].parentNode
  let layout=[]
  try{layout=JSON.parse(localStorage.getItem('moonfox.widgets')||'[]')}catch{}
  widgets.forEach((w,i)=>{
    const row=layout.find(o=>o.id===i)
    w.hidden=!!row?.hidden
    w.classList.toggle('wideWidget',!!row?.wide)
    w.style.order=row?.order??i
    grid.appendChild(w)
  })
}
function openLayout(){
  showPage('overview')
  panel('Виджеты','<p>Перетащите строки для изменения порядка. Вид сохраняется в этом браузере.</p><div id="widgetList"></div><button id="widgetSave">Применить</button>')
  const list=$('widgetList')
  let moving
  for(const w of [...widgets].sort((a,b)=>a.style.order-b.style.order)){
    const row=document.createElement('div')
    row.className='widgetRow'
    row.draggable=true
    row.dataset.id=widgets.indexOf(w)
    row.innerHTML='<label><input type="checkbox" '+(w.hidden?'':'checked')+'> '+esc(w.querySelector('h3').textContent)+'</label><label><input type="checkbox" '+(w.classList.contains('wideWidget')?'checked':'')+'> Во всю ширину</label>'
    row.ondragstart=()=>moving=row
    row.ondragover=e=>e.preventDefault()
    row.ondrop=e=>{e.preventDefault();if(moving)list.insertBefore(moving,e.clientY>row.getBoundingClientRect().top+row.offsetHeight/2?row.nextSibling:row)}
    list.append(row)
  }
  $('widgetSave').onclick=()=>{
    localStorage.setItem('moonfox.widgets',JSON.stringify([...list.children].map((row,order)=>({order,id:Number(row.dataset.id),hidden:!row.querySelector('input').checked,wide:row.querySelectorAll('input')[1].checked}))))
    applyLayout()
    $('ops').close()
    render()
  }
}
function toggleTV(){
  showPage('overview')
  if(document.fullscreenElement)document.exitFullscreen()
  else document.documentElement.requestFullscreen()
}
document.addEventListener('fullscreenchange',()=>{document.body.classList.toggle('tv',!!document.fullscreenElement);renderGraphs()})
document.addEventListener('DOMContentLoaded',()=>{applyLayout();renderGraphs()})

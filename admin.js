'use strict'
const config=window.squadAdminConfig
const el=id=>document.getElementById(id)
const notice=el('notice'),result=el('result'),secret=el('secret'),password=el('newPassword')
let stamp=null
function clearSelection(){
 stamp=null
 el('kick').hidden=el('clear').hidden=true
 result.textContent=''
}
let token='',expiry
if(config && /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url) && /^sb_publishable_[\w-]+$/.test(config.key)){
 secret.disabled=el('login').querySelector('button').disabled=false
 notice.textContent='仅限管理员。离开或刷新此页面将退出管理。'
}else{
 notice.textContent='账号配置未加载，请刷新页面重试。'
}
async function call(path,body,auth=''){
 const headers={apikey:config.key,'Content-Type':'application/json'}
 if(auth)headers.Authorization='Bearer '+auth
 const controller=new AbortController()
 const timer=setTimeout(()=>controller.abort(),15000)
 try{
  const response=await fetch(config.url+path,{headers,method:'POST',cache:'no-store',
   signal:controller.signal,body:JSON.stringify(body),redirect:'error'})
  if(!response.ok)throw response.status
  return response.status===204?{}:await response.json()
 }finally{clearTimeout(timer)}
}
function lock(){
 clearTimeout(expiry)
 const old=token
 token=''
 el('login').reset()
 el('manage').reset()
 clearSelection()
 result.textContent=''
 el('desk').hidden=true
 el('gate').hidden=false
 notice.textContent='已退出管理。'
 if(old)call('/auth/v1/logout?scope=local',{},old).catch(()=>{})
}
window.addEventListener('pagehide',lock)
el('logout').onclick=lock
el('login').onsubmit=async e=>{
 e.preventDefault()
 const submit=el('login').querySelector('button')
 if(submit.disabled)return
 submit.disabled=true
 notice.textContent='正在验证…'
 try{
  const session=await call('/auth/v1/token?grant_type=password',{email:'sqwad-owner@players.sqwad.invalid',password:secret.value})
  const ok=await call('/functions/v1/sqwad-admin',{action:'check'},session.access_token)
  if(!ok.ok)throw 403
  token=session.access_token
  el('gate').hidden=true
  el('desk').hidden=false
  expiry=setTimeout(lock,15*60*1000)
  el('name').focus()
 }catch(error){
  notice.textContent=[400,401,403].includes(error)?'密码错误或无管理员权限。':'无法连接管理服务，请稍后重试。'
 }finally{submit.disabled=false;secret.value=''}
}
el('name').oninput=()=>{clearSelection();password.value=''}
el('manage').onsubmit=async e=>{
 e.preventDefault()
 const action=e.submitter?.value||'lookup'
 if(!token)return
 const name=el('name').value.toLowerCase()
 const body={action,name}
 if(action==='kick'||action==='clear'){
  const question=action==='kick'?'强制下线会中止对局，尚未同步的进度可能丢失。':'将清除已超时的占用，不会删除存档。'
  if(!stamp||!confirm(name+'　'+question+'确定继续？'))return
  body.stamp=stamp
 }else if(action!=='lookup'){
  if(!/^[0-9]{5,}$/.test(password.value)){result.textContent='请设置至少 5 位数字密码。';return}
  if(action==='reset'&&!confirm('重置 '+name+' 的登录密码？原有进度将保留。'))return
  body.password=password.value
 }
 password.value=''
 clearSelection()
 const inputs=el('manage').querySelectorAll('input,button')
 inputs.forEach(x=>x.disabled=true)
 result.textContent='正在处理…'
 const active=token
 try{
  const row=await call('/functions/v1/sqwad-admin',body,active)
  if(active!==token)return
  if(action==='lookup'){
   const state=row.presence
   const titles={lobby:'在线 · 大厅',training:'在线 · 训练场',match:'在线 · 对局中',settling:'结算中',offline:'离线'}
   const label=state.stale?'离线 · 占用已超时':state.phase!=='offline'&&state.age>=40?'重连中 · '+(90-state.age)+' 秒后释放':titles[state.phase]
   stamp=state.stamp
   el('kick').hidden=state.phase==='offline'
   el('clear').hidden=!state.stale
   result.textContent=name+'　'+label+'\n'+(row.revision?'　存档版本 '+row.revision+'\n资金 '+row.credits+'　仓库 '+row.groups+' 组':'　尚无云存档')
  }else result.textContent=name+({create:' 已创建。',reset:' 密码已重置。',kick:' 已下线。',clear:' 已解除占用。'})[action]
 }catch(error){
  if(active!==token)return
  if([401,403].includes(error)){lock();return}
  result.textContent=({404:'未找到该玩家。',409:action==='create'?'此账号已存在。':'状态已变化，请重新查询。',422:'保存失败，请检查账号和密码要求。'})[error]||'请求未确认，请先查询账号状态。'
 }finally{inputs.forEach(x=>x.disabled=false)}
}

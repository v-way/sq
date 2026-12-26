'use strict'
const $=id=>document.getElementById(id)
const store='sq-ledger-1',encoder=new TextEncoder()
const random=n=>crypto.getRandomValues(new Uint8Array(n))
const b64=data=>btoa(Array.from(new Uint8Array(data),x=>String.fromCharCode(x)).join(''))
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
let key,records=[],snapshot,timer
async function derive(secret,salt){
 const password=await crypto.subtle.importKey('raw',encoder.encode(secret),'PBKDF2',false,['deriveBits'])
 return crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},password,256)
}
async function decode(text){
 const {iv,data}=JSON.parse(text)
 const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv)},key,bytes(data))
 const rows=JSON.parse(new TextDecoder().decode(clear))
 if(!Array.isArray(rows)||rows.some(r=>!/^[a-z0-9_]{1,32}$/.test(r.name)||typeof r.hash!=='string'||typeof r.salt!=='string'))throw Error()
 return rows
}
async function publish(rows){
 const index={}
 for(const {name,salt,hash} of rows){
  const id=b64(await crypto.subtle.digest('SHA-256',encoder.encode(name)))
  index[id]={salt,hash}
 }
 if(key&&snapshot===localStorage.getItem(store))localStorage.setItem('sq-local-players-v1',JSON.stringify(index))
}
function cancel(){
 $('manage').reset()
 $('name').readOnly=false
 $('cancel').hidden=true
 $('submit').textContent='创建账号'
}
function draw(){
 $('accounts').replaceChildren()
 for(const row of records){
  const li=document.createElement('li'),name=document.createElement('span'),edit=document.createElement('button')
  name.textContent=row.name
  edit.className='secondary'
  edit.textContent='重置密码'
  edit.onclick=()=>{
   cancel()
   $('name').value=row.name
   $('name').readOnly=true
   $('cancel').hidden=false
   $('submit').textContent='保存新密码'
   $('password').focus()
  }
  li.append(name,edit)
  $('accounts').append(li)
 }
}
function lock(){
 clearTimeout(timer)
 key=null;records=[];snapshot=null
 cancel();draw()
 $('desk').hidden=true
 $('gate').hidden=false
 $('secret').value=$('message').textContent=$('notice').textContent=''
}
window.addEventListener('pagehide',lock)
$('logout').onclick=lock
$('cancel').onclick=cancel
$('login').onsubmit=async e=>{
 e.preventDefault()
 const button=$('login').querySelector('button')
 button.disabled=true
 try{
  const raw=await derive($('secret').value,bytes(seal.salt))
  key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
  await decode(JSON.stringify(seal))
  snapshot=localStorage.getItem(store)
  if(snapshot)records=await decode(snapshot)
  await publish(records)
  draw()
  $('gate').hidden=true
  $('desk').hidden=false
  timer=setTimeout(lock,15*60*1000)
 }catch{
  lock()
  $('notice').textContent='密码错误或本机账号簿无法读取。'
 }finally{button.disabled=false;$('secret').value=''}
}
async function persist(rows){
 const active=key,iv=random(12)
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},active,encoder.encode(JSON.stringify(rows)))
 if(!active||active!==key||localStorage.getItem(store)!==snapshot)throw Error()
 const text=JSON.stringify({iv:b64(iv),data:b64(data)})
 localStorage.setItem(store,text)
 snapshot=text;records=rows
 await publish(rows)
 cancel();draw()
}
$('manage').onsubmit=async e=>{
 e.preventDefault()
 const name=$('name').value.toLowerCase(),edit=$('name').readOnly,active=key
 if(!edit&&records.some(r=>r.name===name)){
  $('message').textContent='账号已存在。';return
 }
 $('submit').disabled=true
 try{
  if(!/^[0-9]{5,}$/.test($("password").value)){$("message").textContent="请输入 至少 5 位数字。";return}
  const salt=random(16),hash=b64(await derive($('password').value,salt))
  if(active!==key)return
  await persist([{name,salt:b64(salt),hash},...records.filter(r=>r.name!==name)])
  $('message').textContent=name+(edit?' 已重置密码。':' 已在本机创建。')
 }catch{$('message').textContent='保存失败，请检查存储空间或重新登录。'}
 finally{$('submit').disabled=false;$('password').value=''}
}
$('save').onclick=()=>{
 if(!snapshot){$('message').textContent='还没有账号。';return}
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([snapshot],{type:'application/json'}))
 link.download='SQ-'+new Date().toISOString().slice(0,10)+'.json'
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),3000)
}
$('restore').onclick=()=>$('file').click()
$('file').onchange=async()=>{
 const file=$('file').files[0]
 $('file').value=''
 if(!file)return
 try{
  if(file.size>5000000)throw Error()
  const rows=await decode(await file.text())
  if(!confirm('导入 '+rows.length+' 个账号并替换本机账号簿？'))return
  await persist(rows)
  $('message').textContent='已恢复备份。'
 }catch{$('message').textContent='无法读取此备份，本机账号未更改。'}
}

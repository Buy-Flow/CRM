(() => {
'use strict';
const X=window.CRMV2, U=window.CRMCloudUtils, S=X.state, $=X.$;
const local={get:X.dbGetAll,put:X.dbPut,bulk:X.dbBulkPut,del:X.dbDelete,bulkDel:X.dbBulkDelete};
const stages=['Novo cliente','Em atendimento','Em negociação','Aguardando retorno','Aguardando pagamento','Venda concluída','Venda perdida','Oportunidade futura'];
let client=null, channel=null, active=false, busy=false, refreshing=false, dirty=false, generation=0, realtime=false, revisions=new Map();
const status=(msg)=>{$('storageStatus').textContent=msg;};
const fail=(e)=>{console.error('CRM:',e?.message||e);status(active?'Banco conectado · operação não confirmada':'Salvo neste dispositivo');X.toast('Não foi possível concluir. Nenhuma gravação foi confirmada; atualize antes de tentar novamente.');};
const assert=(res)=>{if(res.error)throw res.error;return res.data;};
const refreshUI=()=>{S.selected.clear();X.refreshFilterOptions();X.renderList();};
async function allRows(c=client){
  let rows=[];
  for(let start=0;;start+=500){const part=assert(await c.from('crm_contacts').select('id,data,revision,deleted_at').order('id').range(start,start+499));rows=rows.concat(part);if(part.length<500)return rows;}
}
function installRows(rows){revisions=new Map(rows.map(r=>[r.id,Number(r.revision)]));return rows.filter(r=>!r.deleted_at).map(r=>r.data);}
async function refresh(){
  if(!active||busy||refreshing||document.hidden||$('detailsPanel').getAttribute('aria-hidden')==='false'||!$('importModal').classList.contains('hidden')){dirty=true;return;}
  refreshing=true;const g=generation;
  try{const rows=await allRows();if(active&&g===generation&&!busy){S.contacts=installRows(rows);refreshUI();status(realtime?'Banco compartilhado · tempo real':'Banco compartilhado · atualização automática');dirty=false;}}
  catch(e){status('Sem conexão · alterações não confirmadas');dirty=true;}
  finally{refreshing=false;}
}
async function apply(changes){
  if(!changes.length)return [];
  if(!active||busy||refreshing)throw new Error('Aguarde a atualização e tente novamente.');
  if(changes.length>250)throw new Error('Limite de 250 registros por operação.');
  busy=true;try{const rows=assert(await client.rpc('crm_apply',{p_changes:changes}));if(rows.length!==changes.length)throw new Error('Resposta incompleta; atualize antes de tentar novamente.');for(const row of rows)revisions.set(row.id,Number(row.revision));status('Gravação confirmada pelo banco');return rows;}
  catch(e){dirty=true;throw e;}finally{busy=false;}
}
X.dbGetAll=async()=>active?installRows(await allRows()):local.get();
X.dbPut=async c=>{requireCloud();if(!active)return local.put(c);await apply(U.putChanges([c],revisions));return c;};
X.dbBulkPut=async cs=>{requireCloud();return active?apply(U.putChanges(cs,revisions)):local.bulk(cs);};
X.dbDelete=async id=>{requireCloud();return active?apply(U.archiveChanges([id],revisions)):local.del(id);};
X.dbBulkDelete=async ids=>{requireCloud();return active?apply(U.archiveChanges(ids,revisions)):local.bulkDel(ids);};
X.updateContact=async(id,patch)=>{const i=S.contacts.findIndex(c=>c.id===id);if(i<0)throw new Error('Contato não encontrado');const updated={...S.contacts[i],...patch,updatedAt:X.nowIso()};await X.dbPut(updated);S.contacts[i]=updated;X.renderList();};
window.addEventListener('unhandledrejection',e=>{fail(e.reason);});
const button=(label,fn,primary=false)=>{const b=document.createElement('button');b.type='button';b.className='btn '+(primary?'primary':'ghost');b.textContent=label;b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){fail(e);}finally{b.disabled=false;}});return b;};
function saveFile(name,data){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function backup(){const contacts=await local.get();saveFile('crm-backup-local-'+X.todayKey()+'.json',{version:1,createdAt:X.nowIso(),contacts});X.toast('Backup local completo exportado.');}
const dialog=document.createElement('dialog');dialog.className='crm-cloud-dialog';dialog.innerHTML='<h2>Banco compartilhado</h2><p>Entre com um usuário autorizado. Não use chave secreta ou service_role.</p><form id="cloud-login"><label>URL do Supabase<input id="cloud-url" type="url" required placeholder="https://projeto.supabase.co"></label><label>Chave pública (anon / publishable)<input id="cloud-key" required autocomplete="off"></label><label>E-mail<input id="cloud-email" type="email" required autocomplete="username"></label><label>Senha<input id="cloud-password" type="password" required autocomplete="current-password"></label><button class="btn primary" type="submit" value="login">Entrar</button><button class="btn ghost" type="submit" value="signup">Criar primeiro acesso</button></form><div id="cloud-controls" class="crm-cloud-controls" hidden></div><p id="cloud-feedback" role="status"></p>';
document.body.append(dialog);
dialog.append(button('Fechar',()=>dialog.close()));
const prefKey='crm-integrado-cloud-preferred';
let cloudRequired=false;try{cloudRequired=sessionStorage.getItem(prefKey)==='yes';}catch{}
const requireCloud=()=>{if(cloudRequired&&!active)throw new Error('Conecte ao banco compartilhado antes de alterar os dados.');};
const useLocal=()=>{cloudRequired=false;try{sessionStorage.removeItem(prefKey);}catch{};status('Salvo neste dispositivo');};
dialog.append(button('Usar apenas dados locais',()=>{if(active)throw new Error('Desconecte primeiro.');if(confirm('Usar somente os dados deste aparelho, sem sincronização?')){useLocal();dialog.close();}}));
const feedback=msg=>{$('cloud-feedback').textContent=msg;};
async function disconnect(){
  if(busy||refreshing)throw new Error('Aguarde a operação atual.');const contacts=await local.get();generation++;const oldClient=client,oldChannel=channel;active=false;useLocal();realtime=false;channel=null;client=null;revisions.clear();S.contacts=contacts;refreshUI();status('Salvo neste dispositivo');$('cloud-login').hidden=false;$('cloud-controls').hidden=true;feedback('Desconectado. Dados locais preservados.');if(oldClient){if(oldChannel)await oldClient.removeChannel(oldChannel).catch(()=>{});await oldClient.auth.signOut().catch(()=>{});}
}
$('cloud-login').addEventListener('submit',async e=>{
  e.preventDefault();const form=e.currentTarget, submit=e.submitter||form.querySelector('button');submit.disabled=true;feedback('Validando conexão e permissões...');
  let candidate;
  try{
    if(active)return;
    const url=new URL($('cloud-url').value.trim()),key=$('cloud-key').value.trim();
    if(url.protocol!=='https:'||!url.hostname.endsWith('.supabase.co')||url.pathname!=='/'||url.search||url.hash)throw new Error('Informe uma URL HTTPS válida do Supabase.');
    if(key.startsWith('sb_secret_'))throw new Error('Chave secreta não permitida.');
    if(key.split('.').length===3){const payload=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role!=='anon')throw new Error('Somente chave pública anon.');}
    else if(!key.startsWith('sb_publishable_'))throw new Error('Chave pública inválida.');
    const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/+esm');
    candidate=createClient(url.origin,key,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}});
    const credentials={email:$('cloud-email').value.trim(),password:$('cloud-password').value};
    if(submit.value==='signup'){
      const signup=assert(await candidate.auth.signUp({...credentials,options:{emailRedirectTo:location.origin+location.pathname}}));
      if(!signup.session){feedback('Confira a confirmação no seu e-mail. Depois volte ao CRM e entre com a senha criada.');return;}
    }
    const auth=assert(await candidate.auth.signInWithPassword(credentials));
    assert(await candidate.rpc('crm_claim_membership'));
    const member=assert(await candidate.from('crm_members').select('role').eq('user_id',auth.user.id).maybeSingle());if(!member)throw new Error('Usuário não autorizado para o CRM.');
    const rows=await allRows(candidate);client=candidate;active=true;cloudRequired=true;try{sessionStorage.setItem(prefKey,'yes');}catch{};generation++;S.contacts=installRows(rows);refreshUI();status('Banco compartilhado · conectado');form.hidden=true;$('cloud-controls').hidden=false;feedback('Conectado. Nenhum dado local foi enviado automaticamente.');
    channel=client.channel('crm-contacts').on('postgres_changes',{event:'*',schema:'public',table:'crm_contacts'},()=>{dirty=true;void refresh();}).subscribe(s=>{realtime=s==='SUBSCRIBED';if(active)status(realtime?'Banco compartilhado · tempo real':'Banco compartilhado · atualização automática');});
  }catch(e){if(candidate&&!active)await candidate.auth.signOut().catch(()=>{});feedback('Conexão não concluída: '+String(e?.message||e));}
  finally{$('cloud-password').value='';submit.disabled=false;}
});
$('cloud-controls').append(button('Migrar contatos deste aparelho',async()=>{
  if(!active)return;
  const contacts=await local.get(),rows=await allRows(),plan=U.planMigration(contacts,rows);
  saveFile('crm-backup-pre-migracao-'+X.todayKey()+'.json',{version:1,createdAt:X.nowIso(),contacts});
  if(!confirm(plan.changes.length+' novos contatos; '+plan.skipped.length+' ignorados. Backup exportado. Importar sem sobrescrever registros existentes?'))return;
  let saved=0;try{for(let i=0;i<plan.changes.length;i+=100){await apply(plan.changes.slice(i,i+100));saved+=Math.min(100,plan.changes.length-i);}feedback(saved+' contatos importados; '+plan.skipped.length+' ignorados.');}
  catch(e){feedback('Importação interrompida: '+saved+' confirmados. Reexecute após verificar o banco.');throw e;}finally{await refresh();}
}),button('Backup dos contatos do banco',async()=>{const rows=await allRows();saveFile('crm-backup-banco-'+X.todayKey()+'.json',{version:1,createdAt:X.nowIso(),rows});}),button('Desconectar',disconnect));
const toolbar=document.createElement('div');toolbar.className='crm-integrated-toolbar';
toolbar.append(button('Novo cliente',()=>newClient(),true),button('Banco compartilhado',()=>dialog.showModal()),button('Backup local',backup));
document.querySelector('.topbar').after(toolbar);
const fields=[['city','Cidade'],['vehicleInterest','Veículo de interesse'],['tradeVehicle','Veículo na troca'],['entryValue','Entrada (R$)'],['monthlyBudget','Parcela pretendida (R$)'],['paymentMethod','Forma de pagamento'],['consultant','Consultor'],['salesStage','Etapa comercial']];
function addFields(container,c){const inputs={};for(const [key,label] of fields){const l=document.createElement('label');l.textContent=label;let el=document.createElement(key==='salesStage'?'select':'input');if(key==='salesStage'){for(const stage of stages){const opt=document.createElement('option');opt.value=opt.textContent=stage;el.append(opt);}}if(key==='entryValue'||key==='monthlyBudget'){el.type='number';el.min='0';el.step='0.01';}el.value=c[key]??(key==='salesStage'?stages[0]:'');l.append(el);container.append(l);inputs[key]=el;}return ()=>Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]));}
const renderDetails=X.renderDetails;
X.renderDetails=id=>{renderDetails(id);const c=X.contactById(id);if(!c)return;const section=document.createElement('section');section.className='crm-commercial-fields';const title=document.createElement('h3');title.textContent='Negociação';section.append(title);const grid=document.createElement('div');grid.className='crm-field-grid';section.append(grid);const values=addFields(grid,c);section.append(button('Salvar negociação',async()=>{await X.updateContact(id,values());X.toast('Negociação salva.');X.renderDetails(id);},true));$('detailsContent').prepend(section);};
function newClient(){
  const d=document.createElement('dialog');d.className='crm-cloud-dialog';d.innerHTML='<h2>Novo cliente</h2><form><label>Nome<input name="name" required></label><label>Telefone<input name="phone" type="tel"></label><label>Observação<textarea name="note"></textarea></label><div class="crm-field-grid"></div><button class="btn primary" type="submit">Cadastrar</button></form>';document.body.append(d);const f=d.querySelector('form'),get=addFields(d.querySelector('.crm-field-grid'),{});d.append(button('Cancelar',()=>d.close()));d.addEventListener('close',()=>d.remove());f.addEventListener('submit',async e=>{e.preventDefault();const b=f.querySelector('button');b.disabled=true;try{const fd=new FormData(f),now=X.nowIso(),name=String(fd.get('name')).trim();if(!name)throw new Error('Informe o nome.');const c={id:X.makeId(),name,phoneOriginal:String(fd.get('phone')),phone:X.normalizePhone(fd.get('phone'),'Brasil'),country:'Brasil',contacted:false,prospectStatus:'Não contatado',contactNote:String(fd.get('note')),nextContact:'',interactions:[],createdAt:now,updatedAt:now,...get()};if(U.phoneKey(c)&&S.contacts.some(v=>U.phoneKey(v)===U.phoneKey(c)))throw new Error('Telefone já cadastrado.');await X.dbPut(c);S.contacts.push(c);refreshUI();X.toast('Cliente cadastrado.');d.close();}catch(err){X.toast(String(err?.message||err));}finally{b.disabled=false;}});d.showModal();
}
const configuration=new URLSearchParams(location.hash.slice(1));
if(configuration.has('url')&&configuration.has('key')){
  try{sessionStorage.setItem('crm-integrado-config',JSON.stringify({url:configuration.get('url'),key:configuration.get('key')}));}catch{}
  history.replaceState(null,'',location.pathname+location.search);
}
try{const cfg=JSON.parse(sessionStorage.getItem('crm-integrado-config')||'null');if(cfg){$('cloud-url').value=cfg.url||'';$('cloud-key').value=cfg.key||'';cloudRequired=true;sessionStorage.setItem(prefKey,'yes');}}catch{}
if(cloudRequired){status('Reconecte ao banco compartilhado');dialog.showModal();}
setInterval(()=>{if(active)void refresh();},12000);
window.addEventListener('online',()=>{dirty=true;void refresh();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
})();

(function(root){
  'use strict';
  const phoneKey=(c)=>{const n=String(c.phone||'').replace(/[^0-9]/g,'');return n&&['brasil','brazil','br'].includes(String(c.country||'').toLowerCase())&&[10,11].includes(n.length)?'55'+n:n;};
  function planMigration(local,remote){
    const ids=new Set(remote.map(r=>r.id)), phones=new Set(remote.filter(r=>!r.deleted_at).map(r=>phoneKey(r.data)).filter(Boolean));
    const changes=[], skipped=[];
    for(const c of local){
      if(!c||typeof c.id!=='string'||!c.id||!String(c.name||'').trim()){skipped.push({id:c?.id,reason:'Registro inválido'});continue;}
      const p=phoneKey(c);
      if(ids.has(c.id)||p&&phones.has(p)){skipped.push({id:c.id,reason:'Já existe ID ou telefone'});continue;}
      changes.push({op:'put',id:c.id,expected_revision:0,data:c});ids.add(c.id);if(p)phones.add(p);
    }
    return {changes,skipped};
  }
  function putChanges(contacts,revisions){
    if(contacts.length>250)throw new Error('Divida a operação em lotes de até 250 contatos.');
    const ids=new Set();
    return contacts.map(c=>{if(ids.has(c.id))throw new Error('ID repetido no lote.');ids.add(c.id);return {op:'put',id:c.id,expected_revision:revisions.get(c.id)||0,data:c};});
  }
  function archiveChanges(ids,revisions){return ids.map(id=>{const revision=revisions.get(id);if(!revision)throw new Error('Atualize a lista antes de excluir.');return {op:'archive',id,expected_revision:revision};});}
  const api={phoneKey,planMigration,putChanges,archiveChanges};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.CRMCloudUtils=api;
})(globalThis);

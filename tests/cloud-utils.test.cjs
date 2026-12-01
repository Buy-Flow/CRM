const test=require('node:test'),assert=require('node:assert/strict'),U=require('../crm-filtros/cloud-utils.js');
test('normaliza telefone brasileiro',()=>assert.equal(U.phoneKey({phone:'(69) 99999-9999',country:'Brasil'}),'5569999999999'));
test('ignora duplicatas e preserva dados remotos',()=>{const local=[{id:'a',name:'A',phone:'+5569999999999'},{id:'b',name:'B',phone:'69999999999',country:'Brasil'},{id:'c',name:'C'}];const p=U.planMigration(local,[{id:'remote',data:{phone:'+5569999999999'}}]);assert.equal(p.changes.length,1);assert.equal(p.changes[0].id,'c');assert.equal(p.skipped.length,2);});
test('não ressuscita contato arquivado com mesmo ID',()=>{assert.equal(U.planMigration([{id:'a',name:'A'}],[{id:'a',deleted_at:'2026-12-01',data:{}}]).changes.length,0);});
test('envia revisão conhecida e impede exclusão sem revisão',()=>{assert.equal(U.putChanges([{id:'a'}],new Map([['a',4]]))[0].expected_revision,4);assert.throws(()=>U.archiveChanges(['x'],new Map()));});
test('rejeita duplicatas no mesmo lote',()=>assert.throws(()=>U.putChanges([{id:'a'},{id:'a'}],new Map())));

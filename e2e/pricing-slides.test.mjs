/**
 * Checks local pricing slide saves and layout reuse through an authenticated Host on a temporary database.
 * Run after build with node --test e2e/pricing-slides.test.mjs.
 * Expected results follow the pricing example and FR-148, FR-149 and FR-153.
 */
import assert from 'node:assert/strict'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {startLocalWeb} from '@deckagent/host'
import {fetchAuthorized} from './fixtures/browser-driver/http.mjs'

async function host(t) {
 const dir=await mkdtemp(join(tmpdir(),'pricing-slides-'))
 const app=await startLocalWeb({dataDir:dir})
 t.after(async()=>{await app.close();await rm(dir,{recursive:true,force:true})})
 return async(path,body,expected=200)=>{
 const res=await fetchAuthorized(app.origin,app.token,'/api/design-systems'+path,body===undefined?{}:{
 method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})
 assert.equal(res.status,expected)
 return res.json()
 }
}

test('create two named private systems without a provider and start with cards',async t=>{
 const call=await host(t)
 const a=await call('/quick-start',{name:'Studio A',expectedVersion:0})
 const b=await call('/quick-start',{name:'Studio B',expectedVersion:1})
 assert.equal(b.list.version,2)
 assert.deepEqual(b.list.designSystems.filter(d=>d.origin==='custom').map(d=>d.name),['Studio A','Studio B'])
 assert.deepEqual(await call('/'+a.saved.id+'/pricing'),{designVersion:1,version:0,layout:'cards',slides:[]})
 assert.equal((await call('/deckagent-neutral/pricing',undefined,409)).error.code,'DESIGN_SYSTEM_BUILT_IN')
 assert.equal((await call('/quick-start',{name:'Studio A',expectedVersion:2},409)).error.code,'DESIGN_SYSTEM_NAME_TAKEN')
})

const content = price => ({title:'Plans',featured:1,plans:[
 {label:'Trial',value:0,unit:'USD'},
 {label:'Pro',value:price,unit:'USD'},
 {label:'Team',value:199,unit:'USD'}
]})

test('a table edit sets the next layout only for A and preserves past slides and latest prices',async t=>{
 const call=await host(t)
 const create=async(name,expectedVersion)=>'/'+(await call('/quick-start',{name,expectedVersion})).saved.id+'/pricing'
 const a=await create('Studio A',0)
 const b=await create('Studio B',1)
 const first={id:'one',version:0,revision:0,designVersion:1,layout:'auto',content:content(49)}
 const original=await call(a,first)
 assert.equal(original.slides[0].layout,'cards')
 assert.deepEqual(await call(a,first),original)
 const add={...first,id:'two',version:1}
 await call(a,add)
 const edit={...first,version:2,revision:1,layout:'table',content:content(79)}
 const changed=await call(a,edit)
 assert.equal(changed.layout,'table')
 assert.deepEqual(changed.slides.map(slide=>[slide.layout,slide.revision]),[['table',2],['cards',1]])
 assert.deepEqual(changed.slides[0].content,content(79))
 assert.equal((await call(a,{...edit,layout:'cards'},409)).error.code,'DESIGN_SYSTEMS_STALE')
 assert.equal((await call(a,{...add,id:'three',version:3,content:{...content(42),plans:[]}},400)).error.code,'INVALID_REQUEST')
 assert.deepEqual(await call(a),changed)
 const third=await call(a,{...add,id:'three',version:3,content:content(29)})
 assert.equal(third.slides[2].layout,'table')
 assert.deepEqual(third.slides[2].content,content(29))
 assert.equal((await call(b,first)).layout,'cards')
 const amend=await call(a,{...add,revision:1,version:4,content:content(59)})
 assert.equal(amend.slides[1].layout,'cards')
 assert.equal(amend.layout,'table')
 assert.equal((await call(a)).version,5)
})


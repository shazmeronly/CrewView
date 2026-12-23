const keys = [
  'roster-library-v2','roster-cache-v1','training-v1','operational-times-v2-utc',
  'operational-display-mode-v1','cabin-mc-days-v1','calendar-layout-version',
  'calendar-options','roster-view','theme'
].map(key=>'crewview-'+key);
const object = x => !!x && typeof x === 'object' && !Array.isArray(x);
const snapshot = x => object(x) && Array.isArray(x.rows) && x.rows.length && x.rows.every(object);
function check(ok) {
  if (!ok) throw Error('Invalid or unsupported CrewView data. No records were replaced.');
}
function decode(text, importing=false) {
  const data=JSON.parse(text, (key,value)=>{
    check(!['__proto__','prototype','constructor'].includes(key));
    return value;
  });
  check(object(data) && data.format==='CrewView' && data.version===1 && object(data.records));
  for (const [key,value] of Object.entries(data.records)) {
    check(keys.includes(key) && typeof value==='string');
    if ([keys[4],keys[6],keys[8],keys[9]].includes(key)) continue;
    const parsed=JSON.parse(value,(name,v)=>{
      check(!['__proto__','prototype','constructor'].includes(name));
      if(importing && typeof v==='string') check(!/<[a-z!/]|\u0000/i.test(v));
      return v;
    });
    check(object(parsed));
    if(key===keys[0]) {
      check(parsed.version===2 && object(parsed.rosters));
      for(const [month,item] of Object.entries(parsed.rosters))
        check(/^\d{4}-\d{2}$/.test(month) && snapshot(item));
    }
    if(key===keys[1]) check(snapshot(parsed));
    if(key===keys[2]) check(Array.isArray(parsed.events) && parsed.events.every(object)
      && (!parsed.choices || object(parsed.choices)));
  }
  return data.records;
}

export async function openStore(call, legacy, report, recover=()=>{}) {
  let records={}, queue=Promise.resolve(), locked=false, scheduled=false, failure;
  const encode=()=>JSON.stringify({format:'CrewView',version:1,records});
  const clean=()=>keys.forEach(key=>legacy.removeItem(key));
  async function commit(text) {
    decode(text);
    await call('save',text);
  }
  function schedule() {
    if(scheduled) return;
    scheduled=true;
    queue=queue.then(async()=>{
      scheduled=false;
      try {
        await commit(encode());
        failure=null;
        report('');
      } catch(error) {
        failure=error;
        report('Changes are not saved. Keep CrewView open and back up your data.');
      }
    });
  }
  function change(key,value) {
    check(keys.includes(key) && !locked);
    if(records[key]===value) return;
    if(value===undefined) delete records[key];
    else records[key]=value;
    schedule();
  }
  const store={
    getItem:key=>records[key]??null,
    setItem:(key,value)=>change(key,String(value)),
    removeItem:key=>change(key),
    backup:encode,
    async flush() { await queue; if(failure) throw failure; },
    async replace(text,approve) {
      if(text!==null) {
        const next=decode(text,true);
        check(Object.keys(next).length>0);
      }
      if(locked || !approve()) return;
      locked=true;
      try {
        await queue;
        clean();
        if(text===null) await call('erase');
        else await commit(text);
        return true;
      } catch(error) { locked=false; throw error; }
    }
  };
  try {
    // A failed read or an unknown schema must never initialize an empty store.
    const saved=await call('load');
    if(saved) records=decode(saved);
    else {
      for(const key of keys) {
        const value=legacy.getItem(key);
        if(value!==null) records[key]=value;
      }
      const initial=encode();
      await commit(initial);
      check(await call('load')===initial);
    }
    clean();
  } catch(error) {
    recover(store);
    throw error;
  }
  return store;
}

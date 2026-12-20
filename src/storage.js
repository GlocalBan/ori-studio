const DB_NAME='ori-studio-v1';
let promise;
function openDB() {
  if(promise) return promise;
  promise=new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB) return reject(new Error('Trinh duyet khong ho tro luu cuc bo. Hay xuat JSON.'));
    const req=indexedDB.open(DB_NAME,1);
    req.onupgradeneeded=()=>{
      const db=req.result;
      db.createObjectStore('lessons',{keyPath:'id'});
      db.createObjectStore('drafts',{keyPath:'id'});
    };
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();promise=undefined;};resolve(db);};
    req.onerror=()=>{promise=undefined;reject(req.error);};
    req.onblocked=()=>{promise=undefined;reject(new Error('Hay dong tab ORI cu de mo bo luu tru.'));};
  });
  return promise;
}
async function transaction(store,mode,action) {
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(store,mode),req=action(tx.objectStore(store));
    let result;
    req.onsuccess=()=>{result=req.result;};
    // Commit, not request success, is the persistence boundary.
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(tx.error||new Error('Khong the luu du lieu.'));
    tx.onabort=()=>reject(tx.error||new Error('Giao dich luu bi huy.'));
  });
}
export const saveLesson=lesson=>transaction('lessons','readwrite',s=>s.put(lesson));
// Both new products must commit together. Abort even for synchronous add errors.
export const saveProducts=products=>transaction('lessons','readwrite',store=>{
  try {
    const [inside,outside]=products;
    store.add(inside);
    return store.add(outside);
  } catch(error) {
    store.transaction.abort();
    throw error;
  }
});
export const listLessons=()=>transaction('lessons','readonly',s=>s.getAll());
export const deleteLesson=id=>transaction('lessons','readwrite',s=>s.delete(id));
export const saveDraft=draft=>transaction('drafts','readwrite',s=>s.put({id:'current',...draft}));
export const getDraft=()=>transaction('drafts','readonly',s=>s.get('current'));

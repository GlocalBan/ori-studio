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
    req.addEventListener('success',()=>{result=req.result;});
    // Commit, not request success, is the persistence boundary.
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(tx.error||new Error('Khong the luu du lieu.'));
    tx.onabort=()=>reject(tx.error||new Error('Giao dich luu bi huy.'));
  });
}
// Read and compare inside the same write transaction, even with other tabs open.
export async function saveLesson(item,expected){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('lessons','readwrite'),store=tx.objectStore('lessons');
    const request=store.get(item.id);
    let conflict=false;
    request.onsuccess=()=>{
      const old=request.result;
      if(expected!==undefined&&(old?.updatedAt!==expected||old?.trash)){conflict=true;tx.abort();return;}
      store.put({...old,...item});
    };
    tx.oncomplete=()=>resolve(item);
    tx.onabort=()=>reject(conflict?new Error('Dự án đã thay đổi trong tab khác. Hãy lưu thành bản sao.'):tx.error);
  });
}
export const editRecord=(id,changes)=>transaction('lessons','readwrite',store=>{
  const req=store.get(id);
  req.onsuccess=()=>{if(req.result)store.put({...req.result,...changes});};
  return req;
});
export const importRecords=records=>transaction('lessons','readwrite',store=>{
  let request;
  try{for(const record of records)request=store.add(record);}
  catch(error){store.transaction.abort();throw error;}
  return request;
});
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
export const listLessons=async(all=false)=>(await transaction('lessons','readonly',s=>s.getAll())).filter(item=>all||!item.trash);
export const deleteLesson=id=>transaction('lessons','readwrite',s=>s.delete(id));
export const saveDraft=draft=>transaction('drafts','readwrite',store=>{
  const data={...draft,updatedAt:new Date().toISOString()};
  if(draft.draftId){
    if(draft.dirty||draft.sketch)store.put({...data,id:draft.draftId});
    else store.delete(draft.draftId);
  }
  return store.put({...data,id:'current'});
});
export const listDrafts=async()=>(await transaction('drafts','readonly',s=>s.getAll())).filter(d=>d.id!=='current');
export const dropDraft=id=>transaction('drafts','readwrite',s=>s.delete(id));
export const getDraft=()=>transaction('drafts','readonly',s=>s.get('current'));

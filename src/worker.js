import {runTask} from './tasks.js';
self.onmessage=({data:{id,type,data}})=>{
  try { self.postMessage({id,value:runTask(type,data)}); }
  catch(error) { self.postMessage({id,error:error.message}); }
};

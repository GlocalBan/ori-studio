import {runTask} from './tasks.js';
let previewSource;
self.onmessage=({data:{id,type,data}})=>{
  try {
    if(type==='network'){
      if(data.state)previewSource=data.state;
      const value=runTask(type,{...data,state:previewSource});
      // The main thread already owns this mesh. Send the changed pose only.
      if(value.uv===previewSource.net?.uv){
        const {lines,anchor,xyz,strain,peak,hits,actual,pins}=value;
        self.postMessage({id,value:{lines,anchor,xyz,strain,peak,hits,actual,pins}});
        return;
      }
      self.postMessage({id,value});
      return;
    }
    self.postMessage({id,value:runTask(type,data)});
  }
  catch(error) { self.postMessage({id,error:error.message}); }
};

// 在页面里读出当前画布的存储内容，测试共用
exports.readBoardIn=page=>page.evaluate(()=>new Promise((yes,no)=>{
 const o=indexedDB.open('yg-r151-studio-v1');o.onerror=no;
 o.onsuccess=()=>{const db=o.result,s=db.transaction('boards').objectStore('boards'),get=k=>new Promise((y,n)=>{const r=s.get(k);r.onsuccess=()=>y(r.result);r.onerror=n});
  (async()=>{const index=await get('index'),b=await get('board:'+(sessionStorage.getItem('yg:canvas:board')||index.active)),nodes=[];
   for(const n of b.nodes){const a=n.data.asset?await get('asset:'+n.data.asset):null;nodes.push({id:n.id,x:n.position.x,y:n.position.y,...n.data,asset:undefined,sample:undefined,local:undefined,sized:undefined,blob:a?.blob.size??a?.blob.data?.byteLength,mime:a?.blob.type,thumb:a?.thumb?.size})}
   db.close();yes(JSON.parse(JSON.stringify({id:b.id,rev:b.rev,title:b.title,edges:b.edges,nodes,boards:index.boards.map(x=>x.title),active:index.active})))})().catch(no)}}));

// Draw each shared edge once, and only inside the same region.
export function regionSeams(cells) {
  const owned = new Set(cells.map(([r, c]) => `${r},${c}`));
  return cells.flatMap(([r, c]) => [
    owned.has(`${r},${c+1}`) ? `M${c+1} ${r}v1` : '',
    owned.has(`${r+1},${c}`) ? `M${c} ${r+1}h1` : '',
  ]).join('');
}

// Region contours in cell coordinates; includes holes and disconnected islands.
export function regionContours(cells, radius = .13) {
  const owned = new Set(cells.map(([r, c]) => `${r},${c}`)), edges = [];
  for (const [r, c] of cells) {
    if (!owned.has(`${r-1},${c}`)) edges.push({a:[c,r],b:[c+1,r],dir:0});
    if (!owned.has(`${r},${c+1}`)) edges.push({a:[c+1,r],b:[c+1,r+1],dir:1});
    if (!owned.has(`${r+1},${c}`)) edges.push({a:[c+1,r+1],b:[c,r+1],dir:2});
    if (!owned.has(`${r},${c-1}`)) edges.push({a:[c,r+1],b:[c,r],dir:3});
  }
  const starts = new Map(), used = new Set(), paths = [];
  edges.forEach((e,i) => {const k=e.a.join(); if(!starts.has(k)) starts.set(k,[]); starts.get(k).push(i);});
  for(let first=0;first<edges.length;first++) {
    if(used.has(first)) continue;
    const points=[]; let at=first;
    while(!used.has(at)) {
      const e=edges[at]; used.add(at); points.push(e.a);
      if(e.b.join()===edges[first].a.join()) break;
      const next=(starts.get(e.b.join())??[]).filter(i=>!used.has(i));
      // Turn right first at corner-touching islands, keeping the region on the right.
      const priority=[1,0,3,2];
      next.sort((a,b)=>priority.indexOf((edges[a].dir-e.dir+4)%4)-priority.indexOf((edges[b].dir-e.dir+4)%4));
      if(!next.length) throw new Error('Unclosed region contour');
      at=next[0];
    }
    const corners=points.filter((p,i)=>{
      const a=points[(i+points.length-1)%points.length],b=points[(i+1)%points.length];
      return (p[0]-a[0])*(b[1]-p[1])!==(p[1]-a[1])*(b[0]-p[0]);
    });
    const toward=(a,b)=>{const len=Math.hypot(b[0]-a[0],b[1]-a[1]),t=Math.min(radius,len/2)/len; return a.map((v,i)=>+(v+(b[i]-v)*t).toFixed(4)).join(' ');};
    paths.push(corners.map((p,i)=>`${i?'L':'M'}${toward(p,corners[(i+corners.length-1)%corners.length])}Q${p.join(' ')} ${toward(p,corners[(i+1)%corners.length])}`).join('')+'Z');
  }
  return paths.join('');
}

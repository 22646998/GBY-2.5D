// GBY-2.5D for Sketch. Coordinates are in the common parent's local space.
var sk=require('sketch/dom'),ui=require('sketch/ui');
var views={top:'顶面',left:'左面',right:'右面'};
var sessionKey='local.gby.sketch.projection25d.shelf';
function validate(ok,msg){if(!ok)throw Error(msg)}
function pt(m,x,y){return {x:m[0]*x+m[2]*y+m[4],y:m[1]*x+m[3]*y+m[5]}}
function mul(a,b){
  var p=pt(a,b[4],b[5]);
  return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],p.x,p.y];
}
function translate(x,y){return [1,0,0,1,x,y]}
function spin(deg,sx,sy){
  var r=deg*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
  return [c*sx,s*sx,-s*sy,c*sy,0,0]
}
function layerMatrix(l){
  var f=l.frame,t=l.transform,u=f.width/2,v=f.height/2;
  var sx=t.flippedHorizontally?-1:1,sy=t.flippedVertically?-1:1;
  return mul(translate(f.x+u,f.y+v),mul(spin(t.rotation,sx,sy),translate(-u,-v)))
}
function boxOf(m,w,h){
  var u=Math.abs(m[0])*w+Math.abs(m[2])*h,v=Math.abs(m[1])*w+Math.abs(m[3])*h;
  var center=pt(m,w/2,h/2);
  return {x:center.x-u/2,y:center.y-v/2,w:u,h:v}
}
function bounds(l){return boxOf(layerMatrix(l),l.frame.width,l.frame.height)}
function union(list){
  var x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  list.forEach(function(a){x=Math.min(a.x,x);y=Math.min(a.y,y);r=Math.max(r,a.x+a.w);b=Math.max(b,a.y+a.h)});
  return {x:x,y:y,w:r-x,h:b-y}
}
function options(source){
  var face=source.face,rot=Number(source.turn||0),angle=Number(source.angle||30);
  validate(['top','left','right'].indexOf(face)>=0&&[0,90,180,270].indexOf(rot)>=0&&angle>=10&&angle<=45,'投影参数有误');
  var amount=source.thickness==null?0:Number(source.thickness);
  validate(isFinite(amount)&&amount>=0&&amount<=200,'厚度范围为 0 到 200 px');
  return {face:face,turn:rot,angle:angle,thickness:Math.round(amount*2)/2,flip:source.flip===true,raster:source.raster===true,replace:source.replace===true}
}
// Shared by the canvas preview and native output. Extrude away from the
// visible plane, in document units along the third isometric axis.
function extrusion(face,angle,depth){
 var t=angle*Math.PI/180;
 return face==='top'?{x:0,y:depth}:{x:(face==='left'?1:-1)*Math.cos(t)*depth,y:-Math.sin(t)*depth}
}
// Read Sketch's absolute path segments. Split Beziers at each silhouette
// tangent, keeping the original control handles on both sides of a split.
function wallPaths(surface,m,v){
 var parts=surface.path.match(/[MLQCZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
 var k=0,cmd,loops=[],edges,start,p,faces=[];
 function point(){
  var x=Number(parts[k++]),y=Number(parts[k++]);
  if(!isFinite(x+y))throw Error('路径坐标无效');
  var px=m[0]*x+m[2]*y+m[4],py=m[1]*x+m[3]*y+m[5];
  return [px,py]
 }
 function end(a){return a[a.length-1]}
 function add(a){
  if(a.length>2||Math.abs((a[0])[0]-end(a)[0])+Math.abs((a[0])[1]-end(a)[1])>.00001)edges.push(a);
  p=end(a)
 }
 while(k<parts.length){
  if(/^[MLCQZ]$/.test(parts[k]))cmd=parts[k++];
  if(cmd==='M'){edges=[];loops.push(edges);p=start=point();cmd='L'}
  else if(cmd==='L')add([p,point()]);
  else if(cmd==='Q')add([p,point(),point()]);
  else if(cmd==='C')add([p,point(),point(),point()]);
  else if(cmd==='Z'){add([p,start]);cmd=null}
  else throw Error('不支持的路径')
 }
 function cross(a){return a[0]*v.y-a[1]*v.x}
 function along(a){return a[0]*v.x+a[1]*v.y}
 function split(edge,t){
  var a=edge,l=a.slice(0,1),r=a.slice(-1);
  while(a.length>1){
   var b=[];
   for(var i=1;i<a.length;i++){
    var u=a[i-1],v=a[i];
    var x=u[0]*(1-t)+v[0]*t,y=u[1]*(1-t)+v[1]*t;
    b.push([x,y])
   }
   l.push(b[0]);r.unshift(end(b));a=b
  }
  return [l,r]
 }
 function pieces(edge){
  if(edge.length===2)return [edge];
  var q=edge.map(cross),d=q[1]-q[0],e=q[2]-q[1];
  var a=edge.length===4?d-2*e+q[3]-q[2]:0,b=(e-d)*(edge.length-2);
  var roots=[],delta=b*b-4*a*d;
  if(Math.abs(a)<1e-8){if(Math.abs(b)>1e-8)roots=[-d/b]}
  else if(delta>0)roots=[(-b-Math.sqrt(delta))/(2*a),(-b+Math.sqrt(delta))/(2*a)];
  var result=[],prev=0;
  roots.sort(function(x,y){return x-y}).forEach(function(t){
   if(t>prev+.00001&&t<.99999){var cut=split(edge,(t-prev)/(1-prev));result.push(cut[0]);edge=cut[1];prev=t}
  });
  result.push(edge);return result
 }
 function xy(a,back){return (Math.round((a[0]+(back?v.x:0))*100000)/100000)+','+(Math.round((a[1]+(back?v.y:0))*100000)/100000)}
 // Sample the winding and nesting only for visibility. Actual walls use
 // the exact curves, including the inside rims of compound paths.
 var outlines=loops.map(function(chain){
  var poly=[];
  chain.forEach(function(e){
   poly.push(e[0]);
   if(e.length>2)for(var j=1;j<8;j++)poly.push(end(split(e,j/8)[0]))
  });
  return poly
 });
 function inside(a,poly){
  var hit=false;
  for(var i=0,j=poly.length-1;i<poly.length;j=i++){
   var b=poly[i],c=poly[j];
   if((b[1]>a[1])!==(c[1]>a[1])&&a[0]<(c[0]-b[0])*(a[1]-b[1])/(c[1]-b[1])+b[0])hit=!hit
  }
  return hit
 }
 loops.forEach(function(chain,n){
  var poly=outlines[n],area=0;
  if(poly.length<3)return;
  poly.forEach(function(b,j){var c=poly[(j+1)%poly.length];area+=b[0]*c[1]-b[1]*c[0]});
  outlines.forEach(function(other,j){if(n!==j&&inside(poly[0],other))area=-area});
  // Start just after a hidden edge, so a continuous visible rim that
  // crosses the path's Z / M join is never cut into two adjacent faces.
  var segments=[];
  chain.forEach(function(segment){
   pieces(segment).forEach(function(e){
    var turn=cross(end(e))-cross(e[0]);
    var visible=Math.abs(turn)>=1e-5&&turn*area<0;
    segments.push({edge:e,visible:visible})
   })
  });
  var begin=0;
  while(begin<segments.length&&(!segments[begin].visible||segments[(begin+segments.length-1)%segments.length].visible))begin++;
  if(begin===segments.length)return;
  var ordered=segments.slice(begin).concat(segments.slice(0,begin));
  var runs=[],current=null;
  ordered.forEach(function(item){
   if(!item.visible){current=null;return}
   if(!current){current=[];runs.push(current)}
   current.push(item.edge)
  });
  function draw(e,shift){
   var command=['','',' L',' Q',' C'][e.length];
   return command+e.slice(1).map(function(a){return xy(a,shift)}).join(' ')
  }
  runs.forEach(function(edges){
   var from=(edges[0])[0],to=end(end(edges));
   var path='M'+xy(from,true);
   edges.forEach(function(e){path+=draw(e,true)});
   path+=' L'+xy(to,false);
   // Let the solid underlay continue beneath an opaque front. The two
   // layers then overlap at the rim instead of sharing antialiased edges.
   if(loops.length===1&&runs.length===1&&surface.opaque!==false){
    ordered.slice(edges.length).forEach(function(item){path+=draw(item.edge,false)})
   }else{
    for(var j=edges.length-1;j>=0;j--)path+=draw(edges[j].slice().reverse(),false)
   }
   faces.push({path:path+' Z',z:(along(from)+along(to))/2})
  })
 });
 return faces
}
function vectorWalls(list,m,v){
 if(!list||!list.length)return null;
 var result=[];
 for(var i=0;i<list.length;i++){
  var faces=wallPaths(list[i],m,v);
  if(!faces.length||result.length+faces.length>320)return null;
  result=result.concat(faces)
 }
 return result.sort(function(a,b){return a.z-b.z})
}

function projection(rect,config){
  var alpha=config.angle*Math.PI/180,c=Math.cos(alpha),s=Math.sin(alpha);
  var basis={top:[c,s,-c,s,0,0],left:[c,s,0,1,0,0],right:[c,-s,0,1,0,0]};
  var matrix=mul(basis[config.face],spin(config.turn,config.flip?-1:1,1));
  var b=boxOf(matrix,rect.w,rect.h);
  matrix[4]=-b.x-matrix[0]*rect.x-matrix[2]*rect.y;
  matrix[5]=-b.y-matrix[1]*rect.x-matrix[3]*rect.y;
  var offset=extrusion(config.face,config.angle,config.thickness);
  matrix[4]-=Math.min(0,offset.x);matrix[5]-=Math.min(0,offset.y);
  return {m:matrix,w:b.w+Math.abs(offset.x),h:b.h+Math.abs(offset.y),offset:offset}
}
function isoSelection(doc){
  validate(doc,'请先打开一个 Sketch 文档');
  var layers=doc.selectedLayers.layers.slice();
  validate(layers.length,'请在画布上选择图层或编组');
  var parent=layers[0].parent;
  validate(parent&&['Group','Artboard','Page','SymbolMaster'].indexOf(parent.type)>=0,'请选中整个图形或编组');
  validate(!parent.stackLayout,'请选中整个自动布局画框，再创建投影');
  layers.forEach(function(l){
    validate(l.parent&&l.parent.id===parent.id,'多选时请使用同一父级下的图层');
    validate(!l.hidden&&l.type!=='Slice'&&l.type!=='HotSpot','请选中可见的设计图层');
    for(var a=l;a&&a.type!=='Page';a=a.parent)validate(!a.locked,'请先解锁图层及其父级');
  });
  layers.sort(function(a,b){return a.index-b.index});
  var frames=layers.map(bounds),r=union(frames);
  validate(r.w>0.001&&r.h>0.001&&isFinite(r.w+r.h),'选区需要有宽度和高度');
  var stamp=[doc.id,parent.id,layers.map(function(l){return l.id+JSON.stringify(l.frame)+l.transform.rotation+String(l.transform.flippedHorizontally)+String(l.transform.flippedVertically)})];
  return {layers:layers,parent:parent,box:r,frames:frames,key:JSON.stringify(stamp),label:layers.length===1?layers[0].name:layers.length+' 个图层'}
}
// Sketch emits absolute path commands in the parent's coordinate system.
// Transform every anchor and Bezier handle, including all inner contours.
function mapPath(value,m){
  var count=0;
  validate(value&&value.length<6000000&&!/[^MLCQZEe0-9.,+\s-]/.test(value),'路径格式不支持');
  var result=value.replace(/([-+0-9.eE]+),([-+0-9.eE]+)/g,function(pair,x,y){
    var p=pt(m,Number(x),Number(y));validate(isFinite(p.x+p.y),'路径坐标无效');count++;
    return String(Math.round(p.x*100000)/100000)+','+String(Math.round(p.y*100000)/100000)
  });
  validate(count>1,'空路径');return result
}
function styleCopy(src,dst){
  var nativeStyle=src.sketchObject.style();
  if(nativeStyle)dst.sketchObject.setStyle(nativeStyle.copy());
}
function wrapped(children,name){
  validate(children.length,'没有可见图形');
  var g=new sk.Group({name:name});
  children.forEach(function(node){node.parent=g});
  g.adjustToFit();
  return g
}
function hasPaint(layer){
  return layer.style&&layer.style.fills&&layer.style.fills.some(function(f){return f.enabled})
}
function needsBitmap(l){
  if(['Image','SymbolInstance','SymbolMaster','Artboard'].indexOf(l.type)>=0||l.isMask||l.hasClippingMask)return true;
  if(l.type==='Group'&&(l.isFrame||hasPaint(l)||l.style.borders.some(function(b){return b.enabled})))return true;
  return l.style&&l.style.fills&&l.style.fills.some(function(f){return f.enabled&&f.fillType===sk.Style.FillType.Pattern})
}
function convert(l,m,stats,depth){
  validate(depth<90&&++stats.nodes<=6000,'图层数量过多');
  if(needsBitmap(l))throw Error('按外观输出');
  if(l.type==='Text'){
    var isolated=l.sketchObject.copy();
    var nativeLayers=isolated.layersByConvertingToOutlines(),letters=[];
    for(var i=0;i<nativeLayers.count();i++)letters.push(convert(sk.fromNative(nativeLayers.objectAtIndex(i)),m,stats,depth+1));
    stats.text++;if(stats.preview)return null;
    var words=letters.length===1?letters[0]:wrapped(letters,l.name);
    words.name=l.name;return words;
  }
  if(l.type==='Group'){
    var childMap=mul(m,layerMatrix(l)),out=[];
    // A filled card supplies the silhouette. Decorations over it belong
    // only on the front, even for very thick extrusions.
    var saved=null;
    l.layers.forEach(function(child){
      if(child.hidden||child.type==='HotSpot'||child.type==='Slice')return;
      if(stats.preview&&saved)return;
      var before=stats.surfaces&&stats.surfaces.length;
      out.push(convert(child,childMap,stats,depth+1));
      if(out.length===1&&stats.surfaces&&stats.surfaces.length===before+1&&
          child.type==='ShapePath'&&child.shapeType===sk.ShapePath.ShapeType.Rectangle&&
          Math.abs(child.transform.rotation)<.001&&Math.abs(child.frame.x)+Math.abs(child.frame.y)<.01&&
          Math.abs(child.frame.width-l.frame.width)+Math.abs(child.frame.height-l.frame.height)<.01){
        saved=stats.surfaces;stats.surfaces=null
      }
    });
    if(saved)stats.surfaces=saved;
    if(stats.preview)return null;
    var group=wrapped(out,l.name);
    styleCopy(l,group);return group
  }
  validate(l.type==='Shape'||l.type==='ShapePath','需要按外观输出');
  var path=l.sketchObject.pathInFrameWithTransforms();
  validate(path,'空路径');
  var d=mapPath(String(path.sketchapiSVGPath()),m);
  collectSurface(l,d,stats);
  if(stats.preview)return null;
  var made=sk.ShapePath.fromSVGPath(d);
  var dest=sk.fromNative(made.sketchObject);
  styleCopy(l,dest);dest.name=l.name;
  validate(isFinite(dest.frame.width+dest.frame.height),'无法创建矢量');
  stats.paths++;
  return dest
}
function exportPNG(layer,scale){
  var bytes=sk['export'](layer,{formats:'png',output:false,scales:String(scale),trimmed:false,'save-for-web':true});
  validate(bytes&&bytes.length>0,'Sketch 没有导出图层');
  return bytes.toString('base64')
}
// Core Image uses a lower-left origin. Flip Y at both ends of the map.
function bitmap(layer,frame,m){
  var scale=Math.min(3,4096/Math.max(frame.w,frame.h));
  validate(scale>=.02&&frame.w>0&&frame.h>0,'图层尺寸不适合图像输出');
  var bytes=NSData.alloc().initWithBase64EncodedString_options(exportPNG(layer,scale),0);
  var input=CIImage.imageWithData(bytes);validate(input,'无法加载图像');
  var tr=NSAffineTransform.transform(),z=tr.transformStruct();
  z.m11=m[0];z.m12=-m[1];z.m21=-m[2];z.m22=m[3];z.tX=0;z.tY=0;tr.setTransformStruct(z);
  var filter=CIFilter.filterWithName('CIAffineTransform');
  filter.setValue_forKey(input,'inputImage');filter.setValue_forKey(tr,'inputTransform');
  var output=filter.valueForKey('outputImage');
  validate(output,'投影失败');
  var rep=NSBitmapImageRep.alloc().initWithCIImage(output);
  var data=rep.representationUsingType_properties(4,NSDictionary.dictionary());
  var f=boxOf(mul(m,translate(frame.x,frame.y)),frame.w,frame.h);
  return new sk.Image({name:layer.name,image:data,frame:{x:f.x,y:f.y,width:f.w,height:f.h}})
}
var isoStore=require('sketch/settings'),isoConfigKey='gbyIso.options.v1',isoSourceKey='gbyIso.source.v1';
function projectionData(sel){
 var item=sel.layers[0];
 if(sel.layers.length!==1||item.type!=='Group')return null;
 var meta=isoStore.layerSettingForKey(item,isoConfigKey);
 if(!meta)return null;
 var raw=isoStore.layerSettingForKey(item,isoSourceKey);
 validate(typeof raw==='string'&&raw.length,'无法读取原图，请重新选择原始图层');
 var source=JSON.parse(raw);
 validate(Array.isArray(source)&&source.length,'无法读取投影原图');
 var layers=source.map(function(json){
  var l=sk.fromSketchJSON(json);
  validate(l&&l.frame&&!l.parent,'无法还原投影原图');
  return l
 });
 var frames=layers.map(bounds);
 return {layers:layers,frames:frames,box:union(frames),key:sel.key,label:meta.label,raw:raw,settings:options(meta),meta:meta}
}
function saveSource(sel){
 if(sel.raw)return sel.raw;
 // Detached symbols cannot resolve their library on the next load.
 // Keep these as self-contained, unprojected images just as for output.
 function needsSnapshot(l){
  return l.type==='SymbolInstance'||l.type==='SymbolMaster'||(l.type==='Group'&&l.layers.some(needsSnapshot))
 }
 return JSON.stringify(sel.layers.map(function(l,i){
  if(needsSnapshot(l)){
   var f=sel.frames[i],scale=Math.min(3,4096/Math.max(f.w,f.h));
   var data=NSData.alloc().initWithBase64EncodedString_options(exportPNG(l,scale),0);
   l=new sk.Image({name:l.name,image:data,frame:{x:f.x,y:f.y,width:f.w,height:f.h}})
  }
  var json=sk['export'](l,{formats:'json',output:false});
  validate(json&&json._class,'无法保存原始图层');
  return json
 }))
}
// All walls share one paint, regardless of angle or output mode. Prefer
// the largest painted layer and sample an image only when it has no fill.
function solidSideColor(sel){
 var best=-1,source=null;
 function visit(layer,depth){
  if(layer.hidden||depth>90)return;
  var frame=layer.frame,area=frame.width*frame.height;
  if(area>best){
   var style=layer.style,fills=style&&style.fills;
   var ink=layer.type==='Text'?style.textColor:null;
   for(var i=fills?fills.length-1:-1;i>=0;i--){
    var f=fills[i];
    if(!f.enabled)continue;
    if(f.fillType===sk.Style.FillType.Color)ink=f.color;
    if(f.fillType===sk.Style.FillType.Gradient&&f.gradient.stops.length){
     var stops=f.gradient.stops;ink=stops[Math.floor(stops.length/2)].color
    }
    break
   }
   if(ink&&/^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(ink)&&ink.slice(7)!=='00'){best=area;source=ink}
  }
  if(layer.type==='Group'&&!layer.isFrame)layer.layers.forEach(function(child){visit(child,depth+1)})
 }
 sel.layers.forEach(function(l){visit(l,0)});
 var rgb=[];
 if(source){
  for(var i=1;i<7;i+=2)rgb.push(parseInt(source.slice(i,i+2),16))
 }else try{
  var first=sel.layers[0],scale=Math.min(1,96/Math.max(sel.frames[0].w,sel.frames[0].h));
  var data=NSData.alloc().initWithBase64EncodedString_options(exportPNG(first,scale),0);
  var bitmap=NSBitmapImageRep.imageRepWithData(data);
  var ctx=CGBitmapContextCreate(null,1,1,8,0,CGColorSpaceCreateDeviceRGB(),1);
  CGContextSetInterpolationQuality(ctx,kCGInterpolationHigh);
  CGContextDrawImage(ctx,NSMakeRect(0,0,1,1),bitmap.CGImage());
  var c=NSBitmapImageRep.alloc().initWithCGImage(CGBitmapContextCreateImage(ctx)).colorAtX_y(0,0);
  if(c&&c.alphaComponent()>0)rgb=[255*c.redComponent(),255*c.greenComponent(),255*c.blueComponent()]
 }catch(ignore){}
 if(!rgb.length)return '#424967';
 return '#'+rgb.map(function(n){return ('0'+Math.round(n*.64).toString(16)).slice(-2)}).join('')
}
function collectSurface(l,path,stats){
 if(!stats.surfaces)return;
 var style=l.style,fills=style.fills.filter(function(f){return f.enabled}),fill=fills[fills.length-1];
 if(!fill||style.borders.some(function(b){return b.enabled})||!/Z\s*$/i.test(path)||path.length>32000||stats.surfaces.length>=80){
  stats.surfaces=null;return
 }
 var color=fill.color;
 if(fill.fillType===sk.Style.FillType.Gradient){
  var stops=fill.gradient.stops;color=stops[Math.floor(stops.length/2)].color
 }
 if(!/^#[a-f0-9]{6}([a-f0-9]{2})?$/i.test(color)||color.slice(7)==='00'){stats.surfaces=null;return}
 var opaque=style.opacity===1&&(color.length===7||color.slice(7).toLowerCase()==='ff');
 if(fill.fillType===sk.Style.FillType.Gradient)opaque=opaque&&stops.every(function(s){return s.color.length===7||s.color.slice(7).toLowerCase()==='ff'});
 stats.surfaces.push({path:path,opaque:opaque})
}
// Sweep the projected alpha in a bounded bitmap. Drawing the accumulated
// silhouette at doubling offsets costs log2(steps) passes and one layer.
function imageWall(front,v,paint){
 var f=front.frame,w=f.width+Math.abs(v.x),h=f.height+Math.abs(v.y);
 var scale=Math.min(3,4096/Math.max(w,h)),W=Math.ceil(w*scale),H=Math.ceil(h*scale);
 validate(W>0&&H>0&&scale>=.02,'图层尺寸不适合生成侧面');
 var png=NSData.alloc().initWithBase64EncodedString_options(exportPNG(front,scale),0);
 var rep=NSBitmapImageRep.imageRepWithData(png);
 var ctx=CGBitmapContextCreate(null,W,H,8,0,CGColorSpaceCreateDeviceRGB(),1);
 validate(ctx&&rep,'无法渲染侧面');
 var x=v.x*W/w,y=-v.y*H/h,dx=Math.max(0,-x),dy=Math.max(0,-y);
 CGContextDrawImage(ctx,NSMakeRect(dx,dy,W-Math.abs(x),H-Math.abs(y)),rep.CGImage());
 CGContextSetBlendMode(ctx,kCGBlendModeDestinationOver);
 var count=2;
 while(count-1<Math.max(Math.abs(x),Math.abs(y)))count*=2;
 for(var i=1;i<count;i*=2){
  var snap=CGBitmapContextCreateImage(ctx);
  CGContextDrawImage(ctx,NSMakeRect(x*i/(count-1),y*i/(count-1),W,H),snap)
 }
 CGContextSetBlendMode(ctx,kCGBlendModeSourceIn);
 CGContextSetRGBFillColor(ctx,parseInt(paint.slice(1,3),16)/255,parseInt(paint.slice(3,5),16)/255,parseInt(paint.slice(5,7),16)/255,1);CGContextFillRect(ctx,NSMakeRect(0,0,W,H));
 var out=NSBitmapImageRep.alloc().initWithCGImage(CGBitmapContextCreateImage(ctx));
 return new sk.Image({name:'侧面 · '+front.name,image:out.representationUsingType_properties(4,NSDictionary.dictionary()),
  frame:{x:f.x+Math.min(v.x,0),y:f.y+Math.min(v.y,0),width:w,height:h}})
}
function addWalls(target,front,surfaces,offset,stats,paint){
 if(surfaces){
  try{
   var walls=vectorWalls(surfaces,[1,0,0,1,0,0],offset);
   if(walls){
    var pieces=walls.map(function(face,i){
     var l=sk.ShapePath.fromSVGPath(face.path);
     l.name='侧面 '+(i+1);l.style.borders=[];
     l.style.fills=[paint];
     return l
    });
    target.push(wrapped(pieces,front.name+' · 侧面'));
    return
   }
  }catch(e){/* Complex paths use the painted silhouette. */}
 }
 target.push(imageWall(front,offset,paint));stats.imageWalls++
}

function applyProjection(doc,input,expected){
  var target=isoSelection(doc),cfg=options(input);
  var sel=projectionData(target)||target,updating=!!sel.raw&&cfg.replace;
  if(expected)validate(expected===sel.key,'选区已变化，请确认预览后再应用');
  if(cfg.replace)target.layers.forEach(function(l){
    validate(!l.isMask&&!l.hasClippingMask&&!l.isFrame&&l.type!=='SymbolMaster'&&l.type!=='Artboard'&&l.type!=='SymbolInstance','蒙版、画框和组件请使用右侧副本')
  });
  var paint=cfg.thickness?solidSideColor(sel):null;
  var raw=saveSource(sel),project=projection(sel.box,cfg),nodes=[],sides=[],stats={paths:0,nodes:0,text:0,images:0,imageWalls:0};
  sel.layers.forEach(function(l,i){
    var result=null,counts={paths:0,nodes:0,text:0,surfaces:cfg.thickness?[]:null};
    if(!cfg.raster){
      try{result=convert(l,project.m,counts,0)}catch(ignore){result=null}
    }
    if(!result){
      result=bitmap(l,sel.frames[i],project.m);stats.images++;counts.surfaces=null;
    }else{stats.paths+=counts.paths;stats.text+=counts.text}
    if(cfg.thickness)addWalls(sides,result,counts.surfaces,project.offset,stats,paint);
    nodes.push(result);
  });
  var label=views[cfg.face]+' '+cfg.angle+'°'+(cfg.thickness?' · 厚度 '+cfg.thickness+' px':'');
  if(sides.length)nodes=[wrapped(sides,'厚度 · '+cfg.thickness+' px'),wrapped(nodes,'正面')];
  var name=sel.label+' / '+label;
  var made=wrapped(nodes,name),r=target.box;
  if(updating){
    var old=target.layers[0];
    if(old.name!==sel.meta.generatedName)made.name=old.name;
    made.transform=old.transform;
    made.frame.x=old.frame.x+(old.frame.width-made.frame.width)/2;
    made.frame.y=old.frame.y+(old.frame.height-made.frame.height)/2
  }else{
    var dx=cfg.replace?r.x+(r.w-project.w)/2:r.x+r.w+Math.max(24,Math.min(64,Math.round(r.w*.12)));
    var dy=r.y+(r.h-project.h)/2;
    made.frame.x+=dx;made.frame.y+=dy
  }
  var meta=Object.assign({},cfg,{label:sel.label,generatedName:name,replace:true});
  isoStore.setLayerSettingForKey(made,isoSourceKey,raw);
  isoStore.setLayerSettingForKey(made,isoConfigKey,meta);
  validate(isoStore.layerSettingForKey(made,isoSourceKey),'无法保留投影原图');
  var undo=doc.sketchObject.undoManager(),started=false;
  var originals=cfg.replace?target.layers.map(function(l){return {node:l,index:l.index}}):[];
  try{
    if(undo){undo.beginUndoGrouping();started=true}
    made.parent=target.parent;
    validate(made.parent&&made.parent.id===target.parent.id,'无法放入当前父级');
    if(cfg.replace)made.index=target.layers[target.layers.length-1].index+1;
    doc.selectedLayers.layers=[made];
    if(undo)undo.setActionName('GBY-2.5D '+label);
    if(cfg.replace)target.layers.forEach(function(l){l.remove()})
  }catch(e){
    if(made.parent)made.remove();
    originals.forEach(function(old){
      if(!old.node.parent){old.node.parent=target.parent;old.node.index=old.index}
    });
    doc.selectedLayers.layers=target.layers;
    throw e
  }finally{if(started)undo.endUndoGrouping()}
  var info=[];
  if(stats.paths)info.push('矢量');
  if(stats.text)info.push('文字已转轮廓');
  if(stats.imageWalls&&!stats.images)info.push('侧面按图像输出');
  if(stats.images)info.push(stats.images+' 个图层按图像输出');
  return {made:made,stats:stats,project:project,notice:(updating?'已更新':'已生成')+label+' · '+info.join('，')}
}
function quick(face){
  try{ui.message(applyProjection(sk.getSelectedDocument(),{face:face}).notice)}
  catch(e){ui.message(e.message||String(e))}
}
function onTop(){quick('top')}
function onLeft(){quick('left')}
function onRight(){quick('right')}
// Interactive panel. Previews stay in memory, with no external resources.
function panelPreview(sel){
  sel=projectionData(sel)||sel;
  var samples=[],box=sel.box;
  var scale=Math.min(2,570/Math.max(box.w,box.h));
  var limited=sel.layers.length>48||scale<.01;
  if(!limited)sel.layers.forEach(function(layer,i){
    var a=sel.frames[i];
    try{
      var stats={nodes:0,text:0,preview:true,surfaces:[]};
      try{convert(layer,translate(-box.x,-box.y),stats,0)}catch(ignore){stats.surfaces=null}
      samples.push({x:a.x-box.x,y:a.y-box.y,w:a.w,h:a.h,png:exportPNG(layer,scale),surfaces:stats.surfaces})
    }catch(e){limited=true}
  });
  return {key:sel.key,label:sel.label,sideColor:solidSideColor(sel),settings:sel.settings||null,box:box,parts:limited?[]:samples,limited:limited}
}
// The last expanded GBY panel owns the wide slot. No panel opens a peer.
var ownerKey='local.gby.sidebar.active.v1';
var peerKey='local.iconshelf.sketch.shelf2';
var railKey='local.pluginshelf.sketch.panel';
// All GBY panels occupy the same slot. Only the visible frame is limited by
// the current Sketch window. The rail and collapsed tabs never supply a width.
var gbyWidthKey='local.gby.sidebar.preferredWidth.v2';
var gbyPreferredWidth=248;
function gbyClampWidth(n){
 return Math.max(248,Math.min(1000,Math.round(n)))
}
function gbyStoreWidth(dict,width){
 dict.setObject_forKey(NSString.stringWithString(String(width)),gbyWidthKey);
 try{NSUserDefaults.standardUserDefaults().setInteger_forKey(width,gbyWidthKey)}catch(ignore){}
}
function gbyReadWidth(dict){
 var n=Number(dict.objectForKey(gbyWidthKey));
 if(!(n>=248&&n<=1000)){
  try{n=Number(NSUserDefaults.standardUserDefaults().integerForKey(gbyWidthKey))}catch(ignore){}
  if(!(n>=248&&n<=1000)){
   // Migrate once, before changing ownership, preferring the open panel.
   var active=String(dict.objectForKey(ownerKey));
   var view=gbySessions.indexOf(active)>=0?dict.objectForKey(active):null;
   n=view?Number(view.frame().size.width):0;
   if(!(n>=248)){
    try{n=Number(require('sketch/settings').settingForKey('gbyWidth.v1'))}catch(ignore){}
   }
   n=isFinite(n)&&n>0?gbyClampWidth(n):248;
   gbyStoreWidth(dict,n);
  }else{
   dict.setObject_forKey(NSString.stringWithString(String(n)),gbyWidthKey);
  }
 }
 gbyPreferredWidth=gbyClampWidth(n);
}
var gbySessions=["local.iconshelf.sketch.shelf2", "local.gby.sketch.projection25d.shelf", "local.gby.sketch.chart.shelf", "local.gby.sketch.splitshape.shelf", "local.gby.sketch.rename.shelf", "local.gby.sketch.line.shelf", "local.gby.sketch.cloud.shelf", "local.gby.sketch.bar.shelf", "local.gby.sketch.heat.shelf", "local.gby.sketch.thiings.shelf", "local.gby.sketch.chinalogo.shelf", "local.gby.sketch.jelly.shelf"];
function notifyPanels(dict){
  gbySessions.concat(railKey).forEach(function(key){
    if(key===sessionKey)return;
    var view=dict.objectForKey(key);
    if(view&&view.respondsToSelector('evaluateJavaScript:completionHandler:')){
      view.evaluateJavaScript_completionHandler('window.gbyLayoutSync && window.gbyLayoutSync()',null)
    }
  })
}
function setSlot(dict,expanded){
  if(expanded)gbyReadWidth(dict);
  if(expanded)dict.setObject_forKey(NSString.stringWithString(sessionKey),ownerKey);
  else if(String(dict.objectForKey(ownerKey))===sessionKey)dict.removeObjectForKey(ownerKey);
  notifyPanels(dict)
}
// Use the AppKit window and the visible split panes only. Never change a
// divider, Sketch's view constraints, or the size of a document view.
function activeHost(){
  var ctrl=NSDocumentController.sharedDocumentController();
  var doc=ctrl.currentDocument(),docs=ctrl.documents();
  if(!doc&&docs.count()===1)doc=docs.firstObject();
  if(!doc){
    var app=NSApplication.sharedApplication(),ordered=app.orderedWindows();
    for(var j=0;j<ordered.count();j++){
      var candidate=ordered.objectAtIndex(j);
      if(!candidate.isVisible()||!candidate.windowController())continue;
      var source=candidate.windowController().document();
      if(source&&docs.containsObject(source))return candidate;
    }
  }
  if(!doc)return null;
  var ctrls=doc.windowControllers();
  var main=NSApplication.sharedApplication().mainWindow(),visible=null;
  for(var i=0;i<ctrls.count();i++){
    var w=ctrls.objectAtIndex(i).window();
    if(w && w.isVisible()){
      if(main && w.windowNumber()===main.windowNumber())return w;
      if(!visible)visible=w;
    }
  }
  return visible;
}
// The same split can report [sidebar, canvas, inspector] or
// [sidebar, inspector, canvas]. Never infer geometry from subview indices.
function gbyCanvas(root){
  var bounds=root.bounds(),left=Number(bounds.origin.x),right=left+Number(bounds.size.width);
  function box(view){
    var f=view.convertRect_toView(view.bounds(),root);
    var x=Number(f.origin.x),width=Number(f.size.width);
    if(width<15 || x+width<=left || x>=right)return null;
    return {left:Math.max(left,x),right:Math.min(right,x+width)};
  }
  try{
    var host=root.window(),doc=host.windowController().document();
    var view=doc&&doc.contentDrawView();
    if(view&&view.window()&&view.window().isEqual(host)&&!view.isHidden()){
      var canvas=box(view);
      if(canvas)return canvas;
    }
  }catch(ignore){}
  // A document may still be attaching its drawing view during tab switches.
  var subs=root.subviews();
  for(var i=0;i<subs.count();i++){
    var split=subs.objectAtIndex(i);
    if(!split.isKindOfClass(NSSplitView.class())||!split.isVertical()||split.isHidden())continue;
    var items=split.subviews(),visible=[];
    for(var j=0;j<items.count();j++){
      var item=items.objectAtIndex(j);
      if(item.isHidden()||split.isSubviewCollapsed(item))continue;
      var rect=box(item);
      if(rect)visible.push(rect);
    }
    visible.sort(function(a,b){return a.left-b.left});
    if(visible.length===3)return visible[1];
    if(visible.length===2){
      var first=visible[0],last=visible[1];
      return first.right-first.left>last.right-last.left?first:last;
    }
    if(visible.length===1)return visible[0];
  }
  return {left:left,right:right-Math.min(262,(right-left)*.29)};
}

function shelfFrame(root,mini){
  var b=root.bounds(),canvas=gbyCanvas(root),edge=canvas.right,canvasLeft=canvas.left;
  var top=50,dock=NSThread.mainThread().threadDictionary(),rail=dock.objectForKey(railKey);
  var mounted=gbySessions.filter(function(k){return !!dock.objectForKey(k)});
  var room=Math.floor(edge-canvasLeft)-((rail||mounted.length>1)?44:0);
  if(mini){
    var active=String(dock.objectForKey(ownerKey));
    var other=mounted.indexOf(active)>=0?dock.objectForKey(active):null;
    if(other&&other.window()&&other.window().isEqual(root.window()))edge-=Math.max(248,Math.round(other.frame().size.width));
    var tabs=mounted.filter(function(k){return k!==active});
    top+=50*Math.max(0,tabs.indexOf(sessionKey));
    var handleY=b.origin.y+(root.isFlipped()?top:b.size.height-top-44);
    return NSMakeRect(Math.floor(edge-44),Math.round(handleY),44,44);
  }
  var width=gbyClampWidth(Math.min(gbyPreferredWidth,room));
  var y=b.origin.y+(root.isFlipped()?top:0);
  return NSMakeRect(Math.floor(edge-width),Math.round(y),width,Math.max(100,Math.floor(b.size.height-top)));
}
// Paint only the strip behind Sketch's own top controls. The two existing
// panes keep their positions, and the native toolbar stays above the strip.
function backdropHost(root,rect){
  var subs=root.subviews(),point=rect.origin.x+rect.size.width/2;
  var pane=null;
  for(var i=0;i<subs.count();i++){
    var split=subs.objectAtIndex(i);
    if(!split.isKindOfClass(NSSplitView.class())||!split.isVertical()||split.isHidden())continue;
    var sections=split.subviews();
    for(var j=0;j<sections.count();j++){
      var part=sections.objectAtIndex(j),frame=part.convertRect_toView(part.bounds(),root);
      if(!part.isHidden() && frame.origin.x<point && point<frame.origin.x+frame.size.width){pane=part;break}
    }
    break;
  }
  for(var depth=0;pane&&depth<6;depth++){
    var kids=pane.subviews(),base=null,sz=pane.bounds().size;
    for(var k=0;k<kids.count();k++){
      var child=kids.objectAtIndex(k);
      if(child.isHidden()||child.frame().size.width<sz.width*.94||child.frame().size.height<sz.height*.94)continue;
      if(base)return base;
      base=child;
    }
    pane=base;
  }
  return null;
}
// Ask the owning view to release its timers, native handles and layout slot.
// A second close, or closing a folded panel, must never toggle another tool.
function onClose(context){
  var view=NSThread.mainThread().threadDictionary().objectForKey(sessionKey);
  if(!view)return;
  view.evaluateJavaScript_completionHandler("window.webkit.messageHandlers.isoView.postMessage(JSON.stringify({op:'close'}))",null);
}
function onRun(context){
  var dict=NSThread.mainThread().threadDictionary(),old=dict.objectForKey(sessionKey);
  if(old){old.evaluateJavaScript_completionHandler('window.toggleIso && window.toggleIso()',null);return}
  var hostWindow=activeHost();
  if(!hostWindow){ui.message('请先打开一个 Sketch 文档');return}
  gbyReadWidth(dict);
  var fiber=require('sketch/async').createFiber();
  var web,bridge,ctl,timer=null,dead=false,busy=false,lastKey=null,ready=false;
  var hostNum=null,prevBox='',mini=false,misses=0,nextPreview=0;
  var cap=null,capEdge=null,capKey='',night=false;
  function dropCap(){
    if(capEdge)capEdge.removeFromSuperview();
    if(cap)cap.removeFromSuperview();
    cap=null;capEdge=null;capKey='';
  }
  function paintStrip(back,frame,color){
    var box=NSBox.alloc().initWithFrame(frame);
    box.setTitlePosition(0);box.setBoxType(4);box.setBorderWidth(0);
    box.setCornerRadius(0);box.setTransparent(false);
    box.setFillColor(color);
    box.setAutoresizingMask(back.isFlipped()?33:9);
    back.addSubview(box);
    box.setFrame(frame);
    return box;
  }
  function updateCap(root,rect,token){
    if(mini){dropCap();return}
    var key=String(root.window().windowNumber())+':'+token+':'+String(night);
    if(cap&&capEdge&&capEdge.window()&&capKey===key&&cap.window()&&cap.window().isEqual(root.window()))return;
    try{
      var back=backdropHost(root,rect);
      if(back&&cap&&capEdge&&cap.superview()&&cap.superview().isEqual(back)&&capKey.split(':').pop()===String(night)){
        var bb=root.bounds(),yy=bb.origin.y+(root.isFlipped()?0:bb.size.height-50);
        cap.setFrame(back.convertRect_fromView(NSMakeRect(rect.origin.x,yy,rect.size.width,50),root));
        capEdge.setFrame(back.convertRect_fromView(NSMakeRect(rect.origin.x,yy,1,50),root));
        capKey=key;return
      }
      dropCap();
      if(!back)return;
      var b=root.bounds(),y=b.origin.y+(root.isFlipped()?0:b.size.height-50);
      var strip=NSMakeRect(rect.origin.x,y,rect.size.width,50);
      var mapped=back.convertRect_fromView(strip,root);
      var tone=night?NSColor.colorWithSRGBRed_green_blue_alpha(35/255,36/255,41/255,1):NSColor.whiteColor();
      cap=paintStrip(back,mapped,tone);
      // Continue the WebView's 1 pt --edge border under the toolbar.
      var line=night?NSColor.colorWithSRGBRed_green_blue_alpha(55/255,57/255,64/255,1):NSColor.colorWithSRGBRed_green_blue_alpha(237/255,237/255,237/255,1);
      capEdge=paintStrip(back,back.convertRect_fromView(NSMakeRect(strip.origin.x,strip.origin.y,1,strip.size.height),root),line);
      capKey=key;
    }catch(ignore){dropCap()}
  }

  function evalPanel(js){if(!dead&&web)web.evaluateJavaScript_completionHandler(js,null)}
  function clean(){
    if(dead)return;
    dead=true;dropCap();
    if(timer!==null){clearInterval(timer);timer=null}
    try{if(ctl)ctl.removeScriptMessageHandlerForName('isoView')}catch(ignore){}
    if(web){web.stopLoading();web.removeFromSuperview()}
    if(dict.objectForKey(sessionKey)){
      dict.removeObjectForKey(sessionKey);setSlot(dict,false)
    }
  }
  function finish(){if(dead)return;clean();setTimeout(function(){fiber.cleanup()},20)}
  function show(info){evalPanel('window.showSelection('+JSON.stringify(info)+')')}
  function update(force){
    if(dead||mini||!ready||busy)return;
    try{
      var sel=isoSelection(sk.getSelectedDocument());
      if(!force&&sel.key===lastKey)return;
      var preview=panelPreview(sel);lastKey=sel.key;show(preview)
    }catch(e){
      var text=e.message||'请在画布上选择图层或编组';
      if(force||lastKey!==text){lastKey=text;show({error:text})}
    }
  }
  // The AppKit backing surface extends beyond the rounded HTML button.
  // Mask its two left corners (minX/minY and minX/maxY) only when folded.
  var clipped=false;
  function clipHandle(){
    if(mini===clipped)return;
    var layer=web.layer();
    if(!layer||!layer.respondsToSelector('setMaskedCorners:'))return;
    layer.setMaskedCorners(mini?5:15);
    layer.setCornerRadius(mini?11:0);
    layer.setMasksToBounds(mini);
    clipped=mini;
  }
  function gbyResize(data){
    if(mini||!web||!web.window()||String(dict.objectForKey(ownerKey))!==sessionKey)return;
    if(typeof data.width!=='number'||!isFinite(data.width))return;
    var requested=gbyClampWidth(data.width);
    if(requested!==gbyPreferredWidth){
      gbyPreferredWidth=requested;
      attach(web.window());
    }
    if(data.commit===true){
      gbyStoreWidth(dict,gbyPreferredWidth);
      notifyPanels(dict);
    }
  }
  function gbyTrackRail(rect,host){
    if(mini||String(dict.objectForKey(ownerKey))!==sessionKey)return;
    var rail=dict.objectForKey(railKey);
    if(!rail||!rail.superview()||!rail.superview().isEqual(host.contentView()))return;
    var f=rail.frame(),x=rect.origin.x-f.size.width;
    if(Number(f.origin.x)!==x)rail.setFrameOrigin(NSMakePoint(x,f.origin.y));
  }
  function attach(host){
    var folded=String(dict.objectForKey(ownerKey))!==sessionKey;
    if(mini!==folded){
      mini=folded;
      nextPreview=0;
      if(ready)evalPanel('window.syncIso('+String(mini)+')');
    }
    var root=host.contentView(),rect=shelfFrame(root,mini);
    var token=String(NSStringFromRect(rect)),num=host.windowNumber();
    updateCap(root,rect,token);
    if(hostNum!==num || !web.superview() || !web.superview().isEqual(root)){
      web.removeFromSuperview();
      web.setAutoresizingMask(mini?(root.isFlipped()?33:9):17);
      web.setFrame(rect);
      root.addSubview(web);
      hostNum=num;
      prevBox=token;
    }else if(prevBox!==token || String(NSStringFromRect(web.frame()))!==token){
      web.setAutoresizingMask(mini?(root.isFlipped()?33:9):17);
      web.setFrame(rect);prevBox=token;
    }
    if(!mini)gbyTrackRail(rect,host);
    clipHandle();
  }

  function follow(){
    if(dead)return;
    try{
      var host=activeHost();
      if(!host){
        if(++misses>=5&&NSDocumentController.sharedDocumentController().documents().count()===0)finish();
        return;
      }
      attach(host);misses=0;
      if(!mini&&Date.now()>=nextPreview){
        nextPreview=Date.now()+480;
        update(false)
      }
    }catch(e){if(++misses>6)finish()}
  }
  function receive(body){
    if(dead||busy)return;
    var data=JSON.parse(String(body));
    if(data.op==='close'){finish();return}
    if(data.op==='ready'||data.op==='appearance'){
      night=!!data.night;
      if(data.op==='ready')ready=true;
      if(web.window())attach(web.window());
      if(data.op==='ready'){evalPanel('window.syncIso('+String(mini)+')');update(true)}
      return
    }
    if(data.op==='gbyWidth'){gbyResize(data);return}
    if(data.op==='syncDock'){follow();return}
    if(data.op==='shrink'){
      setSlot(dict,!data.value);
      follow();return
    }
    if(mini||String(dict.objectForKey(ownerKey))!==sessionKey)return;
    if(data.op==='refresh'){update(true);return}
    if(data.op!=='apply'||!data.key)return;
    busy=true;
    try{
      var doc=sk.getSelectedDocument();
      var result=applyProjection(doc,data,data.key);
      busy=false;
      lastKey=null;update(true);
      evalPanel('window.applied('+JSON.stringify(result.notice)+')')
    }catch(e){
      busy=false;
      update(false);
      evalPanel('window.failed('+JSON.stringify(String(e.message||'投影失败，请换用高清图像'))+')')
    }
  }
  try{
    var url=context.plugin.urlForResourceNamed('panel.html');
    if(!url)throw Error('找不到侧栏文件');
    var transferKey=sessionKey+'.widthUpgrade.v1';
    var retained=dict.objectForKey(transferKey);
    if(retained&&(!retained.isKindOfClass(WKWebView.class())||!retained.URL()||!retained.URL().isEqual(url)))retained=null;
    if(retained)night=String(retained.effectiveAppearance().name()).indexOf('Dark')!==-1;
    var conf=retained?retained.configuration():WKWebViewConfiguration.alloc().init();
    ctl=conf.userContentController();
    var ident='GBYIsoDock'+String(NSUUID.UUID().UUIDString()).split('-').join('');
    var factory=MOClassDescription.allocateDescriptionForClassWithName_superclass(ident,NSObject);
    factory.addInstanceMethodWithSelector_function('userContentController:didReceiveScriptMessage:',function(c,msg){
      if(!dead&&msg.frameInfo().isMainFrame())receive(msg.body())
    });
    factory.registerClass();
    bridge=NSClassFromString(ident).new();
    ctl.addScriptMessageHandler_name(bridge,'isoView');
    web=retained||WKWebView.alloc().initWithFrame_configuration(shelfFrame(hostWindow.contentView(),false),conf);
    dict.setObject_forKey(web,sessionKey);setSlot(dict,true);
    fiber.onCleanup(function(){if(!dead)clean()});
    attach(hostWindow);timer=setInterval(follow,250);
    if(retained){
      dict.removeObjectForKey(transferKey);
      ready=true;
      var html=String(NSString.stringWithContentsOfURL_encoding_error(url,4,null));
      var addon=html.split('<!--GBY-WIDTH-START-->')[1].split('<!--GBY-WIDTH-END-->')[0];
      addon=addon.slice(addon.indexOf('>')+1,addon.lastIndexOf('<'));
      web.evaluateJavaScript_completionHandler(addon+'\nwindow.syncIso(false);',null);
    }else web.loadFileURL_allowingReadAccessToURL(url,url.URLByDeletingLastPathComponent());
  }catch(e){clean();ui.alert('无法打开 GBY-2.5D',String(e));fiber.cleanup()}
}

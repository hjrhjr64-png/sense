/* One Z-up studio and one camera render the original Blender meshes in every shot. */
((render) => {
  'use strict';
  const background=typeof document==='undefined';
  const wanted=new Set(['shell']);
  const studio={begin:()=>false,has:()=>false,prepare:group=>wanted.add(group)};
  const resetLayer=style=>{
    style.clipPath='';style.maskImage='';style.opacity='';style.zIndex='4';
  };
  // The lens labels, counter and masks can move over an unchanged product.
  // Cache only single clip poses. Multi-part shots still render every turn.
  let lastClip;
  function collect(submit){
    let shots,bands;
    return {
      begin(movingBands=false){
        if(!studio.has('shell')&&!studio.has('clip'))return false;
        resetLayer(studio.canvas.style);
        bands=movingBands;shots=[];return true;
      },
      draw(shot){shots.push(shot);},
      end(){
        const {w:width,h:height}=window.SenseLayout;
        // Bound the transparent render target on high-density phones and tablets.
        const ratio=window.SenseLayout.scrollFits
          ? Math.min(devicePixelRatio,1.35,Math.sqrt(820000/(width*height)))
          : devicePixelRatio;
        const clip=shots.length===1 && shots[0].parts[0][0]==='clip' && shots[0].parts.length===1;
        const key=clip?JSON.stringify([width,height,ratio,shots[0]]):null;
        if(key && key===lastClip && studio.canvas.style.visibility==='visible')return;
        lastClip=key;
        submit({shots,width,height,ratio,bands});
      }
    };
  }
  function posters(has,redraw=true){
    lastClip=null;
    const classes=document.documentElement.classList;
    classes.toggle('has-shell',has('shell'));
    classes.toggle('has-clip',has('clip'));
    // A dock or kit without its clip must keep the complete still.
    classes.toggle('has-accessories',has('rear')&&(has('shell')||has('clip')));
    if(redraw)window.dispatchEvent(new Event('sense-model'));
  }
  function launch(canvas){
    return render(canvas,studio,wanted,background,collect,posters);
  }
  if(background){
    // The exported model scripts publish their data on window.
    self.window=self;
    self.onmessage=({data})=>{
      if(data.group)studio.prepare(data.group);
      else if(studio.begin(data.width,data.height,data.ratio)){
        for(const shot of data.shots)studio.draw(shot);
        studio.end();
      }else self.postMessage({calls:0,triangles:0});
    };
    launch(new OffscreenCanvas(300,150)).catch(()=>self.postMessage({fallback:true}));
    return;
  }

  const source=document.currentScript.src;
  let canvas=document.createElement('canvas');
  canvas.className='live-product';
  canvas.setAttribute('aria-hidden','true');
  document.querySelector('.stage').append(canvas);
  // Preserve the studio reference used by shots.js and early deep links.
  window.SenseStudio=Object.assign(studio,{canvas,start(){
    studio.start=null;
    requestAnimationFrame(()=>requestAnimationFrame(start));
  }});
  function start(){
    if(location.protocol==='file:' || !window.Worker || !window.OffscreenCanvas || !window.ImageBitmapRenderingContext){
      launch(canvas);return;
    }
    let worker,output,groups=[],busy=false,pending,drawingBands,first=true,settle,discard=false;
    const has=name=>groups.includes(name);
    function fallback(){
      if(worker){
        worker.onmessage=worker.onerror=null;
        worker.terminate();
      }
      settle?.();
      if(output){
        // A canvas cannot switch context types after getContext succeeds.
        const replacement=canvas.cloneNode(false);
        canvas.replaceWith(replacement);
        studio.canvas=canvas=replacement;
        canvas.hidden=false;
      }
      studio.begin=studio.has=()=>false;
      studio.presented=null;
      studio.cancelFrame=null;
      studio.prepare=group=>wanted.add(group);
      posters(studio.has);
      launch(canvas);
    }
    try{
      worker=new Worker(source);
      output=canvas.getContext('bitmaprenderer');
      if(!output){fallback();return;}
    }catch{fallback();return;}
    worker.onerror=event=>{event.preventDefault();fallback();};
    function send(frame){
      // Never build up a queue of obsolete poses on a slow GPU.
      if(busy){pending=frame;return;}
      busy=true;
      drawingBands=frame.bands;
      worker.postMessage(frame);
    }
    // A hidden shot can still have one request in flight and one queued.
    // Neither may reopen the layer over a photograph.
    function cancelFrame(){
      pending=null;
      discard=busy;
    }
    worker.onmessage=({data})=>{
      if(data.fallback){fallback();return;}
      if(data.groups){
        lastClip=null;
        groups=data.groups;
        canvas.hidden=data.hidden;
        if(data.engine)canvas.dataset.engine=data.engine;
        if(first&&!data.hidden)window.dispatchEvent(new Event('sense-model'));
        else posters(has);
        return;
      }
      if(discard){
        data.image?.close();
        discard=false;
      }else if(data.image){
        canvas.classList.toggle('has-bands',drawingBands);
        output.transferFromImageBitmap(data.image);
        canvas.style.visibility=data.calls?'visible':'hidden';
        canvas.dataset.drawCalls=data.calls;
        canvas.dataset.triangles=data.triangles;
        if(first&&data.calls){first=false;posters(has,false);}
      }
      busy=false;
      if(pending){const frame=pending;pending=null;send(frame);}
      else {settle?.();settle=null;}
    };
    Object.assign(studio,collect(frame=>{
      if(frame.shots.length)send(frame);
      else {
        canvas.style.visibility='hidden';
        cancelFrame();
      }
    }),{has,cancelFrame,
      prepare(group){
        if(wanted.has(group))return;
        wanted.add(group);worker.postMessage({group});
      },
      presented(){
        if(busy&&(!discard||pending))return new Promise(resolve=>{
          settle=resolve;
          setTimeout(resolve,200);
        });
      }
    });
    for(const group of wanted)worker.postMessage({group});
  }
})(async function render(canvas,studio,wanted,background,collect,posters){
  'use strict';
  const paths = {
    shell:'assets/models/shell.js', clip:'assets/models/clip.js',
    accessories:'assets/models/accessories.js'
  };
  function load(src){
    if(background){
      if(src==='vendor/three.js')return importScripts(src+'?v=finish5');
      return import('./'+src+'?v=finish5');
    }
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=src+'?v=finish5';
      script.fetchPriority='low';
      script.onload=resolve;
      script.onerror=()=>reject(new Error(src));
      document.head.append(script);
    });
  }
  function unsupported(){
    if(background)self.postMessage({fallback:true});
    else canvas.hidden=true;
  }
  // Use the existing turn sequence and posters on software-only renderers.
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance',failIfMajorPerformanceCaveat:true});
  if(!context || !window.DecompressionStream || (background&&!self.createImageBitmap))return unsupported();
  // Start the exterior alongside Three and the light maps. The exported
  // script can finish before the renderer is ready to decode its data.
  let earlyShell;
  if(background){
    window.SenseGeometry={receive:(...args)=>{earlyShell=args;}};
    request('shell');
  }
  try {
    await Promise.all(['assets/models/occlusion.js','assets/models/display.js','vendor/three.js'].map(load));
  } catch(error) {
    console.warn('SENSE static previews',error);
    return unsupported();
  }
  const T = window.SenseEngine;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1,1,1,-1,.1,2400);
  camera.up.set(0,0,1);
  const closeUp = camera.clone();
  const products = new Map(), actors = new Map(), coverMaterials = new Set();
  let renderer, tracks, jawPivot, physicalWidth, physicalHeight, pixelRatio, currentFrame = -1;
  let calls = 0, triangles = 0, primeClip = false;
  function environmentMap(){
    const width=400,height=200, pixels=new Float32Array(width*height*4);
    // Area, energy and position of the four softboxes in SENSE.blend.
    const sources=[
      [[-120,-145,175],115,185,550000,[1,.94,.87]],
      [[150,-70,50],52,205,340000,[.91,.95,1]],
      [[-50,110,110],170,45,635000,[1,.95,.90]],
      [[-135,-45,-55],22,156,135000,[.87,.91,1]]
    ].map(([position,w,h,power,color])=>{
      const normal=new T.Vector3(...position),distance=normal.length();normal.normalize();
      const right=new T.Vector3().crossVectors(normal,new T.Vector3(0,0,1)).normalize();
      const up=new T.Vector3().crossVectors(right,normal);
      return {normal,right,up,w,h,distance,color,brightness:power/(Math.PI*w*h)};
    });
    const direction=new T.Vector3();
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const lat=Math.PI*((y+.5)/height-.5),lon=2*Math.PI*((x+.5)/width-.5);
      direction.set(Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon));
      const pixel=4*(y*width+x);
      pixels.set([.259,.274,.299,1],pixel);
      for(const light of sources){
        const cos=direction.dot(light.normal);
        if(cos<=0)continue;
        const u=Math.abs(direction.dot(light.right)*light.distance/cos)*2/light.w;
        const v=Math.abs(direction.dot(light.up)*light.distance/cos)*2/light.h;
        const falloff=Math.max(0,Math.min(1,(1-Math.max(u,v))*9));
        if(!falloff)continue;
        for(let c=0;c<3;c++)pixels[pixel+c]+=light.color[c]*light.brightness*falloff;
      }
    }
    const texture=new T.DataTexture(pixels,width,height,T.RGBAFormat,T.FloatType);
    texture.mapping=T.EquirectangularReflectionMapping;texture.needsUpdate=true;
    return texture;
  }

  try {
    renderer = new T.WebGLRenderer({canvas,context,alpha:true,antialias:true,powerPreference:'high-performance'});
    renderer.setClearColor(0,0);
    renderer.autoClear = false;
    renderer.info.autoReset = false;
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.AgXToneMapping;
    renderer.toneMappingExposure=1.03;
    const lightMap=environmentMap(),pmrem=new T.PMREMGenerator(renderer);
    scene.environment=pmrem.fromEquirectangular(lightMap).texture;
    lightMap.dispose();pmrem.dispose();
    scene.environmentIntensity=.92;
    const fill=new T.DirectionalLight(0xfffcfa,.24);
    fill.position.set(-105,-250,185);scene.add(fill);
  } catch {
    return unsupported();
  }
  let shellReady=false;
  const available=name=>!canvas.hidden && (name==='shell'?shellReady:products.has(name));
  function syncPosters(){
    if(background)self.postMessage({groups:[...products.keys()].filter(available),hidden:!!canvas.hidden,engine:self.__THREE__ && `three.js r${self.__THREE__}`});
    else posters(available);
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();canvas.hidden=true;syncPosters();
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    canvas.hidden=false;
    syncPosters();
  });
  const contactMaps=new Map();
  function contactField(name){
    if(contactMaps.has(name))return contactMaps.get(name);
    const data=window.SenseOcclusion[name],texture=new T.Texture();
    texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
    function apply(image){
      texture.image=image;texture.needsUpdate=true;
      if(name!=='shell')syncPosters();
    }
    // ImageBitmap ignores UNPACK_FLIP_Y_WEBGL, so flip at decode instead.
    const ready=background
      ? fetch(data.uri).then(r=>r.blob()).then(blob=>createImageBitmap(blob,{imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'}))
        .then(apply).catch(unsupported)
      : new Promise(resolve=>{
          const image=new Image();
          image.onload=()=>{apply(image);resolve();};
          image.onerror=()=>resolve();
          image.src=data.uri;
        });
    const field={texture,ready,center:new T.Vector3(...data.center),span:data.span};
    contactMaps.set(name,field);return field;
  }
  // Sample the colour transform saved in the authoring scene, including its AgX look.
  let response;
  function applyDisplay(mat){
    const data=window.SenseDisplay;
    if(!response){
      const rgb=atob(data.rgb),rgba=new Uint8Array(data.size**3*4);
      for(let i=0;i<rgb.length/3;i++){
        for(let c=0;c<3;c++)rgba[i*4+c]=rgb.charCodeAt(3*i+c);
        rgba[4*i+3]=255;
      }
      response=new T.Data3DTexture(rgba,data.size,data.size,data.size);
      response.format=T.RGBAFormat;response.type=T.UnsignedByteType;
      response.minFilter=response.magFilter=T.LinearFilter;response.needsUpdate=true;
    }
    const previous=mat.onBeforeCompile.bind(mat),key=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>key+'/ocio';
    mat.onBeforeCompile=shader=>{
      previous(shader);
      shader.uniforms.studioResponse={value:response};
      shader.uniforms.studioScale={value:new T.Vector3(data.size,data.shaper,Math.log2(1+data.maximum*data.shaper))};
      shader.fragmentShader='uniform highp sampler3D studioResponse;\nuniform vec3 studioScale;\n'+
        shader.fragmentShader.replace('#include <tonemapping_fragment>',`
          vec3 coord=clamp(log2(1.+max(gl_FragColor.rgb,vec3(0.))*toneMappingExposure*studioScale.y)/studioScale.z,0.,1.);
          vec3 displayRgb=texture(studioResponse,(coord*(studioScale.x-1.)+.5)/studioScale.x).rgb;
          gl_FragColor.rgb=sRGBTransferEOTF(vec4(displayRgb,1.)).rgb;
        `);
    };
  }
  function materialFor(name,values,onClip) {
    const [color,metalness,roughness,grain,clearcoat=0,coatRoughness=.13,spec=.5]=values;
    const tone=new T.Color(...color);
    const brushed=/сатинированный/.test(name);
    const satin=brushed && onClip;
    const porcelain=onClip && /Фарфор/.test(name);
    if(porcelain)tone.multiplyScalar(1.15);
    const grip=/Нескользящий/.test(name);
    if(grip)tone.multiplyScalar(1.28);
    const glass=/защитное стекло/.test(name);
    const mat=new T.MeshPhysicalMaterial({color:tone,metalness,roughness,clearcoat,clearcoatRoughness:coatRoughness,
      specularIntensity:Math.min(1,spec*2),side:T.FrontSide});
    if(glass){
      // High optical density attenuates the actual lenses below the polished cover.
      mat.color.setRGB(.0015,.0018,.0022);mat.emissive.setRGB(.00045,.00050,.00055);
      mat.metalness=.04;mat.roughness=.135;mat.clearcoat=.24;mat.clearcoatRoughness=.105;
      mat.specularIntensity=.22;mat.envMapIntensity=.27;
      mat.transparent=true;mat.opacity=.88;mat.depthWrite=false;
      mat.customProgramCacheKey=()=> 'sense-smoked-cover';
      mat.onBeforeCompile=shader=>{
        shader.vertexShader='varying vec3 coverPosition;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
          '#include <worldpos_vertex>\ncoverPosition=(modelMatrix*vec4(transformed,1.)).xyz;');
        // Use finite strip reflectors for the polished optical cover. Even a planar pane
        // then shows a moving, graded reflection as it turns in front of the studio lights.
        shader.fragmentShader=`varying vec3 coverPosition;
          float stripReflection(vec3 origin,vec3 ray,vec3 axis){
            vec3 side=normalize(cross(axis,vec3(0,0,1))),up=cross(side,axis);
            vec3 center=vec3(0.,-5.,11.3)+axis*62.;
            float t=dot(center-origin,axis)/max(dot(ray,axis),.001);
            vec3 hit=origin+ray*t-center;
            float x=dot(hit,side)/33.,y=dot(hit,up)/41.;
            return (1.-smoothstep(.17,1.,abs(x)))*(1.-smoothstep(.15,1.,abs(y)))*
              (.78+.22*clamp(x,-1.,1.))*step(.15,dot(ray,axis));
          }
          `+shader.fragmentShader.replace('#include <opaque_fragment>',
          `float facing=clamp(dot(normal,normalize(vViewPosition)),.12,1.);
           float density=pow(1.-opacity,1./mix(.62,1.,facing));
           float ceiling=mix(.070,.045,facing);
           outgoingLight=ceiling*(1.-exp(-.30*outgoingLight/ceiling));
           vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
           float strip=stripReflection(coverPosition,ray,normalize(vec3(-.84,-.53,-.14)))+
             .65*stripReflection(coverPosition,ray,normalize(vec3(.84,-.53,-.14)));
           outgoingLight+=vec3(.0027,.0031,.0046)+strip*vec3(.009,.010,.011);
           // The same strip illuminates the lenses beneath the tinted pane.
           diffuseColor.a=1.-mix(density,min(1.,1.-opacity+.115),clamp(strip,0.,1.));
           #include <opaque_fragment>`);
      };
    }else if(/Просветлённая оптика|Сенсор глубины|Дымчатое стекло/.test(name)){
      mat.clearcoat=.56;mat.clearcoatRoughness=.085;
      mat.envMapIntensity=1.12;mat.emissive.setRGB(.001,.0014,.002);
      if(/Просветлённая оптика|Сенсор глубины/.test(name)){
        mat.customProgramCacheKey=()=> 'sense-lens-coating';
        mat.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
            vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
            vec3 rimLight=normalize(vec3(.87,-.49,.13));
            vec2 delta=vec2(dot(ray-rimLight,normalize(vec3(-rimLight.y,rimLight.x,0.)))/.060,(ray.z-rimLight.z)/.29);
            float streak=exp(-dot(delta,delta))*smoothstep(.88,.97,dot(ray,rimLight));
            outgoingLight+=streak*vec3(1.1,1.27,1.38);
            #include <opaque_fragment>`);
        };
      }
    }
    if(satin){
      // The clip gets its depth from the curved metal and reflected softbox.
      // Keep its colour, roughness and normal free of directional grain.
      mat.customProgramCacheKey=()=> 'sense-smooth-titanium';
      mat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
          vec3 reflected=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
          float topBox=dot(reflected,normalize(vec3(-.044,.745,.666)));
          float shine=pow(smoothstep(.745,.995,topBox),2.6);
          outgoingLight*=vec3(1.015,1.015,1.035);
          outgoingLight+=shine*vec3(4.0,3.95,3.90);
          #include <opaque_fragment>`);
      };
    }else if(grain && !glass){
      const grainScale=brushed
        ? new T.Vector3().setScalar(grain.scale*2)
        : new T.Vector3(...grain.axis).multiplyScalar(grain.scale);
      const finishRange=brushed
        ? new T.Vector3(roughness-.018,roughness+.018,grain.amplitude)
        : new T.Vector3(grain.low,grain.high,grain.amplitude);
      if(brushed)mat.anisotropy=.16;
      mat.customProgramCacheKey=()=> brushed?'sense-brushed-metal':'sense-material-grain';
      mat.onBeforeCompile=shader=>{
        shader.uniforms.finishScale={value:grainScale};
        shader.uniforms.finishRange={value:finishRange};
        shader.uniforms.finishGain={value:grain.gain};
        shader.uniforms.finishResponse={value:brushed ? .08 : grip ? .59 : porcelain ? .12 : .39};
        shader.vertexShader='varying vec3 localSurface;\n#ifdef USE_ANISOTROPY\nvarying vec3 grainAlong, grainAcross;\n#endif\n'+shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nlocalSurface=position;\n#ifdef USE_ANISOTROPY\ngrainAlong=mat3(modelViewMatrix)*vec3(0,0,1);grainAcross=mat3(modelViewMatrix)*vec3(1,0,0);\n#endif');
        shader.fragmentShader=`varying vec3 localSurface;
          #ifdef USE_ANISOTROPY
          varying vec3 grainAlong,grainAcross;
          #endif
          uniform vec3 finishScale, finishRange;
          uniform float finishGain,finishResponse;
          // Aperiodic gradient noise in object millimetres. Independent lattice
          // gradients avoid the bands that a small repeating value texture produces.
          float surfaceGradient(ivec3 cell,vec3 displacement){
            uvec3 p=uvec3(cell);
            uint hash=p.x*1597334677u ^ p.y*3812015801u ^ p.z*2798796415u;
            hash^=hash>>16u;hash*=2246822519u;hash^=hash>>13u;
            uint h=hash&15u;
            float a=h<8u?displacement.x:displacement.y;
            float b=h<4u?displacement.y:((h==12u||h==14u)?displacement.x:displacement.z);
            return ((h&1u)==0u?a:-a)+((h&2u)==0u?b:-b);
          }
          float senseNoise(vec3 p){
            ivec3 cell=ivec3(floor(p));
            vec3 f=fract(p),w=f*f*f*(f*(f*6.-15.)+10.);
            float v=0.;
            for(int z=0;z<2;z++)for(int y=0;y<2;y++)for(int x=0;x<2;x++){
              ivec3 offset=ivec3(x,y,z);
              vec3 weight=mix(1.-w,w,vec3(offset));
              v+=weight.x*weight.y*weight.z*surfaceGradient(cell+offset,f-vec3(offset));
            }
            vec3 footprint=fwidth(p);
            return v*(1.-smoothstep(.72,2.,max(footprint.x,max(footprint.y,footprint.z))));
          }
          `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
            #include <roughnessmap_fragment>
            vec3 grainPoint=localSurface*finishScale;
            float grain=(senseNoise(grainPoint)+finishGain*senseNoise(grainPoint*2.)+
              finishGain*finishGain*senseNoise(grainPoint*4.))/(1.+finishGain+finishGain*finishGain);
            roughnessFactor=mix(finishRange.x,finishRange.y,clamp(.5+grain*.92,0.,1.));
            float heightMM=grain*finishRange.z*finishResponse;
          `).replace('#include <normal_fragment_maps>',`
            #include <normal_fragment_maps>
            vec3 du=dFdx(-vViewPosition),dv=dFdy(-vViewPosition);
            vec3 tangentX=cross(dv,normal),tangentY=cross(normal,du);
            float determinant=dot(du,tangentX);
            normal=normalize(max(abs(determinant),1.e-10)*normal-
              sign(determinant)*(dFdx(heightMM)*tangentX+dFdy(heightMM)*tangentY));
            #ifdef USE_ANISOTROPY
              vec3 axis=normalize(grainAlong);
              if(abs(dot(axis,normal))>.96)axis=normalize(grainAcross);
              vec3 across=normalize(cross(normal,axis));
              tbn=mat3(across,cross(normal,across),normal);
            #endif
          `);
      };
    }
    applyDisplay(mat);
    return mat;
  }
  function applyContact(mat,name){
    const field=contactField(name),previous=mat.onBeforeCompile.bind(mat),previousKey=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>previousKey+'/contact';
    mat.onBeforeCompile=shader=>{
      previous(shader);
      shader.uniforms.contactMap={value:field.texture};
      shader.uniforms.contactCenter={value:field.center};
      shader.uniforms.contactSpan={value:field.span};
      shader.vertexShader='varying vec3 contactPosition, contactNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\ncontactPosition=position;contactNormal=normal;');
      shader.fragmentShader=`varying vec3 contactPosition,contactNormal;
        uniform sampler2D contactMap;
        uniform vec3 contactCenter;
        uniform float contactSpan;
        vec2 contactPlane(vec2 uv,vec2 cell){
          return texture2D(contactMap,(cell+clamp(uv+.5,.001,.999))/vec2(3.,2.)).rg;
        }
        `+shader.fragmentShader.replace('#include <aomap_fragment>',`
          #include <aomap_fragment>
          vec3 local=(contactPosition-contactCenter)/contactSpan;
          vec3 N=normalize(contactNormal);
          vec3 weight=pow(abs(N),vec3(8.));weight/=max(dot(weight,vec3(1)),.0001);
          vec2 ax=N.x>0.?contactPlane(vec2(local.y,local.z),vec2(0,1)):contactPlane(vec2(-local.y,local.z),vec2(1,1));
          vec2 ay=N.y>0.?contactPlane(vec2(-local.x,local.z),vec2(2,1)):contactPlane(vec2(local.x,local.z),vec2(0,0));
          vec2 az=N.z>0.?contactPlane(vec2(local.x,local.y),vec2(1,0)):contactPlane(vec2(local.x,-local.y),vec2(2,0));
          vec2 field=ax*weight.x+ay*weight.y+az*weight.z;
          float contact=pow(clamp(field.x,.1,1.),.9);
          float visibility=clamp(field.y,.1,1.);
          reflectedLight.indirectDiffuse*=mix(contact,visibility,.55);
          reflectedLight.directDiffuse*=visibility;
          reflectedLight.indirectSpecular*=mix(mix(contact,visibility,.36),1.,.20);
          reflectedLight.directSpecular*=visibility;
        `);
    };
  }
  function decodeBytes(encoded) {
    const binary=atob(encoded),bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    return bytes;
  }
  async function receive(groupName, data, encoded) {
    if (!renderer) return;
    const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):decodeBytes(encoded);
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
    const buffer=await new Response(stream).arrayBuffer();
    const materials=new Map();
    for(const part of data.parts){
      let product=products.get(part.group);
      if(!product){
        product=new T.Group();product.visible=false;
        products.set(part.group,product);scene.add(product);
      }
      const key=part.group+'/'+part.actor;
      let actor=actors.get(key);
      if(!actor){actor=new T.Group();actor.name=part.actor;actors.set(key,actor);product.add(actor);}
      // The rear titanium and ceramic surfaces are shared by the shell and optical assembly.
      // Both must sample the same contact field when the cover changes off-camera.
      const rear=part.group==='clip' && !part.actor && /сатинированный|Фарфор/.test(part.material);
      const mapped=rear || ((part.group==='shell'||part.group==='dock') && !part.actor);
      const materialKey=part.material+(part.actor==='frontCover'?' / cover':'')+(mapped?' / '+part.group:'');
      if(!materials.has(materialKey)){
        const finish=materialFor(part.material,data.materials[part.material],part.group==='shell'||part.group==='clip');
        if(mapped)applyContact(finish,rear?'shell':part.group);
        else if(part.occlusion!==undefined){
          const previous=finish.onBeforeCompile.bind(finish),key=finish.customProgramCacheKey();
          finish.customProgramCacheKey=()=>key+'/vertex-occlusion';
          finish.onBeforeCompile=shader=>{
            previous(shader);
            shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','')
              .replace('#include <aomap_fragment>',`
                #include <aomap_fragment>
                float visibility=pow(vColor.r,2.4);
                reflectedLight.indirectDiffuse*=visibility;
                reflectedLight.indirectSpecular*=mix(visibility,1.,.05);
              `);
          };
        }
        materials.set(materialKey,finish);
      }
      const mat=materials.get(materialKey);
      if(part.actor==='frontCover'){coverMaterials.add(mat);mat.userData.baseOpacity=mat.opacity;}
      const packed=new Int16Array(buffer,part.attributes,part.vertices*6);
      const positions=new Float32Array(part.vertices*3),normals=new Int16Array(part.vertices*3);
      for(let i=0;i<part.vertices;i++){
        for(let axis=0;axis<3;axis++){
          positions[i*3+axis]=part.low[axis]+part.span[axis]*(packed[i*6+axis]+32767)/65534;
          normals[i*3+axis]=packed[i*6+axis+3];
        }
      }
      const mesh=new T.BufferGeometry();
      if(part.occlusion!==undefined&&!mapped){
        const ao=new Uint8Array(buffer,part.occlusion,part.vertices),rgb=new Uint8Array(part.vertices*3);
        for(let i=0;i<ao.length;i++)rgb.fill(ao[i],3*i,3*i+3);
        mesh.setAttribute('color',new T.BufferAttribute(rgb,3,true));mat.vertexColors=true;
      }
      mesh.setAttribute('position',new T.BufferAttribute(positions,3));
      mesh.setAttribute('normal',new T.BufferAttribute(normals,3,true));
      const Index=part.vertices>65535?Uint32Array:Uint16Array;
      mesh.setIndex(new T.BufferAttribute(new Index(buffer,part.indices,part.triangles*3),1));
      actor.add(new T.Mesh(mesh,mat));
    }
    if(groupName==='shell'){
      actors.get('shell/jaw')?.position.fromArray(data.jaw);
      // The first draw needs both the contact atlas and the shaders. Uploading
      // the atlas on the next frame forces WebGL to wait for the full first draw.
      await Promise.all([
        contactField('shell').ready,
        renderer.compileAsync?.(products.get('shell'),camera,scene).catch(error=>console.warn('SENSE shader warm-up',error))
      ]);
      shellReady=true;
    }
    if(groupName==='clip'){
      tracks=Object.entries(data.tracks).map(([name,samples])=>{
        const actor=actors.get('clip/'+name);
        // Keep the assembled dimensions, including the thin glass axis.
        // Only position and rotation change during the exploded view.
        actor?.scale.fromArray(samples[0],7);
        return [actor,samples];
      });
      // Compile the translucent cover when the mesh is decoded.
      // Its first visible return otherwise pauses the infrared transition.
      const cover=actors.get('clip/frontCover');
      if(cover && renderer.compileAsync){
        optics(144,0);
        renderer.compileAsync(cover,camera,scene).catch(error=>console.warn('SENSE shader warm-up',error));
        optics(0,0);
        // The first rear view swaps the sealed body for the optical assembly.
        // Prepare the full opaque set before the turn, including the circuit board.
        renderer.compileAsync(products.get('clip'),camera,scene).catch(error=>console.warn('SENSE optics warm-up',error));
      }
      primeClip=true;
      jawPivot=data.jaw;
      actors.get('clip/jaw')?.position.fromArray(jawPivot);
    }
    syncPosters();
  }
  window.SenseGeometry={receive:(...args)=>receive(...args).catch(error=>console.error('SENSE model',error))};
  const mix=(a,b,t)=>a+(b-a)*t;
  const target=new T.Vector3(), rotateFrom=new T.Quaternion(),rotateTo=new T.Quaternion();
  function optics(frame,jawAngle) {
    const jaw=actors.get('clip/jaw');
    if(jaw)jaw.rotation.x=jawAngle*Math.PI/180;
    if(!tracks || frame===currentFrame)return;
    currentFrame=frame;
    const pos=Math.max(0,Math.min(84,frame/2)),i=Math.floor(pos),f=pos-i;
    for(const [actor,samples] of tracks){
      if(!actor)continue;
      const a=samples[i],b=samples[Math.min(84,i+1)];
      // Each stack travels along its own socket normal. The presentation
      // tracks fan RGB and IR sideways, so keep their assembled X/Z centres.
      actor.position.set(samples[0][0],mix(a[1],b[1],f),samples[0][2]);
      rotateFrom.fromArray(a,3);rotateTo.fromArray(b,3);
      actor.quaternion.slerpQuaternions(rotateFrom,rotateTo,f);
    }
    const alpha=1-Math.min(1,Math.max(0,(frame-13)/18),Math.max(0,(155-frame)/21));
    const cover=actors.get('clip/frontCover');
    if(cover)cover.visible=alpha>.002;
    for(const mat of coverMaterials){
      mat.opacity=alpha*mat.userData.baseOpacity;
      const blended=mat.opacity<.999;
      if(mat.transparent!==blended){
        // Three compiles opaque surfaces with alpha forced to one.
        mat.transparent=blended;mat.depthWrite=!blended;mat.needsUpdate=true;
      }
    }
  }
  function begin(w=innerWidth,h=innerHeight,ratio=window.devicePixelRatio){
    if(!renderer||(!available('shell')&&!available('clip')))return false;
    const density=Math.min(ratio || 1,1.6,2304/w);
    if(w!==physicalWidth || h!==physicalHeight || pixelRatio!==density){
      physicalWidth=w;physicalHeight=h;pixelRatio=density;
      renderer.setPixelRatio(density);
      renderer.setSize(w,h,false);
    }
    if(primeClip){
      // Upload vertex buffers once before the live shot. The one-pixel
      // scissor is cleared in this same frame before anything is shown.
      primeClip=false;
      draw({parts:[['clip']],cx:960,cy:540,unit:10,az:168,el:-12,frame:14,scissor:[0,0,1,1]});
    }
    renderer.setScissorTest(false);
    renderer.clear(); renderer.info.reset(); calls=triangles=0;
    return true;
  }
  // The slot center follows the layout grid. Millimetres project isotropically,
  // even when the desktop window has a different aspect ratio than the Figma frame.
  function draw({parts,cx,cy,unit,az=0,el=0,focus=[0,0,0],frame=0,jaw=0,scissor,roll=0,distance=0}){
    if(!renderer||canvas.hidden)return false;
    const sealed=(frame<12||frame>=156)&&shellReady;
    if(!products.has(parts[0][0]) && !(sealed&&parts[0][0]==='clip'))return false;
    for(const product of products.values())product.visible=false;
    for(const [name,position,rotation] of parts){
      const exterior=sealed&&name==='clip';
      const product=products.get(exterior?'shell':name);
      if(exterior && actors.has('shell/jaw'))actors.get('shell/jaw').rotation.x=jaw*Math.PI/180;
      if(!product)continue;
      product.visible=true;product.position.fromArray(position||[0,0,0]);product.rotation.set(...(rotation||[0,0,0]));
      if(name==='clip')optics(frame,jaw);
    }
    const sx=physicalWidth/1920,sy=physicalHeight/1080,scale=unit*Math.min(sx,sy);
    const limit=scissor||[0,0,1920,1080];
    renderer.setScissor(limit[0]*sx,(1080-limit[1]-limit[3])*sy,limit[2]*sx,limit[3]*sy);
    renderer.setScissorTest(true);renderer.clearDepth();
    const view=distance?closeUp:camera;
    const left=-cx*sx/scale, right=(1920-cx)*sx/scale;
    const top=cy*sy/scale, bottom=-(1080-cy)*sy/scale;
    if(distance){
      // Off-axis frustum keeps the perspective render registered to the
      // authored crop while still allowing unrestricted drag and rotation.
      // Keep the entire clip in the depth range as perspective flattens.
      view.near=distance-100;view.far=distance+100;
      const k=view.near/distance;
      view.projectionMatrix.makePerspective(left*k,right*k,top*k,bottom*k,view.near,view.far);
      view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    }else{
      Object.assign(camera,{left,right,top,bottom});
      camera.updateProjectionMatrix();
    }
    const a=az*Math.PI/180,e=el*Math.PI/180;
    target.fromArray(focus);
    view.position.set(Math.sin(a)*Math.cos(e),-Math.cos(a)*Math.cos(e),Math.sin(e)).multiplyScalar(distance||720).add(target);
    view.lookAt(target);view.rotateZ(roll*Math.PI/180);
    renderer.render(scene,view);
    calls=renderer.info.render.calls;triangles=renderer.info.render.triangles;
    return true;
  }
  function end(){
    if(background){
      const image=canvas.transferToImageBitmap();
      self.postMessage({image,calls,triangles},[image]);return;
    }
    canvas.dataset.drawCalls=String(calls);
    canvas.dataset.triangles=String(triangles);
    canvas.style.visibility=calls?'visible':'hidden';
  }
  function request(group){
    load(paths[group]).catch(error=>console.warn('SENSE static preview',error));
  }
  function prepare(group){
    if(wanted.has(group))return;
    wanted.add(group);
    request(group);
  }
  const commands=background?{begin,draw,end}:collect(({shots,width,height,ratio,bands})=>{
    if(!begin(width,height,ratio))return;
    canvas.classList.toggle('has-bands',bands);
    for(const shot of shots)draw(shot);
    end();
  });
  Object.assign(studio,commands,{prepare,has:available});
  if(earlyShell){
    window.SenseGeometry.receive(...earlyShell);
    earlyShell=null;
  }
  for(const group of wanted)if(!background || group!=='shell')request(group);
});

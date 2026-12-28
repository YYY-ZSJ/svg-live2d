// A frame belongs to this worker until detectForVideo finishes, then it is closed.
let detector;
const urls=[];
function blob(bytes,type){
  const url=URL.createObjectURL(new Blob([bytes],{type}));
  urls.push(url);return url;
}
async function open(assets){
  const {FaceLandmarker}=await import(blob(assets.sdk,'text/javascript'));
  const files={wasmLoaderPath:blob(assets.js,'text/javascript'),wasmBinaryPath:blob(assets.wasm,'application/wasm')};
  detector=await FaceLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetBuffer:new Uint8Array(assets.model),delegate:'CPU'},
    runningMode:'VIDEO',numFaces:1,outputFaceBlendshapes:true,outputFacialTransformationMatrixes:true,
    minFaceDetectionConfidence:.53,minFacePresenceConfidence:.52,minTrackingConfidence:.48
  });
  for(const url of urls)URL.revokeObjectURL(url);
  postMessage({ready:true});
}

function extract(result){
  const m=result.facialTransformationMatrixes?.[0]?.data;
  if(!m)return null;
  const values=Object.fromEntries(result.faceBlendshapes[0].categories.map(b=>[b.categoryName,b.score]));
  const mean=key=>((values[key+'Left']??0)+(values[key+'Right']??0))/2;
  const angle=(a,b)=>Math.atan2(a,b)*180/Math.PI;
  return {
    yaw:angle(m[8],m[10]),pitch:angle(m[9],Math.hypot(m[8],m[10])),roll:-angle(m[1],m[0]),
    blinkL:values.eyeBlinkLeft,blinkR:values.eyeBlinkRight,
    gazeX:values.eyeLookOutLeft+values.eyeLookInRight-values.eyeLookInLeft-values.eyeLookOutRight,
    gazeY:2*(mean('eyeLookDown')-mean('eyeLookUp')),
    mouth:values.jawOpen,smile:mean('mouthSmile'),wide:mean('mouthStretch'),
    round:Math.max(values.mouthFunnel,values.mouthPucker),closed:values.mouthClose,
    brow:values.browInnerUp+.5*mean('browOuterUp')-mean('browDown')
  };
}
onmessage=async({data})=>{
  try{
    if(data.assets)await open(data.assets);
    else postMessage({face:extract(detector.detectForVideo(data.frame,data.time))});
  }catch(error){postMessage({error:String(error)});}
  finally{data.frame?.close();}
};

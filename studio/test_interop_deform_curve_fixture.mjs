import {linkedFixture} from './test_interop_mesh_fixture.mjs';
import {documentSession} from './model.mjs';
import {prepareImport} from './interop.mjs';

// Two overlapping influences on the cuff. Both the source and its
// independent gold variant have consecutive curved segments with sparse keys.
export function cuffFixture(){
  const f=linkedFixture();
  for(const {attachments:a} of [f.data.animations.swing,f.data.animations.ripple]){
    a.default.sleeve.band.deform=[
      {time:.125,curve:[.1875,.15,.3125,.85]},
      {time:.375,offset:5,vertices:[-2,4,-3],curve:[.5,-.15,.75,1.08]},
      {time:.875,offset:3,vertices:[-2,0,2],curve:'stepped'},
      {time:1}
    ];
    a.special.sleeve.band.deform=[
      {time:0,offset:2,vertices:[1],curve:[.0625,.35,.1875,.9]},
      {time:.25,offset:7,vertices:[-5],curve:[.4375,0,.8125,1]},
      {time:1,offset:4,vertices:[3,1]}
    ];
  }
  return f;
}

export function cuffScene(data,animation='swing'){
  const f=cuffFixture(),session=documentSession(f.model);
  const plan=prepareImport(f.model,'spine-4.2',data??f.data,{...f.options,animation});
  session.dispatch(plan.command);
  return {...f,data:data??f.data,session,report:plan.report};
}

export const reweight={op:'skin.weight',id:'SpineSkin.sleeve.band',vertex:2,bone:'arm',weight:.765};
export const retouch={weights:{offsets:{id:'gold',clip:'SpineClip.ripple',bone:'arm',set:[[.625,2,1,2]]}}};

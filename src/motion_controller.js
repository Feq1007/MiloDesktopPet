// Standalone clip switcher for Three.js. No DOM, network or storage dependency.
import { AnimationMixer, LoopOnce, MathUtils } from 'three'
export class MotionController {
  constructor(model,clips){
    this.mixer=new AnimationMixer(model)
    this.actions=new Map(clips.map(clip=>[clip.name,this.mixer.clipAction(clip)]))
    this.playing=true
    this.loop=true
    this.rate=1
    this.seconds=0
    this.duration=0
    this.fade=0
    this.current=null
    this.hold=null
  }
  cue(name,blendSeconds=.15){
    const a=this.actions.get(name)
    if(!a)throw Error('Unknown animation '+name)
    if(this.hold)this.hold.stop()
    this.hold=this.current&&a!==this.current&&blendSeconds>0?this.current:null
    this.current=a
    this.name=name
    this.duration=a.getClip().duration
    this.seconds=0
    this.fade=0
    this.fadeDuration=this.hold?blendSeconds:0
    a.reset().setLoop(LoopOnce,1).play()
    a.clampWhenFinished=true
    a.paused=true
    this.playing=true
    this.sample(0)
  }
  seek(seconds){
    if(!this.current)return
    this.seconds=MathUtils.clamp(seconds,0,this.duration)
    this.fade=this.fadeDuration
    this.sample(0)
  }
  sample(delta){
    if(!this.current)return
    if(this.playing){
      this.seconds+=delta*this.rate
      if(this.seconds>=this.duration){
        if(this.loop)this.seconds%=this.duration
        else {this.seconds=this.duration;this.playing=false}
      }
    }
    this.fade+=delta
    const w=this.fadeDuration>0?MathUtils.smoothstep(this.fade,0,this.fadeDuration):1
    if(this.hold){
      if(w>=1){this.hold.stop();this.hold=null}
      else this.hold.setEffectiveWeight(1-w)
    }
    this.current.enabled=true
    this.current.time=Math.min(this.seconds,this.duration-.000001)
    this.current.setEffectiveWeight(w)
    this.mixer.update(0)
  }
  toggle(){
    if(!this.playing&&this.seconds>=this.duration-.000001)this.seek(0)
    this.playing=!this.playing
  }
  dispose(){
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.mixer.getRoot())
    this.actions.clear()
  }
}

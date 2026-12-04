import * as Model from './model'
import { ellipsoid, pipe, ring, round, softBox } from './interior'

export function addSteamGenerator(group: Model.Group) {
  softBox(group,'iron',0,.08,0,1.94,.16,.91,.035)
  for(const x of [-.84,.84]) for(const z of [-.33,.33]) {
    round(group,'brass',x,.18,z,.045,.045,.04)
    softBox(group,'iron',x,.05,z,.12,.1,.12,.01)
  }
  softBox(group,'paint',-.43,.43,0,.87,.58,.78,.055,'#8a2c38')
  softBox(group,'brass',-.43,.43,.4,.55,.39,.035,.035)
  softBox(group,'iron',-.43,.43,.424,.47,.31,.025,.03)
  softBox(group,'ember',-.43,.42,.44,.35,.18,.012,.015)
  for(const x of [-.57,-.43,-.29]) softBox(group,'iron',x,.42,.46,.025,.23,.02,.004)
  round(group,'copper',-.43,1.23,0,.36,.36,1.1)
  ellipsoid(group,'copper',-.43,1.79,0,.36,.15,.36)
  for(const y of [.72,1.02,1.56,1.77]) round(group,'brass',-.43,y,0,.38,.38,.05)
  for(const x of [-.71,-.15]) for(const y of [.8,1.07,1.6]) ellipsoid(group,'brass',x,y,.245,.025,.025,.025)
  round(group,'iron',-.5,2.16,-.11,.085,.1,.64)
  round(group,'brass',-.5,2.48,-.11,.14,.14,.07)
  pipe(group,'copper',[[-.22,1.84,0],[.12,1.97,0],[.43,1.77,0],[.43,1.05,0]],.043)
  const valve=ring(group,'paint',.12,2.04,0,.12,.018);valve.rotation.x=Math.PI/2
  for(const angle of [0,Math.PI/2]) softBox(group,'brass',.12,2.04,0,.22,.02,.025,.005).rotation.y=angle
  round(group,'brass',-.43,1.4,.375,.13,.13,.04).rotation.x=Math.PI/2
  round(group,'paper',-.43,1.4,.401,.106,.106,.008).rotation.x=Math.PI/2
  softBox(group,'paint',-.4,1.43,.409,.015,.1,.008,.003).rotation.z=-.6
  for(let i=0;i<9;i++) {
    const a=i*Math.PI/6-2*Math.PI/3
    softBox(group,'iron',-.43+Math.sin(a)*.08,1.4+Math.cos(a)*.08,.412,.008,.015,.006,.002).rotation.z=-a
  }
  for(const x of [.2,.78]) softBox(group,'iron',x,.38,0,.09,.53,.6,.018)
  round(group,'iron',.49,.74,-.06,.28,.28,.64).rotation.z=Math.PI/2
  for(let i=0;i<8;i++) round(group,'copper',.24+i*.07,.74,-.06,.285,.285,.025).rotation.z=Math.PI/2
  softBox(group,'paint',.49,.95,-.05,.52,.18,.38,.03)
  const rotor=new Model.Group()
  rotor.position.set(.5,.68,.35);rotor.userData.generatorRotor=true
  ring(rotor,'iron',0,0,0,.32,.045)
  ring(rotor,'brass',0,0,.005,.28,.012)
  round(rotor,'brass',0,0,0,.06,.06,.12).rotation.x=Math.PI/2
  for(let i=0;i<6;i++) softBox(rotor,'iron',0,0,0,.028,.56,.035,.009).rotation.z=i*Math.PI/3
  group.add(rotor)
  softBox(group,'brass',.52,.29,.45,.32,.13,.02,.015)
  softBox(group,'paper',.52,.29,.463,.25,.075,.008,.003)
  pipe(group,'iron',[[.77,.88,-.1],[.93,.88,-.2],[.93,.3,-.2],[.78,.18,-.2]],.023)
}

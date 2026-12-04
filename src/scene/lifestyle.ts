import * as Model from './model'
import type { BuildingKind } from '../game/types'
import { book, ellipsoid, glassPane, interiorMesh, mug, pipe, ring, round, seam, softBox } from './interior'

export function addLifestyleFurniture(group: Model.Group, kind: BuildingKind) {
  if (kind === 'walllamp') {
    softBox(group,'walnut',0,1.61,-.4,.23,.62,.07,.025)
    round(group,'brass',0,1.61,-.28,.09,.09,.5)
    ellipsoid(group,'bulb',0,1.69,-.2,.075,.18,.075)
    for(const y of [1.42,1.93]) ring(group,'brass',0,y,-.2,.12,.015).rotation.x=Math.PI/2
    pipe(group,'brass',[[0,1.41,-.38],[0,1.39,-.2],[0,1.52,-.2]],.018)
  }
  if (kind === 'painting') {
    softBox(group,'brass',0,1.56,-.42,.81,.88,.075,.025)
    softBox(group,'panel',0,1.56,-.376,.7,.77,.025,.012)
    softBox(group,'paper',0,1.56,-.358,.6,.67,.008,0,'#b68a70')
    interiorMesh(group,Model.cone(.25,.31,3),'velvet',-.03,1.49,-.338,'#682539').rotation.x=Math.PI/2
    ellipsoid(group,'brass',.1,1.74,-.34,.065,.065,.008)
  }
  if (kind === 'armchair') {
    for(const x of [-.34,.34]) for(const z of [-.32,.32]) round(group,'brass',x,.14,z,.035,.05,.28)
    softBox(group,'velvet',0,.47,0,.85,.43,.87,.09,'#932a45')
    softBox(group,'velvet',0,.9,-.32,.85,.78,.22,.1,'#8b2541')
    softBox(group,'velvet',0,.69,.05,.58,.16,.61,.07,'#bc4d5e')
    for(const x of [-.36,.36]) softBox(group,'velvet',x,.74,0,.17,.4,.85,.07)
    for(const x of [-.18,0,.18]) for(const y of [.88,1.08]) ellipsoid(group,'brass',x,y,-.202,.02,.02,.012)
    seam(group,'linen',[[-.4,1.24,-.22],[0,1.29,-.22],[.4,1.24,-.22]],.008,'#dcb38b')
    softBox(group,'linen',.1,.85,-.08,.32,.32,.18,.07).rotation.z=-.15
  }
  if (kind === 'bookshelf') {
    softBox(group,'panel',0,1.02,-.34,1.84,2.04,.08,.02)
    for(const x of [-.88,.88]) softBox(group,'walnut',x,1.02,0,.13,2.04,.82,.025)
    for(const y of [.12,.72,1.32,1.93]) softBox(group,'walnut',0,y,0,1.88,.08,.84,.02)
    softBox(group,'walnut',0,2.03,0,1.99,.11,.9,.03)
    for(let row=0;row<3;row++) for(let i=0;i<10;i++) {
      const h=.32+(i*7%5)*.035,x=-.71+i*.157,y=.16+row*.6+h/2
      const color=['#863242','#bf8554','#5c6e62','#a8a286'][i%4]!
      softBox(group,'paper',x,y,.07,.105,h,.44,.009)
      softBox(group,'velvet',x,y,.3,.125,h+.025,.025,.007,color)
      for(const yy of [y-h*.33,y+h*.33]) softBox(group,'brass',x,yy,.317,.1,.012,.008,.002)
    }
    for(const x of [-.42,.42]) {
      softBox(group,'glass',x,1.05,.36,.76,1.68,.016,.008,'#baae9b')
      for(const xx of [x-.39,x+.39]) softBox(group,'walnut',xx,1.05,.39,.045,1.74,.04,.008)
      round(group,'brass',x<0?-.08:.08,1,.435,.025,.025,.05).rotation.x=Math.PI/2
    }
  }
  if (kind === 'desk') {
    for(const x of [-.72,.72]) for(const z of [-.28,.28]) softBox(group,'walnut',x,.46,z,.11,.92,.11,.02)
    softBox(group,'walnut',0,1,0,1.88,.12,.86,.04)
    softBox(group,'leather',-.12,1.07,0,.93,.018,.58,.015,'#344b42')
    for(const x of [-.6,.6]) {
      softBox(group,'panel',x,.77,0,.5,.35,.68,.02)
      softBox(group,'paint',x,.77,.36,.46,.28,.03,.012)
      softBox(group,'brass',x,.79,.385,.13,.023,.03,.008)
    }
    softBox(group,'paper',-.13,1.085,.04,.34,.006,.4,0)
    softBox(group,'brass',.08,1.1,.09,.014,.014,.3,.003).rotation.y=.4
    book(group,.57,1.08,-.12,.31,.4,'#9c3948')
    mug(group,-.66,1.07,-.15)
  }
  if (kind === 'doublebed') {
    softBox(group,'walnut',0,.27,0,1.86,.42,1.88,.08)
    softBox(group,'velvet',0,.93,-.84,1.9,1.3,.18,.08)
    for(const x of [-.89,.89]) softBox(group,'brass',x,.99,-.83,.03,1.25,.03,.01)
    for(const x of [-.6,-.3,0,.3,.6]) for(const y of [.84,1.1,1.36]) ellipsoid(group,'brass',x,y,-.74,.025,.025,.015)
    softBox(group,'linen',0,.54,0,1.8,.23,1.74,.09)
    softBox(group,'velvet',0,.71,.25,1.82,.18,1.23,.07,'#a52c48')
    softBox(group,'velvet',0,.82,-.22,1.85,.07,.24,.025,'#d17d72')
    for(const x of [-.44,.44]) softBox(group,'linen',x,.73,-.55,.7,.2,.38,.09)
    for(let i=0;i<9;i++) seam(group,'brass',[[-.82,.81,-.12+i*.12],[0,.82,-.12+i*.12],[.82,.81,-.12+i*.12]],.004,'#a8784e')
  }
  if (kind === 'piano') {
    softBox(group,'walnut',0,.8,-.3,1.86,1.55,.6,.05,'#321e26')
    softBox(group,'walnut',0,1.61,-.3,1.96,.12,.7,.03,'#38222c')
    softBox(group,'paint',0,.97,.17,1.84,.16,.54,.025,'#602737')
    for(const x of [-.81,.81]) softBox(group,'walnut',x,.5,.3,.12,1,.12,.025)
    for(let i=0;i<28;i++) {
      const x=-.72+i*.053
      softBox(group,'linen',x,1.067,.24,.049,.025,.35,.004)
      if(![2,6].includes(i%7)) softBox(group,'iron',x+.025,1.09,.13,.029,.05,.19,.003)
    }
    softBox(group,'brass',0,1.34,.012,.36,.04,.012,.004)
    softBox(group,'paper',0,1.4,.05,.5,.3,.012,.005).rotation.x=-.1
    for(let i=0;i<5;i++) softBox(group,'iron',0,1.33+i*.028,.062,.43,.004,.004,0)
    for(const x of [-.1,0,.1]) softBox(group,'brass',x,.1,.1,.04,.04,.2,.012)
    for(const x of [-.48,.48]) for(const z of [.58,.86]) softBox(group,'walnut',x,.25,z,.065,.5,.065,.012)
    softBox(group,'velvet',0,.52,.72,1.11,.13,.48,.06)
    for(const x of [-.3,0,.3]) ellipsoid(group,'brass',x,.59,.72,.02,.01,.02)
  }
  if (kind === 'recordplayer') {
    for(const x of [-.78,.78]) for(const z of [-.3,.3]) round(group,'brass',x,.16,z,.045,.06,.32)
    softBox(group,'walnut',0,.66,0,1.87,.88,.83,.035)
    softBox(group,'paint',0,1.14,0,1.92,.08,.88,.025)
    for(const x of [-.63,.63]) {
      softBox(group,'linen',x,.68,.43,.48,.61,.025,.01,'#8f765e')
      for(let i=0;i<9;i++) softBox(group,'brass',x-.2+i*.05,.68,.45,.012,.55,.015,.003)
    }
    softBox(group,'iron',0,.69,.43,.57,.58,.025,.01)
    for(let i=0;i<9;i++) softBox(group,'velvet',-.23+i*.055,.69,.46,.035,.5,.02,.003,['#932e43','#b87a52','#4e6461'][i%3])
    round(group,'iron',-.22,1.2,0,.31,.31,.018)
    for(const radius of [.13,.2,.27]) ring(group,'iron',-.22,1.212,0,radius,.003,'#626068').rotation.x=Math.PI/2
    round(group,'velvet',-.22,1.215,0,.09,.09,.008)
    pipe(group,'brass',[[.42,1.2,-.23],[.42,1.3,-.23],[.23,1.3,-.03],[.12,1.26,.15]],.013)
    softBox(group,'iron',.12,1.25,.16,.05,.04,.1,.006)
    softBox(group,'walnut',0,1.48,-.4,1.8,.65,.06,.025).rotation.x=-.2
  }
  if (kind === 'chandelier') {
    round(group,'brass',0,2.84,0,.11,.11,.16)
    round(group,'brass',0,2.51,0,.025,.025,.6)
    ring(group,'brass',0,2.28,0,.55,.027).rotation.x=Math.PI/2
    for(let i=0;i<6;i++) {
      const a=i*Math.PI/3,x=Math.cos(a)*.7,z=Math.sin(a)*.7
      pipe(group,'brass',[[0,2.48,0],[x*.5,2.1,z*.5],[x,2.2,z],[x,2.33,z]],.018)
      round(group,'brass',x,2.34,z,.12,.12,.05)
      round(group,'linen',x,2.44,z,.04,.04,.19)
      ellipsoid(group,'bulb',x,2.58,z,.045,.09,.045)
      const crystal=interiorMesh(group,Model.octahedron(.09),'glass',x*.7,2.07,z*.7,'#e3c4ac');crystal.scale.y=1.9
    }
    ellipsoid(group,'glass',0,2.14,0,.14,.22,.14,'#ecd0ac')
  }
  if (kind === 'figurecabinet') {
    // Gallery-grade glass figure display cabinet with base storage drawers & warm shelf lighting.
    softBox(group, 'walnut', 0, .18, 0, 1.86, .34, .82, .025, '#2c272d')
    for (const x of [-.44, .44]) {
      softBox(group, 'panel', x, .19, .416, .82, .24, .022, .01, '#3b353e')
      softBox(group, 'brass', x, .2, .435, .18, .024, .022, .006)
    }
    softBox(group, 'panel', 0, 1.2, -.37, 1.82, 1.72, .06, .015, '#3b353e')
    for (const x of [-.89, .89]) softBox(group, 'walnut', x, 1.2, 0, .09, 1.74, .82, .02, '#2c272d')
    softBox(group, 'walnut', 0, 2.08, 0, 1.94, .09, .88, .025, '#2c272d')
    // Three clear glass display shelves + recessed overhead LED spotlight strips (turn off when unpowered).
    for (const y of [.365, .92, 1.48]) glassPane(group, 0, y, -.01, 1.7, .022, .68, '#d2eef8', .32)
    for (const y of [.89, 1.45, 2.01]) softBox(group, 'bulb', 0, y, -.02, 1.56, .018, .05, .006, '#fff0cc')
    // Top shelf (y=1.50): Mecha hero (left), Winged heroine (center), Crimson samurai (right).
    for (const x of [-.52, 0, .52]) round(group, 'iron', x, 1.515, -.02, .16, .17, .03)
    // 1) Mecha hero figurine
    for (const lx of [-.57, -.47]) softBox(group, 'ceramic', lx, 1.62, -.02, .055, .18, .065, .01, '#f0ece4')
    softBox(group, 'paint', -.52, 1.76, -.02, .15, .14, .095, .014, '#3668a8')
    for (const sx of [-.63, -.41]) softBox(group, 'ceramic', sx, 1.79, -.02, .07, .09, .085, .014, '#f0ece4')
    softBox(group, 'ceramic', -.52, 1.87, -.02, .085, .085, .085, .018, '#f0ece4')
    softBox(group, 'brass', -.52, 1.93, .02, .13, .025, .016, .004)
    pipe(group, 'ember', [[-.39, 1.72, .03], [-.31, 1.91, .1]], .012)
    // 2) Winged magical heroine
    interiorMesh(group, Model.cone(.12, .22, 10), 'velvet', 0, 1.63, -.02, '#c94c72')
    softBox(group, 'ceramic', 0, 1.76, -.02, .085, .11, .065, .018, '#f7e6dc')
    ellipsoid(group, 'ceramic', 0, 1.86, -.02, .056, .058, .056, '#f2c1d4')
    for (const side of [-1, 1]) {
      const wing = softBox(group, 'glass', side * .12, 1.78, -.08, .15, .18, .016, .008, '#9cd8ef')
      wing.rotation.z = side * -.28
    }
    pipe(group, 'brass', [[.1, 1.54, .04], [.14, 1.92, .06]], .009)
    ellipsoid(group, 'bulb', .145, 1.94, .06, .026, .026, .026, '#ffe599')
    // 3) Crimson knight / samurai
    softBox(group, 'iron', .52, 1.69, -.02, .12, .24, .085, .016)
    softBox(group, 'velvet', .52, 1.7, -.08, .18, .26, .026, .01, '#a82c3a')
    ellipsoid(group, 'iron', .52, 1.86, -.02, .058, .062, .058)
    softBox(group, 'brass', .52, 1.92, .01, .11, .03, .016, .004)
    pipe(group, 'ceramic', [[.41, 1.58, .05], [.65, 1.88, .08]], .01)
    // Middle shelf (y=0.94): Chibi mascot (left), Teal idol (center), Copper retro bot (right).
    for (const x of [-.54, 0, .54]) round(group, 'brass', x, .955, -.02, .14, .15, .028)
    // 4) Chibi mascot
    ellipsoid(group, 'ceramic', -.54, 1.07, -.02, .085, .09, .08, '#f2cf7e')
    ellipsoid(group, 'ceramic', -.54, 1.22, -.02, .1, .095, .095, '#f5d98e')
    softBox(group, 'velvet', -.54, 1.08, -.09, .14, .14, .025, .01, '#4b7ea8')
    // 5) Twin-tail idol figurine
    interiorMesh(group, Model.cone(.1, .18, 10), 'iron', 0, 1.06, -.02, '#2d3b54')
    softBox(group, 'ceramic', 0, 1.18, -.02, .075, .1, .06, .015, '#f6ebe2')
    ellipsoid(group, 'paint', 0, 1.28, -.02, .055, .056, .055, '#3ea89c')
    for (const side of [-1, 1]) ellipsoid(group, 'paint', side * .09, 1.2, -.04, .03, .11, .03, '#3ea89c')
    pipe(group, 'brass', [[.1, .97, .05], [.1, 1.24, .05]], .007)
    // 6) Retro copper robot
    for (const lx of [.49, .59]) round(group, 'iron', lx, 1.04, -.02, .026, .03, .14)
    softBox(group, 'copper', .54, 1.17, -.02, .15, .16, .11, .022)
    ellipsoid(group, 'bulb', .54, 1.17, .04, .032, .032, .014, '#92f0ff')
    ellipsoid(group, 'glass', .54, 1.3, -.02, .065, .062, .065, '#a8dce8')
    // Bottom shelf (y=0.38): Scale starfighter on brass stand (left) + Crystal diorama & art boxes (right).
    round(group, 'iron', -.38, .395, -.02, .16, .18, .03)
    pipe(group, 'brass', [[-.38, .41, -.02], [-.38, .58, -.02]], .012)
    const ship = new Model.Group()
    ship.position.set(-.38, .64, -.02); ship.rotation.set(-.18, .28, -.1)
    softBox(ship, 'ceramic', 0, 0, 0, .14, .08, .44, .02, '#ece7de')
    softBox(ship, 'paint', 0, .01, .04, .48, .026, .16, .008, '#c44658')
    ellipsoid(ship, 'glass', 0, .05, -.06, .048, .032, .1, '#68b4d8')
    for (const ex of [-.045, .045]) round(ship, 'ember', ex, 0, .23, .024, .024, .03).rotation.x = Math.PI / 2
    group.add(ship)
    // Crystal trophy + collector art boxes
    round(group, 'iron', .2, .41, .02, .11, .13, .05)
    const crystal = interiorMesh(group, Model.octahedron(.11), 'glass', .2, .58, .02, '#7ecce0')
    crystal.scale.set(.85, 1.4, .85)
    for (let i = 0; i < 3; i++) {
      softBox(group, i === 1 ? 'ceramic' : 'paint', .5 + i * .1, .56, -.04, .078, .34, .26, .01, ['#8e3547', '#ece4d5', '#3d5e80'][i])
    }
    // Front crystal-clear glass showcase doors with slim frames and brass vertical handles.
    for (const x of [-.42, .42]) {
      glassPane(group, x, 1.2, .38, .79, 1.66, .012, '#dcf2fa', .14)
      for (const xx of [x - .4, x + .4]) softBox(group, 'walnut', xx, 1.2, .395, .032, 1.68, .03, .006, '#2c272d')
      softBox(group, 'brass', x < 0 ? -.06 : .06, 1.12, .418, .018, .26, .022, .005)
    }
  }
  if (kind === 'barcounter') {
    // Classic speakeasy home bar counter with ribbed wood front, brass footrest & backlit liquor rack.
    softBox(group, 'walnut', 0, .48, .04, 1.84, .92, .74, .03, '#5e2f26')
    for (let i = 0; i < 11; i++) softBox(group, 'panel', -.8 + i * .16, .48, .418, .09, .78, .024, .008)
    // Brass foot rail along the lower front.
    pipe(group, 'brass', [[-.82, .15, .42], [-.82, .15, .47], [.82, .15, .47], [.82, .15, .42]], .018)
    // Polished marble counter top.
    softBox(group, 'stone', 0, .97, .04, 1.94, .08, .86, .025)
    // Counter accessories: brass shaker, copper ice bucket, glass tumbler & warm bar lamp.
    round(group, 'brass', -.52, 1.15, .12, .042, .058, .28)
    round(group, 'brass', -.52, 1.31, .12, .028, .036, .05)
    round(group, 'copper', -.24, 1.11, .08, .1, .085, .2)
    round(group, 'glass', .04, 1.09, .2, .045, .038, .15, '#c6e0ea')
    round(group, 'glass', .2, 1.09, .18, .045, .038, .15, '#d4b48a')
    // Miniature brass bar lamp on right end of counter.
    round(group, 'brass', .66, 1.03, .14, .075, .085, .03)
    round(group, 'brass', .66, 1.2, .14, .016, .016, .32)
    round(group, 'brass', .66, 1.37, .14, .06, .13, .11)
    ellipsoid(group, 'bulb', .66, 1.32, .14, .045, .04, .045)
    // Rear backlit liquor display hutch.
    softBox(group, 'panel', 0, 1.52, -.34, 1.82, 1.04, .07, .016)
    for (const x of [-.87, .87]) softBox(group, 'walnut', x, 1.52, -.22, .09, 1.04, .32, .018, '#5e2f26')
    softBox(group, 'walnut', 0, 2.04, -.22, 1.9, .08, .36, .02, '#5e2f26')
    for (const y of [1.4, 1.74]) {
      softBox(group, 'walnut', 0, y, -.22, 1.74, .04, .28, .01, '#5e2f26')
      softBox(group, 'bulb', 0, y + .28, -.3, 1.62, .018, .024, .005, '#ffdca8')
    }
    // Rows of colored glass bottles on both rear tiers.
    const bottleColors = ['#3b7d54', '#c9863a', '#9e3046', '#4a729c', '#588a48', '#d49d4c', '#7c3c68', '#3c857d']
    for (let row = 0; row < 2; row++) for (let i = 0; i < 8; i++) {
      const bx = -.7 + i * .2, by = (row ? 1.76 : 1.42), color = bottleColors[(i + row * 3) % bottleColors.length]!
      round(group, 'glass', bx, by + .1, -.2, .042, .046, .18, color)
      round(group, 'glass', bx, by + .22, -.2, .018, .024, .08, color)
      round(group, 'brass', bx, by + .265, -.2, .02, .02, .022)
    }
    // Hanging upside-down wine glasses beneath the top canopy.
    for (let i = 0; i < 6; i++) {
      const gx = -.55 + i * .22
      round(group, 'glass', gx, 1.97, -.12, .036, .036, .01, '#d8edf4')
      round(group, 'glass', gx, 1.92, -.12, .008, .008, .09, '#d8edf4')
      round(group, 'glass', gx, 1.85, -.12, .044, .024, .08, '#d8edf4')
    }
  }
  if (kind === 'catcondo') {
    // Sturdy base platform with plush pad and little ceramic food bowl.
    softBox(group, 'walnut', 0, .035, 0, .86, .07, .84, .025, '#8c5a38')
    softBox(group, 'linen', 0, .078, 0, .8, .026, .78, .012, '#e6d7c3')
    round(group, 'ceramic', .28, .12, .26, .095, .105, .075, '#e89d74')
    round(group, 'walnut', .28, .155, .26, .074, .074, .01, '#683b27')
    // Sisal-wrapped scratching columns with twine rings.
    for (const [cx, cz, ch] of [[-.22, -.2, .4], [.22, -.14, .88], [-.06, -.04, 1.42]] as const) {
      round(group, 'paper', cx, .08 + ch / 2, cz, .062, .062, ch, '#c9ab7c')
      for (let r = 0; r < Math.floor(ch * 10); r++) {
        ring(group, 'paper', cx, .12 + r * .1, cz, .063, .005, '#b89668').rotation.x = Math.PI / 2
      }
    }
    // Cozy mid-level enclosed cubby house with dark round entrance.
    softBox(group, 'linen', -.14, .58, -.08, .48, .42, .44, .04, '#e6d7c3')
    softBox(group, 'walnut', -.14, .37, -.08, .5, .04, .46, .014, '#8c5a38')
    softBox(group, 'walnut', -.14, .79, -.08, .5, .04, .46, .014, '#8c5a38')
    round(group, 'iron', -.14, .57, .145, .125, .125, .02).rotation.x = Math.PI / 2
    // Side stepping shelf + dangling pom-pom toy.
    softBox(group, 'walnut', .22, .94, .06, .38, .045, .36, .015, '#8c5a38')
    softBox(group, 'linen', .22, .975, .06, .35, .035, .33, .015, '#efe2d1')
    pipe(group, 'paper', [[.32, .92, .16], [.33, .76, .18], [.31, .64, .17]], .006)
    ellipsoid(group, 'velvet', .31, .6, .17, .052, .052, .052, '#c96f55')
    // Top circular lookout perch with cushioned rim.
    round(group, 'walnut', -.06, 1.48, -.04, .31, .29, .05, '#8c5a38')
    round(group, 'linen', -.06, 1.52, -.04, .29, .29, .045, '#efe2d1')
    ring(group, 'linen', -.06, 1.56, -.04, .26, .045, '#e6d7c3').rotation.x = Math.PI / 2
    // Curled-up sleeping orange tabby cat nestled on the top perch.
    ellipsoid(group, 'velvet', -.08, 1.59, -.05, .16, .095, .13, '#d68244')
    ellipsoid(group, 'paper', -.05, 1.585, .04, .08, .055, .065, '#f2dfcc')
    ellipsoid(group, 'velvet', .05, 1.63, .01, .082, .076, .078, '#dd8d4f')
    for (const ex of [.01, .09]) interiorMesh(group, Model.cone(.026, .055, 4), 'velvet', ex, 1.71, .01, '#d68244')
    seam(group, 'velvet', [[-.21, 1.58, -.08], [-.22, 1.59, .06], [-.1, 1.59, .12], [.02, 1.59, .09]], .024, '#c77237')
  }
  if (kind === 'plantstand') {
    // Graceful A-frame three-tier botanical plant stand.
    for (const x of [-.37, .37]) {
      pipe(group, 'walnut', [[x, .02, .36], [x, 1.56, -.22]], .024)
      pipe(group, 'walnut', [[x, .02, -.34], [x, 1.56, -.22]], .024)
      for (const y of [.34, .82, 1.3]) pipe(group, 'walnut', [[x, y, -.3], [x, y, .34 - y * .25]], .018)
    }
    // Three staggered wooden slatted shelves.
    const tiers: [number, number, number][] = [[.36, .18, .3], [.84, 0, .28], [1.32, -.16, .26]]
    for (const [ty, tz, td] of tiers) {
      softBox(group, 'panel', 0, ty, tz, .76, .04, td, .01)
    }
    // Bottom tier: terracotta pot with broad lush leaves + miniature brass watering can.
    round(group, 'copper', -.18, .48, .18, .11, .085, .2, '#b96949')
    round(group, 'walnut', -.18, .585, .18, .095, .095, .012, '#3a271f')
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI * 2 / 6
      const leaf = ellipsoid(group, 'leaf', -.18 + Math.cos(a) * .11, .69 + (i % 2) * .06, .18 + Math.sin(a) * .11, .075, .022, .14, i % 2 ? '#4d7d47' : '#689855')
      leaf.rotation.set(.35, a, .25)
    }
    round(group, 'brass', .2, .45, .19, .068, .078, .14)
    pipe(group, 'brass', [[.14, .44, .19], [.04, .54, .21]], .013)
    ring(group, 'brass', .27, .46, .19, .052, .011).rotation.y = Math.PI / 2
    // Middle tier: cream glazed trailing pothos pot + succulent bowl.
    round(group, 'ceramic', -.16, .95, 0, .095, .078, .18, '#eee4d6')
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5
      ellipsoid(group, 'leaf', -.16 + Math.cos(a) * .085, 1.07, Math.sin(a) * .085, .055, .025, .085, '#598d4e')
    }
    for (let i = 0; i < 5; i++) ellipsoid(group, 'leaf', -.24 - i * .025, .98 - i * .075, .07 + i * .018, .042, .02, .055, i % 2 ? '#6ca35b' : '#4f8048')
    round(group, 'ceramic', .18, .92, .02, .1, .082, .12, '#82a59b')
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI * 2 / 7
      const petal = ellipsoid(group, 'leaf', .18 + Math.cos(a) * .055, 1.01, .02 + Math.sin(a) * .055, .035, .022, .06, '#6e9e7e')
      petal.rotation.set(.25, a, 0)
    }
    // Top tier: tall snake plant & blooming flower planter.
    round(group, 'ceramic', -.14, 1.43, -.16, .09, .075, .18, '#c77a58')
    for (let i = 0; i < 5; i++) {
      const blade = softBox(group, 'leaf', -.18 + i * .022, 1.61 + (i % 2) * .04, -.16 + ((i % 3) - 1) * .024, .03, .26 + (i % 2) * .06, .01, .004, i % 2 ? '#47754e' : '#65965a')
      blade.rotation.z = (i - 2) * .09
    }
    round(group, 'ceramic', .16, 1.42, -.16, .095, .078, .16, '#efe6d8')
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI * 2 / 6
      ellipsoid(group, 'leaf', .16 + Math.cos(a) * .075, 1.53, -.16 + Math.sin(a) * .075, .05, .024, .065, '#55874c')
    }
    for (const [bx, by, bz, tint] of [[.12, 1.58, -.14, '#e89ca0'], [.2, 1.6, -.18, '#f3d485'], [.17, 1.57, -.11, '#ebb0b8']] as const) {
      ellipsoid(group, 'ceramic', bx, by, bz, .032, .028, .032, tint)
    }
  }
  if (kind === 'neonlamp') {
    // Wall-mounted cyber-retro neon sign with dark backing plaque, glowing crescent moon & star tubes.
    softBox(group, 'panel', 0, 1.62, -.41, .86, .56, .04, .022, '#23202c')
    softBox(group, 'paint', 0, 1.62, -.388, .82, .52, .016, .018, '#5b4682')
    softBox(group, 'panel', 0, 1.62, -.376, .74, .44, .012, .014, '#1b1824')
    for (const x of [-.37, .37]) for (const y of [1.4, 1.84]) {
      round(group, 'brass', x, y, -.37, .016, .016, .04).rotation.x = Math.PI / 2
    }
    // Glowing neon crescent ring, coral wave tube and twin star sparkles (turn off when unpowered).
    ring(group, 'bulb', -.14, 1.65, -.355, .135, .016, '#ffe09c')
    seam(group, 'ember', [[-.28, 1.47, -.352], [-.06, 1.52, -.352], [.14, 1.46, -.352], [.31, 1.52, -.352]], .015, '#ff739c')
    seam(group, 'bulb', [[.06, 1.72, -.352], [.28, 1.72, -.352]], .014, '#92f0ff')
    seam(group, 'bulb', [[.1, 1.62, -.352], [.25, 1.62, -.352]], .012, '#c8a8ff')
    for (const [sx, sy] of [[.26, 1.79], [.02, 1.79]] as const) {
      interiorMesh(group, Model.octahedron(.032), 'bulb', sx, sy, -.35, '#a8f4ff')
    }
    pipe(group, 'iron', [[0, 1.34, -.41], [0, 1.12, -.41]], .01)
  }
}

import os,sys; ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'))+'/'; WORK=os.environ.get('AERIE_WORK',ROOT+'work')+'/'
import sys
from mkhuman import build
C,A,S={'caucasian':1},{'african':1},{'asian':1}
yM,yF='young_lightskinned_male_diffuse','young_lightskinned_female_diffuse'; dM,dF='young_darkskinned_male_diffuse','young_darkskinned_female_diffuse'; aM,aF='young_lightskinned_male_diffuse3','young_lightskinned_female_diffuse3'
mm,mf='middleage_lightskinned_male_diffuse','middleage_lightskinned_female_diffuse'; om,of='old_lightskinned_male_diffuse','old_lightskinned_female_diffuse'; md,fd='middleage_darkskinned_male_diffuse','middleage_darkskinned_female_diffuse'
IN=[.80,.70,.62]
P={
 'm1':dict(gender=1,age=.56,muscle=.55,weight=.5,height=.55,race=C,skin=yM,hair='short02',wear=['male_casualsuit01','shoes01'],mods={'nose/nose-hump-incr':.4,'head/head-oval':.5,'chin/chin-width-incr':.3}),
 'm2':dict(gender=1,age=.53,muscle=.62,weight=.48,height=.62,race=A,skin=dM,hair='short04',wear=['male_casualsuit03','shoes02'],mods={'head/head-square':.4}),
 'm3':dict(gender=1,age=.52,muscle=.45,weight=.44,height=.48,race=S,skin=aM,hair='short03',wear=['male_casualsuit05','shoes06'],mods={'cheek/l-cheek-volume-decr':.4,'cheek/r-cheek-volume-decr':.4}),
 'm4':dict(gender=1,age=.68,muscle=.5,weight=.6,height=.58,race=C,skin=mm,hair='short01',wear=['male_elegantsuit01','shoes03'],onepiece=1,dye=False,mods={'nose/nose-scale-vert-incr':.4,'chin/chin-prominent-incr':.4,'head/head-rectangular':.4}),
 'm5':dict(gender=1,age=.5,muscle=.66,weight=.5,height=.6,race=A,skin=dM,hair='afro01',wear=['male_casualsuit06','shoes06'],mods={'head/head-oval':.6}),
 'm6':dict(gender=1,age=.88,muscle=.4,weight=.62,height=.45,race=C,skin=om,hair='short02',wear=['male_casualsuit05','shoes04'],mods={'nose/nose-volume-incr':.4}),
 'm7':dict(gender=1,age=.58,muscle=.48,weight=.52,height=.5,race={'caucasian':.75,'african':.25},skin=yM,tone=IN,hair='short04',wear=['male_elegantsuit01','shoes03'],onepiece=1,dye=False,mods={'nose/nose-hump-incr':.6,'mouth/mouth-lowerlip-volume-incr':.4,'head/head-triangular':.2}),
 'm8':dict(gender=1,age=.62,muscle=.55,weight=.86,height=.52,race=C,skin=mm,hair='short03',wear=['male_casualsuit02','shoes02'],mods={'head/head-round':.7}),
 'f1':dict(gender=0,age=.52,muscle=.45,weight=.46,height=.5,race=C,skin=yF,hair='long01',wear=['female_casualsuit01','shoes06'],mods={'head/head-oval':.6,'nose/nose-point-up':.3}),
 'f2':dict(gender=0,age=.55,muscle=.42,weight=.42,height=.46,race=S,skin=aF,hair='bob02',wear=['female_elegantsuit01','shoes03'],mods={'head/head-round':.3}),
 'f3':dict(gender=0,age=.54,muscle=.5,weight=.52,height=.52,race=A,skin=dF,hair='ponytail01',wear=['female_casualsuit01','shoes06'],mods={'head/head-diamond':.3}),
 'f4':dict(gender=0,age=.51,muscle=.6,weight=.42,height=.56,race=C,skin=yF,hair='ponytail01',wear=['female_sportsuit01','shoes02'],mods={'chin/chin-triangle':.3}),
 'f5':dict(gender=0,age=.8,muscle=.42,weight=.62,height=.42,race=C,skin=mf,hair='short03',wear=['male_casualsuit01','shoes01'],mods={'head/head-square':.2}),
 'f6':dict(gender=0,age=.54,muscle=.44,weight=.48,height=.48,race={'caucasian':.8,'african':.2},skin=yF,tone=IN,hair='long01',wear=['male_casualsuit05','shoes01'],mods={'nose/nose-hump-incr':.3,'eyes/l-eye-scale-incr':.3,'eyes/r-eye-scale-incr':.3}),
}
if __name__=='__main__':
    for k in (sys.argv[1:] or P): build(k,P[k])

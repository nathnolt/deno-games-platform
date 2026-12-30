"""Seven original jazz loops for the games platform. python3 compose.py -> out/*.mp3
Themes are written by hand; bass, comping, drums and solos are generated from the chords with a fixed random seed."""
import math, random, re, subprocess, sys, os
import mido, numpy as np
PAD=.25
SF='/usr/share/sounds/sf2/FluidR3_GM.sf2'
PC={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def pc(n): return (PC[n[0]]+n.count('#')-n[1:].count('b'))%12
def pitch(n):
    m=re.match(r'([A-G][#b]*)(\d)',n); return pc(m[1])+12*(int(m[2])+1)
Q={'maj7':([4,11,14,7],[0,2,4,7,9,11]),'m7':([3,10,14,7],[0,2,3,5,7,9,10]),'7':([4,10,14,21],[0,2,4,5,7,9,10]),'7b9':([4,10,13,20],[0,1,4,5,7,8,10]),
   '7#9':([4,10,15,20],[0,3,4,7,10]),'7#5':([4,10,15,20],[0,2,4,6,8,10]),'m6':([3,9,14,7],[0,2,3,5,7,9,11]),'dim':([3,6,9,12],[0,2,3,5,6,8,9,11]),'9':([4,10,14,21],[0,2,4,7,9,10]),'m9':([3,10,14,7],[0,2,3,5,7,9,10])}
def chord(c):
    m=re.match(r'([A-G][#b]?)(.*)',c); return pc(m[1]),m[2]
class Song:
    def __init__(s,name,bpm,swing,chords,seed):
        s.name,s.bpm,s.swing,s.r=name,bpm,swing,random.Random(seed); s.ev=[]; s.prog={}; s.mix={}; s.role={}
        s.bars=[b.split() for b in chords.replace('\n','|').split('|') if b.strip()]; s.n=len(s.bars)
    def inst(s,ch,program,vol=100,pan=64,rev=40): s.prog[ch]=program; s.mix[ch]=(vol,pan,rev)
    def sw(s,b):
        i=int(b//1); f=b-i
        if not s.swing: return b
        return i+(f*2*s.swing if f<=.5 else s.swing+(f-.5)*2*(1-s.swing))
    def note(s,ch,b,d,p,v,loose=.012):
        a=s.sw(b)+s.r.gauss(0,loose*s.bpm/120); e=s.sw(b+d)
        s.ev.append((max(0,a),max(a+.06,e-.03),ch,int(p),max(1,min(127,int(v+s.r.gauss(0,4))))))
    def at(s,bar): return s.bars[bar%s.n]
    def ch_at(s,bar,beat):
        cs=s.at(bar); return cs[min(len(cs)-1,int(beat*len(cs)/4))]
    def tune(s,chs,start,text,vel=92,octs=(0,),legato=.92,harm=None):
        bar=start
        for line in [l for l in text.replace('\n','|').split('|') if l.strip()]:
            t=0
            for tok in line.split():
                n,d=tok.split(':'); d=float(d)
                if n!='r':
                    p=pitch(n); acc=8 if (t%1) and d>=1 else 0
                    for ch,o in zip(chs,octs): s.note(ch,bar*4+t,d*legato,p+12*o,vel+acc-(6 if o else 0),.008)
                    if harm is not None:
                        root,q=chord(s.ch_at(bar,t)); sc=[(root+x)%12 for x in Q[q][1]]; h=p-3
                        while h%12 not in sc: h-=1
                        s.note(harm,bar*4+t,d*legato,h,vel-12,.01)
                t+=d
            assert abs(t-4)<1e-6,(s.name,bar-start,line,t); bar+=1
    def walk(s,ch,a,b,lo=33,hi=52,vel=92):
        p=40
        for bar in range(a,b):
            for beat in range(4):
                root,q=chord(s.ch_at(bar,beat)); nb,nq=chord(s.ch_at(bar+(beat==3),(beat+1)%4))
                first=beat==0 or s.ch_at(bar,beat)!=s.ch_at(bar,beat-1)
                tones=[root] if first else [(root+x)%12 for x in ([3,7,10] if q[0]=='m' and q!='maj7' else [4,7,9])]
                if beat==3 or s.ch_at(bar,beat)!=s.ch_at(bar+(beat==3),(beat+1)%4) and not first: tones=[(nb+1)%12,(nb-1)%12,(nb+7)%12]
                c=[x for x in range(lo,hi+1) if x%12 in tones and x!=p]; c.sort(key=lambda x:abs(x-p)+s.r.random()*3); p=c[0]
                s.note(ch,bar*4+beat,.92,p,vel+(5 if beat%2 else 0),.006)
                if beat in(1,3) and s.r.random()<.12: s.note(ch,bar*4+beat+.5,.3,p,vel-22)
    def bossa(s,ch,a,b,vel=88):
        for bar in range(a,b):
            for half in(0,2):
                root,_=chord(s.ch_at(bar,half)); p=36+root if root>=4 else 48+root
                fifth=p+7 if p+7<=50 else p-5
                s.note(ch,bar*4+half,1.35,p,vel); s.note(ch,bar*4+half+1.5,.45,fifth if half==0 else p,vel-12)
    def voicing(s,c,mid=60):
        root,q=chord(c); out=[]
        for x in Q[q][0]:
            p=root+x
            while p<mid-7: p+=12
            while p>mid+9: p-=12
            out.append(p)
        return sorted(set(out))
    def comp(s,ch,a,b,pats,vel=66,mid=60,leg=.8):
        for bar in range(a,b):
            for t,d in s.r.choice(pats):
                c=s.ch_at(bar,min(3.9,t+(.5 if t%1 else 0))) if t<3.5 else s.ch_at(bar+1,0)
                for i,p in enumerate(s.voicing(c,mid)): s.note(ch,bar*4+t+i*.006,d*leg,p,vel-(4 if i else 0))
    def solo(s,ch,a,b,lo,hi,vel=88,dense=.8):
        p=(lo+hi)//2; d=1; bar=a
        rhythms=[[0,.5,1,1.5,2,2.5,3,3.5],[.5,1,1.5,2,2.5,3],[0,.5,1,1.5,2],[1,1.5,2,2.5,3,3.5],[0,1,1.5,2.5],[.5,1.5,2,2.5,3.5],[0,.5,1.5,2]]
        while bar<b:
            r=s.r.choice(rhythms if s.r.random()<dense else rhythms[2:])
            for rep in range(2):
                if bar>=b: break
                for i,t in enumerate(r):
                    root,q=chord(s.ch_at(bar,t)); sc=[(root+x)%12 for x in Q[q][1]]; ct=[(root+x)%12 for x in Q[q][0][:3]+[7]]
                    want=ct if t%1==0 else sc
                    if s.r.random()<.16: d=-d
                    if p>hi-3: d=-1
                    if p<lo+3: d=1
                    step=s.r.choice([1,1,2,2,3,4,5]) if t%1==0 else s.r.choice([1,1,1,2,3])
                    x=p+d*step
                    while x%12 not in want: x+=d
                    if i+1<len(r) and r[i+1]-t<=.5 and s.r.random()<.1: x=x+1 if (x+1)%12 not in ct else x  # passing tone
                    p=x; nxt=(r[i+1] if i+1<len(r) else min(4,t+1.2))-t
                    s.note(ch,bar*4+t,min(nxt,1.4)*.93,p,vel+(7 if t%1 else 0)+(d*2),.012)
                bar+=1
            if s.r.random()<.35: bar+=0
    def drum(s,b,n,v,loose=.006): s.note(9,b,.2,n,v,loose)
    def kit(s,style,a,b,fill=8):
        R,HH,PH,OH,SN,ST,BD,CR,LT,MT,HT,SH,CB=51,42,44,46,38,37,36,49,45,47,50,70,56
        for bar in range(a,b):
            B=bar*4; last=(bar-a)%fill==fill-1
            if (bar-a)%fill==0: s.drum(B,CR,72 if style!='brush' else 50)
            if style=='swing':
                for t,v in((0,82),(1,88),(1.5,66),(2,80),(3,90),(3.5,68)): s.drum(B+t,R,v-8)
                s.drum(B+1,PH,70); s.drum(B+3,PH,70)
                for t in range(4): s.drum(B+t,BD,42)
                for t in(.5,1.5,2,2.5,3.5):
                    if s.r.random()<.22: s.drum(B+t,s.r.choice([SN,SN,BD]),s.r.randint(42,66))
            elif style=='shuffle':
                for t in range(4): s.drum(B+t,R,74); s.drum(B+t+.5,R,52)
                s.drum(B+1,ST,74); s.drum(B+3,ST,78); s.drum(B,BD,78); s.drum(B+2,BD,70); s.drum(B+1,PH,55); s.drum(B+3,PH,55)
                if s.r.random()<.4: s.drum(B+2.5,BD,56)
            elif style=='brush':
                for t,v in((0,60),(1,72),(1.5,46),(2,60),(3,74),(3.5,48)): s.drum(B+t,R,v-10)
                for t in range(4): s.drum(B+t,SN,40 if t%2 else 30,.02)
                s.drum(B+1,PH,58); s.drum(B+3,PH,58); s.drum(B,BD,46)
            elif style=='bossa':
                for i in range(8): s.drum(B+i*.5,HH,58 if i%2==0 else 44); s.drum(B+i*.5+.25,SH,30); s.drum(B+i*.5,SH,42)
                for t in(0,1.5,2,3.5): s.drum(B+t,BD,74 if t%2==0 else 58)
                for t in((0,1.5,3) if bar%2==0 else (1,2.5)): s.drum(B+t,ST,70)
            elif style=='funk':
                for i in range(16): s.drum(B+i*.25,HH,(66 if i%4==0 else 54 if i%2==0 else 36))
                s.drum(B+3.5,OH,58)
                for t in((0,.75,2.5) if bar%2==0 else (0,1.75,2.5,2.75)): s.drum(B+t,BD,96)
                s.drum(B+1,SN,98); s.drum(B+3,SN,100)
                for t in(1.75,2.25,3.75):
                    if s.r.random()<.55: s.drum(B+t,SN,36)
            elif style=='samba':
                for i in range(16): s.drum(B+i*.25,HH,(56 if i%4==2 else 44)); s.drum(B+i*.25,SH,(50 if i%4==0 else 32))
                for i in range(4): s.drum(B+i,BD,66 if i%2==0 else 88); s.drum(B+i+.75,BD,58)
                for t in((.5,1,1.75,2.5,3.25) if bar%2==0 else (.25,1,1.5,2.25,3,3.5)): s.drum(B+t,ST,72)
                s.drum(B+1,SN,62); s.drum(B+3,SN,68); s.drum(B+2,CB,36)
            elif style=='pompe':
                for t in range(4): s.drum(B+t,SN,36 if t%2==0 else 58,.01); s.drum(B+t,PH,40 if t%2==0 else 60)
                s.drum(B,BD,50); s.drum(B+2,BD,50)
            if last:
                g=.5 if style in('swing','shuffle','brush','pompe') else .25
                seq=[SN,SN,HT,MT,LT,BD] if g==.5 else [SN,SN,HT,HT,MT,MT,LT,LT]
                k=len(seq)
                for i,n in enumerate(seq[-int(2/g):]): s.drum(B+2+i*g,n,58+i*6 if style!='brush' else 40+i*3)
    def midi(s,evs,path,total,times):
        mf=mido.MidiFile(ticks_per_beat=960); tr=mido.MidiTrack(); mf.tracks.append(tr); tr.append(mido.MetaMessage('set_tempo',tempo=mido.bpm2tempo(s.bpm)))
        m=[]
        for ch,(v,pan,rev) in s.mix.items():
            if ch in s.prog: m.append((0,0,mido.Message('program_change',channel=ch,program=s.prog[ch])))
            for c,x in((7,v),(10,pan),(91,rev)): m.append((0,0,mido.Message('control_change',channel=ch,control=c,value=int(max(1,min(127,x))))))
        for k in range(times):
            for a,e,ch,p,v in evs:
                o=k*total*4; m.append((a+o,2,mido.Message('note_on',channel=ch,note=p,velocity=v))); m.append((e+o,1,mido.Message('note_off',channel=ch,note=p)))
        m.sort(key=lambda x:(x[0],x[1])); last=0
        for b,_,x in m: t=round(b*960); tr.append(x.copy(time=t-last)); last=t
        mf.save(path)
    def render(s,mid,wav):
        subprocess.run(['fluidsynth','-ni','-g','0.4','-r','44100','-o','synth.reverb.room-size=0.45','-o','synth.reverb.level=0.5','-o','synth.chorus.active=0','-F',wav,SF,mid],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    def lufs(s,f):
        o=subprocess.run(['ffmpeg','-hide_banner','-i',f,'-af','ebur128','-f','null','-'],capture_output=True,text=True).stderr
        return float(re.findall(r'I:\s+(-?[\d.]+) LUFS',o)[-1])
    def balance(s,total):
        """Sets the channel volumes so that every part sits where its role belongs (LUFS while it plays)."""
        want={}
        for ch in list(s.mix):
            ev=[e for e in s.ev if e[2]==ch]
            if not ev: del s.mix[ch]; continue
            s.midi(ev,'/tmp/b.mid',total,1); v=s.mix[ch]; now=None; s.render('/tmp/b.mid','/tmp/b.wav'); now=s.lufs('/tmp/b.wav')
            want[ch]=s.role.get(ch,-20)-now
        top=max(40*math.log10(s.mix[ch][0]/127)+d for ch,d in want.items())
        for ch,d in want.items(): v,p,r=s.mix[ch]; s.mix[ch]=(127*10**((40*math.log10(v/127)+d-top)/40),p,r)
    def save(s,total):
        L=total*4*60/s.bpm; os.makedirs('out',exist_ok=True); s.balance(total)
        s.midi(s.ev,'/tmp/s.mid',total,3); s.render('/tmp/s.mid','/tmp/s.wav') # three times round: the middle one has the tails of both neighbours
        g=-15.5-s.lufs('/tmp/s.wav')
        raw=subprocess.run(['ffmpeg','-loglevel','error','-i','/tmp/s.wav','-af',f'highpass=f=38,equalizer=f=250:t=q:w=1:g=-1.5,equalizer=f=4500:t=q:w=0.8:g=2,volume={g:.2f}dB,acompressor=threshold=-18dB:ratio=2.2:attack=15:release=180:makeup=1.6,alimiter=limit=0.8:level=false','-f','f32le','-ac','2','-ar','44100','-'],capture_output=True,check=True).stdout
        x=np.frombuffer(raw,np.float32).reshape(-1,2).copy(); n=round(L*44100); pad=round(PAD*44100); y=x[n-pad:2*n+pad].copy()
        f=round(.06*44100); k=np.linspace(0,1,f)[:,None]; e=pad+n # the last moments before the loop end become the moments before the loop start
        y[e-f:e]=y[e-f:e]*np.cos(k*np.pi/2)**2+y[pad-f:pad]*np.sin(k*np.pi/2)**2; y[e:]=y[pad:pad+len(y)-e]
        subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ac','2','-ar','44100','-i','-','-b:a','112k',f'out/{s.name}.mp3'],input=y.tobytes(),check=True)
        d=np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',f'out/{s.name}.mp3','-f','f32le','-ac','1','-ar','44100','-'],capture_output=True).stdout,np.float32)
        q=round(.1*44100); r=np.corrcoef(d[pad-q:pad],d[pad+n-q//1:pad+n])[0,1] if False else np.corrcoef(d[pad:pad+q],d[pad+n:pad+n+q])[0,1]
        print(f'{s.name:9}{L:8.3f} s {os.path.getsize(f"out/{s.name}.mp3")//1024} KB  seam {r:.3f}  peak {abs(d).max():.2f}  loudness {s.lufs(f"out/{s.name}.mp3")}  volumes',{c:round(v[0]) for c,v in s.mix.items()}); return L

COMP=[[(0,.5),(1.5,1)],[(1.5,.5),(3.5,.5)],[(.5,.5),(2.5,1)],[(0,1.5),(2.5,.5)],[(1.5,2)],[(1,.4),(2.5,.4)]]
def menu():
    s=Song('lounge',134,None,'''Fmaj7|Fmaj7|Gm7|C7|Am7|D7b9|Gm7|C7
Fmaj7|F9|Bbmaj7|Bbm6|Am7|D7b9|Gm7 C7|Fmaj7 C7''',11)
    s.inst(0,11,104,72,60); s.inst(1,24,84,44,45); s.inst(2,32,108,64,20); s.inst(3,73,82,58,60); s.inst(4,4,58,88,45); s.role={0: -19.5, 3: -21, 2: -23.5, 1: -25, 4: -31, 9: -24.5}; s.mix[9]=(78,64,30)
    head='''A4:1.5 C5:1.5 E5:1|D5:.5 C5:1 A4:2.5|Bb4:1.5 D5:1.5 F5:1|E5:.5 D5:1 Bb4:2.5|C5:1.5 E5:1.5 G5:1|F#5:.5 Eb5:1 C5:2.5|Bb4:.5 C5:.5 D5:1 r:.5 F5:.5 D5:1|C5:.5 Bb4:.5 A4:1 G4:2
A4:1.5 C5:1.5 E5:1|Eb5:.5 D5:.5 C5:3|D5:1.5 F5:1.5 A5:1|G5:.5 F5:.5 Db5:3|C5:1 E5:1 G5:1 E5:1|F#5:1.5 Eb5:.5 C5:2|Bb4:.5 D5:.5 F5:1 E5:.5 D5:.5 Bb4:1|A4:2.5 r:1.5'''
    s.tune([0],0,head,92); s.tune([3],16,head,84,octs=(1,)); s.solo(0,32,48,62,86,80,.6)
    s.bossa(2,0,48); s.comp(1,0,48,[[(0,.7),(1.5,.9),(3,.8)],[(0,.7),(1,.4),(2.5,1)],[(.5,.8),(2,.4),(3,.8)]],70,60); s.comp(4,16,48,[[(0,3.5)]],48,64)
    s.kit('bossa',0,48,16); return s,48
def mini():
    A='Bbmaj7 G7|Cm7 F7|Dm7 G7|Cm7 F7|Bb9|Eb9 Edim|Bbmaj7 G7|Cm7 F7'; B='D7|D7|G7|G7|C7|C7|F7|F7'
    s=Song('business',196,.62,'\n'.join([A,A,B,A]),5)
    s.inst(0,59,96,50,45); s.inst(1,65,82,78,45); s.inst(2,32,112,64,18); s.inst(3,0,78,40,40); s.inst(4,66,92,70,45); s.role={0: -19, 1: -21, 4: -20.5, 2: -23.5, 3: -26, 9: -23.5}; s.mix[9]=(86,64,28)
    a='''r:.5 F4:.5 Bb4:.5 D5:.5 r:.5 D5:.5 B4:1|r:.5 C5:.5 Eb5:.5 C5:.5 A4:1 r:1|r:.5 A4:.5 D5:.5 F5:.5 r:.5 F5:.5 D5:1|Eb5:.5 C5:.5 A4:.5 F4:.5 r:2|D5:1 r:.5 Ab4:.5 Bb4:1 D5:1|Eb5:1 r:.5 G4:.5 Bb4:1 C#5:1|D5:.5 Bb4:.5 F4:1 B4:.5 G4:.5 F4:1|Eb4:.5 G4:.5 Bb4:.5 A4:.5 Bb4:1 r:1'''
    b='''F#5:3 r:.5 E5:.5|D5:.5 C5:.5 A4:1 F#4:2|B4:3 r:.5 A4:.5|G4:.5 F4:.5 D4:1 B3:2|E5:3 r:.5 D5:.5|C5:.5 Bb4:.5 G4:1 E4:2|A4:1 C5:1 Eb5:1 G5:1|F5:.5 Eb5:.5 C5:.5 A4:.5 r:2'''
    for k,x in enumerate([a,a,b,a]): s.tune([0],k*8,x,94,harm=1)
    s.solo(4,32,48,56,80,92,.9); s.solo(0,48,56,62,84,90,.8); s.tune([0,4],56,a,96,octs=(0,-1))
    s.walk(2,0,64); s.comp(3,0,64,COMP,64); s.kit('swing',0,64); return s,64
def golf():
    s=Song('stroll',118,.66,'''Cmaj7 A7|Dm7 G7|Em7 A7|Dm7 G7|C9|Fmaj7 F#dim|Cmaj7 A7|D7 G7
Fmaj7|Fm6|Em7|A7|Dm7|G7|Cmaj7 A7|Dm7 G7''',8)
    s.inst(0,71,92,56,50); s.inst(1,4,80,84,45); s.inst(2,32,110,64,18); s.inst(3,78,60,64,60); s.inst(4,11,84,40,55); s.role={0: -19.5, 4: -23, 2: -23.5, 1: -25.5, 3: -24, 9: -25}; s.mix[9]=(74,64,28)
    h='''E5:.5 G5:1 E5:.5 C#5:1 r:1|D5:.5 F5:1 D5:.5 B4:1 r:1|G5:.5 B5:1 G5:.5 E5:.5 C#5:.5 r:1|A5:.5 F5:.5 D5:.5 C5:.5 B4:1 r:1|C5:.5 E5:.5 G5:.5 Bb5:1.5 r:1|A5:.5 G5:.5 F5:1 D#5:1 F#5:1|G5:1 E5:.5 C5:.5 C#5:1 E5:1|D5:.5 F#5:.5 A5:.5 C6:.5 B5:1 r:1
A5:2 C6:1 A5:1|Ab5:2 C6:1 Ab5:1|G5:1 B5:1 G5:.5 E5:1.5|C#5:.5 E5:.5 G5:1 Bb5:1 A5:1|F5:.5 A5:.5 C6:1 A5:.5 F5:1.5|D5:.5 F5:.5 B5:1 G5:2|E5:1 C5:1 C#5:1 E5:1|D5:.5 F5:.5 B4:1 C5:1 r:1'''
    s.tune([0],0,h,86); s.solo(4,16,32,60,86,82,.6); s.tune([0,4],32,h,84,octs=(0,0))
    s.walk(2,0,48,vel=84); s.comp(1,0,48,COMP,58); s.kit('shuffle',0,48); return s,48
def bowl():
    s=Song('groove',106,None,'''Em9|A7|Em9|A7|Em9|A7|Cmaj7|B7#9
Em9|A7|Em9|A7|Cmaj7|B7#9|Em9|B7#9''',21)
    s.inst(0,16,84,70,35); s.inst(1,7,66,38,25); s.inst(2,33,116,64,10); s.inst(3,4,74,86,45); s.inst(4,61,78,56,40); s.role={0: -19.5, 3: -20.5, 4: -22, 1: -25, 2: -21.5, 9: -20.5}; s.mix[9]=(98,64,22)
    h='''E5:.75 G5:.25 r:.5 A5:.5 Bb5:.25 A5:.25 G5:.5 E5:1|r:.5 D5:.5 E5:.5 G5:.5 F#5:1 r:1|E5:.75 G5:.25 r:.5 A5:.5 B5:.5 D6:.5 B5:1|A5:.25 G5:.25 E5:.5 D5:.5 C#5:.5 E5:1 r:1|E5:.75 G5:.25 r:.5 A5:.5 Bb5:.25 A5:.25 G5:.5 E5:1|r:.5 D5:.5 E5:.5 G5:.5 F#5:1 r:1|E5:1 G5:.5 B5:1.5 A5:.5 G5:.5|F#5:1 D5:.5 D#5:1.5 r:1
E5:.75 G5:.25 r:.5 A5:.5 Bb5:.25 A5:.25 G5:.5 E5:1|r:.5 D5:.5 E5:.5 G5:.5 F#5:1 r:1|E5:.75 G5:.25 r:.5 A5:.5 B5:.5 D6:.5 B5:1|A5:.25 G5:.25 E5:.5 D5:.5 C#5:.5 E5:1 r:1|G5:1 B5:.5 D6:1.5 B5:.5 G5:.5|A5:.5 F#5:.5 D#5:1 F#5:.5 A5:1.5|G5:.5 E5:.5 r:.5 D5:.5 E5:2|r:4'''
    for a in range(0,48):
        root,q=chord(s.ch_at(a,0)); p=(28 if root==4 else 24)+(root if root!=4 else 0); p+=12 if p<28 else 0; B=a*4
        th=3 if q in('m9','m7') else 4
        pat=[(0,.45,0,102),(.75,.2,12,84),(1,.2,10,80),(1.5,.4,0,92),(2.5,.2,7,88),(2.75,.2,10,82),(3,.4,12,92),(3.5,.4,th,80)] if a%2==0 else [(0,.45,0,102),(.75,.2,0,80),(1.25,.2,7,84),(1.5,.4,10,90),(2.25,.2,12,82),(2.5,.4,7,90),(3.25,.2,th,80),(3.5,.4,th+1,86)]
        for t,d,x,v in pat: s.note(2,B+t,d,p+x,v,.004)
        for t in((.5,1.25,2.25,2.75,3.75) if a%2 else (.5,1.75,2.25,3.25)):
            for x in s.voicing(s.ch_at(a,0),62)[:3]: s.note(1,B+t,.12,x,74,.004)
    s.tune([0],0,h,86); s.solo(3,16,32,62,88,84,.8); s.tune([0,4],32,h,90,octs=(0,-1),legato=.8)
    s.comp(3,0,16,[[(0,1.5),(2.5,1)],[(0,3)]],56); s.comp(0,16,32,[[(0,3.8)]],44,60); s.kit('funk',0,48); return s,48
def pool():
    s=Song('chalk',90,.65,'Cm7|Fm7|Cm7|C7b9|Fm7|Fm7|Cm7|Cm7|Ab7|G7#5|Cm7 Ab7|G7#5',3)
    s.inst(0,66,94,58,60); s.inst(1,0,80,80,50); s.inst(2,32,112,64,20); s.inst(3,59,76,44,65); s.role={0: -19.5, 3: -21, 2: -23, 1: -23.5, 9: -26.5}; s.mix[9]=(72,64,40)
    h='''r:.5 G4:.5 C5:.5 Eb5:.5 D5:.5 C5:1.5|r:.5 Ab4:.5 C5:.5 Eb5:.5 D5:.5 C5:1.5|G5:1.5 Eb5:.5 C5:.5 D5:.5 Eb5:1|E5:.5 C#5:.5 Bb4:1 G4:2|Ab4:.5 C5:.5 Eb5:1 C5:.5 Ab4:.5 F4:1|r:1 Eb5:.5 D5:.5 C5:.5 Ab4:.5 F4:1|G4:1.5 Bb4:.5 C5:2|r:1 Bb4:.5 G4:.5 F4:.5 Eb4:1.5|Ab4:.5 C5:.5 Eb5:.5 Gb5:1.5 Eb5:1|F5:.5 D#5:.5 B4:1 G4:2|C5:1 r:.5 Eb5:.5 D5:.5 C5:1.5|r:1 B4:.5 D5:.5 F5:.5 Eb5:.5 B4:1'''
    s.tune([0],0,h,84); s.solo(3,12,24,60,80,76,.5); s.solo(1,24,28,62,86,70,.6); s.tune([0],24,'|'.join(['r:4']*4+h.split('|')[4:]),84)
    s.walk(2,0,36,vel=84); s.comp(1,0,24,COMP,54); s.comp(1,28,36,COMP,54); s.kit('brush',0,36,12); return s,36
def mort():
    s=Song('caper',178,.6,'Am6|Am6|E7|E7|E7b9|E7b9|Am6|Am6|A7|A7b9|Dm6|Dm6|Am6|B7 F7|E7|Am6 E7',14)
    s.inst(0,71,94,52,45); s.inst(1,24,92,84,30); s.inst(2,32,112,64,18); s.inst(3,40,78,70,50); s.inst(4,25,88,40,35); s.role={0: -19.5, 1: -19.5, 3: -20.5, 2: -23, 4: -23.5, 9: -27.5}; s.mix[9]=(66,64,25)
    h='''A4:.5 C5:.5 E5:1 F#5:1 E5:1|C5:.5 E5:.5 A5:1 r:2|G#5:.5 F5:.5 D5:1 B4:1 G#4:1|B4:.5 D5:.5 E5:1 r:2|G#4:.5 B4:.5 D5:1 E5:1 D5:1|F5:.5 E5:.5 D5:1 B4:1 r:1|C5:.5 B4:.5 A4:1 E5:1 C5:1|A4:2 r:2
C#5:.5 E5:.5 G5:1 A5:1 G5:1|Bb5:.5 A5:.5 G5:1 E5:1 C#5:1|D5:.5 F5:.5 A5:1 B5:1 A5:1|F5:1 D5:1 r:2|E5:.5 C5:.5 A4:1 C5:1 E5:1|D#5:1 F#5:1 F5:1 Eb5:1|G#5:.5 B5:.5 D6:1 B5:1 G#5:1|A5:1 r:1 A4:1 r:1'''
    s.tune([0],0,h,90); s.solo(1,16,32,57,84,96,.95); s.tune([3,0],32,h,88,octs=(0,0)); s.solo(0,48,64,60,86,88,.85)
    for a in range(64):
        for beat in range(4):
            c=s.ch_at(a,beat); v=s.voicing(c,57)
            for i,p in enumerate(v): s.note(4,a*4+beat+i*.004,.5 if beat%2==0 else .16,p,56 if beat%2==0 else 76,.004)
        for beat in(0,2):
            root,_=chord(s.ch_at(a,beat)); p=36+root if root>=4 else 48+root; s.note(2,a*4+beat,.9,p if beat==0 or len(s.at(a))>1 else (p-5 if p>40 else p+7),94,.005)
    s.kit('pompe',0,64,16); return s,64
def race():
    s=Song('slotcar',130,None,'''Dmaj7|Dmaj7|C#m7|F#7|Bm7|E7|Em7|A7
Gmaj7|Gm6|F#m7|B7b9|Em7|A7|Dmaj7|A7''',30)
    s.inst(0,65,92,56,40); s.inst(1,4,78,84,40); s.inst(2,33,114,64,12); s.inst(3,61,84,46,40); s.inst(4,16,60,80,30); s.role={0: -19, 1: -20.5, 3: -22.5, 4: -30, 2: -22, 9: -21}; s.mix[9]=(90,64,24)
    h='''F#5:.75 A5:.75 C#6:.5 r:.5 B5:.5 A5:1|F#5:.5 E5:.5 A4:1 r:2|E5:.75 G#5:.75 B5:.5 r:.5 A5:.5 G#5:1|A#5:.5 G5:.5 E5:.5 C#5:.5 r:2|D5:.75 F#5:.75 A5:.5 r:.5 B5:.5 A5:1|G#5:.5 F#5:.5 D5:.5 B4:.5 C#5:1 r:1|G5:.5 B5:.5 D6:1 B5:.5 G5:.5 E5:1|C#5:.25 E5:.25 G5:.5 B5:1 A5:1 r:1
B5:1.5 D6:1.5 B5:1|Bb5:1.5 D6:1.5 Bb5:1|A5:1.5 C#6:1.5 A5:1|D#5:.5 F#5:.5 A5:1 C6:1 A5:1|G5:.5 B5:.5 D6:1 F#5:1 G5:1|E5:.5 G5:.5 C#6:1 B5:1 A5:1|F#5:2 r:1 A5:1|G5:.5 E5:.5 C#5:1 r:2'''
    s.tune([0],0,h,90,harm=3); s.solo(1,16,32,64,90,86,.9); s.tune([0,3],32,h,92,octs=(0,-1))
    for a in range(48):
        for half in(0,2):
            root,q=chord(s.ch_at(a,half)); p=28+root-4 if root>=4 else 40+root-4; B=a*4+half
            for t,d,x,v in((0,.6,0,98),(.75,.2,12 if s.r.random()<.4 else 0,80),(1,.6,7 if p<38 else -5,92),(1.75,.2,0,82)): s.note(2,B+t,d,p+x,v,.004)
    s.comp(1,0,16,[[(0,.4),(.75,.4),(1.5,.8),(2.75,.8)],[(.5,.4),(1.25,.4),(2,.8),(3.25,.6)]],60); s.comp(1,32,48,[[(0,.4),(.75,.4),(1.5,.8),(2.75,.8)]],60); s.comp(4,16,48,[[(0,3.8)]],44)
    s.kit('samba',0,48); return s,48
L={}
for f in [menu,mini,golf,bowl,pool,mort,race]:
    if len(sys.argv)>1 and f.__name__ not in sys.argv[1:]: continue
    s,n=f(); L[s.name]=s.save(n)
import json; print(json.dumps({k:round(v,4) for k,v in L.items()}))

// 3D gas solver (MacCormack advection, vorticity confinement, combustion, buoyancy) baked to lit flipbooks.
// usage: fluid boom|dust out.raw
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <cstring>
#include <algorithm>
#include <string>
#include <omp.h>
using namespace std; typedef vector<float> F;
static int N = 128; static const int FR = 64; static int PX = 256;
static inline int I(int i,int j,int k){return i+N*(j+N*k);}
static inline float cl(float x,float a=0,float b=1){return x<a?a:x>b?b:x;} static inline float ss(float a,float b,float x){x=cl((x-a)/(b-a));return x*x*(3-2*x);}
static float hsh(int x,int y,int z,int s){unsigned n=x*374761393u+y*668265263u+z*2147483647u+s*1274126177u;n=(n^(n>>13))*1274126177u;n^=n>>16;return (n&0xffffff)/16777215.f;}
static float vn(float x,float y,float z,int s){int a=floorf(x),b=floorf(y),c=floorf(z);x-=a;y-=b;z-=c;x=x*x*(3-2*x);y=y*y*(3-2*y);z=z*z*(3-2*z);auto L=[](float p,float q,float t){return p+(q-p)*t;};return L(L(L(hsh(a,b,c,s),hsh(a+1,b,c,s),x),L(hsh(a,b+1,c,s),hsh(a+1,b+1,c,s),x),y),L(L(hsh(a,b,c+1,s),hsh(a+1,b,c+1,s),x),L(hsh(a,b+1,c+1,s),hsh(a+1,b+1,c+1,s),x),y),z);}
static float fbm(float x,float y,float z,int s,int o=4){float a=.5,r=0;for(int i=0;i<o;i++){r+=a*vn(x,y,z,s+i*17);x*=2.03;y*=2.03;z*=2.03;a*=.5;}return r;}
static inline float tri(const float*f,float x,float y,float z,float*mn=0,float*mx=0){x=cl(x,0,N-1.001f);y=cl(y,0,N-1.001f);z=cl(z,0,N-1.001f);int i=x,j=y,k=z;x-=i;y-=j;z-=k;const float*p=f+I(i,j,k);float a=p[0],b=p[1],c=p[N],d=p[N+1];const float*q=p+N*N;float e=q[0],g=q[1],h=q[N],m=q[N+1];if(mn){*mn=min(min(min(a,b),min(c,d)),min(min(e,g),min(h,m)));*mx=max(max(max(a,b),max(c,d)),max(max(e,g),max(h,m)));}float r=a+(b-a)*x,s=c+(d-c)*x,t=e+(g-e)*x,u=h+(m-h)*x;r+=(s-r)*y;t+=(u-t)*y;return r+(t-r)*z;}
static float E(const char*n,float d){const char*v=getenv(n);return v&&*v?atof(v):d;}
static F U,V,W,D,T,Q,P,DV,A1,A2,cx,cy,cz,cm;
static void advect(F&f,const F&u,const F&v,const F&w,float dt){
  #pragma omp parallel for schedule(static)
  for(int k=0;k<N;k++)for(int j=0;j<N;j++)for(int i=0;i<N;i++){int n=I(i,j,k);A1[n]=tri(f.data(),i-dt*u[n],j-dt*v[n],k-dt*w[n]);}
  #pragma omp parallel for schedule(static)
  for(int k=0;k<N;k++)for(int j=0;j<N;j++)for(int i=0;i<N;i++){int n=I(i,j,k);float bk=tri(A1.data(),i+dt*u[n],j+dt*v[n],k+dt*w[n]);float mn,mx;tri(f.data(),i-dt*u[n],j-dt*v[n],k-dt*w[n],&mn,&mx);A2[n]=cl(A1[n]+.5f*(f[n]-bk),mn,mx);}
  f.swap(A2);
}
static void project(int it){
  #pragma omp parallel for
  for(int k=1;k<N-1;k++)for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){int n=I(i,j,k);A1[n]=.5f*(U[n+1]-U[n-1]+V[n+N]-V[n-N]+W[n+N*N]-W[n-N*N])-DV[n];}
  const float om=1.86f;for(int q=0;q<it;q++)for(int c=0;c<2;c++){
    #pragma omp parallel for
    for(int k=1;k<N-1;k++)for(int j=1;j<N-1;j++)for(int i=1+((j+k+c)&1);i<N-1;i+=2){int n=I(i,j,k);float r=(P[n+1]+P[n-1]+P[n+N]+P[n-N]+P[n+N*N]+P[n-N*N]-A1[n])*(1.f/6);P[n]+=om*(r-P[n]);}}
  #pragma omp parallel for
  for(int k=1;k<N-1;k++)for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){int n=I(i,j,k);U[n]-=.5f*(P[n+1]-P[n-1]);V[n]-=.5f*(P[n+N]-P[n-N]);W[n]-=.5f*(P[n+N*N]-P[n-N*N]);}
}
static void confine(float eps,float dt){
  #pragma omp parallel for
  for(int k=1;k<N-1;k++)for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){int n=I(i,j,k);float a=.5f*(W[n+N]-W[n-N]-V[n+N*N]+V[n-N*N]),b=.5f*(U[n+N*N]-U[n-N*N]-W[n+1]+W[n-1]),c=.5f*(V[n+1]-V[n-1]-U[n+N]+U[n-N]);cx[n]=a;cy[n]=b;cz[n]=c;cm[n]=sqrtf(a*a+b*b+c*c);}
  #pragma omp parallel for
  for(int k=2;k<N-2;k++)for(int j=2;j<N-2;j++)for(int i=2;i<N-2;i++){int n=I(i,j,k);float x=cm[n+1]-cm[n-1],y=cm[n+N]-cm[n-N],z=cm[n+N*N]-cm[n-N*N],l=1.f/(sqrtf(x*x+y*y+z*z)+1e-4f);x*=l;y*=l;z*=l;float e=eps*dt*cl(D[n]*2+T[n]*3);U[n]+=e*(y*cz[n]-z*cy[n]);V[n]+=e*(z*cx[n]-x*cz[n]);W[n]+=e*(x*cy[n]-y*cx[n]);}
}
int main(int c,char**v){
  string mode=v[1];if(getenv("N"))N=atoi(getenv("N"));if(getenv("PX"))PX=atoi(getenv("PX"));int M=N*N*N;for(F*f:{&U,&V,&W,&D,&T,&Q,&P,&DV,&A1,&A2,&cx,&cy,&cz,&cm})f->assign(M,0.f);bool dust=mode=="dust";float S=N/128.f;
  vector<unsigned char> out((size_t)FR*PX*PX*6);
  const float IV=E("IV",2.6f),EXP=E("EXP",7.f),BUO=E("BUO",.30f),CUR=E("CUR",.20f),CF=E("CF",.075f),VC=E("VC",.62f),COOL=E("COOL",1.f),JV=E("JV",2.4f),RS=E("RS",1.f),DG=E("DG",.030f),TS=E("TS",1.f);
  // starting state
  #pragma omp parallel for
  for(int k=0;k<N;k++)for(int j=0;j<N;j++)for(int i=0;i<N;i++){int n=I(i,j,k);float x=(i-N/2)/S,y=j/S,z=(k-N/2)/S;
    if(!dust){float dx=x,dy=y-44,dz=z,r=sqrtf(dx*dx+dy*dy+dz*dz)+1e-3f;float a=fbm(dx/r*2.3f+5,dy/r*2.3f+5,dz/r*2.3f+5,3,4);float R=RS*(6.f+15.f*powf(a*1.15f,1.9f));float in=ss(R,R-3,r);Q[n]=in*(.55f+.9f*fbm(x*.16f+9,y*.16f+9,z*.16f+9,7));T[n]=in;D[n]=in*.25f;float s=in*(1.0f+3.0f*a)*S*IV;U[n]=dx/r*s;V[n]=dy/r*s*.9f+in*.5f*S;W[n]=dz/r*s;}
    else{ // a hit on stone: narrow jets of grit thrown out of one spot, with a low skirt of dust
      float dy=y-5,r=sqrtf(x*x+dy*dy+z*z)+1e-3f;float in=ss(11,6,r)*ss(0,2.5f,y);if(in>0){float dx=x/r,ey=max(dy/r,-.05f),dz=z/r,b=0,sp=0;for(int q=0;q<22;q++){float a=6.2832f*hsh(q,1,2,77),h=.12f+.86f*powf(hsh(q,3,4,78),.8f),c=sqrtf(1-h*h);float d=dx*cosf(a)*c+ey*h+dz*sinf(a)*c;float w=powf(cl(d),46.f)*(.45f+.9f*hsh(q,5,6,79));if(w>b)b=w;sp+=w;}float skirt=powf(cl(1-fabsf(ey-.12f)*2.6f),2.f);float g=fbm(x*.35f+3,y*.35f+3,z*.35f+3,11);D[n]=in*(.6f+3.2f*b+1.2f*skirt)*(.5f+g);float s=in*S*JV*(.10f+b+.22f*skirt);U[n]=dx*s;V[n]=max(ey,.0f)*s*1.05f;W[n]=dz*s;}}
  }
  bool grit=mode=="grit"; struct PT{float vx,vy,vz,k,m,ph,x0,z0;};vector<PT> pt;
  if(grit){dust=true;srand(5);auto R=[]{return rand()/(float)RAND_MAX;};struct J{float x,y,z,s,w;};vector<J> js;for(int q=0;q<26;q++){float a=6.2832f*(q+.8f*R())/26*7,h=.10f+.88f*powf(R(),.75f),c=sqrtf(1-h*h);js.push_back({cosf(a)*c,h,sinf(a)*c,.35f+.65f*R(),.028f+.065f*R()});}
    for(int i=0;i<900000;i++){PT p;float u=R(),sz=powf(R(),2.2f);if(u<.72f){auto&j=js[rand()%js.size()];float g1=(R()+R()+R()-1.5f)*2*j.w,g2=(R()+R()+R()-1.5f)*2*j.w,g3=(R()+R()+R()-1.5f)*2*j.w;float sp=j.s*(.12f+.88f*powf(R(),1.3f));p.vx=(j.x+g1)*sp;p.vy=(j.y+g2)*sp;p.vz=(j.z+g3)*sp;p.m=1;}else{float a=6.2832f*R(),sp=.10f+.55f*R();p.vx=cosf(a)*sp;p.vz=sinf(a)*sp;p.vy=.05f+.25f*R()*R();p.m=.8f;}p.k=1.6f+5.5f*(1-sz);float V=E("GV",335.f);p.vx*=V;p.vy*=V*1.12f;p.vz*=V;p.ph=R();p.x0=(R()-.5f)*6;p.z0=(R()-.5f)*6;pt.push_back(p);}}
  float time=0;for(int f=0;f<FR;f++){
    if(grit){float t=2.8f*powf((f+.7f)/64.f,1.55f);for(auto&q:D)q=0;float gr=95;for(auto&p:pt){float e=(1-expf(-p.k*t))/p.k,x=p.x0+p.vx*e,z=p.z0+p.vz*e,y=2+(p.vy+gr/p.k)*e-gr/p.k*t*(p.k>5?.10f:.8f);if(y<2)y=2+fabsf(y-2)*.03f;float tb=min(t*7,7.f)*(p.k/7.f);float n=.055f;x+=(fbm(x*n+3,y*n+t*.5f,z*n,21,3)-.45f)*tb*4;y+=(fbm(x*n+9,y*n+t*.4f,z*n+4,31,3)-.42f)*tb*3;z+=(fbm(x*n,y*n+5,z*n+t*.5f,41,3)-.45f)*tb*4;float X=N/2+x*S,Y=y*S,Z=N/2+z*S;if(X<1||Y<1||Z<1||X>N-3||Y>N-3||Z>N-3)continue;int i=X,j=Y,k=Z;X-=i;Y-=j;Z-=k;float m=p.m*.34f*S*S*S*expf(-t*.42f);for(int a=0;a<8;a++)D[I(i+(a&1),j+((a>>1)&1),k+(a>>2))]+=m*((a&1)?X:1-X)*((a&2)?Y:1-Y)*((a&4)?Z:1-Z);}
      int pass=1+(int)(t*2.4f*S);for(int q=0;q<pass;q++){int st[3]={1,N,N*N};for(int ax=0;ax<3;ax++){int d=st[ax];
        #pragma omp parallel for
        for(int k=1;k<N-1;k++)for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){int n=I(i,j,k);A1[n]=.5f*D[n]+.25f*(D[n-d]+D[n+d]);}
        D.swap(A1);}}
    }
    // render the frame: density along z with light marched along the axes
    { const float ke=dust?(grit?.13f:.20f)/S:.34f/S,kl=dust?(grit?.17f:.085f)/S:.13f/S;static F LR,LL,LT,LB,LF;for(F*q:{&LR,&LL,&LT,&LB,&LF})q->assign(M,0.f);
      #pragma omp parallel for
      for(int k=0;k<N;k++)for(int j=0;j<N;j++){float a=0;for(int i=N-1;i>=0;i--){int n=I(i,j,k);LR[n]=a;a+=D[n];}a=0;for(int i=0;i<N;i++){int n=I(i,j,k);LL[n]=a;a+=D[n];}}
      #pragma omp parallel for
      for(int k=0;k<N;k++)for(int i=0;i<N;i++){float a=0;for(int j=N-1;j>=0;j--){int n=I(i,j,k);LT[n]=a;a+=D[n];}a=0;for(int j=0;j<N;j++){int n=I(i,j,k);LB[n]=a;a+=D[n];}}
      #pragma omp parallel for
      for(int j=0;j<N;j++)for(int i=0;i<N;i++){float a=0;for(int k=N-1;k>=0;k--){int n=I(i,j,k);LF[n]=a;a+=D[n];}}
      #pragma omp parallel for schedule(dynamic)
      for(int y=0;y<PX;y++)for(int x=0;x<PX;x++){float gx=(x+.5f)*N/PX-.5f,gy=N-1-((y+.5f)*N/PX-.5f);float t=1,e=0,l[5]={0,0,0,0,0};auto ph=[&](float s){return .62f*expf(-kl*s)+.38f*expf(-kl*.28f*s);};for(int k=N-2;k>=1;k--){float d=tri(D.data(),gx,gy,k),te=tri(T.data(),gx,gy,k);if(d<.002f&&te<.02f)continue;float a=1-expf(-ke*d);float em=te>.12f?powf((te-.12f)/.88f,1.7f):0;e+=t*em*.115f/S;if(d>.002f){float w=t*a;l[0]+=w*ph(tri(LR.data(),gx,gy,k));l[1]+=w*ph(tri(LL.data(),gx,gy,k));l[2]+=w*ph(tri(LT.data(),gx,gy,k));l[3]+=w*ph(tri(LB.data(),gx,gy,k));l[4]+=w*ph(tri(LF.data(),gx,gy,k));}t*=1-a;if(t<.003f)break;}
        float al=1-t,q=1/max(al,.004f);unsigned char*o=&out[((size_t)f*PX*PX+y*PX+x)*6];auto B=[&](float z){return (unsigned char)(cl(z)*255+.5f);};float edge=ss(0,.06f,min(min(x,PX-1-x),min(y,PX-1-y))/(float)PX);o[0]=B(al*edge);o[1]=B(sqrtf(cl(1-expf(-e*1.6f)))*edge);o[2]=B(l[4]*q);o[3]=B(l[0]*q);o[4]=B(l[1]*q);o[5]=B(l[2]*q);}
    }
    if(grit)continue;
    // step the gas to the next frame
    float ft=dust?(f<16?.8f:f<36?1.25f:1.9f):(f<18?.72f:f<36?1.15f:1.75f);ft*=TS;int sub=ceilf(ft/.6f);float dt=ft/sub;for(int s=0;s<sub;s++){
      time+=dt;
      #pragma omp parallel for
      for(int k=1;k<N-1;k++)for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){int n=I(i,j,k);if(!dust){float b=min(Q[n],Q[n]*T[n]*.20f*dt);Q[n]-=b;T[n]=min(1.6f,T[n]+b*2.4f);D[n]+=b*2.7f;DV[n]=b*EXP/dt;float t2=T[n]*T[n];T[n]=max(0.f,T[n]-dt*COOL*(.010f+.038f*t2*t2+.012f*T[n]));V[n]+=dt*S*(T[n]*BUO-D[n]*.0045f);D[n]*=1-dt*(.0012f+.010f*ss(26,64,time));}else{DV[n]=0;V[n]-=dt*S*(.030f*cl(D[n]*1.4f)+.004f);float dr=1-dt*DG;U[n]*=dr;V[n]*=dr;W[n]*=dr;D[n]*=1-dt*(.0035f+.012f*ss(30,70,time));}}
      // small eddies the grid would otherwise lose
      float am=(dust?.5f*CUR:CUR)*S*(1-ss(10,46,time)*.7f);
      #pragma omp parallel for
      for(int k=1;k<N-1;k++)for(int j=1;j<N-1;j++)for(int i=1;i<N-1;i++){int n=I(i,j,k);float a=cl(D[n]*1.5f+T[n]);if(a<.05f)continue;float x=i/S*CF,y=j/S*CF-time*.05f,z=k/S*CF;const float h=.05f;auto g=[&](int s,float X,float Y,float Z){return vn(X,Y,Z,s)+.5f*vn(X*2.1f,Y*2.1f,Z*2.1f,s+5);};float ax=(g(41,x,y+h,z)-g(41,x,y-h,z)-g(31,x,y,z+h)+g(31,x,y,z-h))/(2*h),ay=(g(21,x,y,z+h)-g(21,x,y,z-h)-g(41,x+h,y,z)+g(41,x-h,y,z))/(2*h),az=(g(31,x+h,y,z)-g(31,x-h,y,z)-g(21,x,y+h,z)+g(21,x,y-h,z))/(2*h);U[n]+=ax*am*a*dt*.5f;V[n]+=ay*am*a*dt*.5f;W[n]+=az*am*a*dt*.5f;}
      confine(dust?.68f*VC:VC,dt);
      if(dust){
        #pragma omp parallel for
        for(int k=0;k<N;k++)for(int i=0;i<N;i++)for(int j=0;j<3;j++){int n=I(i,j,k);if(V[n]<0)V[n]=0;}}
      project(26);F u0=U,v0=V,w0=W;advect(U,u0,v0,w0,dt);advect(V,u0,v0,w0,dt);advect(W,u0,v0,w0,dt);advect(D,u0,v0,w0,dt);if(!dust){advect(T,u0,v0,w0,dt);advect(Q,u0,v0,w0,dt);}
      #pragma omp parallel for
      for(int k=0;k<N;k++)for(int j=0;j<N;j++)for(int i=0;i<N;i++){int e=min(min(min(i,N-1-i),min(k,N-1-k)),dust?N-1-j:min(j,N-1-j));if(e<15*S){int n=I(i,j,k);float m=ss(0,15*S,e);float z=1-min(.9f,(1-m)*dt*.16f);D[n]*=z;T[n]*=z;U[n]*=.9f+.1f*m;V[n]*=.9f+.1f*m;W[n]*=.9f+.1f*m;if(e<1)D[n]=T[n]=0;}}
    }
    if(f%8==0){double a=0,b=0,mv=0;for(int n=0;n<M;n++){a+=D[n];b+=T[n];mv=max(mv,(double)fabsf(V[n]));}fprintf(stderr,"%d d%.0f t%.0f v%.2f\n",f,a,b,mv);}
  }
  FILE*o=fopen(v[2],"wb");fwrite(out.data(),1,out.size(),o);fclose(o);
}

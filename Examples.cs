using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
class Examples {
 static readonly Pen line=new Pen(Color.FromArgb(36,61,91),4);
 static readonly Pen dim=new Pen(Color.FromArgb(55,101,181),2);
 static readonly Brush navy=new SolidBrush(Color.FromArgb(28,54,87));
 static readonly Brush blue=new SolidBrush(Color.FromArgb(42,93,184));
 static readonly Brush shade=new SolidBrush(Color.FromArgb(233,241,252));
 static Graphics g;
 static void Label(int x,int y,string t,int size=22,bool accent=false){
   using(var font=new Font("Segoe UI",size,FontStyle.Regular,GraphicsUnit.Pixel)) g.DrawString(t,font,accent?blue:navy,x,y);
 }
 static void Ring(int x,int y,int d){g.DrawEllipse(line,x-d/2,y-d/2,d,d);}
 static void Slot(int x,int y,int w,int h){
    using(var p=new GraphicsPath()){
      p.AddArc(x,y,h,h,90,180);p.AddArc(x+w-h,y,h,h,270,180);p.CloseFigure();g.DrawPath(line,p);
    }
 }
 static void H(int x,int y,int width,string label){
    g.DrawLine(dim,x,y,x+width,y);foreach(int end in new int[]{x,x+width})g.DrawLine(dim,end,y-10,end,y+10);
    Label(x+width/2-25,y-38,label,23,true);
 }
 static void Main(){
  for(int i=1;i<=2;i++)using(var b=new Bitmap(1200,540))using(g=Graphics.FromImage(b)){
   g.SmoothingMode=SmoothingMode.AntiAlias;g.Clear(Color.White);
   g.FillRectangle(shade,0,0,1200,82);
   Label(45,20,i==1?"01    /    GUIDE BAR":"02    /    FLOW BLOCK",30);
   Label(750,23,i==1?"SUS304    120 x 12 x 8 mm":"SM45C    65 x 40 x 55 mm",27,true);
   if(i==1){
     H(76,185,840,"120");
     g.DrawRectangle(line,76,209,840,84);
     g.DrawLine(line,76,222,916,222);g.DrawLine(line,76,280,916,280);
     foreach(var x in new int[]{205,635}){Slot(x,228,150,46);Slot(x+7,234,136,34);}
     Ring(496,251,50);Ring(496,251,30);
     g.DrawLine(dim,48,251,950,251);
     g.DrawArc(line,995,185,134,132,0,180);
     g.DrawLines(line,new Point[]{new Point(995,251),new Point(995,229),new Point(1027,229),new Point(1027,251),new Point(1097,251),new Point(1097,229),new Point(1129,229),new Point(1129,251)});
     H(995,185,134,"Ø12");Label(1026,332,"H = 8",23,true);
     Label(76,346,"2 SLOTS      /      1 COUNTERBORE      /      1 GROOVE",24,true);
   }else{
     H(120,160,200,"40");H(575,160,325,"65");
     g.DrawRectangle(line,120,180,200,275); Ring(220,355,120);Ring(220,355,100);Ring(220,355,60);
     g.DrawLine(dim,220,160,220,470); g.DrawLine(dim,85,355,355,355);
     g.DrawRectangle(line,700,180,200,275);g.DrawRectangle(line,640,295,60,120);g.DrawRectangle(line,575,305,65,100);
     Ring(800,355,60);g.DrawLine(dim,544,355,929,355);g.DrawLine(dim,800,310,800,468);
     var dash=new Pen(dim.Color,2){DashStyle=DashStyle.Dash};
     foreach(int f in new int[]{-25,25}){
       g.DrawLine(dash,575,355+f,900,355+f);g.DrawLine(dash,800+f,380,800+f,455);
     }
     Label(359,185,"H = 55",24,true);Label(965,195,"3x M12 x 1.5",24,true);
     Label(965,244,"Ø24 / Ø20",24,true);Label(965,293,"STEP BOSS",23,true);
     Label(965,342,"CROSS FLOW",23,true);
   }
   Label(45,491,"MILLNOTE    /    ILLUSTRATIVE EXAMPLE    ·    NOT FOR FABRICATION",18,true);
   b.Save(i==1?"drawing.png":"block.png",ImageFormat.Png);
  }
 }
}